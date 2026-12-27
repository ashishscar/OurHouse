import test from 'node:test';
import assert from 'node:assert/strict';
import { documentFrom as readDocument } from '../receipts/document.mjs';
import { reviewReceiptDocument } from '../receipts/label-document.mjs';
import { isReceiptNameCorrection, reviewedReceiptNames, validateReceiptNameCorrections } from '../receipts/name-evidence.mjs';
import { secondReadReceiptNames } from '../receipts/name-selector.mjs';
import { readReceiptLabels, receiptNameCrop } from '../receipts/glyph-reader.mjs';
import { collectNameVotes, validatedNameVotes } from '../receipts/name-votes.mjs';
import { receiptReaderPins } from '../scripts/prepare-deployment.mjs';

const documentFrom = (...args) => reviewReceiptDocument(readDocument,...args);

const area = (text, x, y, width) => [text, .96, [[x, y], [x + width, y], [x + width, y + 10], [x, y + 10]]];

test('production binds both configured receipt readers to their verified services', () => {
  const primary={service:'ourhouse-ocr-reader-0123456789ab',version:'01234567-89ab-cdef-0123-456789abcdef'};
  const nameReview={service:'ourhouse-name-stage-ba9876543210',version:'fedcba98-7654-3210-fedc-ba9876543210'};
  const primaryBinding={binding:'RECEIPT_OCR',service:primary.service};
  const nameBinding={binding:'RECEIPT_NAME_READER',service:nameReview.service};
  const pins=receiptReaderPins([primaryBinding,nameBinding],{...primary,nameReview});
  assert.deepEqual(pins,[
    {config:'receipt-reader',...primary},{config:'receipt-name-reader',...nameReview}
  ]);
  assert.equal(receiptReaderPins([primaryBinding],primary).length,1);
  assert.throws(()=>receiptReaderPins([primaryBinding,nameBinding],primary),/verified private service/);
  assert.throws(()=>receiptReaderPins([primaryBinding],{...primary,nameReview}),/verified private service/);
  assert.throws(()=>receiptReaderPins([primaryBinding,nameBinding,nameBinding],{...primary,nameReview}),/verified private service/);
  assert.throws(()=>receiptReaderPins([primaryBinding,{...nameBinding,service:primary.service}],{...primary,nameReview}),/verified private service/);
  assert.throws(()=>receiptReaderPins([primaryBinding,{...nameBinding,binding:'RECEIPT_OCR_SECONDARY'}],primary),/unverified alternate/);
});

test('a name edit preserves token boundaries and requires glyph evidence for two changes', () => {
  assert.equal(isReceiptNameCorrection('FICTIONAL LETTVCE RICE 510G', 'FICTIONAL LETTUCE RICE 510G'), true);
  assert.equal(isReceiptNameCorrection('FRSH OAT FLOUR', 'FRESH OAT FLOUR'), true);
  assert.equal(isReceiptNameCorrection('BREAD RIS3 360G', 'BREAD RISE 360G'), true);
  assert.equal(isReceiptNameCorrection('B1O LETTVCE RICE', 'BIO LETTUCE RICE'), true);
  for (const label of ['FICTIONAL LETTUCE RICE 610G', 'FICTIONAL LETTUCE RICE $510G', 'FICTIONAL LETTUCE 510G',
    'FICTIONAL LETTUCE RISE 510G', 'FICTIONAL LETTVCE RICE 510G', 'FICTIONAL LETTU CE RICE 510G']) {
    assert.equal(isReceiptNameCorrection('FICTIONAL LETTVCE RICE 510G', label), false);
  }
});

test('ambiguous and monetary region alternatives cannot replace the primary text', () => {
  const regions = [area('FICTIONAL LETTVCE RICE', 10, 10, 115), [...area('2.37', 190, 10, 30), [1, .2]]];
  const good = [0, 'FICTIONAL LETTUCE RICE'];
  assert.deepEqual(validateReceiptNameCorrections(regions, [good, [1, '2.31'], [2, good[1]]]), [good]);
  assert.deepEqual(validateReceiptNameCorrections(regions, [good, [0, 'FICTIONAL LETTYCE RICE']]), []);
  assert.deepEqual(validateReceiptNameCorrections(regions, Array(5).fill(good)), []);
});

test('app review can show a corrected name while preserving the printed source and import key', () => {
  const name = 'FICTIONAL LETTVCE RICE';
  const regions = [area(name + ' 510G', 10, 10, 115), area('2.37', 210, 10, 32),
    area('SAMPLE SOAP', 10, 30, 84), area('4.91', 210, 30, 32)];
  const page = { section: {top: 0}, regions, lines: [name + ' 510G 2.37', 'SAMPLE SOAP 4.91'] };
  const base = documentFrom([page], {}, {ai: true});
  const review = documentFrom([{...page, nameCorrections: [[0, 'FICTIONAL LETTUCE RICE 510G']]}], {}, {ai: true});
  assert.equal(review.items.length, 2);
  assert.equal(review.items[0].receiptName, 'FICTIONAL LETTUCE RICE');
  assert.equal(review.items[0].ocrName, name);
  assert.equal(review.items[0].nameSource, 'second-read');
  assert.equal(review.items[0].revisedLine, 'FICTIONAL LETTUCE RICE 510G 2.37');
  assert.deepEqual(review.ocr, base.ocr);
  assert.deepEqual(review.items[1], base.items[1]);
  for (const field of ['raw', 'qty', 'unit', 'amount', 'section', 'pick']) {
    assert.equal(review.items[0][field], base.items[0][field]);
  }
});

test('independently read glyph repairs preserve raw text, amounts and pack sizes', () => {
  const label='BROWN R1CE FLOUR 2KG';
  const page={section:{top:0},regions:[area(label,10,10,120),area('6.91',190,10,35)],lines:[label+' 6.91'],
    nameCorrections:[[0,'BROWN RICE FLOUR 2KG']]};
  const draft=documentFrom([page],{},{ai:true});
  const row=draft.items[0];
  assert.equal(row.receiptName,'BROWN RICE FLOUR');
  assert.equal(row.ocrName,'BROWN R1CE FLOUR');
  assert.equal(row.packSize,2);
  assert.equal(row.amount,'6.91');
  assert.equal(row.raw,label+' 6.91');
  assert.equal(draft.ocr.text,label+' 6.91');
});

test('legacy and glyph review share one bounded recognition request', async () => {
  const regions=[area('FRESH LETTVCE',10,10,115),area('BROWN R1CE FLOUR 2KG',10,30,120),area('6.91',190,30,35)];
  const jpeg=new Uint8Array([255,216,255,217]);
  const calls=[];
  const service={async fetch(url,init){
    calls.push({url,init});
    const quads=JSON.parse(init.headers['x-receipt-quads']);
    const readings=quads.map(quad=>quad[0][1]===10?['FRESH LETTUCE',.98]:['BROWN RICE FLOUR 2KG',.98]);
    return Response.json({readings});
  }};
  const results=await readReceiptLabels(service,regions,jpeg,1);
  assert.equal(calls.length,1);
  assert.equal(calls[0].init.body,jpeg);
  assert.deepEqual(new Map(results),new Map([[0,'FRESH LETTUCE'],[1,'BROWN RICE FLOUR 2KG']]));
  service.fetch=async()=>Response.json({readings:[['BROWN RICE FLOUR 3KG',.99]]});
  assert.deepEqual(await readReceiptLabels(service,[regions[1]],jpeg,1),[[0,'BROWN RICE FLOUR 2KG']]);
  service.fetch=async()=>Response.json({readings:[['Emberline OAT FLOUR',.99]]});
  assert.deepEqual(await readReceiptLabels(service,[area('Emberl1ne OAT FLOUR',10,10,135)],jpeg,1),[[0,'Emberline OAT FLOUR']]);
  service.fetch=async()=>Response.json({readings:[['SAMPLE T1SSUE PAPER TDWELS',.99]]});
  assert.deepEqual(await readReceiptLabels(service,[area('SAMPLE T1SSUE PAPER TOWELS',10,10,135)],jpeg,1),[]);
});

test('a weak primary character needs independent confirmation and keeps the existing crops', async context => {
  const mixed=['A1MOND MILK','BROWN R1CE','0ATS FLOUR','B1SCUIT'];
  const target='Sample Marlow Oats 2KG';
  const regions=[...mixed,target].map((label,index)=>area(label,10,10+15*index,130));
  const position=target.indexOf('M');
  const supplied=collectNameVotes(regions,regions.map((_,i)=>i===4?[[position,.55,[['N',.43]]]]:[]));
  assert.equal(supplied.length,1);
  assert.deepEqual(validatedNameVotes(regions,[[4,position,'D',.55,.43],[4,position,'N',.55,2]]),[]);
  const calls=[];
  const service={async fetch(_url,request){
    const crops=JSON.parse(request.headers['x-receipt-quads']);
    calls.push({lane:request.headers['x-reader-lane'],crops});
    return Response.json({readings:crops.map(quad=>{
      const index=Math.round((quad[0][1]-10)/15);
      return [index===4?'Sample Narlow Oats 2KG':regions[index][0],.99];
    })});
  }};
  const frame={width:160,height:120};
  const base=await readReceiptLabels(service,regions,new Uint8Array(),0,frame);
  const revised=await readReceiptLabels(service,regions,new Uint8Array(),0,frame,supplied);
  assert.equal(calls.length,3);
  assert.deepEqual(calls[0],calls[1]);
  assert.equal(calls[2].lane,'2');
  assert.deepEqual(calls[2].crops,[regions[4][2]]);
  assert.deepEqual(base,[]);
  assert.deepEqual(revised,[[4,'Sample Narlow Oats 2KG']]);

  context.mock.timers.enable({apis:['setTimeout']});
  const completed=service.fetch;
  let focusSignal;
  service.fetch=(_url,request)=>{
    if(request.headers['x-reader-lane']==='2'){
      focusSignal=request.signal;
      return new Promise(()=>{});
    }
    const crops=JSON.parse(request.headers['x-receipt-quads']);
    if(!crops.some(quad=>quad[0][1]===10))return completed(_url,request);
    return Promise.resolve(Response.json({readings:crops.map(quad=>{
      const index=Math.round((quad[0][1]-10)/15);
      return [index===0?'ALMOND MILK':regions[index][0],.99];
    })}));
  };
  const fallback=readReceiptLabels(service,regions,new Uint8Array(),0,frame,supplied);
  await Promise.resolve();
  assert.ok(focusSignal);

  context.mock.timers.tick(950);
  assert.equal(focusSignal.aborted,true);
  assert.deepEqual(await fallback,[[0,'ALMOND MILK']]);

});

test('name review rejects a changed amount, quantity, category, exclusion or row order', () => {
  const a={name:'LETTvCE RICE',receiptName:'LETTvCE RICE',raw:'LETTvCE RICE 1.28',qty:2,amount:'1.28',section:'kitchen'};
  const b={...a,name:'LETTuCE RICE',receiptName:'LETTuCE RICE',raw:'LETTuCE RICE 1.28'};
  const other={name:'SOAP',receiptName:'SOAP',raw:'SOAP 7.31',qty:2,amount:'7.31',section:'household'};
  assert.equal(reviewedReceiptNames([a],[b])[0].receiptName,b.receiptName);
  for (const change of [{qty:1},{amount:'3.37'},{section:''},{excludedFromPantry:true}]) {
    assert.deepEqual(reviewedReceiptNames([a],[{...b,...change}]),[a]);
  }
  assert.deepEqual(reviewedReceiptNames([a,other],[other,b]),[a,other]);
  assert.deepEqual(reviewedReceiptNames([a,other],[b,{...other,amount:'8.31'}]),[
    {...a,name:b.name,receiptName:b.receiptName,ocrName:a.receiptName,nameSource:'second-read',revisedLine:b.raw},other
  ]);
  const short={...a,name:'Fruit drink',receiptName:'DRINK ABC',raw:'DRINK ABC 1.28'};
  const revised={...short,receiptName:'DRINK ACC',raw:'DRINK ACC 1.28'};
  assert.equal(reviewedReceiptNames([short],[revised])[0].receiptName,'DRINK ACC');
  assert.deepEqual(reviewedReceiptNames([short],[{...revised,name:'Different fruit drink'}]),[short]);
});

test('secondary OCR can restore a word boundary and collapse a duplicated glyph without changing amounts', async () => {
  const merged=area('Midnightmarket',10,10,115),duplicate=area('SAMPLE FRO0ZEN PEAS 4.91',10,30,120);
  const service={async fetch(_url,init){
    const readings=JSON.parse(init.headers['x-receipt-quads']).map(quad=>quad[0][1]===10?
      ['Midnight market',.98]:['SAMPLE FROZEN PEAS 4.91',.98]);
    return Response.json({readings});
  }};
  const result=await readReceiptLabels(service,[merged,duplicate],new Uint8Array(),0);
  assert.deepEqual(new Map(result),new Map([[1,'SAMPLE FROZEN PEAS 4.91'],[0,'Midnight market']]));
  assert.equal(isReceiptNameCorrection('MIDNIGHTMARKET 4.91','MIDNIGHT MARKET 3.91'),false);
});

test('a name crop leaves room for clipped characters and stays within the JPEG', () => {
  const [, , quad]=area('SAMPLE',1,1,80);
  const frame={width:82,height:25};
  const [a,b,c,d]=receiptNameCrop(quad,frame);
  assert.deepEqual([a,b],[[0,0],[81,0]]);
  assert.ok(c[1]>11&&d[1]>11);
  assert.ok([a,b,c,d].every(([x,y])=>x>=0&&x<frame.width&&y>=0&&y<frame.height));
});
test('a clear receipt skips the optional reader completely', async () => {
  const rows=[area('FRESH CABBAGE',10,10,115),area('4.91',210,10,32)];
  let requests=0;
  const service={fetch:async()=>{requests++;return new Response(null,{status:503});}};
  assert.deepEqual(await secondReadReceiptNames(service,rows,new Uint8Array(),0),[]);
  assert.equal(requests,0,'a clear receipt must use only the primary reader');
});

test('an uncertain name sends only the JPEG and bounded coordinates to the optional reader', async () => {
  const article=area('FICTIONAL LETTVCE RICE 510G 2.37',10,10,131);
  const jpeg=new Uint8Array([255,216,255,217]);
  const rows=[article,area('SAMPLE SOAP',10,30,84),area('4.91',210,30,32)];
  const service={async fetch(url,init){
    assert.equal(url,'https://receipt-secondary.internal/recognize');
    assert.equal(init.body,jpeg);
    assert.deepEqual(init.headers,{'content-type':'image/jpeg','x-reader-lane':'1','x-receipt-quads':JSON.stringify([article[2]])});
    return Response.json({readings:[['FICTIONAL LETTUCE RICE 510G 2.37',.99]]});
  }};
  assert.deepEqual(await secondReadReceiptNames(service,rows,jpeg,1),[[0,'FICTIONAL LETTUCE RICE 510G 2.37']]);
  service.fetch=async()=>Response.json({readings:[['FICTIONAL LETTUCE RICE 610G 2.37',.99]]});
  assert.deepEqual(await secondReadReceiptNames(service,rows,jpeg,1),[]);
  service.fetch=async()=>new Response(null,{status:503});
  assert.deepEqual(await secondReadReceiptNames(service,rows,jpeg,1),[]);
});

test('the primary result does not wait for an unresponsive name reader', async context => {
  context.mock.timers.enable({apis:['setTimeout']});
  let signal;
  const service={fetch(_url,request){signal=request.signal;return new Promise(()=>{});}};
  const rows=[area('FICTIONAL LETTVCE RICE',10,10,131)];
  const read=secondReadReceiptNames(service,rows,new Uint8Array(),0);
  context.mock.timers.tick(1200);
  assert.deepEqual(await read,[]);
  assert.equal(signal.aborted,true);
});
