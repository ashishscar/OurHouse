import {receiptGlyphEdit, validateReceiptNameCorrections} from './name-evidence.mjs';
import {secondReadReceiptNames} from './name-selector.mjs';

const MAX_REGIONS=4;
const tokenPattern=/[\p{Script=Latin}\d]+/gu;
const letter=/\p{Script=Latin}/u;
const mixedGlyph=/^(?=.*[0123568])(?=.*\p{Script=Latin})[\p{Script=Latin}0123568]{2,18}$/u;

function canReadGlyph(words,index) {
  const word=words[index];
  if(!mixedGlyph.test(word))return false;
  const letters=word.match(/\p{Script=Latin}/gu).length;
  return letters>=3||word.length<=3&&words.length>=3&&index>0&&words.some((other,i)=>i!==index&&other.length>=4&&letter.test(other));
}

function glyphRegions(regions) {
  return regions.flatMap(([label,score,quad,alt],index)=>{
    if(alt||label.length>80||quad[2][1]-quad[0][1]<8)return [];
    const parts=label.match(tokenPattern)||[];
    return parts.some((_,i)=>canReadGlyph(parts,i))?[{index,score}]:[];
  }).sort((a,b)=>a.score-b.score||a.index-b.index).slice(0,MAX_REGIONS).map(({index})=>index);
}

function glyphText(label, result) {
  if(!Array.isArray(result)||typeof result[0]!=='string'||result[0].length>180||!Number.isFinite(result[1])||result[1]<.91||result[1]>1)return '';
  const before=label.match(tokenPattern)||[],after=result[0].match(tokenPattern)||[];
  if(before.length!==after.length)return '';
  const replacements=new Map();
  for(const [i,word] of before.entries()){
    if(word.toUpperCase()===after[i].toUpperCase())continue;
    if(!canReadGlyph(before,i)||!receiptGlyphEdit(word,after[i]))return '';
    const corrected=Array.from(word,(char,j)=>/\d/.test(char)?(word===word.toLowerCase()?after[i][j].toLowerCase():after[i][j].toUpperCase()):char).join('');
    replacements.set(i,corrected);
  }
  if(!replacements.size||replacements.size>2)return '';
  let index=0;
  return label.replace(tokenPattern,part=>replacements.get(index++)||part);
}

export async function readReceiptLabels(service,regions,jpeg,lane) {
  if(!service?.fetch||!regions?.length)return [];
  const extra=glyphRegions(regions);
  if(!extra.length)return secondReadReceiptNames(service,regions,jpeg,lane);
  const keys=regions.map(region=>JSON.stringify(region[2]));
  let requested=false, glyphs=[];
  const read=async (init,original=[])=>{
    const first=original.map(quad=>keys.indexOf(JSON.stringify(quad)));
    const indices=[...new Set([...first,...extra])].slice(0,MAX_REGIONS);
    const request={...init,headers:{...init.headers,'x-receipt-quads':JSON.stringify(indices.map(i=>regions[i][2]))}};
    const response=await service.fetch('https://receipt-secondary.internal/recognize',request);
    if(!response.ok)return response;
    const text=await response.text();
    if(text.length>2048)return new Response(null,{status:502});
    const {readings}=JSON.parse(text);
    if(!Array.isArray(readings)||readings.length!==indices.length)return new Response(null,{status:502});
    glyphs=validateReceiptNameCorrections(regions,indices.map((i,j)=>[i,glyphText(regions[i][0],readings[j])]));
    return Response.json({readings:first.map(i=>readings[indices.indexOf(i)])});
  };
  const legacy=await secondReadReceiptNames({fetch(_url,init){
    requested=true;
    return read(init,JSON.parse(init.headers['x-receipt-quads']));
  }},regions,jpeg,lane);
  if(!requested){
    const controller=new AbortController();
    let timer;
    try{
      await Promise.race([
        read({method:'POST',body:jpeg,redirect:'manual',signal:controller.signal,
          headers:{'content-type':'image/jpeg','x-reader-lane':String(lane??0)}}),
        new Promise(resolve=>{timer=setTimeout(()=>{resolve();controller.abort();},1200);})
      ]);
    }catch{}finally{clearTimeout(timer);}
  }
  const corrections=new Map(glyphs);
  for(const [index,label] of legacy)corrections.set(index,label);
  return [...corrections];
}
