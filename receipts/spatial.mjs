// Assemble quadrilateral OCR boxes into receipt rows without changing literal text.
// Keep the recognized glyph verbatim. French tills often put a VAT code after
// an euro sign that OCR can read as (, c, t, 4 or 6. The parser may repair
// that glyph later, with independent receipt evidence.
import {isDutchDescriptionHeading} from './metadata.mjs';
const pricePattern=/^\s*(?:W\s+)?\*?\s*(?:[-−]\s*)?\$?\s*\d+[.,]\d{2}(?:\s*[-−])?\s*(?:(?:[€(ct46]\s*)?1[13]|[€(ct46]|[A-Z*]{0,3}|TX[1I\]])\s*$/i;
const ratePattern=/(\d+(?:[.,]\d{1,3})?)\s*(?:kg|lbs?|g|ml|l|each|pcs?)?\s*@\s*\$?\s*(\d+[.,]\d{2})(?:\s*(?:per\s*(?:1\s*)?(?:kg|lbs?|g|ml|l)|\/(?:kg|lbs?|g|ml|l)|ea\.?))?\s*$/i;
const priorRatePattern=/(\d+(?:[.,]\d{1,3})?)\s*(?:kg|lbs?|g|ml|l|each|pcs?)?\s*@\s*\$?\s*(\d+[.,]\d{2})\s*$/i;
const moneyValue=s=>{const m=String(s).match(/\d+[.,]\d{2}/);return m?Math.round(Number(m[0].replace(',','.'))*100):null};
const median=values=>{const x=[...values].sort((a,b)=>a-b),m=Math.floor(x.length/2);return x.length%2?x[m]:(x[m-1]+x[m])/2};
const distance2=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
export function normBox(index,text,q,score=0.95){
 const left=[(q[0][0]+q[3][0])/2,(q[0][1]+q[3][1])/2],right=[(q[1][0]+q[2][0])/2,(q[1][1]+q[2][1])/2];
 const dx=right[0]-left[0];return {index,text,x:(left[0]+right[0])/2,y:(left[1]+right[1])/2,slope:Math.abs(dx)>1?(right[1]-left[1])/dx:0,h:Math.max(1,(distance2(q[0],q[3])+distance2(q[1],q[2]))/2),width:distance2(left,right),score,money:pricePattern.test(text)};
}

// Some digital grocery receipts print a description, quantity, unit price and
// line total in four fixed columns. Keep the rightmost printed amount with
// its own product; a unit price is never another purchase.
export function assembleTabular(record){
 validRecord(record);
 const boxes=record.texts.map((text,i)=>normBox(i,text,record.boxes[i],record.scores[i]));
 const slope=Number.isFinite(record.baseline_slope)&&Math.abs(record.baseline_slope)<.3?record.baseline_slope:median(boxes.map(box=>box.slope).filter(x=>Math.abs(x)<.3));
 const rowY=box=>box.y-slope*box.x;
 const sameRow=(a,b)=>Math.abs(rowY(a)-rowY(b))<=Math.max(12,Math.min(a.h,b.h)*.8);
 const find=pattern=>boxes.filter(box=>pattern.test(box.text.trim())).sort((a,b)=>a.y-b.y);
 const descriptions=find(/^(?:d[eé]signation|description|items?)$/i);
 const quantities=find(/^(?:quantit[eé]|qty|quantity)$/i);
 const unitPrices=find(/^(?:prix\s+unitaire(?:\s+ttc)?|unit\s+price)$/i);
 const totals=find(/^(?:total\s+ttc|line\s+total)$/i);
 const header=descriptions.map(description=>{
  const near=list=>list.find(box=>sameRow(box,description));
  return {description,quantity:near(quantities),unitPrice:near(unitPrices),total:near(totals)};
 }).find(h=>h.quantity&&h.unitPrice&&h.total&&h.description.x<h.quantity.x&&h.quantity.x<h.unitPrice.x&&h.unitPrice.x<h.total.x);
 if(!header)return null;
 const {description,quantity,unitPrice,total}=header;
 const medianHeight=median(boxes.map(box=>box.h));
 const columnX=box=>box.x+slope*(box.y-description.y);
 const footer=find(/^(?:total\s+de\s+la\s+commande|grand\s+total|total\s+order)\b/i).find(box=>box.y>description.y);
 const bottom=footer?.y??Infinity;
 const close=sameRow;
 const numeric=(x,center,tolerance)=>Math.abs(columnX(x)-columnX(center))<=tolerance;
 const money=box=>/^\d+[.,]\d{2}$/.test(box.text.trim());
 const body=boxes.filter(box=>box.y>description.y+description.h&&box.y<bottom&&!money(box)&&columnX(box)<columnX(quantity)-2*medianHeight&&/[\p{L}]{3}/u.test(box.text));
 const rows=[],seen=[];
 for(const label of body.sort((a,b)=>a.y-b.y)){
  if(seen.some(prior=>prior.text===label.text&&Math.abs(columnX(prior)-columnX(label))<medianHeight*.5&&Math.abs(rowY(prior)-rowY(label))<medianHeight*.5))continue;
  seen.push(label);
  const amount=boxes.find(box=>box.y>description.y&&box.y<bottom&&money(box)&&numeric(box,total,Math.max(90,(total.x-unitPrice.x)*.4))&&close(label,box));
  if(!amount)continue;
  const unit=boxes.find(box=>money(box)&&numeric(box,unitPrice,Math.max(90,(total.x-unitPrice.x)*.4))&&close(label,box));
  const count=boxes.find(box=>/^\d{1,3}$/.test(box.text.trim())&&numeric(box,quantity,Math.max(90,(unitPrice.x-quantity.x)*.35))&&close(label,box));
  const lineTotal=moneyValue(amount.text),unitCents=unit&&moneyValue(unit.text);
  let quantityValue=count?Number(count.text):null;
  if(unitCents&&lineTotal!==null){
   const ratio=lineTotal/unitCents;
   if(Number.isInteger(ratio)&&ratio>=1&&ratio<=100&&quantityValue!==ratio)quantityValue=ratio;
  }
  rows.push({label,amount,unit,count,quantityValue});
 }
 if(rows.length<2)return null;
 const lines=[];
 const orderCount=boxes.find(box=>box.y<description.y&&/\b\d{1,4}\s+produits\b/i.test(box.text)&&boxes.some(other=>/commande|order/i.test(other.text)&&close(box,other)));
 const orderTitle=orderCount&&boxes.find(box=>/commande|order/i.test(box.text)&&close(box,orderCount));
 if(orderCount)lines.push(`${orderTitle.text} ${orderCount.text}`);
 let priorHeading=null;
 for(const row of rows){
  const heading=boxes.filter(box=>box.y>description.y&&box.y<row.label.y&&box.y>(priorHeading?.y??-Infinity)&&/\(\d{1,4}\s+produits?\)/i.test(box.text)&&box.x<quantity.x).at(-1);
  if(heading&&heading!==priorHeading){lines.push(heading.text);priorHeading=heading;}
  lines.push(`${row.label.text} ${row.amount.text}`);
  if(row.quantityValue>1&&row.unit&&row.quantityValue*moneyValue(row.unit.text)===moneyValue(row.amount.text))lines.push(`${row.quantityValue} @ ${row.unit.text}`);
 }
 if(footer){
  const amount=boxes.find(box=>money(box)&&close(footer,box)&&box.x>quantity.x);
  if(amount)lines.push(`${footer.text} ${amount.text}`);
 }
 return {lines,rows:rows.length,printedOrderCount:orderCount?`${orderTitle.text} ${orderCount.text}`:null,footer:footer?.text??null};
}
const overlap=(a,b)=>Math.max(0,Math.min(a.x+a.width/2,b.x+b.width/2)-Math.max(a.x-a.width/2,b.x-b.width/2));
const rowDistance=(a,b)=>{const anchor=a.width>=b.width?a:b,other=a.width>=b.width?b:a;return Math.abs(other.y-anchor.y-anchor.slope*(other.x-anchor.x))/Math.max(1,(a.h+b.h)/2)};
const label=row=>row.members.slice().sort((a,b)=>a.x-b.x).map(b=>b.text).join(' ');
const projected=(b,xref,slope=b.slope)=>b.y+slope*(xref-b.x);
const validRecord=r=>{
 if(!Array.isArray(r.texts)||!Array.isArray(r.boxes)||!Array.isArray(r.scores)||r.texts.length!==r.boxes.length||r.boxes.length!==r.scores.length||r.texts.length>3000)throw Error('Invalid OCR fields');
 for(let i=0;i<r.texts.length;i++){const q=r.boxes[i];if(typeof r.texts[i]!=='string'||!r.texts[i].trim()||!Number.isFinite(r.scores[i])||!Array.isArray(q)||q.length!==4||q.some(p=>!Array.isArray(p)||p.length!==2||p.some(v=>!Number.isFinite(v))))throw Error('Invalid OCR box');}
};

// Two printed product stacks can share one photo (for example, a long receipt
// folded beside itself). Split only when an empty paper gutter separates two
// overlapping stacks of distinct, increasing printed item numbers. Numeric
// price or quantity columns alone cannot satisfy that evidence.
export function detectReceiptColumnGutter(record){
 validRecord(record);
 const spans=[],anchors=[];
 for(let i=0;i<record.texts.length;i++){
  const q=record.boxes[i],left=Math.min(...q.map(p=>p[0])),right=Math.max(...q.map(p=>p[0]));
  spans.push({left,right});
  const match=record.texts[i].match(/^\s*(\d{1,3})(?:\s*[.>,]\s*|\s+)(.*)/);
  if(!match||!/[A-Za-z]{4}/.test(match[2])||/^for\b/i.test(match[2]))continue;
  anchors.push({left,right,y:q.reduce((sum,p)=>sum+p[1],0)/4,number:Number(match[1])});
 }
 if(anchors.length<10)return null;
 const sorted=spans.slice().sort((a,b)=>a.left-b.left),merged=[];
 for(const span of sorted){const previous=merged.at(-1);if(previous&&span.left<=previous.right)previous.right=Math.max(previous.right,span.right);else merged.push({...span});}
 const occupied=Math.max(...spans.map(span=>span.right))-sorted[0].left;
 const gaps=[];for(let i=1;i<merged.length;i++)gaps.push({width:merged[i].left-merged[i-1].right,x:(merged[i].left+merged[i-1].right)/2});
 gaps.sort((a,b)=>b.width-a.width);
 for(const gap of gaps){
  if(gap.width<Math.max(24,occupied*.08))break;
  const left=anchors.filter(a=>a.right<gap.x),right=anchors.filter(a=>a.left>gap.x);
  if(left.length<5||right.length<5||new Set(left.map(a=>a.number)).size<5||new Set(right.map(a=>a.number)).size<5)continue;
  const ascending=list=>{const numbers=list.slice().sort((a,b)=>a.y-b.y).map(a=>a.number);return numbers.slice(1).filter((n,i)=>n>numbers[i]).length/(numbers.length-1)>=.7;};
  if(!ascending(left)||!ascending(right))continue;
  if(median(left.map(a=>a.number))>=median(right.map(a=>a.number)))continue;
  const range=list=>[Math.min(...list.map(a=>a.y)),Math.max(...list.map(a=>a.y))],a=range(left),b=range(right);
  const shared=Math.max(0,Math.min(a[1],b[1])-Math.max(a[0],b[0]));
  if(shared<Math.min(a[1]-a[0],b[1]-b[0])*.25)continue;
  return {x:gap.x,width:gap.width,leftAnchors:left.length,rightAnchors:right.length,
   leftBoxes:spans.filter(span=>span.right<gap.x).length,rightBoxes:spans.filter(span=>span.left>gap.x).length};
 }
 return null;
}
export function assembleSpatial(record,{threshold=1.5,margin=0.25}={}){
 validRecord(record);if(!(threshold>0)||!Number.isFinite(threshold)||margin<0||!Number.isFinite(margin))throw Error('Invalid spatial thresholds');
 const boxes=record.texts.map((text,i)=>normBox(i,text,record.boxes[i],record.scores[i]));
 // Digital till start/end markers are useful order evidence but never owners
 // of the neighbouring product's price.
 const fragments=new Set(boxes.filter(b=>/^\d{1,3}$/.test(b.text.trim())||/^(?:d[eé]but|fin)\s+selfscan$/i.test(b.text.trim())).map(b=>b.index));
 // OCR sometimes reads the VAT marker B as 8. Treat it as part of a
 // price only in a column established by several correctly read markers.
 // Preserve the actual glyph in the text shown for review.
 const marked=boxes.filter(b=>/^\d+[.,]\d{2}\s+B$/i.test(b.text.trim()));
 if(marked.length>=3){
  const slope=median(marked.map(b=>b.slope));
  const column=b=>b.x+b.width/2+slope*b.y;
  const right=median(marked.map(column)),tolerance=median(marked.map(b=>b.h))*1.5;
  if(marked.filter(b=>Math.abs(column(b)-right)<=tolerance).length>=3){
   for(const b of boxes)if(/^\d+[.,]\d{2}\s+8$/.test(b.text.trim())&&Math.abs(column(b)-right)<=tolerance)b.money=true;
  }
 }
 // Some receipts print both a unit price and the line total in numeric
 // columns. The wider right column is the purchase amount. Require a clear
 // gap and several amounts there before excluding the left numeric column.
 const numeric=boxes.filter(b=>b.money).map(b=>b.x).sort((a,b)=>a-b);
 const gaps=numeric.slice(1).map((x,i)=>({gap:x-numeric[i],index:i})).sort((a,b)=>b.gap-a.gap);
 const largest=gaps[0],medianHeight=median(boxes.map(b=>b.h));
 const priceColumn=largest&&largest.gap>3*medianHeight&&largest.index>=1&&numeric.length-largest.index-1>=5?(numeric[largest.index]+numeric[largest.index+1])/2:null;
 if(priceColumn!==null)for(const box of boxes)if(box.money&&box.x<priceColumn)box.money=false;
 // Document-level baseline is more stable than the slope of a short amount
 // box when the photo is tilted or warped. It never changes literal OCR text.
 const baseline=Number.isFinite(record.baseline_slope)&&Math.abs(record.baseline_slope)<1?record.baseline_slope:null;
 if(baseline!==null)for(const box of boxes){box.localSlope=box.slope;box.slope=baseline;}
 // The Dutch headings establish which currency column owns the line total.
 // Project the columns across the tilt before assigning those amounts.
 const across=box=>box.x+(baseline||0)*box.y;
 const unitHeading=boxes.find(box=>/^prijs$/i.test(box.text.trim()));
 const totalHeading=boxes.find(box=>/^bedrag$/i.test(box.text.trim()));
 const descriptionHeading=boxes.find(box=>isDutchDescriptionHeading(box.text));
 const dutchTable=descriptionHeading&&unitHeading&&totalHeading&&
  across(descriptionHeading)<across(unitHeading)&&across(unitHeading)<across(totalHeading)&&
  [unitHeading,totalHeading].every(box=>Math.abs(projected(box,descriptionHeading.x)-descriptionHeading.y)<descriptionHeading.h);
 if(dutchTable){
  const boundary=(across(unitHeading)+across(totalHeading))/2;
  for(const box of boxes){
   box.money=across(box)>boundary&&/^\s*[-−]?\d+[.,]{1,2}\d{2}(?:\s+[1-3])?\s*$/.test(box.text);
   if(across(box)>across(totalHeading)&&/^\s*\p{L}\s*$/u.test(box.text))fragments.add(box.index);
  }
 }
 const anchors=boxes.filter(b=>!b.money&&!fragments.has(b.index)&&Math.abs(b.slope)<1),prices=boxes.filter(b=>b.money);
 if(!anchors.length)return {lines:boxes.map(b=>b.text),observations:[],unmatched:prices.map(b=>b.index),ambiguous:[],assignments:[]};
 const xref=median(anchors.map(a=>a.x-a.width/2)),rows=[];
 for(const a of anchors.slice().sort((a,b)=>projected(a,xref)-projected(b,xref))){
  let best=null;
  for(let i=0;i<rows.length;i++){
   const row=rows[i];
   // A detector may overlap two fragments of the same printed word line.
   // Relax the overlap only when their own observed baselines agree closely;
   // a document-wide angle can otherwise merge a department with the next item.
   if(row.members.some(b=>{
    const ratio=overlap(a,b)/Math.min(a.width,b.width);
    if(ratio>0.25)return true;
    if(ratio<=0.15)return false;
    const localSlope=b.localSlope??b.slope;
    const localGap=Math.abs(a.y-b.y-localSlope*(a.x-b.x))/Math.max(1,(a.h+b.h)/2);
    return localGap>0.25;
   }))continue;
   const d=rowDistance(row.rep,a);
   if(d<0.65&&(!best||d<best.d))best={i,d};
  }
  if(best){const row=rows[best.i];row.members.push(a);if(a.width>row.rep.width)row.rep=a;}
  else rows.push({rep:a,members:[a],prices:[]});
 }
 const ignored=[];const kept=[];
 for(const row of rows){if(/^\d{4,14}\/?$/.test(label(row)))ignored.push(...row.members.map(b=>b.index));else kept.push(row);}
 kept.sort((a,b)=>projected(a.rep,xref)-projected(b.rep,xref));
 const coarse=median(anchors.map(a=>a.slope));prices.sort((a,b)=>projected(a,xref,coarse)-projected(b,xref,coarse));
 const n=kept.length,m=prices.length,weights=Array.from({length:n},()=>Array(m).fill(null)),distances=Array.from({length:n},()=>Array(m).fill(null));
 for(let i=0;i<n;i++){
  const row=kept[i],a=row.rep,text=label(row),rate=text.match(ratePattern),multiplier=text.match(/(?<!\d)(\d{1,3})\s*[*x×]\s*(\d+[.,]\d{2})\s*$/i),preceding=i?label(kept[i-1]):'',prior=preceding.match(priorRatePattern);
  // A left-column unit price is evidence for a count, never the product that
  // owns a right-column line total on a nearby row.
  if(pricePattern.test(text))continue;
  const rateTotal=rate?Math.round(Number(rate[1].replace(',','.'))*moneyValue(rate[2])):multiplier?Number(multiplier[1])*moneyValue(multiplier[2]):null;
  const priorTotal=prior?Math.round(Number(prior[1].replace(',','.'))*moneyValue(prior[2])):null;
  // A till can repeat the count before the SKU and again on a separate
  // price line. A cheap single item above must not lose its price to that
  // label because of the slope of a short, noisy amount box.
  const prefix=text.trim().match(/^\((\d{1,3})\)\s*\d{3,}/);
  const nextRate=prefix&&kept[i+1]&&label(kept[i+1]).match(ratePattern);
  const countedTotal=nextRate&&Number(nextRate[1])===Number(prefix[1])?
   Number(prefix[1])*moneyValue(nextRate[2]):null;
  const hasAmount=/\d+[.,]\d{2}\s*[A-Z*]{0,3}$/.test(text)&&!text.includes('@')&&!multiplier;
  // A bottle size can lose its trailing L. The following deposit, a VAT
  // marker and a separate amount on this baseline establish a second field.
  const bottle=hasAmount&&/\p{L}.*\s\d[.,]\d{2}$/u.test(text)&&/^pfand\b/i.test(kept[i+1]?label(kept[i+1]):'');
  if(/^posten\s*:?\s*\d+$/i.test(text))continue;
  for(let j=0;j<m;j++){
   const price=prices[j],negative=/[-−]/.test(price.text);
   if(countedTotal&&!negative&&moneyValue(price.text)!==countedTotal)continue;
   const promotion=/^(?:\d+\s+FOR\b|DISCOUNT\b|SAVINGS?\b|COUPON\b|(?:\d+\s+)?(?:TPD\s*\/|\/\s*\d))/i.test(text.trim())||dutchTable&&/^korting\b/i.test(text);
   if(negative&&!promotion)continue;
   // A sale notice is receipt metadata. A nearby positive amount still
   // belongs to a printed product row, even when the columns are slanted.
   if(!negative&&(/^FINAL\s+SALE\b/i.test(text)||dutchTable&&(promotion||/^\d+\s+zegels\b/i.test(text))))continue;
   const labelRight=Math.max(...row.members.map(b=>b.x+b.width/2)),priceLeft=price.x-price.width/2;
   const descriptionDecimal=/^\d{3,14}\s+\D/.test(text)&&hasAmount&&!/[$₹£€]/.test(text)&&priceLeft-labelRight>a.h;
   const bottlePrice=bottle&&priceLeft-labelRight>a.h&&/\d[.,]\d{2}\s+[AB]$/i.test(price.text);
   if(hasAmount&&!descriptionDecimal&&!bottlePrice&&!(negative&&promotion)&&!dutchTable)continue;
   // In a labelled table the unit amount is the closest reliable anchor
   // for the total. A lost discount minus must not shift an entire column
   // by a row just to use one more price.
   const reference=dutchTable&&row.members.find(b=>/^\d+[.,]{1,2}\d{2}$/.test(b.text.trim())&&Math.abs(across(b)-across(unitHeading))<3*medianHeight);
   const anchor=reference||a,slope=(anchor.slope+price.slope)/2;
   const d=Math.abs(price.y-anchor.y-slope*(price.x-anchor.x))/Math.max(1,(anchor.h+price.h)/2);
   if((reference||bottlePrice)&&d>.75)continue;
   if(d>(negative&&promotion?3:threshold))continue;
   let w=(negative?4:3)-d,observed=moneyValue(price.text);
   if(!negative&&rateTotal!==null&&observed!==null){if(Math.abs(observed-rateTotal)>3)continue;w+=2;}
   if(!negative&&priorTotal!==null&&observed!==null&&Math.abs(observed-priorTotal)<=3){const previous=kept[i-1].rep,previousD=Math.abs(price.y-previous.y-(previous.slope+price.slope)/2*(price.x-previous.x))/Math.max(1,(previous.h+price.h)/2);if(previousD>threshold)w+=2;}
   weights[i][j]=w;distances[i][j]=d;
  }
 }
 const reward=(Math.min(n,m)+1)*(Math.max(threshold,3)+8);for(let i=0;i<n;i++)for(let j=0;j<m;j++)if(weights[i][j]!==null)weights[i][j]+=reward;
 const forward=Array.from({length:n+1},()=>Array(m+1).fill(0)),backward=Array.from({length:n+1},()=>Array(m+1).fill(0));
 for(let i=0;i<n;i++)for(let j=0;j<m;j++)forward[i+1][j+1]=Math.max(forward[i][j+1],forward[i+1][j],weights[i][j]!==null?forward[i][j]+weights[i][j]:-1);
 for(let i=n-1;i>=0;i--)for(let j=m-1;j>=0;j--)backward[i][j]=Math.max(backward[i+1][j],backward[i][j+1],weights[i][j]!==null?weights[i][j]+backward[i+1][j+1]:-1);
 const best=forward[n][m],path=new Map();let i=n,j=m;
 while(i&&j){const w=weights[i-1][j-1];if(w!==null&&Math.abs(forward[i][j]-(forward[i-1][j-1]+w))<1e-8){path.set(j-1,i-1);i--;j--;}else if(forward[i-1][j]>=forward[i][j-1])i--;else j--;}
 const unmatched=[],ambiguous=[],assignments=[];
 for(let j=0;j<m;j++){
  const p=prices[j];if(!path.has(j)){unmatched.push(p.index);continue;}const i=path.get(j),alternatives=[];
  for(let k=0;k<n;k++)if(k!==i&&weights[k][j]!==null)alternatives.push(forward[k][j]+weights[k][j]+backward[k+1][j+1]);
  for(let k=0;k<=n;k++)alternatives.push(forward[k][j]+backward[k][j+1]);
  const globalMargin=best-Math.max(...alternatives);if(globalMargin<margin){ambiguous.push(p.index);continue;}
  kept[i].prices.push(p);assignments.push({price:p.index,anchors:kept[i].members.map(a=>a.index),distance:distances[i][j],global_margin:globalMargin});
 }
 const output=[];
 for(const row of kept){const a=row.rep,text=[...row.members,...row.prices].sort((a,b)=>a.x-b.x).map(b=>b.text).join(' '),observation={text,anchors:row.members.map(b=>b.index),prices:row.prices.map(b=>b.index)},labelText=label(row);
  if(row.prices.length===1&&/^\d{3,14}\s+\D/.test(labelText)&&/\d+[.,]\d{2}$/.test(labelText)&&!labelText.includes('@')&&!/[$₹£€]/.test(labelText)&&! /[-−]/.test(row.prices[0].text)){const amount=row.prices[0].text.match(/\d+[.,]\d{2}/)?.[0];if(amount)observation.price={body:labelText,amount:amount.replace(',','.')};}
  output.push([projected(a,xref),text,observation]);
 }
 for(const id of [...unmatched,...ambiguous,...[...fragments].sort((a,b)=>a-b)]){const b=boxes[id];output.push([projected(b,xref,coarse),b.text,{text:b.text,unassigned:true,box:id}]);}
 output.sort((a,b)=>a[0]-b[0]||a[1].localeCompare(b[1]));
 return {lines:output.map(x=>x[1]),observations:output.map(x=>x[2]),unmatched,ambiguous,assignments,xref,price_column:priceColumn,ignored_identifier_boxes:ignored,numeric_fragments:[...fragments].sort((a,b)=>a-b)};
}

// Only attach an orphan printed amount to a nearby product when the printed
// rate proves it, or one product occupies the same baseline with no rival.
export function resolveOrphanPrices(record,assembly){
 validRecord(record);
 const boxes=record.texts.map((text,i)=>normBox(i,text,record.boxes[i],record.scores[i]));
 const lines=[...assembly.lines],resolved=[];
 const spatialDistance=(price,observation)=>{
  const anchor=observation.anchors.map(i=>boxes[i]).sort((a,b)=>b.width-a.width)[0];
  const slope=(anchor.slope+price.slope)/2;
  return Math.abs(price.y-anchor.y-slope*(price.x-anchor.x))/Math.max(1,(anchor.h+price.h)/2);
 };
 for(const index of assembly.ambiguous){
  const price=boxes[index],match=price.text.match(/^\s*\$?(\d+[.,]\d{2})\s*$/);if(!match)continue;
  const cents=moneyValue(match[1]),arithmetic=[];
  for(let i=0;i<lines.length;i++){
   const observation=assembly.observations[i];if(!observation.anchors?.length||observation.prices?.length)continue;
   const d=spatialDistance(price,observation);if(d>1.5)continue;
   const rate=lines[i].match(/\b(\d{1,3})\s*@\s*\$?(\d+[.,]\d{2})\b/i);
   if(rate&&Math.round(Number(rate[1])*moneyValue(rate[2]))===cents)arithmetic.push({i,reason:'printed-rate',d});
  }
  let chosen=arithmetic.length===1?arithmetic[0]:null;
  if(!chosen){const spatial=[];
   for(let i=0;i<lines.length;i++){
    const observation=assembly.observations[i];if(!observation.anchors?.length||observation.prices?.length||!/[A-Za-z]{3}/.test(lines[i])||/^\d{1,2}\s*[-–]|BONUS|SUBTOTAL|TOTAL|TAX|HST|GST|PTS\b|^FINAL\s+SALE\b/i.test(lines[i])||/\b\d{1,3}\s*@\s*\$?\d+[.,]\d{2}\b/i.test(lines[i]))continue;
    const d=spatialDistance(price,observation),right=Math.max(...observation.anchors.map(k=>boxes[k].x+boxes[k].width/2));
    if(d<=0.65&&price.x-price.width/2>right)spatial.push({i,reason:'unique-spatial-product',d});
   }
   if(spatial.length===1)chosen=spatial[0];
  }
  if(!chosen)continue;
  lines[chosen.i]+=' '+match[1];
  const orphan=assembly.observations.findIndex(x=>x.box===index);if(orphan>=0)lines[orphan]='';
  resolved.push({box:index,target:chosen.i,reason:chosen.reason,distance:Math.round(chosen.d*1000)/1000});
 }
 return {lines:lines.filter(Boolean),resolved,remaining_ambiguous:assembly.ambiguous.length-resolved.length};
}

// Keep a second, evidence-linked reading of numbered receipts. Thermal tills
// often print the purchase amount on the barcode row below the product, so
// same-baseline row assembly alone can attach it to the next item. Missing or
// damaged prices remain unresolved instead of being filled from a neighbour.
export function numberedReceiptProducts(record,gutter=detectReceiptColumnGutter(record)){
 validRecord(record);
 if(!gutter)return null;
 const boxes=record.texts.map((text,i)=>normBox(i,text,record.boxes[i],record.scores[i]));
 const columns=[];
 for(const side of ['left','right']){
  const columnBoxes=boxes.filter(box=>{
   const xs=record.boxes[box.index].map(point=>point[0]);
   return side==='left'?Math.max(...xs)<gutter.x:Math.min(...xs)>gutter.x;
  });
  const localSlopes=columnBoxes.map(box=>box.slope).filter(slope=>Number.isFinite(slope)&&Math.abs(slope)<.3);
  const slope=Number.isFinite(record.baseline_slope)&&Math.abs(record.baseline_slope)<.3?record.baseline_slope:localSlopes.length?median(localSlopes):0;
  const subset=columnBoxes.map(box=>({...box,rowY:box.y-slope*box.x}));
  const amounts=subset.filter(box=>/^\s*\*?\$?\d+[.,]\d{2}\*?\s*$/.test(box.text));
  const xs=amounts.map(box=>box.x).sort((a,b)=>a-b);
  const priceX=xs[Math.floor(xs.length*.7)];
  const medianHeight=median(subset.map(box=>box.h));
  // Faint thermal decimal points can disappear while both money digits stay
  // clear. Accept a single blank only inside the independently established
  // gross-price column, and keep the literal OCR reading for review.
  const spaceDecimal=box=>/^\s*\*?\$?\d{1,4}\s\d{2}\*?\s*$/.test(box.text)&&box.score>=.9;
  const priced=subset.filter(box=>(amounts.includes(box)||spaceDecimal(box))&&Math.abs(box.x-priceX)<=Math.max(3*medianHeight,medianHeight+20)).sort((a,b)=>a.rowY-b.rowY);
  const anchors=subset.map(box=>{
   const match=box.text.match(/^\s*(\d{1,2})(?:[.>]|\s)(?:\s*[>#*$]\s*)?\s*(\S.*)$/);
   if(!match||!/[A-Za-z]{3}/.test(match[2])||/^(?:for|x|each)\b/i.test(match[2]))return null;
   return {...box,position:Number(match[1]),label:match[2].trim(),positionInferred:false};
  }).filter(Boolean).sort((a,b)=>a.rowY-b.rowY);
  // OCR may turn a zero into U on a numbered product. Recover that position
  // only when the printed positions immediately above and below bracket it.
  for(let i=0;i<anchors.length-1;i++){
   const previous=anchors[i],next=anchors[i+1],expected=previous.position+1;
   if(next.position!==expected+1||expected%10!==0)continue;
   const insert=subset.filter(box=>box.rowY>previous.rowY&&box.rowY<next.rowY&&box.x<priceX-3*medianHeight)
    .map(box=>({box,match:box.text.match(/^\s*(\d)[OU]\s+(.+)$/i)}))
    .filter(({match})=>match&&Number(match[1])===Math.floor(expected/10)&&/[A-Za-z]{4}/.test(match[2]));
   if(insert.length!==1)continue;
   const {box,match}=insert[0];anchors.splice(i+1,0,{...box,position:expected,label:match[2].trim(),positionInferred:true});i++;
  }
  // A damaged final position can lose one digit. Repair its position only
  // when its preceding printed position and the strip's sequence prove it;
  // the original OCR label remains untouched in evidence.
  for(let i=1;i<anchors.length;i++){
   const previous=anchors[i-1],current=anchors[i],expected=previous.position+1;
   if(current.position<previous.position&&String(expected).startsWith(String(current.position))&&current.label.length>=5){current.position=expected;current.positionInferred=true;}
  }
  const used=new Set(),rows=[];
  for(let i=0;i<anchors.length;i++){
   const anchor=anchors[i],previous=anchors[i-1],next=anchors[i+1];
   const before=previous?anchor.rowY-previous.rowY:next?next.rowY-anchor.rowY:4*medianHeight;
   const after=next?next.rowY-anchor.rowY:before;
   const start=anchor.rowY-.2*before,end=next?next.rowY-.1*after:anchor.rowY+.85*after;
   const candidates=priced.filter(box=>!used.has(box.index)&&box.rowY>=start&&box.rowY<end);
   const gross=candidates[0]||null;
   if(gross)used.add(gross.index);
   const rate=subset.filter(box=>box.rowY>=start&&box.rowY<end&&/\b\d{1,3}\s*[x×@]\s*\$?\d+[.,]\d{2}\b/i.test(box.text));
   const inferredDecimal=!!gross&&spaceDecimal(gross)&&!amounts.includes(gross);
   const amount=gross?(inferredDecimal?moneyValue(gross.text.trim().replace(/(\d)\s(\d{2})\*?$/,'$1.$2')):moneyValue(gross.text)):null;
   const confirmedRates=rate.filter(box=>{const match=box.text.match(/\b(\d{1,3})\s*[x×@]\s*\$?(\d+[.,]\d{2})\b/i);return match&&amount!==null&&Number(match[1])*moneyValue(match[2])===amount;});
   rows.push({position:anchor.position,positionInferred:anchor.positionInferred,label:anchor.label,rawLabel:anchor.text,
    amount:amount===null?null:(amount/100).toFixed(2),amountText:gross?.text??null,
    count:confirmedRates.length===1?Number(confirmedRates[0].text.match(/\b\d{1,3}/)[0]):null,
    rateText:confirmedRates.length===1?confirmedRates[0].text:null,
   unconfirmedRateText:confirmedRates.length===1?null:rate.length===1?rate[0].text:null,
    evidence:{label:anchor.index,amount:gross?.index??null,rate:confirmedRates.length===1?confirmedRates[0].index:null},
    warnings:[...(gross?[]:['amount-not-read']),...(inferredDecimal?['decimal-point-unread']:[]),...(gross&&gross.score<.9?['low-confidence-amount']:[]),
     ...(rate.length===1&&confirmedRates.length!==1?['rate-unconfirmed']:[]),...(anchor.positionInferred?['position-inferred']:[])]});
  }
  columns.push({side,priceX,rows});
 }
 return {columns,rows:columns.flatMap(column=>column.rows)};
}

// Keep each printed strip in its own reading order and price column. A whole
// photo can contain two receipt strips side by side, while a normal item table
// must continue through the single-column path.
export function assembleReceiptColumns(record,options){
 const gutter=detectReceiptColumnGutter(record);
 if(!gutter){const assembly=assembleSpatial(record,options),resolved=resolveOrphanPrices(record,assembly);return {lines:resolved.lines,gutter:null,columns:[{assembly,resolved}]};}
 const columns=[];
 for(const side of ['left','right']){
  const ids=record.boxes.flatMap((quad,index)=>{
   const xs=quad.map(point=>point[0]);
   return side==='left'&&Math.max(...xs)<gutter.x||side==='right'&&Math.min(...xs)>gutter.x?[index]:[];
  });
  const part={...record,texts:ids.map(index=>record.texts[index]),boxes:ids.map(index=>record.boxes[index]),scores:ids.map(index=>record.scores[index])};
  const assembly=assembleSpatial(part,options),resolved=resolveOrphanPrices(part,assembly);
  columns.push({side,ids,assembly,resolved});
 }
 return {lines:columns.flatMap(column=>column.resolved.lines),gutter,columns,numberedProducts:numberedReceiptProducts(record,gutter)};
}
