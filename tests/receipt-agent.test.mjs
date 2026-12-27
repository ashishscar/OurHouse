import test from 'node:test';
import assert from 'node:assert/strict';
import {readReceiptSection,validateTranscription,RECEIPT_CONSENT} from '../receipts/agent.mjs';
import {parseReceipt,auditReceipt} from '../receipts/parser.mjs';
import {mergeTranscriptions,sectionPlan,receiptLines} from '../receipts/layout.mjs';
// Synthetic JPEG header used only with the mocked inference binding.
const image=Buffer.from([255,216,255,192,0,11,8,0,10,0,10,1,1,17,0,255,217]).toString('base64');
const body={house:'synthetic-house',consent:RECEIPT_CONSENT,image};
function setup(){const state={role:'editor',house:'synthetic-house',calls:[],ai:0,over:false};const store={membership:async()=>({house:state.house,role:state.role}),rate:async()=>{},one:async(...args)=>{state.calls.push(args);return {calls:state.over?81:1};}};const env={RECEIPT_AI:{run:async(_model,input)=>{state.ai++;state.input=input;return {choices:[{finish_reason:'stop',message:{content:JSON.stringify({lines:['FLOUR 2kg','3 @ $4.00 *$12.00','TOTAL $12.00','Number of products: 3']})}}]};}}};return {state,store,env};}
test('receipt AI requires consent, membership, matching family and a bounded JPEG before inference',async()=>{
 for(const change of [{consent:''},{house:'foreign-house'},{image:'https://private.invalid/photo'},{image:'/9j/'+ 'A'.repeat(1400000)}]){const {state,store,env}=setup();await assert.rejects(()=>readReceiptSection(store,'synthetic-user',env,{...body,...change}));assert.equal(state.ai,0);}
 const {state,store,env}=setup();state.role='viewer';await assert.rejects(()=>readReceiptSection(store,'synthetic-user',env,body));assert.equal(state.ai,0);
});
test('dedicated AI has no tools or persistence and returns only validated transcription',async()=>{
 const {state,store,env}=setup(),result=await readReceiptSection(store,'synthetic-user',env,body);assert.equal(state.ai,1);assert.equal(state.input.store,false);assert.equal(state.input.tools,undefined);assert.equal(state.input.messages[1].content[1].image_url.url,'data:image/jpeg;base64,'+image);assert.equal(state.calls.length,2);assert.ok(state.calls.every(args=>!args.includes(image)&&!args.includes('synthetic-user')&&!args.includes('synthetic-house')));const items=parseReceipt(result.lines.join('\n'));assert.equal(items[0].qty,6);assert.equal(items[0].unit,'kg');assert.equal(items[0].amount,'12.00');assert.deepEqual(auditReceipt(result.lines.join('\n'),items).warnings,[]);
});
test('usage limits, revoked access, provider errors and truncated output never return a partial AI result',async()=>{
 const limited=setup();limited.state.over=true;await assert.rejects(()=>readReceiptSection(limited.store,'synthetic-user',limited.env,body),e=>e.status===429);assert.equal(limited.state.ai,0);
 const revoked=setup();revoked.env.RECEIPT_AI.run=async()=>{revoked.state.role='viewer';return {response:'{"lines":["RICE 2kg 5.00"]}'};};await assert.rejects(()=>readReceiptSection(revoked.store,'synthetic-user',revoked.env,body),e=>e.status===409);
 const broken=setup();broken.env.RECEIPT_AI.run=async()=>{throw Error('PRIVATE_CANARY');};await assert.rejects(()=>readReceiptSection(broken.store,'synthetic-user',broken.env,body),e=>!e.message.includes('PRIVATE_CANARY')&&e.code==='AI_UNAVAILABLE');
 const truncated=setup();truncated.env.RECEIPT_AI.run=async()=>({choices:[{finish_reason:'length',message:{content:'{"lines":["RICE 2kg 5.00"]}'}}]});await assert.rejects(()=>readReceiptSection(truncated.store,'synthetic-user',truncated.env,body));
 for(const value of [{lines:['']},{lines:['x'.repeat(181)]},{lines:Array(181).fill('RICE')},'not json'])assert.throws(()=>validateTranscription(value));
});
test('multi-line synthetic grocery receipt retains count × pack size, weighted purchases and starred prices',()=>{
 const text='LENTILS 10LB\n2 @ $6.00 $12.00\nFLOUR 2KG\n3 @ $4.00 *$12.00\nDRY FRUIT\n1.5 lb @ $8.00 per lb $12.00\nTOFU 250GM\n4 @ $2.00 $8.00\nGRAINS 500G\n2 @ $3.00\n$6.00\nSPECIAL SALE\nTEA 1LB $5.00\nTOTAL $55.00\nNumber of products: 13';
 const items=parseReceipt(text);assert.equal(items.length,6);assert.equal(items[0].qty,9.071847);assert.equal(items[0].unit,'kg');assert.equal(items[0].quantityDetail,'2 packs × 10 lb');assert.equal(items[1].qty,6);assert.equal(items[2].qty,.680389);assert.equal(items[3].qty,1000);assert.equal(items[4].qty,1000);assert.equal(items[4].packCount,2);assert.equal(items[5].name,'TEA');assert.deepEqual(auditReceipt(text,items).warnings,[]);assert.ok(auditReceipt(text,items.slice(0,-1)).warnings.length>=2);
});
test('AI section overlap removes only matching boundary sequences, preserving repeated purchases within sections',()=>{
 const merged=mergeTranscriptions([{lines:['TOFU 2.00','RICE 3.00','RICE 3.00','OATS 4.00']},{lines:['RICE 3.00','OATS 4.00','MILK 5.00']}]);assert.deepEqual(merged.lines,['TOFU 2.00','RICE 3.00','RICE 3.00','OATS 4.00','MILK 5.00']);assert.equal(merged.uncertain,false);
 const plan=sectionPlan(1000,30000);assert.ok(plan.sections.length>24);assert.equal(plan.sections.at(-1).top+plan.sections.at(-1).height,plan.height);
 assert.equal(parseReceipt(Array.from({length:350},(_,i)=>'PRODUCT '+String.fromCharCode(65+i%26)+' 1kg 1.00').join('\n')).length,350);
});
test('slanted native OCR lines keep distant product and amount columns on the same row',()=>{
 const lines=Array.from({length:15},(_,i)=>({words:[['PRODUCT',40,100],['RICE',200,80],['2kg',330,60],['12.99',1200,100]].map(([text,x,w])=>({text,confidence:95,bbox:{x0:x,x1:x+w,y0:100+i*70-.035*x,y1:130+i*70-.035*x}}))}));
 const result=receiptLines([{section:{top:0,width:1500,height:1500},data:{blocks:[{paragraphs:[{lines}]}]}}]);assert.equal(result.length,15);assert.equal(parseReceipt(result.map(l=>l.text).join('\n')).length,15);
});

test('streamed receipt inference emits bounded progress then one validated result, ignoring reasoning deltas',async()=>{
 const {receiptStream}=await import('../receipts/stream.mjs'),encoder=new TextEncoder(),progress=[];
 const events=[{choices:[{delta:{reasoning_content:'INTERNAL_REASONING'}}]},{choices:[{delta:{content:'{"lines":["TOFU 2.00",'}}]},{choices:[{delta:{content:'"TOTAL 2.00"]}'}}]},{choices:[{delta:{},finish_reason:'stop'}]}];
 const raw=events.map(e=>'data: '+JSON.stringify(e)+'\n\n').join('')+'data: [DONE]\n\n';
 const stream=new ReadableStream({start(c){for(let i=0;i<raw.length;i+=7)c.enqueue(encoder.encode(raw.slice(i,i+7)));c.close();}});
 assert.equal(await receiptStream(stream,n=>progress.push(n)),'{"lines":["TOFU 2.00","TOTAL 2.00"]}');assert.equal(progress.at(-1),2);
 const {state,store,env}=setup();env.RECEIPT_AI.run=async()=>new ReadableStream({start(c){c.enqueue(encoder.encode(raw));c.close();}});const response=await readReceiptSection(store,'synthetic-user',env,{...body,stream:true});const records=(await response.text()).trim().split('\n').map(JSON.parse);assert.equal(records[0].type,'progress');assert.equal(records.at(-1).type,'result');assert.equal(records.at(-1).lines.length,2);assert.ok(!records.some(r=>JSON.stringify(r).includes('INTERNAL_REASONING')));assert.equal(state.calls.length,2);
});

test('retail continuations preserve repeated weights, split pack sizes, short SKUs and net discount reconciliation',()=>{
 const text='27-PRODUCE\n(2)123456 APPLES MRJ\n1.100 kg @ $2.00/kg 2.20\n1.250 kg @ $2.00/kg 2.50\n456 FROZEN VEGETABLES\n400GM\n2 @ $3.00 $6.00\n654321 SALT3X1KG 4.00\n123456789 / 654321 1.50- H\nRegular price: $5.50\nSUB-TOTAL 13.20\nHST $0.52\nTOTAL 13.72\nShop Card 13.72\nCT Money 0.19\nChange -$1.00\nNumber of Items: 5';
 const rows=parseReceipt(text);assert.equal(rows.length,4);assert.equal(rows[0].name,'APPLES');assert.equal(rows[0].qty,1.1);assert.equal(rows[1].qty,1.25);assert.equal(rows[1].amount,'2.50');assert.equal(rows[2].qty,800);assert.equal(rows[2].itemNumber,'456');assert.equal(rows[3].qty,3);assert.equal(rows[3].packCount,1);const audit=auditReceipt(text,rows);assert.equal(audit.discounts,'1.50');assert.equal(audit.netSum,'13.20');assert.equal(audit.productCount,5);assert.deepEqual(audit.warnings,[]);
 assert.equal(parseReceipt('FLOUR $*12.00')[0].amount,'12.00');
});
test('overlapping AI sections align reflowed totals and one-character OCR variations without global deduplication',()=>{
 const merged=mergeTranscriptions([{section:{top:0,height:500},lines:['RICE $2.00','TOFU 250g $4.00','2 @ $2.00','LONG PRODUCT NAME $6.00','3 @ $2.00']},{section:{top:360,height:500},lines:['TOFU 250g','2 @ $2.00 $4.00','LONG PRODUCT NOME','3 @ $2.00 $6.00','RICE $2.00','TOTAL $14.00']}]);
 assert.equal(merged.uncertain,false);const rows=parseReceipt(merged.lines.join('\n'));assert.equal(rows.length,4);assert.deepEqual(rows.map(r=>r.qty),[1,500,3,1]);assert.equal(rows.filter(r=>r.name==='RICE').length,2);assert.deepEqual(auditReceipt(merged.lines.join('\n'),rows).warnings,[]);
});
test('bounded AI sections retain the complete frame with bounded overlap and conservative paper detection',async()=>{
 const {receiptPaperBounds}=await import('../receipts/layout.mjs');const plan=sectionPlan(720,3200,{ai:true});assert.equal(plan.sections.length,4);assert.ok(plan.sections.every(s=>s.height<=1200));assert.equal(plan.sections.at(-1).top+plan.sections.at(-1).height,plan.height);
 const width=256,height=256,data=new Uint8ClampedArray(width*height*4);for(let y=0;y<height;y++)for(let x=0;x<width;x++){const i=(y*width+x)*4,v=x>=60&&x<200?220:30;data[i]=data[i+1]=data[i+2]=v;data[i+3]=255;}
 const bound=receiptPaperBounds({data,width,height});assert.ok(bound.left<60&&bound.left+bound.width>200);assert.ok(bound.width<width);data.fill(220);assert.equal(receiptPaperBounds({data,width,height}),null);
});

test('compact product-aligned transcription preserves pack totals and discount-bearing quantity rows',()=>{
 const rows=parseReceipt('12345 TOFU 250G 2 @ $2.00 $4.00\n4011 BANANAS 1.200 kg @ $2.00/kg $2.40\nRICE 1KG $12.00\n3 @ $4.00 -$1.50\n2 FOR $7.00\nSUB-TOTAL $16.90\nTOTAL $16.90');assert.equal(rows.length,3);assert.equal(rows[0].qty,500);assert.equal(rows[0].packCount,2);assert.equal(rows[1].qty,1.2);assert.equal(rows[2].qty,3);assert.deepEqual(auditReceipt('12345 TOFU 250G 2 @ $2.00 $4.00\n4011 BANANAS 1.200 kg @ $2.00/kg $2.40\nRICE 1KG $12.00\n3 @ $4.00 -$1.50\nSUB-TOTAL $16.90\nTOTAL $16.90',rows).warnings,[]);
});

test('wrong quantity/price association is flagged rather than silently trusted',()=>{
 const wrong=parseReceipt('TOFU 250g $8.00\n3 @ $2.00\nTOTAL $8.00');assert.match(wrong[0].warning,/does not match/);assert.ok(auditReceipt('TOTAL $8.00',wrong).warnings.some(s=>s.includes('flagged')));const correct=parseReceipt('TOFU 250g $6.00\n3 @ $2.00');assert.equal(correct[0].warning,undefined);
});

test('product labels are an opt-in, bounded annotation and cannot alter the source transcription',async()=>{
 const {state,store,env}=setup();env.RECEIPT_AI.run=async(_model,input)=>{state.input=input;return {response:JSON.stringify({lines:['TEST BRAND RICE 2KG $4.00','TOTAL $4.00'],labels:[{line:0,shortName:'Rice',section:'pantry'}]})};};
 const result=await readReceiptSection(store,'synthetic-user',env,{...body,productLabels:true});assert.equal(result.lines[0],'TEST BRAND RICE 2KG $4.00');assert.equal(result.labels[0].name,'Rice');assert.ok(state.input.response_format.json_schema.schema.properties.labels);assert.equal(state.input.store,false);assert.equal(state.input.tools,undefined);
 const invalid=validateTranscription({lines:['GROCERY $2.00'],labels:[{line:3,name:'Invented',section:'pantry'},{line:0,name:'<script>',section:'pantry'},{line:0,name:'GROCERY',section:'unknown'}]});assert.deepEqual(invalid.labels,[{line:0,name:'GROCERY',section:'unknown'}]);
});

test('streamed label strings do not inflate the line progress count',async()=>{
 const {receiptStream}=await import('../receipts/stream.mjs'),encoder=new TextEncoder(),progress=[];
 const body=JSON.stringify({lines:['TEST BRAND RICE $2.00','TOTAL $2.00'],labels:[{line:0,name:'Rice',section:'pantry'}]});
 const raw='data: '+JSON.stringify({choices:[{delta:{content:body},finish_reason:'stop'}]})+'\n\n';
 const stream=new ReadableStream({start(c){c.enqueue(encoder.encode(raw));c.close();}});await receiptStream(stream,n=>progress.push(n));assert.deepEqual(progress,[2]);
});

test('an empty transcription triggers on-device fallback for streamed and ordinary reads',async()=>{
 const {store,env}=setup();
 env.RECEIPT_AI.run=async()=>({response:{lines:[],labels:[]}});
 await assert.rejects(()=>readReceiptSection(store,'synthetic-user',env,body),e=>e.code==='AI_UNAVAILABLE');
 const response=await readReceiptSection(store,'synthetic-user',env,{...body,stream:true,productLabels:true});
 const events=(await response.text()).trim().split('\n').map(JSON.parse);
 assert.equal(events.at(-1).code,'AI_UNAVAILABLE');
 assert.ok(events.every(event=>event.type!=='result'));
});
test('a named product section without line totals requests fallback instead of silently losing every product',async()=>{
 const {store,env}=setup();env.RECEIPT_AI.run=async()=>({response:JSON.stringify({lines:['BRANDX RICE 1KG','3 @ $2.00','BRANDX TEA 100G'],labels:[{line:0,shortName:'Rice',section:'pantry'},{line:2,shortName:'Tea',section:'pantry'}]})});
 await assert.rejects(()=>readReceiptSection(store,'synthetic-user',env,{...body,productLabels:true}),e=>e.code==='AI_UNAVAILABLE');
});
test('a partly priced AI section requests fallback when its own labels reveal an omitted amount',async()=>{
 const {store,env}=setup();env.RECEIPT_AI.run=async()=>({response:JSON.stringify({lines:['RICE 1KG $5.00','TEA 100G','TOTAL $5.00'],labels:[{line:0,shortName:'Rice',section:'pantry'},{line:1,shortName:'Tea',section:'pantry'}]})});
 await assert.rejects(()=>readReceiptSection(store,'synthetic-user',env,{...body,productLabels:true}),e=>e.code==='AI_UNAVAILABLE');
});

test('overlap aligns misplaced numeric item identifiers without merging repeated purchases elsewhere',()=>{
 const result=mergeTranscriptions([{section:{top:0,height:1000},lines:['RICE $2.00','4123 ROMA TOMATO MRJ $4.00','5123 GREEN PEPPER MRJ $3.00']},{section:{top:800,height:1000},lines:['ROMA TOMATO MRJ 4123 $4.00','GREEN PEPPER MRJ 5123 $3.00','RICE $2.00','TOTAL $11.00']}]);
 assert.equal(result.uncertain,false);const rows=parseReceipt(result.lines.join('\n'));assert.equal(rows.length,4);assert.equal(rows.filter(r=>r.name==='RICE').length,2);
});

test('boundary anchors keep a read product once when a neighbouring amount disagrees, without changing either amount',()=>{
 const pages=[{section:{top:0,height:1000},lines:['RICE $4.00','CHILLI $2.00','CRACKERS 400G $5.00','GINGER $3.00','BISCUITS $4.00','SALTY CRACKERS $2.00']},{section:{top:700,height:1000},lines:['CHILLI $2.00','CRACKERS 400G $5.00','GINGER $4.00','BISCUITS $2.00','OTHER SNACK $6.00','TOTAL $26.00']}];
 const merged=mergeTranscriptions(pages),rows=parseReceipt(merged.lines.join('\n'));assert.equal(rows.length,7);assert.equal(rows.filter(r=>r.name==='CHILLI').length,1);assert.equal(rows.find(r=>r.name==='GINGER').amount,'3.00');assert.equal(merged.conflicts,true);assert.equal(merged.uncertain,true);
 const repeated=mergeTranscriptions([{section:{top:0,height:1000},lines:['MILK $2.00','MILK $2.00','MILK $2.00']},{section:{top:800,height:1000},lines:['MILK $2.00','MILK $2.00','TOTAL $10.00']}]);assert.equal(repeated.uncertain,true);
});

test('an unread receipt section keeps completed products and breaks price continuity',async()=>{
 const {documentFrom}=await import('../receipts/document.mjs');
 const pages=[
  {section:{top:0,height:300},lines:['OAT FLOUR 2.49','UNFINISHED PRODUCT']},
  {section:{top:250,height:300},unread:true,lines:[]},
  {section:{top:500,height:300},lines:['12.30','DISH SOAP 1.99']}
 ];
 const draft=documentFrom(pages,{},{ai:true});
 assert.deepEqual(draft.items.map(x=>x.amount),['2.49','1.99']);
 assert.deepEqual(draft.missingSections,[2]);assert.equal(draft.ocr.sections[1].unread,true);
 assert.match(draft.warnings[0],/section 2 of 3/);
 assert.throws(()=>documentFrom([pages[1]],{},{ai:true}),/No receipt section/);
});
test('private OCR receives only JPEG bytes after consent and returns validated draft rows',async()=>{
 const {state,store,env}=setup();
 let sends=0;
 env.RECEIPT_OCR={async fetch(url,init){
  sends++;
  assert.equal(url,'https://receipt-ocr.internal/transcribe');
  assert.deepEqual(init.headers,{'content-type':'image/jpeg'});
  assert.deepEqual(init.body,Buffer.from(image,'base64'));
  return Response.json({lines:['Oats 2.49'],labels:[{line:0,shortName:'Oats',section:'pantry'}],boxes:['internal']});
 }};
 await assert.rejects(readReceiptSection(store,'editor',env,{...body,consent:''}),{code:'AI_CONSENT'});
 assert.equal(sends,0);
 const response=await readReceiptSection(store,'editor',env,{...body,productLabels:true,stream:true});
 const events=(await response.text()).trim().split('\n').map(JSON.parse);
 assert.deepEqual(events.at(-1),{type:'result',lines:['Oats 2.49'],labels:[{line:0,name:'Oats',section:'pantry'}],engine:'cloudflare-receipt-ai',model:'ourhouse-receipt-ocr'});
 assert.equal(sends,1);
 assert.equal(state.ai,0);
});

test('receipt character votes stay private and dense item codes keep the normal reread budget',async()=>{
 const {store,env}=setup();
 const names=['SAMPLE R1CE','SAMPLE F1NE RICE','SAMPLE M1LK','SAMPLE C0RN','Sample Marlow Oats'];
 const regions=names.map((label,i)=>[label,.95,[[i,0],[i+12,0],[i+12,8],[i,8]]]);
 const vote=[4,names[4].indexOf('M'),'N',.55,.43];
 const batches=[];
 env.RECEIPT_OCR={fetch:async()=>Response.json({
  lines:Array.from({length:8},(_,i)=>`${500000+i} ${names[i%names.length]} 3.99`),regions,nameVotes:[vote]
 })};
 env.RECEIPT_NAME_READER={async fetch(_url,init){
  const crops=JSON.parse(init.headers['x-receipt-quads']);
  batches.push(crops.length);
  assert.deepEqual(Object.keys(init.headers).sort(),['content-type','x-reader-lane','x-receipt-quads']);
  return Response.json({readings:crops.map(()=>['',0])});
 }};
 const result=await readReceiptSection(store,'editor',env,{...body,band:[0,10],productLabels:true});
 assert.deepEqual(batches,[4]);
 assert.equal(result.nameVotes,undefined);
});

test('private OCR errors and role changes withhold the transcript',async()=>{
 for(const scenario of ['role','invalid','unavailable']){
  const {state,store,env}=setup();
  env.RECEIPT_OCR={async fetch(){
   if(scenario==='role')state.role='viewer';
   if(scenario==='unavailable')return new Response(null,{status:429});
   return Response.json({lines:scenario==='invalid'?[]:['Oats 2.49']});
  }};
  const result=await readReceiptSection(store,'editor',env,{...body,stream:true});
  const events=(await result.text()).trim().split('\n').map(JSON.parse);
  assert.equal(events.at(-1).type,'error');
  assert.equal(events.at(-1).code,scenario==='role'?'STALE_CONTEXT':'AI_UNAVAILABLE');
  assert.ok(events.every(e=>!Array.isArray(e.lines)));
  assert.equal(state.ai,0);
 }
});
test('only an allowed lane reaches the private OCR worker for an owned section',async()=>{
 const {store,env}=setup();
 const forwarded=[];
 env.RECEIPT_OCR={async fetch(_url,init){
  forwarded.push(init.headers);
  return Response.json({lines:['Oats 2.49'],regions:[]});
 }};
 for(const readerLane of ['0',-1,2,null]){
  await assert.rejects(readReceiptSection(store,'editor',env,{...body,band:[0,15],readerLane}),{code:'AI_IMAGE'});
 }
 await assert.rejects(readReceiptSection(store,'editor',env,{...body,readerLane:0}),{code:'AI_IMAGE'});
 assert.deepEqual(forwarded,[]);
 for(const readerLane of [0,1])await readReceiptSection(store,'editor',env,{...body,band:[0,15],readerLane});
 assert.deepEqual(forwarded,[0,1].map(lane=>({'content-type':'image/jpeg','x-section-first':'0','x-section-last':'15','x-reader-lane':String(lane)})));
});

test('private reader validates section boundaries, regions and a second access check',async()=>{
 const region=['OATS',.97,[[0,3],[9,3],[9,7],[0,7]]];
 const {state,store,env}=setup();
 let calls=0,regions=[region];
 env.RECEIPT_OCR={async fetch(url,{headers,redirect}){
  calls++;assert.equal(redirect,'manual');
  assert.equal(headers['x-section-first'],'5');
  assert.equal(headers['x-section-last'],'10');
  return Response.json({lines:['OATS'],regions,extra:'discard me'});
 }};
 for(const band of [[5,5],[3,2],[-1,4],[0,1300],[1.4,9],['5',10],[0,10,30]]){
  await assert.rejects(readReceiptSection(store,'editor',env,{...body,band}),{code:'AI_IMAGE'});
 }
 assert.equal(calls,0);
 const scan=()=>readReceiptSection(store,'editor',env,{...body,band:[5,10]});
 const result=await scan();assert.deepEqual(result.regions,regions);assert.equal(result.extra,undefined);
 const price=['3.50',.95,region[2]];
 regions=[[...price,[2,.1]]];
 assert.deepEqual((await scan()).regions,regions);
 for(const invalid of [[...region,[2,.2]],[...price,[0,.2]],[...price,[10,.1]],[...price,[2,.001]],[...price,[2,.2,'extra']]]){
  regions=[invalid];await assert.rejects(scan(),{code:'AI_UNAVAILABLE'});
 }
 for(const invalid of [['<tag>',...region.slice(1)],['SOAP',2,region[2]],['OATS',.4,[[0,0],[9,0],[9,3],[0,3]]],['x',1,[[0,0]]]]){
  regions=[invalid];await assert.rejects(scan(),{code:'AI_UNAVAILABLE'});
 }
 regions=[region];
 env.RECEIPT_OCR={async fetch(){state.role='viewer';return Response.json({lines:['OATS'],regions});}};
 await assert.rejects(scan(),{code:'STALE_CONTEXT'});
});

test('an OCR cent alternative needs an exact printed subtotal and a unique product',async()=>{
 const {documentFrom}=await import('../receipts/document.mjs');
 const scan=(rows,subtotal,withTotal=true)=>{
  const lines=[...rows,['SUBTOTAL',subtotal],...(withTotal?[['TOTAL','9.20']]:[])];
  const box=(t,x,w,y)=>[t,.96,[[x,y],[x+w,y],[x+w,y+10],[x,y+10]]];
  const regions=lines.flatMap(([name,price,alternative],i)=>[box(name,10,90,20*i),[...box(price,190,35,20*i),...(alternative?[alternative]:[])]]);
  return documentFrom([{section:{top:0},regions,lines:lines.map(([t,p])=>t+' '+p)}],{},{ai:true});
 };
 const rows=[['FLOUR','3.50',[2,.12]],['SUGAR','5.00']];
 const doc=scan(rows,'8.52');
 assert.equal(doc.items[0].amount,'3.52');
 assert.deepEqual(doc.items[0].amountCorrection,{read:'3.50',reconciled:'3.52'});
 assert.equal(doc.items[0].raw,'FLOUR 3.50');
 assert.match(doc.items[0].warning,/cent digit/);
 assert.equal(doc.items[0].pick,false);
 assert.equal(scan(rows,'8.52',false).items[0].amount,'3.50');
 assert.equal(scan(rows,'8.51').items[0].amount,'3.50');
 assert.equal(scan(rows,'8.50').items[0].amount,'3.50');
 assert.equal(scan([rows[0],['SUGAR','5.00',[2,.3]]],'8.52').items[0].amount,'3.50');
 assert.equal(scan([rows[0],rows[0]],'7.02').items[0].amount,'3.50');
});

test('a physical boundary keeps separate purchases and joins label to rate across strips',async()=>{
 const {sectionBand}=await import('../receipts/layout.mjs');
 const {documentFrom}=await import('../receipts/document.mjs');
 const sections=[{top:0,height:120},{top:80,height:120}];
 assert.deepEqual(sectionBand(sections,0),[0,100]);
 assert.deepEqual(sectionBand(sections,1),[20,120]);
 const box=(text,x,y,width=70)=>[text,.99,[[x,y-4],[x+width,y-4],[x+width,y+4],[x,y+4]]];
 const pages=[
  {section:sections[0],lines:['OATS $2.50','OATS $2.50','RICE 1KG'],regions:[box('OATS',5,40),box('$2.50',140,40,30),box('OATS',5,60),box('$2.50',140,60,30),box('RICE 1KG',5,88)]},
  {section:sections[1],lines:['2 @ $3.00 $6.00','OATS $2.50'],regions:[box('2 @ $3.00',5,28),box('$6.00',140,28,30),box('OATS',5,50),box('$2.50',140,50,30)]}
 ];
 const draft=documentFrom(pages,{},{ai:true});
 assert.deepEqual(draft.items.map(x=>x.amount),['2.50','2.50','6.00','2.50']);
 assert.equal(draft.items[2].qty,2);assert.equal(draft.items[2].unit,'kg');
 assert.equal(draft.items.filter(row=>row.name==='OATS').length,3);
});

test('tilted receipt keeps the price on the same baseline as its product',async()=>{
 const {positionRows}=await import('../receipts/position.mjs');
 const record={texts:[],boxes:[],scores:[]};
 for(let i=0;i<8;i++){
  for(const [text,left,width] of [['PRODUCT '+String.fromCharCode(65+i),10,105],[(i+1)+'.00',210,30]]){
   const y=20+i*18;
   record.texts.push(text);record.scores.push(.99);
   record.boxes.push([[left,y],[left+width,y],[left+width,y+10],[left,y+10]].map(([x,h])=>[x,h+x*.23]));
  }
 }
 assert.deepEqual(positionRows(record).lines,Array.from({length:8},(_,i)=>'PRODUCT '+String.fromCharCode(65+i)+' '+(i+1)+'.00'));
});

test('concurrent private sections stay independent, release capacity on failure and never forward account data',async()=>{
 const {store,state,env}=setup();
 const started=Promise.withResolvers(),done=Promise.withResolvers();
 let primary=0,secondary=0;
 env.RECEIPT_OCR={async fetch(){
  if(++primary===1){started.resolve();await done.promise;}
  return Response.json({lines:['Brown rice 3.00']});
 }};
 env.RECEIPT_OCR_SECONDARY={async fetch(url,init){
  assert.equal(url,'https://receipt-ocr.internal/transcribe');
  assert.deepEqual(Object.keys(init.headers),['content-type']);
  assert.equal(init.body.toString('base64'),image);
  if(++secondary===1)throw Error('PRIVATE_TRAP');
  return Response.json({lines:['Green tea 2.00']});
 }};
 const slow=readReceiptSection(store,'actor',env,body);
 await started.promise;
 try{
  await assert.rejects(readReceiptSection(store,'actor',env,{...body,house:'other'}),{code:'STALE_CONTEXT'});
  await assert.rejects(readReceiptSection(store,'actor',env,{...body,consent:''}),{code:'AI_CONSENT'});
  assert.equal(secondary,0);
  await assert.rejects(readReceiptSection(store,'actor',env,body),{code:'AI_UNAVAILABLE'});
  const fast=await readReceiptSection(store,'actor',env,body);
  assert.deepEqual(fast.lines,['Green tea 2.00']);
 }finally{done.resolve();}
 assert.deepEqual((await slow).lines,['Brown rice 3.00']);
 assert.deepEqual((await readReceiptSection(store,'actor',env,body)).lines,['Brown rice 3.00']);
 assert.deepEqual([primary,secondary,state.ai],[2,2,0]);
});
