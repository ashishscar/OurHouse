import test from 'node:test';
import assert from 'node:assert/strict';
import {readLocalSections} from '../receipts/local.mjs';

test('long local receipt preserves physical order when parallel OCR finishes out of order',async()=>{
 const completed=[],terminated=[],started=[];
 let activePages=0,peakActivePages=0;
 const read=await readLocalSections([0,1,2,3,4,5],{
  concurrency:2,
  createWorker:async()=>({terminate:async()=>terminated.push(true)}),
  preparePage:async index=>{peakActivePages=Math.max(peakActivePages,++activePages);return 'LINE '+index;},
  readPage:async(_worker,index,text)=>{
   started.push(index);await new Promise(resolve=>setTimeout(resolve,index%2?1:10));
   activePages--;completed.push(index);return {text};
  }
 });
 assert.equal(terminated.length,2);
 assert.notDeepEqual(completed,[0,1,2,3,4,5]);
 assert.deepEqual(read.map(page=>page.text),['LINE 0','LINE 1','LINE 2','LINE 3','LINE 4','LINE 5']);
 assert.equal(new Set(started).size,6);
 assert.equal(peakActivePages,2);
});

test('a failed section returns no partial receipt and releases every OCR worker',async()=>{
 const terminated=[];
 await assert.rejects(()=>readLocalSections([0,1,2,3],{
  concurrency:2,
  createWorker:async()=>({terminate:async()=>terminated.push(true)}),
  readPage:async(_worker,index)=>{if(index===1)throw Error('unreadable section');await new Promise(resolve=>setTimeout(resolve,2));return index;}
 }),/unreadable section/);
 assert.equal(terminated.length,2);
});

test('only the first requested section is prepared while the local worker starts',async()=>{
 const warmup=Promise.withResolvers(),firstImage=Promise.withResolvers();
 const preparations=[],reads=[];let workerStarted=false,terminated=0;
 const scan=readLocalSections([2,5],{
  createWorker:()=>{workerStarted=true;return warmup.promise;},
  preparePage:index=>{
   preparations.push(index);
   return index===2?firstImage.promise:'section '+index;
  },
  readPage:(_worker,index,image)=>{reads.push(index);return image;}
 });
 await Promise.resolve();
 assert.equal(workerStarted,true);
 assert.deepEqual(preparations,[2]);
 assert.deepEqual(reads,[]);
 firstImage.resolve('section 2');
 warmup.resolve({terminate:()=>{terminated++;}});
 assert.deepEqual(await scan,['section 2','section 5']);
 assert.deepEqual(preparations,[2,5]);
 assert.deepEqual(reads,[2,5]);
 assert.equal(terminated,1);
});

test('a first image encoding failure during startup stays the original error and releases the worker',async()=>{
 const warmup=Promise.withResolvers(),firstImage=Promise.withResolvers();
 const failed=Error('first receipt section did not encode');
 let terminated=0,reads=0;
 const scan=readLocalSections([0,1],{
  createWorker:()=>warmup.promise,
  preparePage:()=>firstImage.promise,
  readPage:()=>{reads++;}
 });
 const rejected=assert.rejects(scan,error=>error===failed);
 await Promise.resolve();
 firstImage.reject(failed);
 await Promise.resolve();
 warmup.resolve({terminate:()=>{terminated++;}});
 await rejected;
 assert.equal(reads,0);
 assert.equal(terminated,1);
});

test('worker startup timeout can return while the first encode is still pending',async()=>{
 const warmup=Promise.withResolvers(),firstImage=Promise.withResolvers();
 const timedOut=Error('receipt reader startup timed out');
 let reads=0;
 const scan=readLocalSections([0,1],{
  createWorker:()=>warmup.promise,
  preparePage:()=>firstImage.promise,
  readPage:()=>{reads++;}
 });
 const rejected=assert.rejects(scan,error=>error===timedOut);
 await Promise.resolve();
 warmup.reject(timedOut);
 await rejected;
 firstImage.reject(Error('finished after startup failed'));
 assert.equal(reads,0);
});

test('cancel during the first encode stops OCR and releases the worker',async()=>{
 const controller=new AbortController();
 const firstImage=Promise.withResolvers(),encodeStarted=Promise.withResolvers();
 let terminated=0,reads=0;
 const scan=readLocalSections([0,1],{
  signal:controller.signal,
  createWorker:async()=>({terminate:()=>{terminated++;}}),
  preparePage:index=>{encodeStarted.resolve();assert.equal(index,0);return firstImage.promise;},
  readPage:()=>{reads++;}
 });
 const rejected=assert.rejects(scan,/Scan cancelled/);
 await encodeStarted.promise;
 controller.abort();
 firstImage.resolve('completed after cancellation');
 await rejected;
 assert.equal(reads,0);
 assert.equal(terminated,1);
});
