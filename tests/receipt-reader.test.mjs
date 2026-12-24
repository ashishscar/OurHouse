import test from 'node:test';
import assert from 'node:assert/strict';
import {decodeLabel,readProductText} from '../receipts/reader.mjs';
import {identifyReceiptItems} from '../receipts/identity.mjs';
import {pantryReceipt} from '../receipts/parser.mjs';

test('a single supported letter can repair a grocery word without guessing codes, amounts or sizes',()=>{
 const vote=(index,p=.25)=>[index,.7,[['O',p]]];
 assert.equal(decodeLabel('C0FFEE 200G 2.00',[vote(1),vote(8),vote(15)]),'COFFEE 200G 2.00');
 assert.equal(decodeLabel('Fr0zen',[vote(2)]),'Frozen');
 assert.equal(decodeLabel('BATHRO0M TISSUE',[vote(6)]),'BATHROOM TISSUE');
 assert.equal(decodeLabel('C0FFEE',[vote(1,.001)]),'C0FFEE');
 assert.equal(decodeLabel('C0FFEE',[]),'C0FFEE');
 assert.equal(decodeLabel('M0DEL',[vote(1)]),'M0DEL');
 assert.equal(decodeLabel('500ML',[vote(1)]),'500ML');
 assert.equal(decodeLabel('T0MAT0',[vote(1),vote(5)]),'T0MAT0');
 assert.equal(decodeLabel('COFFEE 4.10',[vote(10)]),'COFFEE 4.10');
});

const image={width:600,height:250};
const quad=(x,y)=>[[x,y],[x+190,y+8],[x+190,y+28],[x,y+20]];
const record=(a,b,votes=[])=>({texts:[a,b],boxes:[quad(10,35),quad(340,45)],vote:[votes,[]]});
const reread=(value,n=5)=>async (_image,boxes)=>{
 assert.ok(boxes.length<=20);
 assert.ok(boxes.flat().every(([x,y])=>x>=0&&x<image.width&&y>=0&&y<image.height));
 return {boxes,texts:boxes.map((_,i)=>i<n?value:'no match'),scores:boxes.map(()=>.975)};
};
const keep=()=>true;
test('damaged gram units need model support, context and independent reads',async()=>{
 const label='5 *4703 FARINA',votes=[[6,.7,[['G',.25]]]],fixed='5 *470G FARINA';
 const r=record(label,'TEST 750G',votes);
 await readProductText(image,r,keep,reread(fixed,2));
 assert.equal(r.texts[0],fixed);
 for(const [context,support,limit,band] of [['TEST 750G',votes,1,keep],['TEST 750G',[],3,keep],
  ['TEST 750G',votes,4,()=>false],['CODE 1325',votes,5,keep]]){
  const check=record(label,context,support);
  await readProductText(image,check,band,reread(fixed,limit));
  assert.equal(check.texts[0],label);
 }
 const other=record(label,'TEST 750G',votes);
 await readProductText(image,other,keep,reread('5 *570G FARINA'));
 assert.equal(other.texts[0],label);
});
test('a missing litre suffix requires a separate price aligned with that product',async()=>{
 for(const [paid,y,expected] of [['3.90 A',45,true],['3.90 A',88,false],['250G',45,false]]){
  const sample=record('TEST NECTAR 0,75',paid);
  sample.boxes[1]=quad(340,y);
  await readProductText(image,sample,keep,reread('NECTAR 0,75l'));
  assert.equal(sample.texts[0],expected?'TEST NECTAR 0,75l':'TEST NECTAR 0,75');
 }
 const cash=record('TOTAL 0.25','1.50');
 await readProductText(image,cash,keep,()=>assert.fail('no probing totals'));
});
test('a blurred pack prefix requires an explicit full weight on multiple crops',async()=>{
 for(const [reading,n,expected] of [['850G',3,'850G'],['850G',1,'B50G'],['350G',4,'B50G']]){
  const r=record('TEST LENTILS B50G','1.29');
  await readProductText(image,r,keep,reread(reading,n));
  assert.equal(r.texts[0],'TEST LENTILS '+expected);
 }
});
test('manufacturer suggestions preserve the label and stay unselected until checked',()=>{
 const label='Lieken Urkorn Fitnessbrot 50O G';
 const [r]=identifyReceiptItems(pantryReceipt(label+' 3.50'));
 assert.deepEqual([r.name,r.qty,r.unit,r.receiptName,r.quantitySource],['Fitnessbrot',500,'g',label,'catalog']);
 assert.equal(r.quantityKnown,false);
 assert.equal(r.pick,false);
 assert.match(r.warning,/Check your pack/);
 for(const printed of ['Test Bakery Fitnessbrot 50O G','Lieken Urkorn Fitnessbrot 40O G','Lieken Urkorn Fitnessbrot 450G','Lieken Urkorn Fitnessbrot']){
  const [other]=identifyReceiptItems(pantryReceipt(printed+' 3.50'));
  assert.equal(other.quantitySource,undefined);
 }
});
test('a parsed centilitre size preserves the original label and the alcohol exclusion',()=>{
 const [row]=identifyReceiptItems(pantryReceipt('33CL LA FLAQUE IPA 3.49'));
 assert.deepEqual([row.receiptName,row.qty,row.unit,row.excludedFromPantry],['33CL LA FLAQUE IPA',330,'ml',true]);
});
test('product word rereads preserve every other printed token and numeric field',async()=>{
 const label='FR0ZEN CARROTS 750G 3.29';
 const repaired='FROZEN CARROTS 750G 3.29';
 const good=record(label,'750G');
 await readProductText(image,good,keep,reread(repaired,2));
 assert.equal(good.texts[0],repaired);
 for(const [candidate,n] of [[repaired,1],['FROZEN CARROTS 750G 3.89',4],['FROZEN CARROTS 350G 3.29',4]]){
  const item=record(label,'750G');
  await readProductText(image,item,keep,reread(candidate,n));
  assert.equal(item.texts[0],label);
 }
 const code=record('FR0ZEN 750G','3.29');
 await readProductText(image,code,keep,()=>assert.fail('an isolated code is not a product'));
 assert.equal(code.texts[0],'FR0ZEN 750G');
});
