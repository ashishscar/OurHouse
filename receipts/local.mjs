// Read long receipts with a bounded worker pool. Results retain physical
// section order even when OCR finishes out of order.
export async function readLocalSections(indices,{createWorker,preparePage,readPage,onProgress,signal,concurrency=1}){
 if(!Array.isArray(indices)||indices.some(i=>!Number.isInteger(i)||i<0)||typeof createWorker!=='function'||typeof readPage!=='function'||!Number.isInteger(concurrency)||concurrency<1||concurrency>2)throw Error('Invalid local receipt reader');
 if(preparePage!==undefined&&typeof preparePage!=='function')throw Error('Invalid local receipt page preparation');
 const results=new Map(),workers=[];let cursor=0,failed=null;
 const ensureReading=()=>{if(signal?.aborted)throw Error('Scan cancelled.');};
 // Overlap just one image encode with OCR startup. The worker lanes still
 // prepare other pages one at a time, keeping the same limit on active images.
 let firstPage=indices.length&&preparePage&&!signal?.aborted?Promise.resolve().then(()=>{
  ensureReading();return preparePage(indices[0]);
 }):null;
 // Startup can fail before any worker takes the first page.
 firstPage?.catch(()=>{});
 const run=async()=>{
  try{
   ensureReading();
   const worker=await createWorker();workers.push(worker);
   while(cursor<indices.length&&!failed){
    ensureReading();
    const position=cursor++,index=indices[position];onProgress?.(index,results.size,indices.length);
    let page;
    if(preparePage){
     const prefetched=position===0?firstPage:null;
     if(position===0)firstPage=null;
     page=await (prefetched||preparePage(index));
     ensureReading();
     if(failed)return;
    }
    const result=await readPage(worker,index,page);
    ensureReading();
    results.set(index,result);
    onProgress?.(index,results.size,indices.length);
   }
  }catch(error){failed??=error;}
 };
 try{
  await Promise.all(Array.from({length:Math.min(concurrency,indices.length)},run));
  if(failed)throw failed;
  return indices.map(index=>results.get(index));
 }finally{
  firstPage=null;
  await Promise.allSettled(workers.map(worker=>worker?.terminate?.()));
 }
}
