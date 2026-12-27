import {receiptGlyphEdit, receiptWordBoundary, validateReceiptNameCorrections} from './name-evidence.mjs';
import {secondReadReceiptNames} from './name-selector.mjs';
import {confirmedNameVote} from './name-votes.mjs';

const MAX_REGIONS=4;
const EXTRA_REGIONS=2;
const tokenPattern=/[\p{Script=Latin}\d]+/gu;
const letter=/\p{Script=Latin}/u;
const wordPattern=/^\p{Script=Latin}+$/u;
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
    if(parts.some((_,i)=>canReadGlyph(parts,i)))return [{index,rank:0,score}];
    if(parts.length===1&&parts[0].length>=13&&wordPattern.test(parts[0]))return [{index,rank:1,score}];
    return [];
  }).sort((a,b)=>a.rank-b.rank||a.score-b.score||a.index-b.index).slice(0,MAX_REGIONS);
}

function splitLabel(label, secondary) {
  const from=[...label.matchAll(tokenPattern)],to=secondary.match(tokenPattern)||[];
  if(from.length+1!==to.length)return '';
  const index=from.findIndex(([token],i)=>token.toUpperCase()!==to[i].toUpperCase());
  if(index<0||from[index][0].length<10||!from.slice(index+1).every(([word],i)=>word.toUpperCase()===to[index+i+2].toUpperCase()))return '';
  const {index:start}=from[index],boundary=start+to[index].length;
  const phrase=to.slice(index,index+2).join('');
  if(phrase.toUpperCase()!==from[index][0].toUpperCase())return '';
  const candidate=label.slice(0,boundary)+' '+label.slice(boundary);
  return receiptWordBoundary(label,candidate)?candidate:'';
}

function letterCase(source,replacement) {
  if(source===source.toLowerCase())return replacement.toLowerCase();
  if(/^\p{Lu}\p{Ll}+$/u.test(source))return replacement[0]+replacement.slice(1).toLowerCase();
  if(source!==source.toUpperCase())return '';
  return replacement;
}

function glyphText(label, result) {
  if(!Array.isArray(result)||typeof result[0]!=='string'||result[0].length>180||!Number.isFinite(result[1])||result[1]<.91||result[1]>1)return '';
  const before=label.match(tokenPattern)||[],after=result[0].match(tokenPattern)||[];
  if(before.length!==after.length)return result[1]>=.96?splitLabel(label,result[0]):'';
  const replacements=new Map();
  const anchor=before.some((word,i)=>word.length>=4&&wordPattern.test(word)&&word.toUpperCase()===after[i].toUpperCase());
  let unsupported=false;
  for(const [i,word] of before.entries()){
    const observed=after[i].toUpperCase(),source=word.toUpperCase();
    if(source===observed)continue;
    if(canReadGlyph(before,i)&&receiptGlyphEdit(source,observed)){
      const letters=word.replace(/\d/g,'');
      const titleCase=/^\p{Lu}\p{Ll}+$/u.test(letters);
      const corrected=word.length===observed.length?
        Array.from(word,(char,j)=>/\d/.test(char)?
          (letters===letters.toLowerCase()||titleCase&&j>0?observed[j].toLowerCase():observed[j]):char).join(''):
        letterCase(word,observed);
      if(corrected){replacements.set(i,corrected);continue;}
    }
    unsupported=true;
  }
  if(!replacements.size||replacements.size>2||unsupported&&!anchor)return '';
  let index=0;
  return label.replace(tokenPattern,part=>replacements.get(index++)||part);
}

export function receiptNameCrop(quad,frame) {
  if(!frame)return quad;
  const [a,b,c,d]=quad;
  const vector=(p,q,r,s)=>[(q[0]-p[0]+s[0]-r[0])/2,(q[1]-p[1]+s[1]-r[1])/2];
  const right=vector(a,b,d,c),down=vector(a,d,b,c);
  const height=Math.hypot(...down),width=Math.hypot(...right);
  if(height<8||width<1.35*height)return quad;
  const margin=height*.26/width;
  return quad.map(([x,y],i)=>{
    const horizontal=i===0||i===3?-margin:margin,vertical=i<2?-.08:.08;
    return [x+horizontal*right[0]+vertical*down[0],y+horizontal*right[1]+vertical*down[1]]
      .map((v,axis)=>Math.round(Math.max(0,Math.min(v,(axis?frame.height:frame.width)-1))*2)/2);
  });
}

async function nameReadings(service,init,quads) {
  const headers={...init.headers,'x-receipt-quads':JSON.stringify(quads)};
  const response=await service.fetch('https://receipt-secondary.internal/recognize',{...init,headers});
  if(!response.ok){
    void response.body?.cancel().catch(()=>{});
    return null;
  }
  const text=await response.text();
  if(text.length>2048)return null;
  const {readings}=JSON.parse(text);
  return Array.isArray(readings)&&readings.length===quads.length?readings:null;
}

async function focusedNameReadings(service,init,quads) {
  if(!quads.length)return [];
  const controller=new AbortController();
  const options={...init,signal:AbortSignal.any([init.signal,controller.signal]),
    headers:{...init.headers,'x-reader-lane':String(Number(init.headers['x-reader-lane'])+2)}};
  let timer;
  try{
    const deadline=new Promise(resolve=>{
      timer=setTimeout(()=>{resolve([]);controller.abort();},950);
    });
    return await Promise.race([nameReadings(service,options,quads),deadline])||[];
  }catch{return [];}finally{clearTimeout(timer);}
}

export async function readReceiptLabels(service,regions,jpeg,lane,frame,votes=[]) {
  if(!service?.fetch||!regions?.length)return [];
  const candidates=glyphRegions(regions);
  const mixed=candidates.filter(({rank})=>rank===0).map(({index})=>index);
  const keys=regions.map(region=>JSON.stringify(region[2]));
  let requested=false, glyphs=[];
  const read=async (init,original=[])=>{
    const first=original.map(quad=>keys.indexOf(JSON.stringify(quad)));
    // Keep the same tight crops for reads already used by the scanner. A
    // wider view can use a spare crop without displacing that evidence.
    const tight=[...new Set([...first,...mixed])].slice(0,MAX_REGIONS);
    const padded=candidates.filter(({index,rank})=>rank===1&&!tight.includes(index)||
      frame&&tight.includes(index));
    const selection=[...tight.map(index=>({index,wide:false})), ...padded.map(({index})=>({index,wide:true}))].slice(0,MAX_REGIONS);
    const voteRegions=new Set(votes.map(([index])=>index));
    for(const index of voteRegions){
      if(!frame||selection.length>=MAX_REGIONS)break;
      const seen=selection.filter(crop=>crop.index===index);
      if(!seen.length&&selection.length<=MAX_REGIONS-2)selection.push({index,wide:false},{index,wide:true});
      else if(seen.length===1)selection.push({index,wide:!seen[0].wide});
    }
    const quads=selection.map(({index,wide})=>wide?receiptNameCrop(regions[index][2],frame):regions[index][2]);
    const focus=[...new Set(votes.filter(([index,,,top,alternative])=>top<=.68&&alternative>=.30&&
      !selection.some(crop=>crop.index===index)).map(([index])=>index))].slice(0,EXTRA_REGIONS);
    // Keep the existing reads on their normal lanes. The extra evidence has
    // its own lanes and can expire without cancelling those readings.
    const baseline=nameReadings(service,init,quads);
    const extra=focusedNameReadings(service,init,focus.map(index=>regions[index][2]));
    const readings=await baseline;
    if(!readings)return new Response(null,{status:502});
    const replacements=new Map();
    for(const [j,{index}] of selection.entries()){
      if(replacements.has(index))continue;
      const label=glyphText(regions[index][0],readings[j]);
      if(label)replacements.set(index,label);
    }
    const added=await extra;
    for(const index of voteRegions){
      if(replacements.has(index))continue;
      const observations=[];
      const seenQuads=new Set();
      for(const [j,crop] of selection.entries()){
        if(crop.index!==index)continue;
        const key=JSON.stringify(quads[j]);
        if(seenQuads.has(key))continue;
        seenQuads.add(key);
        observations.push(readings[j]);
      }
      if(focus.includes(index))observations.push(added[focus.indexOf(index)]);
      if(!observations.length)continue;
      const label=confirmedNameVote(regions[index][0],votes.filter(hint=>hint[0]===index),observations);
      if(label)replacements.set(index,label);
    }
    glyphs=validateReceiptNameCorrections(regions,[...replacements].slice(0,MAX_REGIONS));
    return Response.json({readings:first.map(i=>readings[selection.findIndex(crop=>crop.index===i&&!crop.wide)]||['',0])});
  };
  const legacy=await secondReadReceiptNames({fetch(_url,init){
    requested=true;
    return read(init,JSON.parse(init.headers['x-receipt-quads']));
  }},regions,jpeg,lane);
  if(!requested&&candidates.length){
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
