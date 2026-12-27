const similarLetters=['ILFT','MN','AO','8E'];
const wordPattern=/[\p{Script=Latin}\d]{3,24}/gu;
const limit=24;

function validHint(regions,index,position,letter,top,alternative) {
  const region=regions[index];
  if(!region||region.length!==3||region[0].length>80||!Number.isInteger(position)||
    typeof letter!=='string'||!(/^[a-z]$/i.test(letter))||
    !Number.isFinite(top)||top<=0||top>.92||!Number.isFinite(alternative)||alternative<.07||alternative>top)return false;
  const original=region[0][position]?.toUpperCase(),replacement=letter.toUpperCase();
  return !!original&&original!==replacement&&similarLetters.some(group=>group.includes(original)&&group.includes(replacement))&&
    [...region[0].matchAll(wordPattern)].some(word=>position>=word.index&&position<word.index+word[0].length&&
      (word[0].match(/\p{Script=Latin}/gu)?.length||0)>=3);
}

// The private primary reader already calculates alternatives for weak glyphs.
// Retain only bounded candidates that the independent reader can confirm.
export function collectNameVotes(regions,votes) {
  const hints=[];
  for(const [index,region] of regions.entries()){
    if(region.length!==3)continue;
    for(const [position,top,options] of votes[index]||[]){
      for(const [letter,alternative] of options){
        if(validHint(regions,index,position,letter,top,alternative)){
          hints.push([index,position,letter,top,alternative]);
        }
      }
    }
  }
  return hints.sort((a,b)=>b[4]-a[4]||a[0]-b[0]||a[1]-b[1]).slice(0,limit);
}

export function validatedNameVotes(regions,hints) {
  if(!Array.isArray(hints)||hints.length>limit)return [];
  return hints.filter(hint=>Array.isArray(hint)&&hint.length===5&&Number.isInteger(hint[0])&&hint[0]>=0&&
    validHint(regions,...hint)).sort((a,b)=>b[4]-a[4]||a[0]-b[0]||a[1]-b[1]);
}

function textKey(text) {
  return (text.toUpperCase().normalize('NFC').match(/[\p{Script=Latin}\d]+/gu)||[]).join(' ');
}

export function confirmedNameVote(text,hints,readings) {
  const candidates=new Set();
  for(const [,pos,letter,top,alternative] of hints){
    const original=text[pos];
    const reference=/\d/.test(original)?text[pos-1]||text[pos+1]||original:original;
    const replacement=reference===reference.toUpperCase()?letter.toUpperCase():letter.toLowerCase();
    const candidate=text.slice(0,pos)+replacement+text.slice(pos+1);
    const expected=textKey(candidate);
    const matches=readings.filter(row=>Array.isArray(row)&&typeof row[0]==='string'&&row[0].length<=180&&
      Number.isFinite(row[1])&&row[1]>=.96&&row[1]<=1&&textKey(row[0])===expected);
    if(matches.length>=2||top<=.68&&alternative>=.30&&matches.some(row=>row[1]>=.975))candidates.add(candidate);
  }
  return candidates.size===1?[...candidates][0]:'';
}
