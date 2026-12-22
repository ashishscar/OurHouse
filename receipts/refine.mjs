// The private recognizer returns each original quadrilateral by reference.
// Read only inside its owned band and never persist secondary crops.
const distance=(a,b)=>Math.hypot(b[0]-a[0],b[1]-a[1]);
export async function refineReceiptRegions(image,record,keep,recognize){

 const median=a=>a.sort((x,y)=>x-y)[a.length>>1];
 const boxes=record.boxes.map((q,i)=>({
  i, x:q.reduce((a,v)=>a+v[0],0)/4, y:q.reduce((a,v)=>a+v[1],0)/4,
  w:distance(q[0],q[1]),h:distance(q[0],q[3]),
  slope:(q[1][1]-q[0][1])/Math.max(1,q[1][0]-q[0][0]),q
 }));
 const evidence=[];
 if(boxes.length<7)return evidence;
 const height=median(boxes.map(b=>b.h));
 function crop(x,y,w,h,s){
  return [[-1,-1],[1,-1],[1,1],[-1,1]].map(([i,j])=>[Math.max(0,Math.min(image.width-1,x+i*w/2)),Math.max(0,Math.min(image.height-1,y+j*h/2+s*i*w/2))]);
 }
 const probes=[];
 for(const b of boxes){
  if(probes.length>=24)break;
  const text=record.texts[b.i],score=record.scores[b.i];
  // An oversized region can cover a product plus the count above it.
  // Use local line pitch only if the neighbouring baselines leave one gap.
  if(b.h>height*1.85&&b.h<height*5&&b.w>4*height&&score<.87){
   const near=boxes.filter(o=>o!==b&&Math.abs(o.y-b.y)<6*height&&o.h<height*1.55&&o.w>=height*2&&Math.abs(o.x-b.x)<b.w*.65);
   if(near.length<3)continue;
   const s=median(near.map(o=>o.slope)),h=median(near.map(o=>o.h));
   const seen=near.map(o=>o.y+s*(b.x-o.x));
   const candidates=seen.flatMap(v=>[v-h*1.09,v+h*1.09]).filter(y=>Math.abs(y-b.y)<=b.h*.5&&seen.every(y0=>Math.abs(y-y0)>h*.72));
   const centres=candidates.filter((y,i)=>candidates.findIndex(y0=>Math.abs(y-y0)<h*.5)===i);
   if(centres.length!==1)continue;
   const y=median(candidates);
   for(const [dx,dy,scale] of [[0,0,1],[.22,-.06,1.04],[.25,.06,1.04],[.33,0,.97]]){
    const q=crop(b.x+dx*h,y+dy*h,b.w,h*scale,s);
    if(probes.length<24&&keep(q))probes.push({q,b,type:'line'});
   }
  }else if(/\b\d{3,4}O(?:GM?|KG|ML|LB)\b/i.test(text)&&score<.985){
   for(const [w,h] of [[1.02,1],[1,.96],[1,1.06],[.99,1.02],[1.06,1],[1.04,.95],[1.03,.91],[1.02,1.07],[1.07,1.06],[.97,1],[1,.91]]){
    const q=crop(b.x,b.y,b.w*w,b.h*h,b.slope);
    if(probes.length<24&&keep(q))probes.push({q,b,type:'pack'});
   }
  }
 }
 if(!probes.length)return evidence;
 const result=await recognize(image,probes.map(p=>p.q));
 const grouped=new Map();
 for(const [i,q] of result.boxes.entries()){
  const p=probes.find(o=>o.q===q);
  if(!p)continue;
  const text=result.texts[i],score=result.scores[i],id=p.b.i;
  if(!grouped.has(id))grouped.set(id,[]);
  grouped.get(id).push({text,score,q,type:p.type});
 }
 for(const [i,choices] of grouped){
  const label=record.texts[i];
  // A stray O can raise the imported weight by a factor of ten. Demand
  // multiple literal reads plus strong agreement across the alternate views.
  if(choices[0].type==='pack'){
   const normal=t=>t.replace(/(\d+)O(?=(?:GM?|KG|ML|LB)\b)/i,(_,n)=>n+'0');
   const shorter=label.replace(/(\d)O(?=(?:GM?|KG|ML|LB)\b)/i,'$1');
   const strong=choices.filter(c=>c.score>.95&&normal(c.text)===shorter);
   const exact=strong.filter(c=>c.text===shorter).sort((a,b)=>b.score-a.score);
   if(exact.length>=2&&strong.length>=choices.length*.8&&exact[0].score>record.scores[i]+.02){
    record.texts[i]=shorter;record.scores[i]=exact[0].score;evidence.push({i,type:'pack'});
   }
   continue;
  }
  const matches=choices.filter(x=>x.score>.89&&choices.filter(y=>y.score>.89&&y.text===x.text).length>=2).sort((a,b)=>b.score-a.score);
  if(new Set(matches.map(c=>c.text)).size!==1)continue;
  const choice=matches[0];
  if(!choice||choice.score<record.scores[i]+.025||choice.text===label||!/[A-Z]{3}/i.test(choice.text))continue;

  if(choice.type==='line'&&choice.text.length<Math.min(label.length,6))continue;
  record.texts[i]=choice.text;record.boxes[i]=choice.q;record.scores[i]=choice.score;
  evidence.push({i,type:choice.type});
 }
 return evidence;
}
