import test from 'node:test';
import assert from 'node:assert/strict';
import {sectionPlan,receiptLines,mergeTranscriptions,receiptPaperBounds} from '../receipts/layout.mjs';
import {pantryReceipt} from '../receipts/parser.mjs';

test('long warehouse receipt sections retain readable width and cover the whole photo',()=>{
 const plan=sectionPlan(1000,12000);assert.equal(plan.width,1800);assert.ok(plan.sections.length>10);
 assert.equal(plan.sections[0].top,0);assert.equal(plan.sections.at(-1).top+plan.sections.at(-1).height,plan.height);
 for(let i=1;i<plan.sections.length;i++)assert.equal(plan.sections[i-1].top+plan.sections[i-1].height-plan.sections[i].top,300);
 assert.throws(()=>sectionPlan(1000,60000),/too long/);
});

test('AI scales the detected receipt paper before segmenting, retaining native letter detail',()=>{
 const plan=sectionPlan(4000,6000,{ai:true,horizontalCrop:{left:1200,width:1000}});
 assert.equal(plan.scale,1);assert.equal(plan.width,1000);assert.equal(plan.height,6000);
 assert.equal(plan.sections[0].left/plan.scale,1200);
 assert.equal(plan.sections.at(-1).top+plan.sections.at(-1).height,6000);
 for(const page of plan.sections){assert.equal(page.width,1000);assert.ok(page.width*page.height<=4000000);}
 const large=sectionPlan(4000,6000,{ai:true,horizontalCrop:{left:500,width:2000}});
 assert.equal(large.width,1400);assert.equal(large.scale,.7);assert.ok(Math.abs(large.sections[0].left/large.scale-500)<1e-8);
});

test('uncertain paper bounds retain the full image and the local OCR plan stays unchanged',()=>{
 assert.deepEqual(sectionPlan(4000,6000,{ai:true}),sectionPlan(4000,6000,{ai:true,horizontalCrop:null}));
 assert.deepEqual(sectionPlan(4000,6000),sectionPlan(4000,6000,{horizontalCrop:{left:1200,width:1000}}));
 assert.throws(()=>sectionPlan(4000,6000,{ai:true,horizontalCrop:{left:3900,width:200}}),/Invalid receipt paper/);
});

test('a shadow covering one receipt column keeps the full width in either direction',()=>{
 const width=256,height=192;
 for(const shadowOnLeft of [false,true]){
  const data=new Uint8ClampedArray(width*height*4);
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
   const column=shadowOnLeft?width-1-x:x;
   const value=column<172?228:(y%18<4&&column>194&&column<236?44:139);
   const pixel=(y*width+x)*4;
   data.set([value,value,value,255],pixel);
  }
  assert.equal(receiptPaperBounds({data,width,height}),null);
 }
});

test('a 90-product Costco-style receipt pairs separated name and price columns and preserves repeated purchases',()=>{
 const plan=sectionPlan(1800,6200),words=[];
 for(let i=0;i<90;i++){
  const y=150+i*62;
  for(const [text,x,width] of [[String(100000+i),40,150],['KS TOFU',260,260],['2kg',650,100],['12.99',1500,140],['E',1670,20]])words.push({text,confidence:94,bbox:{x0:x,x1:x+width,y0:y,y1:y+30}});
 }
 const pages=plan.sections.map(section=>({section,data:{words:words.filter(w=>w.bbox.y0>=section.top&&w.bbox.y1<=section.top+section.height).map(w=>({...w,bbox:{...w.bbox,y0:w.bbox.y0-section.top,y1:w.bbox.y1-section.top}}))}}));
 const lines=receiptLines(pages),items=pantryReceipt(lines.map(line=>line.text).join('\n'));
 assert.equal(items.length,90);assert.equal(new Set(items.map(i=>i.itemNumber)).size,90);
 assert.ok(items.every(item=>item.name==='KS TOFU'&&item.qty===2&&item.unit==='kg'&&item.amount==='12.99'&&!item.pick));
});

test('SKU quantities, wrapped lines and product names beginning like payment words remain products',()=>{
 const items=pantryReceipt('2 123456 KS TOFU 400g 8.98 E\n234567 CASHEWS 1kg 19.99 E\n345678 TAXI TOY 12.99\n456789 KS OLIVE OIL\n2L 18.99 E\n999999 INSTANT SAVINGS -3.00\nSUBTOTAL 60.95\nVISA 60.95');
 assert.equal(items.length,4);assert.equal(items[0].qty,800);assert.equal(items[0].itemNumber,'123456');assert.equal(items[1].name,'CASHEWS');assert.equal(items[2].name,'TAXI TOY');
 // A pack-size continuation may still need a manual correction, but it cannot become a price or payment entry.
 assert.ok(items.every(item=>!item.name.includes('SAVINGS')&&!item.name.includes('VISA')));
});

test('real OCR word spacing around price decimals stays separate from quantities',()=>{
 const items=pantryReceipt('100001 KS BASMATI RICE 5kg 12. 99\n100002 CASHEWS 1kg 12 .99\n100003 TOFU 400g 12 . 99 E');
 assert.equal(items.length,3);assert.deepEqual(items.map(i=>i.amount),['12.99','12.99','12.99']);
 assert.deepEqual(items.map(i=>i.qty),[5,1,400]);assert.deepEqual(items.map(i=>i.name),['KS BASMATI RICE','CASHEWS','TOFU']);
});

test('overlapping sections retain different printed names even when their prices match',()=>{
 const first=['青江菜 3.99','紅蘿蔔 4.99'];
 const second=['白蘿蔔 3.99','地瓜葉 4.99'];
 assert.deepEqual(mergeTranscriptions([{lines:first},{lines:second}]).lines,[...first,...second]);
 assert.deepEqual(mergeTranscriptions([{lines:first},{lines:[...first,...second]}]).lines,[...first,...second]);
});

import {receiptQuarterTurn,receiptTilt,tiltedBounds} from '../receipts/tilt.mjs';

test('sideways labels and prices must agree on row boundaries for a quarter turn',()=>{
 const width=640,height=240,data=new Uint8ClampedArray(width*height*4),page={width,height,data};
 const marks=(top,bottom,offset=0)=>{
  for(let x=65+offset;x<580;x+=25)for(let y=top;y<bottom;y+=7){
   for(let i=x;i<x+7;i++)for(let j=y;j<y+4;j++)data.fill(20,4*(i+j*width),4*(i+j*width)+3);
  }
 };
 data.fill(250);assert.equal(receiptQuarterTurn(page),0);
 marks(30,114);assert.equal(receiptQuarterTurn(page),0);
 marks(170,194);assert.equal(receiptQuarterTurn(page),90);
 data.fill(250);marks(30,54);marks(130,214);assert.equal(receiptQuarterTurn(page),-90);
 data.fill(250);marks(30,54,12);marks(130,214);assert.equal(receiptQuarterTurn(page),0);
 assert.equal(receiptQuarterTurn({...page,width:height,height:width}),0);
});

test('text baselines determine direction, with blank and upright previews left alone',()=>{
 const width=400,height=580,data=new Uint8ClampedArray(width*height*4);
 const photo={width,height,data};
 data.fill(246);
 assert.equal(receiptTilt(photo),0);
 for(const degrees of [-18,0,13]){
  data.fill(246);
  for(let y=94;y<480;y+=18)for(let x=36;x<360;x+=9){
   if((x+y)%13===0)continue;
   const dy=Math.round((x-200)*Math.tan(degrees*Math.PI/180));
   for(let j=0;j<8;j++)for(let i=0;i<4;i++){
    const index=((y+dy+j)*width+x+i)*4;
    data.fill(24,index,index+3);
   }
  }
  assert.ok(Math.abs(receiptTilt(photo)-degrees)<=1);
 }
});

test('rotating a padded photo retains even an isolated price near an edge',()=>{
 const width=240,height=400,data=new Uint8ClampedArray(width*height*4).fill(242);
 for(let y=50;y<320;y++)for(let x=55;x<170;x++)data[4*(y*width+x)]=10;
 const p=[233,340],image={width,height,data};
 data[4*(p[1]*width+p[0])]=0;
 const {width:w,height:h,cx,cy}=tiltedBounds(image,15,image);
 const angle=-Math.PI/12,x=p[0]-width/2,y=p[1]-height/2;
 const u=x*Math.cos(angle)-y*Math.sin(angle)+cx,v=x*Math.sin(angle)+y*Math.cos(angle)+cy;
 assert.ok(u>0&&u<w&&v>0&&v<h);
 data[0]=0;
 assert.deepEqual(tiltedBounds(image,15,image),tiltedBounds(image,15));
});
