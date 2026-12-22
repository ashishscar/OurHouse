import test from 'node:test';
import assert from 'node:assert/strict';
import {refineReceiptRegions} from '../receipts/refine.mjs';

const photo={width:240,height:220};
function basket(label,h=10){
 const boxes=Array.from({length:9},(_,i)=>{
  const y=20+11*i,d=i===4?h/2:5;
  return [[20,y-d],[150,y-d],[150,y+d],[20,y+d]];
 });
 return {boxes,texts:boxes.map((_,i)=>i===4?label:'Test product'),scores:boxes.map((_,i)=>i===4?.6:.99)};
}
function reader(labels){
 return async (_,boxes)=>({boxes,texts:boxes.map((_,i)=>labels[i%labels.length]),scores:boxes.map(()=>.99)});
}
test('local reread uses just one missing baseline and requires a unique consensus',async()=>{
 const record=basket('DABL',33);
 const evidence=await refineReceiptRegions(photo,record,()=>true,reader(['DARK CHOCOLATE']));
 assert.deepEqual(evidence,[{i:4,type:'line'}]);
 assert.equal(record.texts[4],'DARK CHOCOLATE');
 assert.equal(record.texts.length,9);
 const ambiguous=basket('DABL',33);
 assert.deepEqual(await refineReceiptRegions(photo,ambiguous,()=>true,reader(['MILK CHOCOLATE','DARK CHOCOLATE'])),[]);
 assert.equal(ambiguous.texts[4],'DABL');
});
test('an extra O in a package needs two literal reads and a strong majority',async()=>{
 const record=basket('OATS 300OG');
 await refineReceiptRegions(photo,record,()=>false,()=>assert.fail('outside the assigned strip'));
 await refineReceiptRegions(photo,record,()=>true,reader(['OATS 300G','OATS 3000G']));
 assert.equal(record.texts[4],'OATS 300OG');
 await refineReceiptRegions(photo,record,()=>true,reader(['OATS 300G','OATS 30OG']));
 assert.equal(record.texts[4],'OATS 300G');
});
