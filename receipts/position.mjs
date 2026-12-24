import {assembleSpatial} from './spatial.mjs';
import {pantryReceipt,auditReceipt} from './parser.mjs';

// Estimate the horizontal vanishing point from printed text baselines.
// Work only in OCR coordinates. Keep the original pixels and box ordering.
const median = values => {
 const ordered=values.slice().sort((a,b)=>a-b);
 const k=Math.floor(ordered.length/2);
 return ordered.length%2?ordered[k]:(ordered[k-1]+ordered[k])/2;
};
function rectify(record) {
 const anchors=[];
 for (const [i,q] of record.boxes.entries()) {
  const [tl,tr,br,bl]=q;
  const dx=(tr[0]-tl[0]+br[0]-bl[0])/2, dy=(tr[1]-tl[1]+br[1]-bl[1])/2;
  const height=(Math.hypot(tl[0]-bl[0],tl[1]-bl[1])+Math.hypot(tr[0]-br[0],tr[1]-br[1]))/2;
  if(record.scores[i]<.8||!/[\p{L}]{2}/u.test(record.texts[i])||Math.hypot(dx,dy)<height*4||dx<=0)continue;
  anchors.push({angle:Math.atan2(dy,dx),x:(tl[0]+tr[0]+bl[0]+br[0])/4,y:(tl[1]+tr[1]+bl[1]+br[1])/4});
 }
 if(anchors.length<6)return record;
 const angle=median(anchors.map(a=>a.angle));
 if(Math.abs(angle)<3*Math.PI/180||Math.abs(angle)>40*Math.PI/180)return record;
 const agreed=anchors.filter(a=>Math.abs(a.angle-angle)<5*Math.PI/180);
 if(agreed.length<6||agreed.length<anchors.length*.7)return record;
 const cx=median(agreed.map(a=>a.x)),cy=median(agreed.map(a=>a.y));
 const c=Math.cos(angle),s=Math.sin(angle);
 const rotate=([x,y])=>[(x-cx)*c+(y-cy)*s,(y-cy)*c-(x-cx)*s];
 const levels=agreed.map(a=>{
   const [u,v]=rotate([a.x,a.y]),slope=Math.tan(a.angle-angle);
   return {v:v-slope*u,slope};
 }).sort((a,b)=>a.v-b.v);
 const samples=levels.length<=24?levels:Array.from({length:24},(_,i)=>levels[Math.round((levels.length-1)*i/23)]);
 const spread=samples.at(-1).v-samples[0].v,derivatives=[];
 for (const [j,upper] of samples.entries())for (const lower of samples.slice(j+1)) {
  const d=lower.v-upper.v;
  if(d>1&&d>spread*.3)derivatives.push((lower.slope-upper.slope)/d);
 }
 const k=derivatives.length?median(derivatives):0;
 const offset=median(levels.map(a=>a.slope-k*a.v));
 const flat=record.boxes.map(q=>q.map(rotate));
 const xmin=Math.min(...flat.map(q=>Math.min(...q.map(p=>p[0])))),xmax=Math.max(...flat.map(q=>Math.max(...q.map(p=>p[0]))));
 if(Math.max(Math.abs(k*xmin),Math.abs(k*xmax))>.3)return record;
 return {...record,boxes:flat.map(q=>q.map(([u,v])=>[u+cx,(v-offset*u)/(1+k*u)+cy])),baseline_slope:0,corrected:true};
}

// Use a local estimate of printed baselines to align columns on an angled or curved sheet.
const distance=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
function weightedMedian(items,sum){
 let total=0;
 for(const item of items){total+=item.w;if(total>=sum/2)return item.slope;}
 return 0;
}
function alignPlane(record){
 const evidence=[];
 for(let i=0;i<record.boxes.length;i++){
  const [tl,tr,br,bl]=record.boxes[i],h=(distance(tl,bl)+distance(tr,br))/2;
  const dx=(tr[0]-tl[0]+br[0]-bl[0])/2,dy=(tr[1]-tl[1]+br[1]-bl[1])/2;
  const aspect=Math.hypot(dx,dy)/Math.max(h,1),angle=Math.atan2(dy,dx);
  if(record.scores[i]<.76||aspect<3||Math.abs(angle)>Math.PI/4||!/[\p{L}\d]{3}/u.test(record.texts[i]))continue;
  evidence.push({h,angle,aspect,x:(tl[0]+tr[0]+br[0]+bl[0])/4,y:(tl[1]+tr[1]+br[1]+bl[1])/4});
 }
 if(evidence.length<7)return rectify(record);
 const angle=median(evidence.map(e=>e.angle));
 const trusted=evidence.filter(e=>Math.abs(e.angle-angle)<Math.PI/15);
 if(trusted.length<7||trusted.length<.7*evidence.length)return rectify(record);
 const c=Math.cos(angle),s=Math.sin(angle),cx=median(trusted.map(e=>e.x)),cy=median(trusted.map(e=>e.y));
 const rotate=([x,y])=>[(x-cx)*c+(y-cy)*s,(y-cy)*c-(x-cx)*s];
 const anchors=trusted.map(e=>{
  const [x,y]=rotate([e.x,e.y]);
  return {x,y,slope:Math.tan(e.angle-angle),reliability:Math.min(1,e.aspect/6)};
 }).sort((a,b)=>a.slope-b.slope);
 const flat=record.boxes.map(q=>q.map(rotate)),coords=flat.flat();
 const maxX=Math.max(...coords.map(p=>p[0])),minX=Math.min(...coords.map(p=>p[0]));
 const maxY=Math.max(...coords.map(p=>p[1])),minY=Math.min(...coords.map(p=>p[1]));
 const textHeight=median(trusted.map(e=>e.h)),pitch=Math.max(textHeight*5,(maxY-minY)/48,1);
 const cols=6,rows=Math.max(2,Math.ceil((maxY-minY)/pitch)+1);
 const dx=Math.max(1,(maxX-minX)/(cols-1)),dy=Math.max(1,(maxY-minY)/(rows-1));
 const table=new Float64Array(cols*rows);
 for(let j=0;j<rows;j++)for(let i=0;i<cols;i++){
  const x=minX+i*dx,y=minY+j*dy;
  const weights=anchors.map(a=>{
   const ry=(a.y-y)/pitch,rx=(a.x-x)/Math.max(dx*2,textHeight);
   return {slope:a.slope,w:a.reliability/(1+rx*rx)/((1+ry*ry)**2)};
  });
  const middle=weightedMedian(weights,weights.reduce((n,b)=>n+b.w,0));
  let sum=0,total=0;
  for(const a of weights){
   const error=(a.slope-middle)/.022,w=a.w/((1+error*error)**2);
   sum+=a.slope*w;total+=w;
  }
  table[j*cols+i]=total?sum/total:middle;
 }
 function slope(x,y){
  const u=Math.max(0,Math.min(cols-1,(x-minX)/dx)),v=Math.max(0,Math.min(rows-1,(y-minY)/dy));
  const i=Math.min(cols-2,Math.floor(u)),j=Math.min(rows-2,Math.floor(v));
  const k=j*cols+i,fx=u-i,fy=v-j;
  return (1-fy)*(table[k]*(1-fx)+table[k+1]*fx)+fy*(table[k+cols]*(1-fx)+table[k+cols+1]*fx);
 }
 function project([x,y]){
  // Trace the observed baseline back to the same x coordinate in every column.
  const step=-x/4;
  for(let i=0;i<4;i++){
   const x0=x+step*i,mid=y+slope(x0,y)*step/2;
   y+=slope(x0+step/2,mid)*step;
  }
  return [x+cx,y+cy];
 }
 return {...record,boxes:flat.map(q=>q.map(project)),baseline_slope:0,corrected:true};
}

function evidence(assembly){
 const text=assembly.lines.join('\n'),rows=pantryReceipt(text);
 const audit=auditReceipt(text,rows);
 return {
  footer:Number(audit.subtotal)>0&&Number(audit.total)>=Number(audit.subtotal),
  balanced:!!audit.subtotal&&audit.netSum===audit.subtotal,
  verified:rows.filter(r=>Number.isFinite(r.rateQuantity)&&Number(r.unitPrice)>0&&Math.abs(r.rateQuantity*Number(r.unitPrice)-Number(r.amount))<.015).length,
  count:rows.length,
  warnings:rows.filter(r=>r.warning).length
 };
}
function orphans(rows){return rows.unmatched.length+rows.ambiguous.length;}
export function positionRows(record){
 const flat=rectify(record),base=assembleSpatial(flat);
 if(!orphans(base)||record.boxes.length>450)return base;
 const local=alignPlane(record);
 if(!local.corrected)return base;
 const before=evidence(base),candidate=assembleSpatial(local),after=evidence(candidate);
 // On a curled sheet one global slope can put the subtotal and tax on
 // loyalty rows. Require both footer headings and stronger rate evidence.
 if(!before.footer&&!before.balanced&&after.footer&&after.verified>=before.verified+2&&
    after.count>=before.count&&orphans(candidate)<=orphans(base))return candidate;
 // A page straightened before sectioning can still have a curved edge.
 // Accept a local correction only if it also recovers a priced purchase.
 if(!flat.corrected){
  if(orphans(candidate)>=orphans(base))return base;
  const recovered=after.count>before.count||
   (after.count===before.count&&after.balanced&&after.footer);
  return recovered&&after.warnings<=before.warnings&&after.verified>=before.verified?candidate:base;
 }
 let chosen=base,best=before;
 // Detector error of less than one character height across a long row can
 // change its closest price. Probe both directions on flat and curled paper.
 // Require more support from the print without adding unresolved prices.
 const xs=local.boxes.flatMap(q=>q.map(p=>p[0]));
 const span=Math.max(...xs)-Math.min(...xs);
 const height=median(local.boxes.map(q=>distance(q[0],q[3])));
 const error=Math.min(.025,.4*height/Math.max(span,1));
 for(const weight of [1,.5,0]){
  const sheet=weight===1?local:weight===0?flat:{...flat,boxes:flat.boxes.map((q,i)=>
   q.map((point,j)=>point.map((v,k)=>(v+local.boxes[i][j][k])/2)))};
  for(const slope of [0,error,-error]){
   if(!weight&&!slope)continue;
   const probe=weight===1&&slope===0?candidate:assembleSpatial({...sheet,baseline_slope:slope});
   if(orphans(probe)>=orphans(base))continue;
   const support=probe===candidate?after:evidence(probe);
   if(support.verified<before.verified||support.count<before.count||support.warnings>before.warnings)continue;
   if(slope!==0||weight!==1){
    if(support.verified<=best.verified||support.count<best.count||support.warnings>best.warnings)continue;
   }
   if(support.verified>best.verified||support.verified===best.verified&&orphans(probe)<orphans(chosen)){
    chosen=probe;best=support;
   }
  }
 }
 return chosen;
}

// Ownership is decided from the horizontal image strips before deskewing.
// Keep repeated purchases even when they have identical names and prices.
export function positionPages(pages){
 const record={boxes:[],texts:[],scores:[]};
 const alternatives=new Map();
 for(const {section,regions} of pages){
  for(const [text,score,quad,alternative] of regions){
   if(alternative)alternatives.set(record.texts.length,alternative);
   record.boxes.push(quad.map(([x,y])=>[x+(section.left||0),y+section.top]));
   record.texts.push(text);
   record.scores.push(score);
  }
 }
 if(!record.texts.length)throw Error('No product text detected. Try another photo.');
 // Limit the size of the price-assignment matrix on low-memory phones.
 if(record.texts.length>1000)return null;
 const rows=positionRows(record);
 const priceReadings=new Map(),seen=new Set();
 for(const row of rows.observations){
  if(row.prices?.length!==1)continue;
  const id=row.prices[0],price=record.texts[id],alt=alternatives.get(id);
  // Two identical labels and prices must never share a correction.
  if(seen.has(row.text)){priceReadings.delete(row.text);continue;}
  seen.add(row.text);
  if(alt&&row.text.endsWith(' '+price)&&/^\$?\d{1,4}[.,]\d{2}$/.test(price)&&
     Number.isInteger(alt[0])&&alt[0]>=0&&alt[0]<=9&&alt[1]>=.05&&alt[1]<=.5){
   priceReadings.set(row.text,{read:price.replace('$','').replace(',','.'),digit:alt[0]});
  }
 }
 // A perspective change near the bottom can leave the subtotal and
 // tax beside rewards. Only reuse the local footer when it contains
 // exactly the same tokens and independently balances the basket.
 const last=pages.at(-1).lines||[];
 const loyalty=line=>/\b\d+\s*(?:pts|points)\s*$/i.test(line);
 const subtotal=last.findIndex(line=>/^sub[ -]?total\s+\$?\s*\d+[.,]\d{2}$/i.test(line));
 if(subtotal>=2&&loyalty(last[subtotal-1])&&loyalty(last[subtotal-2])){
  const footer=last.slice(subtotal-2),start=rows.lines.lastIndexOf(footer[0]);
  const tokens=lines=>lines.join(' ').trim().split(/\s+/).sort().join(' ');
  if(start>0&&rows.lines.slice(start).some(line=>/^sub[ -]?total$/i.test(line))&&
     tokens(rows.lines.slice(start))===tokens(footer)){
   const joined=[...rows.lines.slice(0,start),...footer],audit=auditReceipt(joined.join('\n'));
   if(audit.subtotal===audit.netSum&&Number(audit.total)>=Number(audit.subtotal))return {lines:joined,uncertain:true};
  }
 }
 return {lines:rows.lines,uncertain:orphans(rows)>0,priceReadings};
}
