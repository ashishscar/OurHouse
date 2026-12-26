import test from 'node:test';
import assert from 'node:assert/strict';
import { documentFrom } from '../receipts/document.mjs';
import { isReceiptNameCorrection, reviewedReceiptNames, validateReceiptNameCorrections } from '../receipts/name-review.mjs';
import { secondReadReceiptNames } from '../receipts/name-selector.mjs';
import { receiptReaderPins } from '../scripts/prepare-deployment.mjs';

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

test('only a single Latin letter edit can update a product region', () => {
  assert.equal(isReceiptNameCorrection('FICTIONAL LETTVCE RICE 510G', 'FICTIONAL LETTUCE RICE 510G'), true);
  assert.equal(isReceiptNameCorrection('FRSH OAT FLOUR', 'FRESH OAT FLOUR'), true);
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
  assert.deepEqual(review.ocr, base.ocr);
  assert.deepEqual(review.items[1], base.items[1]);
  for (const field of ['raw', 'qty', 'unit', 'amount', 'section', 'pick']) {
    assert.equal(review.items[0][field], base.items[0][field]);
  }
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
});

test('a clear receipt skips the optional reader completely', async () => {
  const rows=[area('FRESH CABBAGE',10,10,115),area('4.91',210,10,32)];
  const service={fetch:async()=>assert.fail('A clear receipt must use only the primary reader')};
  assert.deepEqual(await secondReadReceiptNames(service,rows,new Uint8Array(),0),[]);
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
