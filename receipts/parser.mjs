// Structured receipt drafts: never use a monetary amount as stock quantity.
import {isDutchReceiptHeading,printedReceiptCount} from './metadata.mjs';
const currency=String.raw`(?:C\$|CA\$|US\$|\$|₹|£|€|Rs\.?)`;
const decimal=String.raw`(?:\d{1,3}(?:[ ,]\d{3})+|\d+)\s*[.,]\s*\d{2}`;
const priceEnd=new RegExp(String.raw`(?:^|\s|\.{2,})(?:\*\s*)?(${currency}\s*)?(?:\*\s*)?(${decimal}|\d+\s*${currency})\.?(?:\s*(?:CAD|USD|INR|GBP|EUR|€|£|₹))?\s*(?:[A-Z*×]{1,4}[\d\[\]]{0,2}|\d{1,2}|[\u3400-\u9fff])?$`,'i');
const bareCurrencyEnd=new RegExp(String.raw`(?:^|\s)(${currency})\s*(\d+)(?:\s*[A-Z*]{1,3})?$`,'i');
const noise=/^(?:(?:(?:sub[\s-]*|grand\s*|sous[\s-]*)?total|totale(?:\s+complessivo)?|tot\.?\s*rounded|tax(?:es)?|hst|gst|pst|qst|vat|iva|di\s+cui\s+iva|cash|change|visa|mastercard|amex|debit|credit|card|balance|thank|receipt|store|tel(?:ephone)?|phone|invoice|qty|quantity|item(?:s)?|amount|discount|savings|coupon|member(?:ship)?|points|in[-\s]*st[ou]re\s+offers|date|time|payment|pagamento|importo\s+pagato|tender|auth|terminal|transaction|register|cashier|rounding|refund|return|number\s+of\s+(?:products|items)|bob\s+count|special\s+sale|regular\s+price|reg(?=\s+[$₹£€])|posten|summe|ec[\s-]*cash|betrag|mwst)\b|you(?:r)?\s+(?:saved|discount|price\s+matched)\b|points\s+earned\b|\d{1,2}(?:\.\d+)?%\s*(?:hst|gst|pst|qst|vat|iva)\b|\d{2}-[A-Z]|www\.|https?:)/i;
const unitMap={g:'g',gm:'g',gms:'g',gram:'g',grams:'g',kg:'kg',kgs:'kg',cl:'ml',ml:'ml',l:'L',litre:'L',liter:'L',litres:'L',liters:'L',pc:'pcs',pcs:'pcs',kom:'pcs',ea:'pcs',each:'pcs',pk:'packet',pack:'packet',packs:'packet',packet:'packet',packets:'packet',bunch:'bunch',lb:'kg',lbs:'kg',oz:'g'};
const unitPattern=String.raw`kg|kgs|gms|gm|grams?|cl|ml|litres?|liters?|pcs?|kom|each|ea|packets?|packs?|pk|bunch|lbs?|oz|g|l`;
const measurement=new RegExp(String.raw`\b(\d+(?:[.,]\d{1,3})?)\s*(${unitPattern})\b`,'i');
// Compact tills can print a package size against the last word (e.g. Butter250g).
// Require a terminal size, allowing only a separate VKE sales unit suffix.
// A damaged V can also be read as U. Preserve other embedded model numbers.
const gluedMeasurement=/(?<=\p{L})(\d{1,4}(?:[.,]\d{1,3})?)\s*(kg|g|cl|ml|l)(?=$|\s+[VU]KE$)/iu;
const ratePattern=new RegExp(String.raw`^\s*(\d+(?:[.,]\d{1,3})?)\s*(${unitPattern})?\s*[@x×]\s*(?:1\s*/\s*)?(?:${currency})?\s*(\d*\s*[.,]\s*\d{2})(?:\s*€)?(?:\s*(?:(?:per|/)\s*(?:1\s*)?(?:${unitPattern})|ea\.?|each))?(?:\s+(?:H?MRJ|W|EUR|€|E?UF|E?UR|[≥:]UR|CUF))?\s*$`,'i');
const bareDiscount=new RegExp(String.raw`^\s*(?:-\s*(?:${currency})?\s*\d+[.,]\d{2}|(?:${currency})?\s*\d+[.,]\d{2}\s*-)(?:\s*[A-Z*]{1,3})?\s*$`,'i');
const num=s=>Number(String(s).replace(/\s/g,'').replace(',','.'));
const rounded=n=>Math.round(n*1e6)/1e6;
function measured(q,u){u=u.toLowerCase();return {qty:rounded(q*(u==='lb'||u==='lbs'?0.45359237:u==='oz'?28.349523125:u==='cl'?10:1)),unit:unitMap[u]||'pcs'};}
function amount(value){const s=value.replace(/[^\d.,]/g,'');const i=Math.max(s.lastIndexOf('.'),s.lastIndexOf(','));return i<0?s+'.00':s.slice(0,i).replace(/[.,]/g,'')+'.'+s.slice(i+1);}
function splitPrice(line){const m=line.match(priceEnd)||line.match(bareCurrencyEnd);if(!m)return null;return {body:line.slice(0,m.index).trim(),amount:amount(m[2])};}
function damagedTotalHeading(line){
 const priced=splitPrice(line),word=priced?.body.replace(/[^A-Za-z0-9]/g,'').toUpperCase().replaceAll('0','O');
 if(!word||word.length<4||word.length>6||!word.startsWith('TOT')||/\s/.test(priced.body))return false;
 const target='TOTAL';let prior=Array.from({length:target.length+1},(_,i)=>i);
 for(let i=1;i<=word.length;i++){
  const next=[i];for(let j=1;j<=target.length;j++)next[j]=Math.min(next[j-1]+1,prior[j]+1,prior[j-1]+Number(word[i-1]!==target[j-1]));prior=next;
 }
 return prior[target.length]===1;
}
function repeatedCountedTotal(line,nextLine){
 const current=splitPrice(line),next=splitPrice(nextLine||'');
 if(!current||!next||current.amount!==next.amount)return false;
 const heading=current.body.match(/^([A-Z0-9]{5})\s*\[\d{1,4}\]$/i)?.[1]?.toUpperCase();
 const repeated=next.body.match(/^(SUMME|TOTAL)(?:\s+W)?$/i)?.[1]?.toUpperCase();
 if(!heading||!repeated)return false;
 return [...heading].filter((character,i)=>character!==repeated[i]).length===1;
}
function frenchTableProduct(line){
 // Article / unit-price / quantity / line-total / tax-code tills put several
 // numbers on one physical row. The rightmost observed amount is the purchase
 // price. A damaged leading 1 in that amount remains flagged for review.
 const clean=line.replace(/\s+[A4]\s*T\s*$/i,'').trim();
 const match=clean.match(/^(.+\p{L}.*?)\s+([TIl]?\d+[.,]\d{2})$/u);
 if(!match)return null;
 const glyph=/^[TIl]/.test(match[2]);
 const price=amount(glyph?'1'+match[2].slice(1):match[2]);
 let label=match[1],count=1;
 // The quantity cell can be detached even if both prices are intact.
 label=label.replace(/\s+\d+[.,]\d{2}$/,'');
 const columns=label.match(/^(.+\p{L}.*?)\s+(\d+[.,]\d{2}|\d{3})\s+(\d{1,3})>?$/u);
 if(columns){label=columns[1];const candidate=Number(columns[3]),unit=columns[2].includes(',')||columns[2].includes('.')?num(columns[2]):Number(columns[2])/100;
  if(candidate>1&&Math.abs(candidate*unit-Number(price))<.005)count=candidate;
 }
 if(!validName(quantity(label).name,true))return null;
 return {label,price,count,glyph};
}
function repairReconciledRateGlyph(line,knownTotal=null){
 // An O in the first decimal place is a zero only when a separate line total
 // independently proves the count and price. Preserve the OCR line in raw.
 const zero=line.match(/^(\s*(\d{1,3})\s*[@x×]\s*\$)O([.,]\d{2})(?=\s|$)/i);
 if(zero&&knownTotal&&Number(zero[2])*Math.round(num('0'+zero[3])*100)===Math.round(num(knownTotal)*100))return zero[1]+'0'+zero[3]+line.slice(zero[0].length);
 // OCR can read a currency glyph as "s". Correct only a rate whose separate
 // line total proves the intended quantity and unit price in exact cents.
 const match=line.match(/^(\s*(\d{1,3})\s*[@x×]\s*)(?:s|\$[a-z])(\d+[.,]\d{2})(?=\s|$)/i);
 if(!match)return line;
 // A lone rate does not provide independent evidence for its own repair.
 if(knownTotal==null&&!line.slice(match[0].length).trim())return line;
 const total=knownTotal??splitPrice(line)?.amount;
 if(!total||Number(match[2])*Math.round(num(match[3])*100)!==Math.round(num(total)*100))return line;
 return match[1]+'$'+match[3]+line.slice(match[0].length);
}
function reconciledWeighedRate(readRate,weight,lineTotal){
 // A blurred thermal digit may be repaired only when one and only one
 // replacement cent-rate rounds the printed weight to the printed line total.
 // Keep the original OCR line in raw so the user can inspect the correction.
 const digits=String(readRate).replace(/[.,]/g,'');
 if(!/^\d{3,6}$/.test(digits)||!Number.isFinite(weight)||weight<=0)return null;
 const target=Math.round(Number(lineTotal)*100),candidates=new Set();
 for(let i=0;i<digits.length;i++)for(let replacement=0;replacement<=9;replacement++){
  if(String(replacement)===digits[i])continue;
  const cents=Number(digits.slice(0,i)+replacement+digits.slice(i+1));
  if(cents>0&&Math.round(weight*cents)===target)candidates.add(cents);
 }
 return candidates.size===1?(Array.from(candidates)[0]/100).toFixed(2):null;
}
export function printedDepartment(line){
 line=line.replace(/^[\s>»]+/,'').trim().replace(/\s*\(\d{1,4}\s+produits?\)\s*$/i,'');
 const direct=line.match(/^(GROCERY|DAIRY|FROZEN|PRODUCE|BAKERY|DELI|HOME|HOUSEHOLD|PERSONAL\s+CARE|CLEANING)(?:\s+\$?0[.,]00)?\s*$/i);
 if(direct)return /^(?:HOME|HOUSEHOLD|PERSONAL\s+CARE|CLEANING)$/i.test(direct[1])?'household':'kitchen';
 if(splitPrice(line))return '';
 // French supermarket receipts use unpriced department lines. Match the
 // whole heading (allowing two OCR edits on longer labels), never a product
 // substring, so a wrapped product cannot silently change departments.
 const compact=line.normalize('NFD').replace(/\p{M}/gu,'').toUpperCase().replace(/[^A-Z]/g,'');
 const orderTable={LAITIEROEUFSVEGETAL:'kitchen',CHARCUTERIETRAITEUR:'exclude',CHARCUTERIELS:'exclude',TRAITEURLS:'unknown',SURGELES:'unknown',EPICERIESALEE:'kitchen',EPICERIESUCREE:'kitchen',BOISSONS:'kitchen',HYGIENEBEAUTE:'household',PARFUMERIECOSMETIQUE:'household',ECOVILLAGE:'unknown',ECONOMAT:'household',BISCUITSSUCRES:'kitchen',CEREALESETPOUDRESCHOCOLAT:'kitchen',PANIFICATION:'kitchen',PAMIFICATION:'kitchen',OEUFS:'exclude',CHIENCHAT:'household',LITIERE:'household',DESSERTSTOUTPRETS:'kitchen',VIENNOISERIEINDUSTRIELLE:'kitchen',PAINDEMIELS:'kitchen'};
 if(orderTable[compact])return orderTable[compact];
 if(/^E[NM]TRETIEN$/.test(compact))return 'household';
 if(/^CHARCUTERIETRAITEURLS$/.test(compact))return 'exclude';
 if(/^CREMERIEFROMAGELS$/.test(compact))return 'cheese-review';
 if(/^LIQUIDE$/.test(compact))return 'kitchen';
 if(/^PERMANENTS$/.test(compact))return 'unknown';
 const french=[['AIDESALACUISINE','kitchen'],['CONDIMENTSSAUCESFROIDES','kitchen'],['CONFITURESMIELPATARTINER','kitchen'],['CONSERVESDELEGUMES','kitchen'],['CONSERVESDEPOISSON','exclude'],['EPICES','kitchen'],['EPICERIESALEE','kitchen'],['EPICERIESUCREE','kitchen'],['FROMAGELS','kitchen'],['FROMAGECOUPEEMBALLE','kitchen'],['FRUITS','kitchen'],['LEGUMES','kitchen'],['HUILES','kitchen'],['PATES','kitchen'],['RIZ','kitchen'],['SAUCESCHAUDES','kitchen'],['TRAITEURLSUICI','kitchen'],['ULTRAFRAIS','kitchen'],['FRUITSETLEGUMES','kitchen'],['LIQUIDES','kitchen'],['FROMAGEALACOUPE','kitchen'],['POISSONNERIE','exclude'],['CHARCTRAITSAUCSECSL','exclude'],['VOLLSINDUST','exclude'],['BOUCHVOLATELIER','exclude'],['CREMERIELS','kitchen'],['CHARCTTRAITTRADT','kitchen'],['EPICERIE','kitchen'],['CHAMPAGNESMOUSSEUX','exclude'],['VINSAOC','exclude'],['MOBILIER','household'],['PARFUMERIE','household'],['PRODUITSVAISSELLE','household']];
 const edits=(a,b)=>{let prior=Array.from({length:b.length+1},(_,i)=>i);for(let i=1;i<=a.length;i++){const next=[i];for(let j=1;j<=b.length;j++)next[j]=Math.min(next[j-1]+1,prior[j]+1,prior[j-1]+Number(a[i-1]!==b[j-1]));prior=next;}return prior[b.length];};
 for(const [heading,section] of french)if(compact===heading||heading.length>=6&&Math.abs(compact.length-heading.length)<=2&&edits(compact,heading)<=(heading.length>=8?2:1))return section;
 // Thin thermal print can damage several letters in a long department
 // heading. Require two recognizable category words before discarding it.
 if(/^CONDI/.test(compact)&&compact.includes('SAUCES'))return 'kitchen';
 if(/^CONFI/.test(compact)&&compact.includes('MIEL')&&compact.length>17)return 'kitchen';
 if(/^FROMA/.test(compact)&&compact.includes('COUPE')&&/(?:EMBALL|EMDAL)/.test(compact))return 'kitchen';
 if(compact.length===3&&edits(compact,'RIZ')===1)return 'kitchen';
 const numbered=line.match(/^\d{1,2}\s*[-–]\s*([A-Z0-9]{4,12})(?:\s+[A-Z]{3,14})?\s*:?\s*$/i);
 if(!numbered)return '';
 const label=numbered[1].toUpperCase();
 function oneEdit(a,b){
  if(Math.abs(a.length-b.length)>1)return false;
  let i=0,j=0,errors=0;
  while(i<a.length&&j<b.length){if(a[i]===b[j]){i++;j++;continue;}if(++errors>1)return false;if(a.length>=b.length)i++;if(b.length>=a.length)j++;}
  return errors+Number(i<a.length||j<b.length)<=1;
 }
 const family=['GROCERY','DAIRY','FROZEN','PRODUCE','BAKERY','HOME','HOUSEHOLD','CLEANING','MEATS','LIQUOR'].find(word=>label===word||word.length>=6&&oneEdit(label,word));
 return family?['MEATS','LIQUOR'].includes(family)?'exclude':['HOME','HOUSEHOLD','CLEANING'].includes(family)?'household':'kitchen':'';
}
function repairOrderColumns(lines,rawEvidence){
 if(!lines.some(line=>/\bprix unitaire TTC\b.*\btotal TTC\b/i.test(line)))return;
 // Adjacent quantity and total columns can appear in either order before
 // the product. Drop the repeated price on a department, never a purchase.
 for(let i=0;i<lines.length;i++){
  const priced=splitPrice(lines[i]);
  if(!priced)continue;
  if(/\(\d+ produits?\)$/i.test(priced.body)&&printedDepartment(priced.body)){
   lines[i]=priced.body;
   continue;
  }
  if(i<2||!validName(quantity(priced.body).name,true))continue;
  const after=/^[1-9]\d{0,2}$/.test(lines[i-1])&&/^\d+[.,]\d{2}$/.test(lines[i+1]||'');
  const start=after?i-1:i-2;
  const cells=after?[lines[i-1],lines[i+1]]:lines.slice(i-2,i);
  const count=cells.find(v=>/^[1-9]\d{0,2}$/.test(v)),total=cells.find(v=>/^\d+[.,]\d{2}$/.test(v));
  if(!count||!total||Number(count)<2||Number(count)*Math.round(num(priced.amount)*100)!==Math.round(num(total)*100))continue;
  const original=rawEvidence.slice(start,start+3).join('\n');
  lines[start]=priced.body+' '+total;rawEvidence[start]=original;
  lines[start+1]=count+' @ '+priced.amount;lines[start+2]='';
 }
}
function repairFrenchSeparatedAmounts(lines,rawEvidence){
 // Thermal OCR sometimes separates cents from euros. Never infer the decimal
 // from its shape alone: a nearby printed count/rate or weighed rate must
 // independently reconcile the proposed amount to within one cent.
 for(let i=0;i<lines.length;i++){
  const line=lines[i];
  const spaced=line.match(/^(.+?)\s+(\d{1,3})\s+(\d{2})\s*(?:[€c6(]\s*(1[13])?|(1[13]))$/i);
  const joined=!spaced&&line.match(/^(.+?)\s+(\d{1,2})(\d{2})\s*[c€]\s+(1[13])$/i);
  const match=spaced||joined;
  if(!match)continue;
  const candidate=Number(match[2]+'.'+match[3]);
  if(!Number.isFinite(candidate)||candidate<=0)continue;
  let proved=false;
  for(let j=i+1;j<=Math.min(i+3,lines.length-1);j++){
   const next=lines[j],counted=next.match(/^(\d{1,3})\s*[x×@]\s*(\d+[.,]\d{2})\s*(?:EUR|€)(?:\s|$)/i),
    weighed=next.match(/^(\d+[.,]\d{1,3})\s*(?:kg|g|lb)\s*[x×@]\s*(\d+[.,]\d{2})\s*(?:€|EUR)?\s*\/\s*(?:kg|g|lb)/i);
   if(counted&&Math.abs(num(counted[1])*num(counted[2])-candidate)<.015||weighed&&Math.abs(num(weighed[1])*num(weighed[2])-candidate)<.015){proved=true;break;}
   if(splitPrice(next))break;
  }
  if(!proved){
   // A department subtotal with a lost decimal must never become a
   // product priced at the detached cents alone.
   if(printedDepartment(match[1]))lines[i]=match[1];
   continue;
  }
  const taxCode=match[4]||match[5]||'';
  const corrected=(candidate.toFixed(2)+' € '+taxCode).trim();
  const heading=match[1].trim(),next=lines[i+1]||'';
  const samePrefix=next.toUpperCase().startsWith(heading.toUpperCase()+' ');
  if((printedDepartment(heading)||samePrefix)&&next&&!splitPrice(next)&&!printedDepartment(next)&&validName(quantity(next).name)){
   lines[i]=heading;
   lines[i+1]=next+' '+corrected;
   rawEvidence[i+1]=next+'\n'+line;
  }else lines[i]=heading+' '+corrected;
 }
}
// If two adjacent weighed labels have identical rates and totals, OCR can
// put the second line amount at the end of the first scale reading. Restore
// it only when both readings reconcile and both descriptions were observed.
function repairWeighedColumns(lines,rawEvidence){
 const key=s=>s.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().trim();
 const manual=/^p[ae]s\S{1,3}\s+[mn]anuelle$/i;
 for(let i=2;i+4<lines.length;i++){
  const rate=lines[i].match(/^(\d+[.,]\d{1,3})\s*k[g9]\s*[x×]\s*(\d+[.,]\d{2})\s*[(€]\/kg\s+\S{0,3}?(\d+[.,]\d{2})\s*€$/i);
  if(!rate||!manual.test(lines[i-1]))continue;
  const previous=splitPrice(lines[i-2]),j=i+(/^1[13]$/.test(lines[i+1])?2:1);
  if(!previous||!lines[j+2]||key(previous.body)!==key(lines[j])||!manual.test(lines[j+1]))continue;
  const next=lines[j+2].match(/^(\d+[.,]\d{1,3})\s*kg\s*[x×]\s*(\d+[.,]\d{2})\s*(?:€|EUR)\/kg$/i);
  if(!next||num(next[1])!==num(rate[1])||num(next[2])!==num(rate[2]))continue;
  // A scale may round the printed grams separately from its line total.
  const tolerance=.005+num(rate[2])*.0005;
  if(num(previous.amount)!==num(rate[3])||Math.abs(num(rate[1])*num(rate[2])-num(rate[3]))>Math.min(.015,tolerance))continue;
  lines[i]=rate[1]+' kg X '+rate[2]+' €/kg';
  lines[j]+=' '+rate[3]+' €';
  rawEvidence[j]+='\n'+rawEvidence[i];
 }
}
// Three consecutive weighed purchases can share a label. Accept a detached
// amount only when the priced lines on both sides establish the same rate.
function detachedWeighedRate(lines,index,printedAmount){
 const previous=splitPrice(lines[index-1]||''),next=splitPrice(lines[index+2]);
 const rate=lines[index+1].match(ratePattern);
 if(!previous||!next||!rate?.[2]||!/^(kg|g|lbs?|oz)$/i.test(rate[2]))return null;
 const before=previous.body.match(ratePattern),after=next.body.match(ratePattern);
 const unit=rate[2].toLowerCase();
 if(before?.[2]?.toLowerCase()!==unit||after?.[2]?.toLowerCase()!==unit)return null;
 const unitCents=Math.round(num(before[3])*100);
 if(unitCents<=0||unitCents!==Math.round(num(after[3])*100))return null;
 const agrees=(weight,total)=>Math.round(num(weight)*unitCents)===Math.round(Number(total)*100);
 if(!agrees(before[1],previous.amount)||!agrees(after[1],next.amount)||!agrees(rate[1],printedAmount))return null;
 if(Math.round(num(rate[3])*100)===unitCents)return {rate};
 const corrected=reconciledWeighedRate(rate[3],num(rate[1]),printedAmount);
 if(!corrected||Math.round(Number(corrected)*100)!==unitCents)return null;
 const correction={read:rate[3],reconciled:corrected};
 rate[3]=corrected;
 return {rate,correction};
}
function repairInterleavedWeighedRows(lines,rawEvidence){
 // A narrow receipt can put a completed count/rate beside the next product
 // label. Split it only when the preceding amount proves that count/rate and
 // the next printed line is a priced weight for the new product.
 for(let i=1;i<lines.length-1;i++){
  const mixed=lines[i].match(/^(\d{1,3})\s*[@x×]\s*\$?(\d+[.,]\d{2})\s+(.+\p{L}(?:\s+H?MRJ)?)$/iu);
  const previous=splitPrice(lines[i-1]),next=splitPrice(lines[i+1]);
  if(!mixed||!previous||!next||!next.body.match(ratePattern)||!validName(quantity(mixed[3]).name)||
     Math.abs(Number(previous.amount)-Number(mixed[1])*num(mixed[2]))>.005)continue;
  const evidence=rawEvidence[i];
  lines.splice(i,1,`${mixed[1]} @ $${mixed[2]}`,mixed[3]);
  rawEvidence.splice(i,1,evidence,evidence);
  i++;
 }
 // Some warped print places the far-right price one row above its weighed
 // rate. Move both observed amounts only when the next rate reconciles its
 // adjacent price and a unique one-digit OCR repair proves the first rate.
 // Do not invent an amount; retain every original line in raw evidence.
 for(let i=0;i<lines.length-2;i++){
  const orphan=splitPrice(lines[i]),middle=splitPrice(lines[i+1]),following=lines[i+2].match(ratePattern);
  if(!orphan||orphan.body||!middle||!following||splitPrice(lines[i+2]))continue;
  const first=middle.body.match(ratePattern);
  if(!first||!first[2]||!following[2]||first[2].toLowerCase()!==following[2].toLowerCase())continue;
  const secondTotal=num(following[1])*num(following[3]);
  const corrected=reconciledWeighedRate(first[3],num(first[1]),orphan.amount);
  if(!corrected||Math.abs(secondTotal-Number(middle.amount))>.005||
     Math.abs(num(first[1])*Number(corrected)-Number(orphan.amount))>.005)continue;
  const [a,b,c]=rawEvidence.slice(i,i+3);
  lines.splice(i,3,`${middle.body} ${orphan.amount}`,`${lines[i+2]} ${middle.amount}`);
  rawEvidence.splice(i,3,a+'\n'+b,b+'\n'+c);
  i++;
 }
}
function repairInterleavedCountRows(lines,rawEvidence){
 // On a tilted till, a department and its product can share one OCR box;
 // its count/rate can then be merged with the *next* product. Require an
 // intervening item code with the same count and two distinct printed prices.
 // The rate proves the first amount; the other amount remains with the next
 // label. Every glyph from the original scan remains in raw evidence.
 for(let i=0;i<lines.length-3;i++){
  const heading=lines[i].match(/^\d{1,2}[-–]\S+\s+(\S+)\s+(.+)$/i);
  const code=lines[i+1].match(/^\((\d{1,3})\)\d{7,14}$/);
  const orphan=splitPrice(lines[i+2]),mixed=splitPrice(lines[i+3]);
  const interleaved=mixed?.body.match(/^(\d{1,3})\s*[@x×]\s*\$?(\d+[.,]\d{2})\s+(.+)$/i);
  if(!heading||!code||!orphan||orphan.body||!interleaved||
     Number(code[1])!==Number(interleaved[1])||
     Math.abs(Number(mixed.amount)-Number(interleaved[1])*num(interleaved[2]))>.005||
     mixed.amount===orphan.amount)continue;
  const firstLabel=heading[2],secondLabel=interleaved[3];
  if(firstLabel.trim().split(/\s+/).length<2||!validName(quantity(firstLabel).name)||
     !validName(quantity(secondLabel).name))continue;
  const original=rawEvidence.slice(i,i+4);
  lines.splice(i,4,`${firstLabel} ${mixed.amount}`,`${interleaved[1]} @ $${interleaved[2]}`,`${secondLabel} ${orphan.amount}`);
  rawEvidence.splice(i,4,original[0]+'\n'+original[1],original[3],original[2]+'\n'+original[3]);
  i+=2;
 }
}
function repairPriceFirstTableRows(lines,rawEvidence){
 // A slanted table can put each far-right line amount immediately before
 // its description and count × unit-price columns in reading order. Use the
 // printed table headings and repeated exact arithmetic as evidence. Never
 // borrow an amount already proven by the preceding row.
 if(!lines.some(line=>/\bArtikal\b.*\bKol\b.*\bCijena\b.*\bIznos\b/i.test(line)))return;
 const rate=/^(.+\p{L}.*?)\s+(\d{1,3})\s*[x×]\s*(\d+[.,]\d{2})$/iu;
 const pairs=[];
 for(let i=0;i<lines.length-1;i++){
  if(!/^\d+[.,]\d{2}$/.test(lines[i]))continue;
  const next=lines[i+1].match(rate),previous=lines[i-1]?.match(rate);
  if(!next||!validName(quantity(next[1]).name)||previous&&
     Math.abs(num(previous[2])*num(previous[3])-num(lines[i]))<.005)continue;
  if(Math.abs(num(next[2])*num(next[3])-num(lines[i]))>.005)continue;
  pairs.push({i,label:next[1],count:next[2],unitPrice:next[3]});
 }
 if(pairs.length<3)return;
 for(const {i,label,count,unitPrice} of pairs){
  const originalAmount=lines[i],originalRow=lines[i+1];
  lines[i]=label+' '+originalAmount;
  lines[i+1]=count+' @ '+unitPrice;
  rawEvidence[i]=originalAmount+'\n'+originalRow;
  rawEvidence[i+1]=originalRow;
 }
}
function discountPrice(line){const m=line.match(/(?:-\s*[$₹£€]?\s*(\d+[.,]\d{2})|(\d+[.,]\d{2})\s*-)(?:\s*[A-Z*]{1,3})?\s*$/i);return m?amount(m[1]||m[2]):null;}
function separateDeposit(line){const priced=splitPrice(line);return priced&&/^\+?\s*(?:(?:bottle\s+)?deposit(?:\s+\d{1,3})?|(?:mw[-\s]*)?pfand(?:\s+\d+[.,]\d{2}\s*(?:EUR|€))?|crv\s+sgl\s+(?:under\s+\d{2,4}z|\d{2,4}z\s+and\s+up))\s*$/i.test(priced.body)?priced.amount:null;}
function stripDamagedItemCode(name){
 if(/^\d{4}[\/.\-]\d{1,2}[\/.\-]\d{1,2}\b/.test(name))return name;
 const match=name.match(/^(?:\(\d{1,3}\)\s*)?([*#]?[\d():.\/!|#-]+[A-Z]?)\s+(?=[A-Z])/i);
 if(!match||(match[1].match(/\d/g)||[]).length<4||!/[(*#:/!|]/.test(match[1])&&!/\d[A-Z]$/i.test(match[1]))return name;
 return name.slice(match[0].length);
}
function repairMeasurementZeros(name){
 // OCR sometimes prints O for zero inside an otherwise numeric pack size.
 // Only repair digits immediately followed by a known unit, never item words.
 return name.replace(/\b([\dOo]{2,5})(?=(?:GMS?|KG|ML|LB|L)\b)/gi,value=>/\d/.test(value)?value.replace(/[Oo]/g,'0'):value);
}
function quantity(body){
 let name=repairMeasurementZeros(body).replace(/^\(SALE\)\s*/i,'').replace(/^(?:H?MRJ|RQ|HQ)\s+(?=(?:\(?\d{5,14}\)?\s+)?[A-Z])/i,'').replace(/^\(\d{1,3}\)\s*(?=\d{3,14}\b)/,'').replace(/^[A-Z]\s+(?=\d{3,14}\s)/,'').replace(/\s+(?:H?MRJ|RQ|HQ|W)\s*$/i,'').replace(/\s+(?:\([TDOI1\u3400-\u9fff]\)?|[TDOI1]\))\s*$/i,''),count=1,known=false;
 // Walmart-style tills put a 12-digit barcode after the printed label.
 // Preserve it as identity evidence, never as part of the display name.
 const trailingCode=name.match(/\s+(\d{11,14})$/)?.[1];
 if(trailingCode)name=name.slice(0,-trailingCode.length).trim();
 const inline=name.match(new RegExp(ratePattern.source.replace('^\\s*','(?:^|\\s)'),'i'));if(inline)name=name.slice(0,inline.index).trim();
 const counted=name.match(/^(\d{1,3})\s+(\d{3}-\d{4}-\d|\d{4,14})\s+/),lead=name.match(/^\s*(\d{1,3})\s*[x×](?![A-Z])\s*/i);
 if(counted){count=Number(counted[1]);name=name.slice(counted[1].length).trim();known=true;}
 if(lead){count=Number(lead[1]);name=name.slice(lead[0].length);known=true;}
 const itemNumber=name.match(/^(\d{4,14}\/\d{1,4}|\d{3}-\d{4}-\d|\d{3,14})\s+/)?.[1]||trailingCode,multi=name.match(new RegExp(String.raw`(?<!\d)(\d{1,3})\s*[x×]\s*(\d+(?:[.,]\d{1,3})?)\s*(${unitPattern})\b`,'i'));
 // An OCR reading such as 0G can be a damaged organic marker. It is never
 // a valid purchase size and must not hide a later positive measurement.
 const measurements=multi?[]:[...name.matchAll(new RegExp(measurement.source,'gi'))].filter(match=>
  num(match[1])>0&&!(match.index===0&&itemNumber&&match[1]===itemNumber));
 // A damaged store code can look like a size at the very start of a label.
 // When a second explicit size follows the product words, use that printed
 // package size and require review of the conflicting leading reading.
 const leadingConflict=measurements.length===2&&measurements[0].index===0&&measurements[1].index>measurements[0][0].length&&
  (measurements[0][1]!==measurements[1][1]||measurements[0][2].toLowerCase()!==measurements[1][2].toLowerCase());
 const candidateWeight=multi?null:leadingConflict?measurements[1]:measurements[0]||name.match(gluedMeasurement);
 // POS item codes can precede a store prefix such as "PC". The code is an
 // identifier, not a count of pieces, even though "pc" is also a unit.
 const weight=candidateWeight&&(num(candidateWeight[1])<=0||candidateWeight.index===0&&itemNumber&&candidateWeight[1]===itemNumber)?null:candidateWeight;
 if(multi){count*=Number(multi[1]);known=true;}
 const packageUnit=u=>/^(?:pk|packs?|packets?)$/i.test(u||'');
 let value={qty:count,unit:'pcs'};if(weight){value=packageUnit(weight[2])?{qty:count,unit:'packet'}:measured(num(weight[1])*count,weight[2]);name=name.replace(weight[0],' ').trim();known=true;}
 if(multi){value=packageUnit(multi[3])?{qty:count,unit:'packet'}:measured(num(multi[2])*count,multi[3]);name=name.replace(multi[0],' ').trim();}
 // An explicit terminal piece count is stock evidence when it names a piece
 // unit, or when the printed product type is a hanger or dishwasher tablet.
 // Avoid treating arbitrary model numbers ending in X30 as a stock count.
 const piecePack=!weight&&!multi?name.match(/(?:^|[\s.])X(\d{1,3})(?:\s*(CAPS?(?:ULES?)?|TABS?(?:LETS?|LETTES?)?|PCS?))?\s*$/i):null;
 const pieceKind=/\b(?:CINTRES?|HANGERS?|DISHWASHER|TAB(?:LETS?|LETTES?)?)\b|\bTAB\.?L[-\s]?VAISS/i.test(name);
 const pieces=piecePack&&(piecePack[2]||pieceKind)&&Number(piecePack[1])>=2&&Number(piecePack[1])<=200?Number(piecePack[1]):0;
 if(pieces){value={qty:count*pieces,unit:'pcs'};name=name.slice(0,piecePack.index).trim();known=true;}
 // A numbered receipt position is layout evidence, not part of the pantry
 // name. Preserve it in raw while keeping decimal sizes such as 1.5L intact.
 name=stripDamagedItemCode(name).replace(/^\d{1,3}\.\s*(?:>\s*)?(?=\p{L})/u,'').replace(/^\s*(?:\d{4,14}\/\d{1,4}|\d{3}-\d{4}-\d|\d{3,14})\s+/,'').replace(/[*#_]/g,' ').replace(/\.{2,}/g,' ').replace(/\s+/g,' ').trim().replace(/\s+(?:H?MRJ|RQ|HQ|W)\s*$/i,'');
 const row={name,...value,quantityKnown:known,packCount:multi?1:count,...(multi?{packSize:num(multi[2])*Number(multi[1]),packUnit:packageUnit(multi[3])?'pcs':multi[3].toLowerCase(),quantityDetail:multi[1]+' × '+multi[2]+' '+multi[3]}:weight?{packSize:num(weight[1]),packUnit:packageUnit(weight[2])?'pcs':weight[2].toLowerCase(),...(packageUnit(weight[2])?{quantityDetail:count+' '+(count===1?'pack':'packs')+' × '+weight[1]+' pieces'}:{})}:pieces?{packSize:pieces,packUnit:'pcs',quantityDetail:count+' '+(count===1?'pack':'packs')+' × '+pieces+' pieces'}:{}),...(itemNumber?{itemNumber}:{})};if(leadingConflict)row.measurementConflict=true;return inline?applyRate(row,inline):row;
}
function validName(name,explicitPrice=false){const letters=name.replace(/(?<=\p{L})0(?=\p{L})/gu,'O');return name.length>=2&&name.length<=80&&/\p{L}{2}/u.test(letters)&&!/^(.)\1{5,}/u.test(name)&&!noise.test(name)&&!/(?:instant\s+savings|coupon|discount)\b/i.test(name)&&!/(?:[$₹£€]|\bRs\.?\s*\d)/i.test(name)&&(explicitPrice||!/\d+[.,]\d{2}(?:\s|$)/.test(name));}
function applyRate(row,rate){
 const count=num(rate[1]),u=rate[2]?.toLowerCase();
 if(u){Object.assign(row,measured(count,u));row.packCount=['ea','pcs','pc','each','kom'].includes(u)?count:1;row.quantityDetail=rate[1]+' '+u;}
 else {row.packCount=count;if(row.packSize){if(row.unit==='packet'&&row.packUnit==='pcs'){row.qty=count;row.quantityDetail=count+' packs × '+row.packSize+' pieces';}else{Object.assign(row,measured(row.packSize*count,row.packUnit));row.quantityDetail=count+' packs × '+row.packSize+' '+row.packUnit;}}else{row.qty=count;row.unit='pcs';row.quantityDetail=count+' items';}}
 row.quantityKnown=true;row.unitPrice=amount(rate[3]);row.rateQuantity=count;return row;
}
// Structured readers supply the price separately: a decimal in the printed
// label is then evidence, not another price column to guess at.
export function parseReceiptFields({label,amount:price,quantityLine=''}){
 if(typeof label!=='string'||label.length>160||/[\u0000-\u001f<>]/.test(label)||typeof price!=='string'||!/^\d{1,7}\.\d{2}$/.test(price)||typeof quantityLine!=='string'||quantityLine.length>160||/[\u0000-\u001f<>]/.test(quantityLine))throw Error('Invalid receipt fields');
 quantityLine=repairReconciledRateGlyph(quantityLine,price);
 const row={...quantity(label.trim()),amount:price,raw:label.trim()+' $'+price+(quantityLine?'\n'+quantityLine:'')};
 if(!validName(row.name,true))throw Error('Invalid receipt product label');
 if(quantityLine){const rate=quantityLine.match(ratePattern);if(rate)applyRate(row,rate);else row.warning='The printed quantity line was not understood. Check the photo before selecting this product.';}
 if(row.unitPrice!==undefined&&Math.abs(Number(row.amount)-row.rateQuantity*Number(row.unitPrice))>.03)row.warning='The quantity × unit price does not match this product amount. Check the photo before selecting it.';
 if(row.measurementConflict){row.quantityKnown=false;row.warning='Two different package sizes were read in this product. Check the photo before selecting it.';}
 return row;
}

// This till prints count, description, unit price, line total and VAT.
// Require the column headings before treating adjacent amounts as a table.
function readDutchTill(source){
 const lines=source.split(/\r?\n/).map(line=>line.trim());
 const header=lines.findIndex(isDutchReceiptHeading);
 if(header<0)return null;
 const rows=[],footer={};
 let discounts=0,charges=0;
 const product=/^(?:(\d{1,3})\s+)?(.+?)\s+([\dO]{1,7}[.,]{1,2}\d{2})\s+(\d{1,7}[.,]{1,2}\d{2})(?:\s+[1-3])?$/i;
 const deposit=/^(?:1\s+)?statiegeld(?:\s+[\dO][.,]\d{2})?\s+([\dO][.,]\d{2})\s+([\dO][.,]\d{2})(?:\s+[1-3])?$/i;
 const money=value=>Number(value.replace(/^O/i,'0').replace(/[.,]+/,'.'));
 for(const line of lines.slice(header+1)){
  const total=line.match(/^(\d{1,4})\s+totaal\s+(\d+[.,]\d{2})$/i);
  if(total){
   footer.productCount=Number(total[1]);
   footer.total=amount(total[2]);
   break;
  }
  if(/^(?:pinbetaling|kaartbetaling|betaald|(?:\d+|[sS])\s+zegels\s+vivo|jouw\s+voordeel)\b/i.test(line))continue;
  const discount=line.match(/^korting\b.+?\s+[-−]\s*(\d+[.,]\d{2})(?:\s+[1-3])?$/i);
  if(discount){discounts+=money(discount[1]);continue;}
  if(/^(?:\d+\s+)?statiegeld\b/i.test(line)){
   const charge=line.match(deposit);
   if(charge&&money(charge[1])===money(charge[2]))charges+=money(charge[2]);
   continue;
  }
  const match=line.match(product);
  if(!match)continue;
  const [,printedCount,label,rate,gross]=match;
  const unitPrice=money(rate),lineTotal=money(gross);
  if(!Number.isFinite(unitPrice)||!Number.isFinite(lineTotal))continue;
  const row={...quantity(label),amount:lineTotal.toFixed(2),raw:line};
  if(!validName(row.name,true)||/^korting\b/i.test(row.name))continue;
  const cents=Math.round(unitPrice*100),ratio=Math.round(lineTotal*100)/cents;
  // A detached count can still be read from the labelled columns. Never
  // override a printed count or infer one from a fractional ratio.
  const inferred=!printedCount&&Number.isInteger(ratio)&&ratio>1&&ratio<=100;
  const count=printedCount?Number(printedCount):inferred?ratio:unitPrice===lineTotal?1:null;
  if(!count||Math.round(count*unitPrice*100)!==Math.round(lineTotal*100)){
   row.packCount=count||1;
   if(count>1)applyRate(row,[null,String(count),undefined,unitPrice.toFixed(2)]);
   row.quantityKnown=false;
   row.warning='The quantity and unit price could not be confirmed. Check the photo before selecting this product.';
  }else{
   applyRate(row,[null,String(count),undefined,unitPrice.toFixed(2)]);
   if(inferred)row.warning='Quantity calculated from the unit price and total. Check the count before selecting this product.';
   if(gross.match(/[.,]{2}/)||rate.match(/O|[.,]{2}/i)){
    row.warning='A price contains an unclear printed character. Check the photo before selecting this product.';
   }
  }
  if(rows.length<500)rows.push(row);
 }
 return rows.length>=2?{rows,footer,discounts,charges}:null;
}

export function parseReceipt(text,priceReadings){
 const source=String(text||'').slice(0,200000);
 const dutchTill=readDutchTill(source);
 if(dutchTill)return checkStockQuantities(dutchTill.rows);
 // The explicit IVA/PREZZO headers identify a separate VAT column. Its
 // one- or two-character code is not part of the product's printed name.
 const italianTaxColumn=/DESCRIZI(?:ONE|OME)/i.test(source)&&/IVA\s+PREZZ[O0]/i.test(source);
 const frenchVatCodedRows=source.split(/\r?\n/).filter(line=>/^[67]\s+(?![x×@]\b)(?=.*\p{L})(?=.*\d+[.,]\d{2}\s*€\s*$)/iu.test(line)).length;
 // A vision reader may omit the table heading while keeping the footer and
 // one-digit VAT codes before every purchase. Require repeated coded rows
 // and that shop's distinctive footer before treating the digits as columns.
 const frenchVatColumn=/\bTVA\s+DESCRIPTION\s+QTE\b/i.test(source)&&/\bMO[NM]TANT\s+T[IT]C\b/i.test(source)||frenchVatCodedRows>=3&&/\bTOTAL\s+ALIMENTAIRE\b/i.test(source)&&/\b\d+\s+ARTICLE\(S\)/i.test(source);
 const frenchTable=/^Article\b.*\bEUR\b/im.test(source)&&/(?:Ticket\s+de\s+vente|P[:.]?U)/i.test(source);
 const clippedTable=!frenchTable&&(source.match(/\d+[.,]\d{2}\s+[A4]\s*T\s*$/gim)||[]).length>=3&&/\b(?:TVA|EUR\/kg)\b/i.test(source);
 // French tills often append a VAT code after the euro sign. An OCR reader
 // can turn that sign into (, c, t, 4, or 6. Repair only decimal-adjacent
 // glyphs on a receipt with independent French/euro footer evidence.
 const frenchEuro=/(?:Article\(s\)|TOTAL\s*\[\d{1,4}\]\s*Articles?\b|T[OA]TAL\s+\d{1,4}\s+ARTICLES\b|TOTAL\s+[AÀ]\s+PAYER|REDUCTIONS INMEDIATES|RESTE A PAYER|SOUS-TOTAL)/i.test(source)&&source.includes('€');
 const articleCount=/\barticles?\b/i.test(source),frenchDue=/\bMONTANT DU\b/i.test(source);
 const rawEvidence=source.split(/\r?\n/).map(x=>x.replace(/\u00a0/g,' ').trim()).filter(Boolean);
 const lines=rawEvidence.map(trimmed=>{
  let repaired=frenchEuro?trimmed.replace(/(\d+[.,]\d{2})\s*[ct(46](?=\s+(?:\d+[.,]\d{2}|1[13]\b))/gi,'$1 €').replace(/(\d+[.,]\d{2})\s*\($/,'$1 €'):trimmed;
  if(italianTaxColumn)repaired=repaired.replace(/\s+(?:C|4|10|22|行3)\s+(?=\d+[.,]\d{2}\s*$)/iu,' ');
  // A third OCR glyph after a two-decimal unit price can be a damaged euro
  // sign. Repair it only when count × the first two decimals exactly equals
  // the independently printed line amount.
  const rateGlyph=repaired.match(/^(\d{1,3})\s*([x×])\s*(\d+[.,]\d{2})([046ct(€])\s+(\d+[.,]\d{2})(\s+\S{1,3})?$/i);
  if(rateGlyph&&Math.round(Number(rateGlyph[1])*num(rateGlyph[3])*100)===Math.round(num(rateGlyph[5])*100))repaired=`${rateGlyph[1]} ${rateGlyph[2]} ${rateGlyph[3]}€ ${rateGlyph[5]}${rateGlyph[6]||''}`;
  if(frenchEuro&&/^\d{1,3}\s*[x×]\s*\d+[.,]\d{2}\s*[ct(46]$/i.test(repaired))repaired=repaired.replace(/[ct(46]$/i,'€');
  return repairReconciledRateGlyph(repaired);
 }),rows=[];
 repairOrderColumns(lines,rawEvidence);
 repairPriceFirstTableRows(lines,rawEvidence);
 if(frenchEuro){repairFrenchSeparatedAmounts(lines,rawEvidence);repairWeighedColumns(lines,rawEvidence);}
 repairInterleavedWeighedRows(lines,rawEvidence);
 repairInterleavedCountRows(lines,rawEvidence);
 const markedPrices=lines.filter(value=>/\sH?MRJ\s+\d+[.,]\d{2}$/i.test(value)).length;
 const damagedPrices=[];
 let pending=null,pendingDraft=null,last=null,deferredRate=null,beforeDiscount=null,orphanPrice=null,department='',frenchTableActive=false;const consumed=new Set();
 // Some tills put a count/rate immediately before the next product. Do not
 // overwrite the previous product when its printed amount cannot match it.
 function finishRate(next,allowPrevious=true){
  if(!deferredRate)return;
  const {rate,line,previous,afterDiscount}=deferredRate,total=num(rate[1])*Number(amount(rate[3]));
  const matches=next&&Math.abs(Number(next.amount)-total)<=.03;
  const previousMatches=allowPrevious&&afterDiscount&&previous&&Math.abs(Number(previous.amount)-total)<=.03;
  if(matches&&previousMatches){for(const row of [previous,next]){row.warning='A quantity line matches two nearby products. Stock was left unchanged; check the photo.';row.unmatchedQuantity=line;}}
  else if(matches){applyRate(next,rate);next.raw=line+'\n'+next.raw;}
  else if(previousMatches){applyRate(previous,rate);previous.raw+='\n'+line;}
  else if(previous){previous.warning=afterDiscount?'A quantity line after a discount could not be assigned safely. Stock was left unchanged; check the photo.':'A nearby quantity × unit price does not match the printed amount. Stock was left unchanged; check the photo.';previous.unmatchedQuantity=line;}
  deferredRate=null;
 }
 function add(row){finishRate(row);if(department)row.department=department;rows.push(row);}
 for(const [lineIndex,parsedLine] of lines.entries()){
  let line=parsedLine;
  const originalLine=rawEvidence[lineIndex];
  if(consumed.has(lineIndex))continue;
  if(frenchEuro){
   const labelled=splitPrice(line);
   if(labelled&&printedDepartment(labelled.body)&&line.includes('€')&&/^1[13]$/.test(lines[lineIndex+1]||''))line=labelled.body;
   // Ignore detached VAT codes and fix only rate symbols whose count ×
   // unit price exactly matches the printed product amount.
   if(/^(?:11|13)$/.test(line)&&!pending)continue;
   // A damaged multiplier can be inferred from two printed money
   // columns. Require a separate pending product and a one-digit count.
   const damaged=line.match(/^[IJl]\s*[x×]\s*(\d+[.,]\d{2})\s*€\s+(\d+[.,]\d{2})$/i);
   if(pending&&damaged){
    const count=Math.round(num(damaged[2])*100)/Math.round(num(damaged[1])*100);
    if(Number.isInteger(count)&&count>=1&&count<=9&&validName(quantity(pending).name)){
     const row={...quantity(pending),raw:pending+'\n'+originalLine,amount:amount(damaged[2]),warning:'Count calculated from the unit price and total. Check it before importing.'};
     applyRate(row,[null,String(count),null,damaged[1]]);
     add(row);last=row;pending=null;pendingDraft=null;beforeDiscount=null;continue;
    }
   }
   if(/^\d$/.test(line)&&pending&&/^[IJl]\s*[x×]\s*\d+[.,]\d{2}\s*€\s+\d+[.,]\d{2}$/i.test(lines[lineIndex+1]||''))continue;
   const rate=line.match(/^(\d{1,3})\s*[*x×]\s*(\d+[.,]\d{2})\s*[e€](?:\s+(\d+[.,]\d{2}))?$/i);
   if(rate&&Number(rate[1])*Math.round(num(rate[2])*100)===Math.round(num(rate[3]||last?.amount)*100)){
    if(!rate[3]&&last&&!pending){applyRate(last,[null,rate[1],null,rate[2]]);last.raw+='\n'+originalLine;continue;}
    if(rate[3])line=rate[1]+' @ '+rate[2]+' '+rate[3];
   }
  }
  // A clipped column heading can prevent recognition of a Dutch table.
  // A footer, loyalty offer or payment is still never a stock purchase.
  if(/^(?:\d{1,4}\s+)?totaal\b|^(?:pinbetaling|kaartbetaling|betaald)\b/i.test(line)){
   finishRate(undefined,false);break;
  }
  if(/^(?:\d+\s+zegels\b|jouw\s+voordeel\b)/i.test(line))continue;
  if(/^(?:[aà]\s+paye[rf]|t[ao]tal\s+\d+\s+articles?|no[ma]bre\s+de\s+lignes\s+d['’]articles?)\b/i.test(line)&&rows.length){finishRate(undefined,false);break;}
  if(rows.length&&/^[a-z]{1,3}\s+\d+[.,]\d{2}$/i.test(line)&&/^total\s+\[\d+\]\s+articles/i.test(lines[lineIndex+1]||'')&&
     Math.round(num(splitPrice(line).amount)*100)===rows.reduce((sum,r)=>sum+Math.round(num(r.amount)*100),0))break;
  if(!rows.length&&frenchDue&&/^\d{5}\s+[\p{L} -]+$/u.test(line))continue;
  if(frenchTable||clippedTable){
   if(clippedTable){
    const tagged=/\d+[.,]\d{2}\s+[A4]\s*T\s*$/i.test(line);
    if(tagged)frenchTableActive=true;
    if(!tagged&&!/EUR\s*\/\s*(?:kg|g|lb)\s*$/i.test(line))continue;
    line=line.replace(/^\d{1,3}[\u3400-\u9fff]€?\s+/u,'');
   }
   if(/^Article\b.*\bEUR\b/i.test(line)){frenchTableActive=true;pending=null;pendingDraft=null;last=null;continue;}
   if(!frenchTableActive)continue;
   if(/^Nombre\s+de\s+lignes\s*:\s*\d{1,4}\s*$/i.test(line)){finishRate(undefined,false);break;}
   // A second receipt beside the paper can create an unrelated price at the
   // extreme left of an otherwise intact row. Accept only a standalone amount
   // before a named product or the following weighed-quantity line.
   line=line.replace(/^\d{1,3}(?:[.,]\d{2})?\s*€\s+(?=\p{L}|\d+[.,]\d{1,3}\s*(?:kg|g|lb)\b)/iu,'');
   const weighed=line.match(/^\s*(\d+[.,]\d{1,3})\s*(kg|g|lb)\s*[x×]\s*(\d+[.,]\d{2})\s*EUR\s*\/\s*(?:kg|g|lb)\s*$/i);
   if(weighed&&last&&Math.abs(num(weighed[1])*num(weighed[3])-Number(last.amount))<.015){applyRate(last,[null,weighed[1],weighed[2],weighed[3]]);last.raw+='\n'+originalLine;continue;}
   const table=frenchTableProduct(line);
   if(table){
    const row={...quantity(table.label),amount:table.price,raw:originalLine};
    if(table.count>1){row.packCount=table.count;if(row.packSize){Object.assign(row,measured(row.packSize*table.count,row.packUnit));row.quantityDetail=table.count+' packs × '+row.packSize+' '+row.packUnit;}else{row.qty=table.count;row.unit='pcs';row.quantityDetail=table.count+' items';}row.quantityKnown=true;}
    if(table.glyph)row.warning='A damaged leading digit in the printed amount was read as 1. Check the photo before selecting this product.';
    add(row);last=row;pending=null;pendingDraft=null;beforeDiscount=null;continue;
   }
  }
  // Carrefour-style tills combine the sold-unit count, final amount and
  // payment heading on one line. Everything after it is payment/tax detail.
  if(rows.length&&printedReceiptCount(line)?.label==='Articles'&&splitPrice(line)){
   finishRate(undefined,false);break;
  }
  // The first character before a starred label is the VAT class on this
  // layout, not part of the product. Keep originalLine in raw evidence.
  if(frenchVatColumn)line=line.replace(/^[67]\s+(?=(?![x×@]\b)(?=.*\p{L})(?=.*\d+[.,]\d{2}\s*€\s*$))/iu,'').replace(/^[A-Z0-9]\s+(?=\*)/i,'').replace(/^\*(?=\d{3,14}\s+\p{L})/u,'');
  if(articleCount&&/\d[.,]\d{2}\/\s+[1-9]$/.test(line))line=line.replace(/\/(?=\s+[1-9]$)/,'');
  // On a labelled table the middle field is quantity × unit price. A
  // garbled rate in that field must not become part of a product's name.
  // Retain the original line, never infer stock from the damaged digits.
  if(frenchVatColumn&&/^\*.+\p{L}/u.test(line)){
   const broken=line.match(/\s+@\s*\d[\p{L}\d]{1,10}(?=\s+\d+[.,]\d{2}\s*€\s*$)/u);
   if(broken&&/\p{L}/u.test(broken[0]))line=line.replace(broken[0],'');
  }
  if(printedReceiptCount(line)&&!splitPrice(line)){finishRate(undefined,false);pending=null;pendingDraft=null;last=null;continue;}
  // A one-character VAT code can sit between a product label and its
  // priced count line. Keep the label only when the next line proves its
  // own amount by exact count × unit-price arithmetic.
  if(/^\d$/.test(line)&&pending){
   const next=splitPrice(lines[lineIndex+1]||''),nextRate=next?.body.match(ratePattern);
   if(nextRate&&Math.round(num(nextRate[1])*num(nextRate[3])*100)===Math.round(Number(next.amount)*100))continue;
  }
  if(orphanPrice&&lineIndex>orphanPrice.lineIndex+1)orphanPrice=null;
  // Some tills print product-like loyalty labels followed by points and an
  // OCR-damaged subtotal. End purchases only for a real points footer: a
  // heading, several points lines, and a nearby printed total. A single
  // points offer between purchases must not truncate the basket.
  if(rows.length&&/^bonus\s+points\b/i.test(line)){
   const tail=lines.slice(lineIndex,Math.min(lines.length,lineIndex+16));
   const surrounding=lines.slice(Math.max(0,lineIndex-3),Math.min(lines.length,lineIndex+16));
   if(surrounding.filter(entry=>/\b\d+\s*(?:pts|points)\b/i.test(entry)).length>=3&&tail.some(entry=>/^(?:sub[\s-]*total|grand\s*total|total)\b/i.test(entry.replace(/^[*\s]+/,''))))break;
  }
  // A tilted OCR box can merge a damaged "Offers" label with the product
  // beside it. Keep only the visible product suffix when a separate item
  // code and a following count × price line support a real purchase.
  const mergedOffer=line.match(/^\S*fers\s+(.+?)\s+H?MRJ\s+\d+\s*Pts\s*$/i);
  const nextCode=lines[lineIndex+1]||'',nextRate=lines[lineIndex+2]||'';
  const nextPrice=splitPrice(nextRate),supportedRate=nextPrice?.body.match(ratePattern);
  if(mergedOffer&&/^\(?\d{1,3}\)?\d{7,14}$/.test(nextCode)&&supportedRate&&Math.abs(num(supportedRate[1])*Number(amount(supportedRate[3]))-Number(nextPrice.amount))<=.03){
   const label=mergedOffer[1],draft=quantity(label);
   if(validName(draft.name)){finishRate(undefined,false);pending=label;pendingDraft={...draft,raw:line};last=null;beforeDiscount=null;continue;}
  }
  if(pendingDraft&&/^\(?\d{1,3}\)?\d{7,14}$/.test(line)&&splitPrice(lines[lineIndex+1]||'')?.body.match(ratePattern)){pendingDraft.raw+='\n'+line;continue;}
  // OCR can put the next product on the same physical line as its department.
  const inlineDepartment=line.match(/^(\d{1,2}\s*[-–]\s*[A-Z]{4,12})\s+(.+)$/i);
  if(inlineDepartment&&printedDepartment(inlineDepartment[1])&&splitPrice(inlineDepartment[2])){
   department=printedDepartment(inlineDepartment[1]);line=inlineDepartment[2];
  }
  const nextDepartment=printedDepartment(line);
  if(nextDepartment){finishRate(undefined,false);department=nextDepartment;pending=null;pendingDraft=null;last=null;beforeDiscount=null;continue;}
  // Some tills put a tax code between a SKU label and its currency column.
  // Never join a damaged amount to the next SKU. Preserve every printed
  // digit and require an independent, exact subtotal before proposing cents.
  if(markedPrices>=3){
   const marked=line.match(/^(\d[\d:/]{3,13}\s+.+?)\s+H?MRJ(?:\s+(\d{1,3}\s?\d{2}))?$/i);
   const next=lines[lineIndex+1]||'';
   const digits=marked&&(marked[2]||(/^\d{3}$/.test(next)?next:null));
   if(digits&&/^\(?\d{3,14}\s+.+\sH?MRJ\b/i.test(lines[lineIndex+(marked[2]?1:2)]||'')){
    const parsed=quantity(marked[1]),cents=Number(digits.replace(/\s/g,''));
    if(validName(parsed.name)&&cents>0){
     finishRate(undefined,false);
     const raw=marked[2]?originalLine:originalLine+'\n'+rawEvidence[lineIndex+1];
     if(!marked[2])consumed.add(lineIndex+1);
     damagedPrices.push({index:rows.length,row:{...parsed,raw,amount:(cents/100).toFixed(2),...(department?{department}:{}),warning:'The decimal point was unreadable. Check the amount against the photo before selecting this product.'}});
     pending=null;pendingDraft=null;last=null;beforeDiscount=null;continue;
    }
   }
  }
  // Some bottle tills print the product, SKU/size/deposit, then a count and
  // price including the refundable deposit. Require exact printed arithmetic
  // before joining these three lines; the deposit is already in the item total.
  const bottle=line.match(/^(\d{4,14})\s+0?(\d{3,5})\s*ML\s+DEP\s*\.?\s*(\d{1,2})\s*ea\.?$/i);
  const bottleTotal=(lines[lineIndex+1]||'').match(/^\((\d{1,3})\s*@\s*\$?(\d+[.,]\d{2})\)\s+\$?(\d+[.,]\d{2})$/);
  if(pending&&bottle&&bottleTotal){
   const count=Number(bottleTotal[1]),unitPrice=num(bottleTotal[2]),deposit=Number('0.'+bottle[3].padStart(2,'0')),printed=num(bottleTotal[3]);
   if(count>0&&Math.abs(count*(unitPrice+deposit)-printed)<.005){
    const row={...quantity(pending),amount:amount(bottleTotal[3]),raw:pending+'\n'+line+'\n'+lines[lineIndex+1],itemNumber:bottle[1],qty:count*Number(bottle[2]),unit:'ml',packSize:Number(bottle[2]),packUnit:'ml',packCount:count,quantityKnown:true,quantityDetail:count+' bottles × '+bottle[2]+' ml',unitPrice:amount(bottleTotal[2]),rateQuantity:count,includedDeposit:rounded(count*deposit)};
    if(validName(row.name)){add(row);last=row;pending=null;pendingDraft=null;beforeDiscount=null;consumed.add(lineIndex+1);continue;}
   }
  }
  // Bilingual tills often repeat the preceding product in a second script.
  // Only bind an adjacent unpriced translation when the previous raw line is
  // the just-finished purchase and the next line begins another Latin label.
  // A Chinese-only product followed by a separate price stays available.
  if(last&&/[\u3400-\u9fff]/u.test(line)&&!splitPrice(line)&&last.raw.split('\n').at(-1).trim()===lines[lineIndex-1]&&/[A-Za-z]{2}/.test(lines[lineIndex+1]||'')&&!(splitPrice(lines[lineIndex+1]||'')?.body==='')){last.raw+='\n'+line;continue;}
  // Standalone tax codes are columns, not labels; retain the pending item.
  if(/^(?:H?MRJ|RQ|HQ)$/i.test(line))continue;
  if(rows.length&&/^TOTL\s*\[\d+\]\s*Articles?\b/i.test(line))break;
  if(rows.length&&/^(?:sub[\s-]*total|sous[\s-]*total|grand\s*total|total|summe)\s*$/i.test(line.replace(/^[*\s]+/,'')))break;
  if(rows.length&&/^za\s*platitie?\b/i.test(line))break;
  // A digital till may include later promotions below its basket boundary.
  if(/^fin\s+selfscan\b/i.test(line))break;
  if(/^d[eé]but\s+selfscan\b/i.test(line))continue;
  if(/^final\s+sale\b/i.test(line)){finishRate(undefined,false);pending=null;pendingDraft=null;last=null;beforeDiscount=null;continue;}
  // A German till prints this standalone notice after a discount. It is
  // never a prefix of the next purchased product.
  if(/^preis(?:a|ä|ae)nderung$/i.test(line)){finishRate(undefined,false);pending=null;pendingDraft=null;last=null;beforeDiscount=null;continue;}
  if(/^P[ae]s\S{1,3}\s+[mn]anuelle$/i.test(line))continue;
  const weighedRate=line.match(/^(\d+[.,]{1,2}\d{1,3})\s*(kg|g|lb)\s*[@x×]\s*(\d+[.,]\d{2})(?:\s*[(6t€/]\s*\/?\s*(?:kg|g|lb))?\s*$/i);
  if(weighedRate&&last){
   const count=num(weighedRate[1].replace(/[.,]{2}/,'.')),rate=num(weighedRate[3]),total=last.amount;
   if(Number.isFinite(count)&&Math.abs(count*rate-Number(total))<=.03){applyRate(last,[null,String(count),weighedRate[2],weighedRate[3]]);last.raw+='\n'+originalLine;continue;}
   const repaired=reconciledWeighedRate(weighedRate[3],count,total);
   if(repaired){applyRate(last,[null,String(count),weighedRate[2],repaired]);last.raw+='\n'+line;last.rateCorrection={read:weighedRate[3],reconciled:repaired};last.warning='The OCR unit price was reconciled with the printed weight and item amount. Check the photo before selecting it.';continue;}
   last.warning='The printed weight × unit price does not match this product amount. Enter the stock weight from the photo before selecting it.';last.unmatchedQuantity=line;continue;
  }
  if(rows.length&&(/^(?:sub[\s-]*total|sous[\s-]*total|grand\s*total|total|summe)\b/i.test(line.replace(/^[*\s]+/,''))&&splitPrice(line)||repeatedCountedTotal(line,lines[lineIndex+1])||rows.length>=5&&damagedTotalHeading(line)))break;
  // French tills can print the amount due and contactless card charge before
  // the word TOTAL. These are payment records, never stock purchases.
  if(/^(?:montant\s+d[uû]|cb\s+(?:emv\s+)?sans\s+contact)\b/i.test(line)){
   finishRate(undefined,false);pending=null;pendingDraft=null;last=null;beforeDiscount=null;continue;
  }
  // A refundable till deposit contributes to the bill but is not stock.
  if(separateDeposit(line)){finishRate(undefined,false);pending=null;pendingDraft=null;last=null;beforeDiscount=null;continue;}
  if(/^(?:bottle\s+)?deposit\s+\d{1,3}$/i.test(line)){
   const next=splitPrice(lines[lineIndex+1]||''),rate=next?.body.match(ratePattern);
   if(rate&&Math.abs(num(rate[1])*num(rate[3])-Number(next.amount))<=.03)consumed.add(lineIndex+1);
   finishRate(undefined,false);pending=null;pendingDraft=null;last=null;beforeDiscount=null;continue;
  }
  // The amount is already on the product line; this till's following count
  // is stock evidence only when count × unit price equals that same amount.
  const tillQty=line.match(/^Qty\s+(\d{1,3})\s+[$₹£€]?(\d+[.,]\d{2})\s+ea\.?$/i);
  if(tillQty){
   if(last&&Math.abs(num(tillQty[1])*num(tillQty[2])-Number(last.amount))<.005){applyRate(last,[null,tillQty[1],undefined,tillQty[2]]);last.raw+='\n'+line;}
   continue;
  }
  // European tills can print the weighed amount below its priced product as
  // "0,854 × 1,00 EUR/kg". Bind it only when the observed line amount agrees.
  const euroWeightRate=line.match(/^(\d+(?:[.,]\d{1,3})?)\s*(kg|g|lb)?\s*[@x×]\s*(\d+[.,]\d{2})\s*EUR\s*\/\s*(kg|g|lb)$/i);
  if(euroWeightRate){
   const unit=(euroWeightRate[2]||euroWeightRate[4]).toLowerCase();
   const inPriceUnit=euroWeightRate[2]&&euroWeightRate[2].toLowerCase()!==euroWeightRate[4].toLowerCase()?NaN:num(euroWeightRate[1]);
   if(last&&!pending&&Number.isFinite(inPriceUnit)&&Math.abs(inPriceUnit*num(euroWeightRate[3])-Number(last.amount))<=.015){
    applyRate(last,[null,euroWeightRate[1],unit,euroWeightRate[3]]);last.raw+='\n'+originalLine;
   }else if(last){last.warning='The printed weight × unit price did not match this product amount. Check the photo before selecting it.';last.unmatchedQuantity=originalLine;}
   continue;
  }
  const discount=discountPrice(line),positive=discount&&line.replace(/\s*-\s*[$₹£€]?\s*\d+[.,]\d{2}(?:\s*[A-Z*]{1,3})?\s*$/i,'').match(ratePattern);
  // A coupon may be printed between a product and its count/rate. Hold a
  // candidate only across explicit discount metadata, then compare both nearby
  // product totals before assigning stock. Matching both is ambiguous.
  if(discount&&!positive){finishRate(undefined,false);beforeDiscount=bareDiscount.test(line)||/^(?:discount|savings|coupon)\b/i.test(line)?(last&&!last.unitPrice?last:beforeDiscount):null;pending=null;pendingDraft=null;last=null;continue;}
  if(/^(?:[x×]\s+)?vente\b/i.test(line.replace(/^[*#\s]+/,''))||/^rabatt$/i.test(line)||/^(?:EUR|€|CAD|USD|GBP|INR)$/i.test(line)||noise.test(line.replace(/^[*\s]+/,''))||/^\d{1,4}[\/-]\d{1,2}[\/-]\d{1,4}\s+\$?0[.,]00$/i.test(line)||/^(?:how\s+did\s+we\s+do\b|complete\s+our\s+.*\bsurvey\b|survey\.[\w.-]+|rules\s+and\s+regulations\b|see\s+contest\s+rules\b|\d+\s+of\s+\d+\s+[$₹£€]?\s*\d{2,})/i.test(line)||/^activated$/i.test(line)||/^(?:shop\s+card|remaining\s+balance|acct\b|purchase\b|\d+\s*pts\b|\d+\s+for\b|in[-\s]*st[a-z]{2,4}\s+offers\b.*\b\d+\s*pts\b)/i.test(line)||/\b(?:stamp\s+earn|bonus\s+points|you\s+price\s+matched\s*&\s*saved)\b/i.test(line)||/^[-=*_\s]+$/.test(line)||/^-\s*[$₹£€]?\s*\d/.test(line)){finishRate(undefined,false);pending=null;pendingDraft=null;last=null;beforeDiscount=null;continue;}
  const inlineRate=line.match(/^(.+?)\s+(\d{1,3})\s*[@x×]\s*(\d+[.,]\d{2})\s+(?:E?U[RF]|[≥:]UR)(?:\s+\(?[TD]\)?)?$/i);
  if(inlineRate&&validName(quantity(inlineRate[1]).name)){
   const row={...quantity(inlineRate[1]),amount:amount(inlineRate[3]),raw:line};applyRate(row,[null,inlineRate[2],undefined,inlineRate[3]]);add(row);last=row;pending=null;pendingDraft=null;beforeDiscount=null;continue;
  }
  if(positive){if(last){applyRate(last,positive);last.raw+='\n'+line;}continue;}
  line=repairReconciledRateGlyph(line,last?.amount);
  const priced=splitPrice(line),body=priced?.body??line;
  // A digital receipt can put count × unit price between the product and its
  // separate gross total. Require exact printed arithmetic before using it.
  const digitalRate=priced?.body.match(/^(.+?)\s+(\d{1,3})\s*[*x×]\s*(\d+[.,]\d{2})$/i);
  if(digitalRate&&Math.abs(Number(priced.amount)-Number(digitalRate[2])*num(digitalRate[3]))<.005){
   const row={...quantity(digitalRate[1]),amount:priced.amount,raw:originalLine};
   if(validName(row.name)){applyRate(row,[null,digitalRate[2],undefined,digitalRate[3]]);add(row);last=row;pending=null;pendingDraft=null;beforeDiscount=null;continue;}
  }
  // A damaged digit in a printed unit price can be recovered only when the
  // adjacent count and separate line total prove the exact cents. Keep the
  // original read and flag the item for review.
  const obscuredRate=priced&&pending&&body.match(/^(\d{1,3})\s*[@x×]\s*\$?([\dtIo?]{1,5}[.,][\d$€?tIo]{2})$/i);
  if(obscuredRate){
   const count=Number(obscuredRate[1]),cents=Math.round(Number(priced.amount)*100),
    implied=count>1&&cents%count===0?(cents/count/100).toFixed(2):null,
    observed=obscuredRate[2].replace(',','.');
   if(implied&&observed.length===implied.length&&[...observed].filter((c,i)=>c!==implied[i]).length===1&&
      [...observed].every((c,i)=>c===implied[i]||/[$€?tIo]/i.test(c))){
    const row={...(pendingDraft||quantity(pending)),amount:priced.amount,raw:pending+'\n'+originalLine};
    if(validName(row.name)){applyRate(row,[null,String(count),undefined,implied]);row.warning='The OCR unit price has an unreadable digit; the printed count and line total were used to reconcile it. Check the photo before selecting this product.';add(row);last=row;pending=null;pendingDraft=null;beforeDiscount=null;continue;}
   }
  }
  // Some tills print a multi-buy as "3 @3/$6.97". The 6.97 is the
  // combined price for three units, not the unit price. Bind it only when a
  // pending product, printed count and separate line total all agree.
  const multiBuy=priced&&pending&&body.match(/^(?:(\d{4,14})\s+)?(\d{1,3})\s*[@x×]\s*(\d{1,3})\s*\/\s*\$?(\d+[.,]\d{2})(?:\s+[A-Z]{1,2})?$/i);
  if(multiBuy&&Number(multiBuy[2])===Number(multiBuy[3])&&Math.abs(Number(priced.amount)-num(multiBuy[4]))<.005){
   const row={...(pendingDraft||quantity(pending)),amount:priced.amount,raw:pending+'\n'+line,qty:Number(multiBuy[2]),unit:'pcs',packCount:Number(multiBuy[2]),quantityKnown:true,quantityDetail:multiBuy[2]+' items for '+priced.amount,...(multiBuy[1]?{itemNumber:multiBuy[1]}:{})};
   if(validName(row.name)){add(row);last=row;pending=null;pendingDraft=null;beforeDiscount=null;continue;}
  }
  // OCR can list a far-right price before the adjacent percentage and name
  // on a tilted receipt. Join only this exact three-line printed sequence.
  if(priced&&!body&&!pending&&/^\d{1,2}(?:[.,]\d{1,2})?\s*%$/.test(lines[lineIndex+1]||'')&&lineIndex+2<lines.length){
   const qualifier=lines[lineIndex+1],next=lines[lineIndex+2];
   if(!splitPrice(next)&&validName(quantity(next).name)){
    const row={...quantity(qualifier+' '+next),amount:priced.amount,raw:qualifier+'\n'+line+'\n'+next};
    add(row);last=row;pending=null;pendingDraft=null;consumed.add(lineIndex+1);consumed.add(lineIndex+2);continue;
   }
  }
  // Some column readers emit a product's far-right total immediately before
  // its label. Bind it forward only when the following count × unit price
  // reconciles exactly; otherwise keep the OCR text for review.
  if(priced&&!body&&!pending&&lineIndex+2<lines.length){
   const sequence=last?.unitPrice&&detachedWeighedRate(lines,lineIndex,priced.amount);
   if(sequence){
    const row={...quantity(last.name),itemNumber:last.itemNumber,amount:priced.amount,raw:last.name+'\n'+originalLine+'\n'+rawEvidence[lineIndex+1]};
    applyRate(row,sequence.rate);
    if(sequence.correction){
     row.rateCorrection=sequence.correction;
     row.warning='The printed weight and amount support a corrected unit price. Check the photo before selecting this product.';
    }
    add(row);last=row;consumed.add(lineIndex+1);continue;
   }
   const label=lines[lineIndex+1],nextRate=lines[lineIndex+2]?.match(ratePattern),draft=quantity(label);
   if(nextRate&&!splitPrice(label)&&validName(draft.name)&&Math.abs(num(nextRate[1])*num(nextRate[3])-Number(priced.amount))<.005){
    const row={...draft,amount:priced.amount,raw:line+'\n'+label+'\n'+lines[lineIndex+2]};applyRate(row,nextRate);add(row);last=row;consumed.add(lineIndex+1);consumed.add(lineIndex+2);continue;
   }
  }
  // A till can print the amount beside a percentage and wrap the product
  // name onto the next line. Bind that amount only to the adjacent name.
  if(priced&&!body&&pending&&/^\d{1,2}(?:[.,]\d{1,2})?\s*%$/.test(pending)){
   orphanPrice={amount:priced.amount,qualifier:pending,priceLine:line,lineIndex};continue;
  }
  if(orphanPrice){
   const held=orphanPrice;orphanPrice=null;
   if(!priced&&validName(quantity(body).name)){
    const row={...quantity(held.qualifier+' '+body),amount:held.amount,raw:held.qualifier+'\n'+held.priceLine+'\n'+line};
    add(row);last=row;pending=null;pendingDraft=null;continue;
   }
   pending=null;pendingDraft=null;
  }
  // A count @ unit price is a continuation, even when its last decimal looks
  // like a line total. Test the full line before removing the trailing price.
  const rate=body.match(ratePattern)||(!priced?.body?.match(ratePattern)?line.match(ratePattern):null);
  if(rate){
   // Some tills print a priced count/rate immediately before its product
   // label. Bind it forward only when its arithmetic reconciles and the
   // preceding purchase has a different amount.
   const nextLine=lines[lineIndex+1]||'',nextDraft=quantity(nextLine),rateTotal=num(rate[1])*num(rate[3]);
   const nextPriced=splitPrice(nextLine);
   // A separate refundable deposit has its own counted rate before its
   // line total. It cannot update the preceding product's stock quantity.
   if(separateDeposit(nextLine)&&Math.abs(Number(separateDeposit(nextLine))-rateTotal)<=.03){
    finishRate(undefined,false);continue;
   }
   // Some tills put a counted unit rate before an already priced product.
   // Attach it forward only when its multiplication matches that product,
   // the label is a real purchase, and it cannot describe the prior item.
   if(!pending&&!beforeDiscount&&nextPriced&&!separateDeposit(nextLine)&&
    validName(quantity(nextPriced.body).name,true)&&
    Math.abs(Number(nextPriced.amount)-rateTotal)<=.03&&
    (!last?.amount||Math.abs(Number(last.amount)-rateTotal)>.03)){
    finishRate(undefined,false);deferredRate={rate,line,previous:last};continue;
   }
   if(priced&&!rate[2]&&!pending&&/^\d{3,14}\s+[A-Z]/i.test(nextLine)&&Math.abs(Number(priced.amount)-rateTotal)<=.03&&(!last||Math.abs(Number(last.amount)-rateTotal)>.03)&&!splitPrice(nextLine)&&validName(nextDraft.name)){
    const nextRow={...nextDraft,amount:priced.amount,raw:line+'\n'+nextLine};applyRate(nextRow,rate);add(nextRow);last=nextRow;pending=null;pendingDraft=null;beforeDiscount=null;consumed.add(lineIndex+1);continue;
   }
   if(beforeDiscount&&!pending&&!body.match(ratePattern)){finishRate(undefined,false);deferredRate={rate,line,previous:beforeDiscount,afterDiscount:true};beforeDiscount=null;continue;}
   beforeDiscount=null;
   // A separate discount can follow a damaged count/rate line. Retain the
   // adjacent printed count when the item total proves a one-digit OCR error
   // in the unit price; keep that read price and require user review.
   const printedCount=num(rate[1]),printedUnitCents=Math.round(num(rate[3])*100),
    impliedUnitCents=last?.amount&&printedCount>1?Number(last.amount)*100/printedCount:NaN;
   const rateDigits=String(printedUnitCents).padStart(3,'0'),impliedDigits=String(Math.round(impliedUnitCents)).padStart(3,'0');
   const oneDigitError=Number.isInteger(impliedUnitCents)&&rateDigits.length===impliedDigits.length&&
    [...rateDigits].filter((digit,index)=>digit!==impliedDigits[index]).length===1;
   if(!pending&&!body.match(ratePattern)&&last?.raw.split('\n').at(-1).trim()===lines[lineIndex-1]&&
    discountPrice(nextLine)&&oneDigitError&&Math.abs(printedCount*printedUnitCents-Number(last.amount)*100)<=Number(last.amount)*2){
    applyRate(last,rate);last.raw+='\n'+line;
    last.warning='The printed count is attached, but the OCR unit price does not match this product amount. Check the photo before selecting it.';
    continue;
   }
   if(!pending&&!body.match(ratePattern)&&(!last?.amount||Math.abs(Number(last.amount)-num(rate[1])*Number(amount(rate[3])))>.03)){finishRate(undefined,false);deferredRate={rate,line,previous:last};continue;}
   const repeated=!pending&&last?.unitPrice&&priced&&body.match(ratePattern),row=pending?(pendingDraft||{...quantity(pending),raw:pending}):repeated?{...quantity(last.name),itemNumber:last.itemNumber,raw:last.name}:last;
   if(row){applyRate(row,rate);if(priced&&body.match(ratePattern))row.amount=priced.amount;row.raw+='\n'+originalLine;if(pending){if(row.amount&&validName(row.name))add(row);else {pending=row.raw;pendingDraft=row;}}last=row;}
   if(repeated&&row?.amount&&validName(row.name))add(row);
   if(row?.amount){pending=null;pendingDraft=null;}continue;
  }
  beforeDiscount=null;
  if(!priced&&pending&&new RegExp('^'+measurement.source+'$','i').test(line)){pending+=' '+line;continue;}
  // Some tills wrap the pack size below an already priced label. It is stock
  // evidence only while that product remains current and has no package size.
  const packContinuation=!priced&&!pending&&line.match(new RegExp('^'+measurement.source+'$','i'));
  if(packContinuation&&last){
   if(last.packSize||!['pcs','packet'].includes(last.unit)){last.warning='A separate package size conflicts with an existing measurement. Stock was left unchanged; check the photo.';last.unmatchedQuantity=line;}
   else {const size=num(packContinuation[1]),unit=packContinuation[2].toLowerCase(),count=last.packCount||1;Object.assign(last,measured(size*count,unit),{packSize:size,packUnit:unit,quantityKnown:true,quantityDetail:count+' packs × '+size+' '+unit});last.raw+='\n'+line;}
   continue;
  }
  if(!priced&&/^\d{1,2}(?:[.,]\d{1,2})?\s*%$/.test(line)){pending=line;pendingDraft=null;continue;}
  const q=quantity(body);
  // A damaged word can contain digits resembling money. If an adjacent
  // printed rate already proves both the count and the price, retain this
  // label for review so the previous purchase is never repeated instead.
  if(!priced&&!pending&&!validName(q.name)&&validName(q.name,true)&&/\p{L}\d+[.,]\d{2}\s+\p{L}/u.test(body)){
   const extension=splitPrice(lines[lineIndex+1]||''),countRate=extension?.body.match(ratePattern);
   if(countRate&&!countRate[2]&&num(countRate[1])*Math.round(num(countRate[3])*100)===Math.round(num(extension.amount)*100)){
    const row={...q,amount:extension.amount,raw:originalLine+'\n'+rawEvidence[lineIndex+1],warning:'Check the product label. One word contains an unexpected decimal.'};
    applyRate(row,countRate);add(row);last=row;consumed.add(lineIndex+1);continue;
   }
  }
  // On numbered tills the product name is followed by its barcode and amount.
  // Bind that amount to the waiting printed position only when the intervening
  // text is identifier-shaped; a second named product is never a barcode.
  const numberedPending=pending&&/^\d{1,3}(?:[.,]\s*|\s+)(?:>\s*)?(?=[\p{L}/])/u.test(pending);
  const barcodeBody=priced?.body||'';
  if(numberedPending&&!/\b\d+\s*[x×@]\s*/i.test(barcodeBody)&&/^[A-Z0-9]{7,14}(?:\s+[A-Z0-9]{1,5})*$/i.test(barcodeBody)&&
     (barcodeBody.match(/\d/g)||[]).length>=6&&(barcodeBody.match(/[A-Z]/gi)||[]).length<=2){
   const row={...quantity(pending),amount:priced.amount,raw:pending+'\n'+originalLine};
   if(validName(row.name)){add(row);last=row;pending=null;pendingDraft=null;continue;}
  }
  if(priced&&pending&&!pendingDraft&&!q.itemNumber&&(/^\d{4,14}\s/.test(pending)||/^\d{1,2}(?:[.,]\d{1,2})?\s*%$/.test(pending)||!validName(q.name))){const joined=quantity(pending+' '+body);if(validName(joined.name)){const row={...joined,amount:priced.amount,raw:pending+'\n'+line};add(row);last=row;pending=null;continue;}}
  if(priced&&!body&&pending){const row={...(pendingDraft||quantity(pending)),amount:priced.amount,raw:pending+'\n'+line};if(validName(row.name)){add(row);last=row;}pending=null;continue;}
  if(priced){
   const heldPending=pending;
   const joined=rows.length>0&&heldPending&&heldPending.split('\n').length===1&&!/[＊*]/.test(heldPending)&&!pendingDraft&&validName(quantity(heldPending).name)&&validName(q.name)?quantity(heldPending+' '+body):null;
   pending=null;pendingDraft=null;
   if(joined&&validName(joined.name)){const row={...joined,amount:priced.amount,raw:heldPending+'\n'+originalLine};add(row);last=row;}
   else {
    // A product attribute can look like a second amount. Accept it only
    // when the preceding count and rate independently prove this total.
    const confirmed=deferredRate&&deferredRate.line===lines[lineIndex-1]&&q.packSize>0&&
     Math.round(num(deferredRate.rate[1])*num(deferredRate.rate[3])*100)===Math.round(num(priced.amount)*100);
    const bottle=/\s\d[.,]\d{2}\s+\d+[.,]\d{2}\s+[AB]$/i.test(line)&&separateDeposit(lines[lineIndex+1]||'');
    if(validName(q.name,confirmed||bottle)){
     const row={...q,amount:priced.amount,raw:originalLine};
     if(confirmed&&!validName(q.name))row.warning='The product label contains an extra decimal. Check the printed name and package size.';
     if(bottle)row.warning='Check the bottle size. A unit is missing before the printed price.';
     add(row);last=row;
    }else last=null;
   }
  }
  else {
   const heading=/^\d{2}\s*-\s*[A-Z]|\bBOB\s+COUNT\b|\*{4,}/i.test(line);
   const qualifier=/^(?:sweet|salted|unsalted|spicy|plain|original|whole|split|ground|sliced|chopped)$/i.test(line);
   const joined=(rows.length>0||qualifier)&&!heading&&pending&&!/[＊*]/.test(pending)&&!pendingDraft&&pending.split('\n').length<2&&validName(quantity(pending).name)&&(qualifier||validName(q.name))?quantity(pending+' '+line):null;
   pendingDraft=null;pending=heading?null:joined&&validName(joined.name)?pending+'\n'+line:validName(q.name)?line:null;last=pending?null:last;
  }
  if(rows.length>=500)break;
 }
 finishRate();
 if(damagedPrices.length<=1&&rows.length<500&&(damagedPrices.length||priceReadings?.size)){
  const missing=damagedPrices[0],audit=auditReceipt(source,rows);
  const cents=value=>Math.round(Number(value)*100);
  const difference=cents(audit.subtotal)-cents(audit.netSum);
  if(audit.subtotal&&difference!==0){
   const remainder=difference-(missing?cents(missing.row.amount):0);
   if(!remainder&&missing)rows.splice(missing.index,0,missing.row);
   // Use only a second digit the model actually saw on that exact row.
   // Require one unique resolution, no competing discounts, a printed
   // subtotal and a separate payable. Keep both readings for review.
   else if(priceReadings?.size&&Math.abs(remainder)<=9&&Number(audit.total)>=Number(audit.subtotal)&&
           Number(audit.charges)===0&&Number(audit.discounts)===0){
    const choices=[];
    for(const row of rows){
     const alt=priceReadings.get(row.raw);
     if(!alt||alt.read!==row.amount||row.unitPrice!==undefined||row.warning)continue;
     const proposed=row.amount.slice(0,-1)+alt.digit;
     if(cents(proposed)-cents(row.amount)===remainder&&Number(proposed)>0)choices.push({row,proposed});
    }
    if(choices.length===1){
     const {row,proposed}=choices[0];
     row.amountCorrection={read:row.amount,reconciled:proposed};
     row.amount=proposed;
     row.warning='Two readings differed in the final cent digit. The one matching the printed subtotal is shown. Check the photo before selecting this product.';
     if(missing)rows.splice(missing.index,0,missing.row);
    }
   }
  }
 }
 return checkStockQuantities(rows);
}
function checkStockQuantities(rows){
 return rows.map(row=>{
  const suspectPack=!row.packSize&&/(?:^|\s)(?:[IlS]\d{0,3}(?:KG|G|ML)|\d{1,3}X\d{1,4}[6@])\b/i.test(row.name);
  const implausible=(row.unit==='L'&&row.qty>100)||(row.unit==='kg'&&row.qty>250)||(row.unit==='ml'&&row.qty>100000)||(row.unit==='g'&&row.qty>250000);
  return {...row,...(row.measurementConflict?{quantityKnown:false,warning:'Two different package sizes were read in this product. Check the photo before selecting it.'}:{}),...(suspectPack?{quantityKnown:false,warning:'The package size may have been misread. Check the photo and enter the stock quantity before selecting this product.'}:{}),...(row.unitPrice!==undefined&&Math.abs(Number(row.amount)-row.rateQuantity*Number(row.unitPrice)-Number(row.includedDeposit||0))>.03?{warning:'The quantity × unit price does not match this product amount. Check the photo before selecting it.'}:{}),...(implausible?{qty:1,unit:'pcs',quantityKnown:false,warning:'The package size looks implausibly large. Enter the stock quantity from the photo before selecting this product.'}:{})};
 });
}
export function pantryReceipt(text,priceReadings){return parseReceipt(text,priceReadings).slice(0,500).map(row=>({...row,pick:false,confidence:'review'}));}
export function expenseReceipt(text){return parseReceipt(text).map(({name,amount,raw})=>({name,amount,raw}));}
export function auditReceipt(text,items=pantryReceipt(text)){
 const source=String(text),dutchTill=readDutchTill(source);
 const lines=dutchTill?[]:source.split(/\r?\n/),footer=dutchTill?.footer||{},warnings=[];
 let discounts=dutchTill?.discounts||0,charges=dutchTill?.charges||0,depositPositions=0,purchaseDone=false;
 for(const [index,raw] of lines.entries()){
  const line=raw.replace(/^[*\s]+/,''),p=splitPrice(line),discount=discountPrice(line);
  const printedLines=line.match(/^Nombre\s+de\s+lignes\s*:\s*(\d{1,4})\s*$/i);
  if(printedLines)footer.lineCount=Number(printedLines[1]);
  if(!purchaseDone){
   const deposit=separateDeposit(line);
   if(deposit){charges+=Number(deposit);depositPositions++;}
   else if(/^(?:bottle\s+)?deposit\s+\d{1,3}$/i.test(line)){
    const next=splitPrice(lines[index+1]||''),rate=next?.body.match(ratePattern);
    if(rate&&Math.abs(num(rate[1])*num(rate[3])-Number(next.amount))<=.03){charges+=Number(next.amount);depositPositions++;}
   }
  }
  if(!purchaseDone&&/^(?:your\s+discount|instant\s+savings)\b/i.test(line)&&p&&!discount)discounts+=Number(p.amount);
  else if(discount&&!purchaseDone&&!/^(?:cash|change|visa|credit|debit|payment|balance|tax|remaining)\b/i.test(line))discounts+=Number(discount);
  const totalHeading=/^\s*(?:sub[\s-]*total|sous[\s-]*total|grand\s*total|total|totale(?:\s+complessivo)?|summe|za\s*platitie?)\b/i.test(line)||/^\s*TOTL\s*\[\d+\]\s*Articles?\b/i.test(line)||printedReceiptCount(line)?.label==='Articles'||damagedTotalHeading(line);
  if(p&&totalHeading&&!/^total\s+(?:discount|tax|vat|tva)\b/i.test(line)){
   const isSubtotal=/^(?:sub|sous)/i.test(line),amounts=line.match(/\d+[.,]\d{2}/g)||[];
   if(!isSubtotal&&footer.total&&footer.total!==p.amount&&!footer.subtotal)footer.subtotal=footer.total;
   if(!isSubtotal||!footer.total&&amounts.length===1)footer[isSubtotal?'subtotal':'total']=p.amount;
   purchaseDone=true;
  }
  const count=printedReceiptCount(line);
  if(count){footer.productCount=Number(count.value);if(count.headingCorrected||count.label==='Posten')footer.productCountEvidence=count;}
  const partial=line.match(/\bbob\s+count\s*[:=]?\s*(\d{1,4})\b/i);
  if(partial)footer.partialBasketCount=Number(partial[1]);
 }
 if(footer.productCount===undefined){for(let i=0;i<lines.length;i++)if(/^\s*(?:number\s+of\s+items|sold\s+items)\s*:?\s*$/i.test(lines[i])){const neighbor=[lines[i-1],lines[i+1]].find(value=>/^\s*\d{1,4}\s*$/.test(value||''));if(neighbor){footer.productCount=Number(neighbor.trim());footer.productCountEvidence={printed:lines[i],value:neighbor.trim(),layout:'adjacent'};break;}}}
 const itemSum=rounded(items.reduce((n,r)=>n+Number(r.amount||0),0)),packCount=items.reduce((n,r)=>n+(r.packCount||1),0);
 const netSum=rounded(itemSum+charges-discounts);
 // A slanted receipt can put the subtotal amount beside the tax heading and
 // the tax amount beside TOTAL. Reassign these observed values only when the
 // subtotal heading is unpriced, the following payment repeats their sum,
 // and the independently calculated basket equals that first amount.
 for(let i=0;i<lines.length-3;i++){
  if(!/^\s*sub[\s-]*total\s*$/i.test(lines[i]))continue;
  const tax=splitPrice(lines[i+1]),misplacedTotal=splitPrice(lines[i+2]),payment=splitPrice(lines[i+3]);
  if(!tax||!misplacedTotal||!payment||!/^\s*(?:h?gst|hst|tax)\b/i.test(tax.body)||
     !/^\s*total\s*$/i.test(misplacedTotal.body)||
     !/^\s*(?:visa|mastercard|debit|credit|card)\b/i.test(payment.body)||
     Math.abs(Number(tax.amount)-netSum)>.02||
     Math.abs(Number(tax.amount)+Number(misplacedTotal.amount)-Number(payment.amount))>.02)continue;
  footer.subtotal=tax.amount;footer.tax=misplacedTotal.amount;footer.total=payment.amount;
  footer.totalEvidence='Amounts aligned from adjacent subtotal, tax, total and payment rows; compare the photo.';
  break;
 }
 // A loyalty footer may put the right-column subtotal and tax beside offer
 // labels while its final amount lands on the printed tax-rate line. Keep
 // these as observed amounts and align them only if the independent basket,
 // printed tax calculation and printed payable all agree to the cent.
 for(let i=2;i<lines.length-2;i++){
  const rate=lines[i].match(/^\s*sub[\s-]*total\s+(\d+[.,]\d{2})\s*[@x×]\s*(\d+(?:[.,]\d{1,3})?)%\s+(\d+[.,]\d{2})\s*$/i);
  if(!rate||!lines.slice(Math.max(0,i-8),i).some(line=>/^\s*bonus\s+points\b/i.test(line))||
     !lines.slice(i+1,i+3).some(line=>/^\s*(?:[A-Z]=)?(?:h?gst|hst|tax)\b/i.test(line)))continue;
  const subtotal=splitPrice(lines[i-2]),tax=splitPrice(lines[i-1]);
  if(!subtotal||!tax||Math.abs(Number(subtotal.amount)-netSum)>.02||
     Math.abs(Math.round(num(rate[1])*num(rate[2]))/100-Number(tax.amount))>.005||
     Math.abs(Number(subtotal.amount)+Number(tax.amount)-num(rate[3]))>.005)continue;
  footer.subtotal=subtotal.amount;footer.tax=tax.amount;footer.total=amount(rate[3]);
  footer.totalEvidence='Subtotal, tax and payable aligned from adjacent loyalty footer rows; compare the photo.';
  break;
 }
 if(!footer.subtotal&&!footer.total)warnings.push('No printed total was read. Compare the product list with the whole photo.');
 // Some tills print original list prices as subtotal and already-discounted
 // product prices as line totals. Accept the latter only when they reconcile
 // to a separately printed final total; keep the gross subtotal visible.
 const discountedLinePrices=footer.total&&footer.subtotal&&Math.abs(Number(footer.total)-netSum)<=.02&&Math.abs(Number(footer.subtotal)-netSum)>.02;
 const target=discountedLinePrices?footer.total:footer.subtotal||footer.total;
 if(target&&Math.round(Number(target)*100)!==Math.round(netSum*100))warnings.push('The extracted product amounts after discounts do not match the printed '+(target===footer.subtotal?'subtotal':'total')+'. Check for missing lines, discounts or tax.');
 // German "Posten" counts a separately priced refundable deposit as a till
 // position. Keep the printed count, but compare it with products plus that
 // charge position so a complete basket does not trigger a false warning.
 const countedPositions=packCount+(footer.productCountEvidence?.label==='Posten'?depositPositions:0);
 if(footer.productCount&&countedPositions!==footer.productCount)warnings.push('The receipt prints '+footer.productCount+' purchased units; '+countedPositions+' units were read across '+items.length+' product lines. Review missing or repeated lines.');
 if(footer.lineCount&&items.length!==footer.lineCount)warnings.push('The receipt prints '+footer.lineCount+' product lines; '+items.length+' lines were read. Review missing or repeated lines.');
 if(items.some(item=>item.warning))warnings.push('Some products need review. Check the flagged items against the photo before adding them.');
 return {itemSum:itemSum.toFixed(2),charges:charges.toFixed(2),discounts:discounts.toFixed(2),netSum:netSum.toFixed(2),packCount,...(discountedLinePrices?{pricingBasis:'discounted-line-prices'}:{}),...(footer.productCountEvidence?.label==='Posten'?{tillPositions:countedPositions}:{}),...footer,warnings};
}
