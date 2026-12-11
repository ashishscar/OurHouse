import {sectionPlan,receiptPaperBounds} from './layout.mjs';
// Draw one high-resolution strip at a time: a long receipt never gets squeezed
// into a tiny full-page image or allocated as one enormous output canvas.
export async function prepareReceipt(file,signal,options={}){
 if(!file||file.size>15*1024*1024||file.type&&!file.type.startsWith('image/'))throw Error('Choose a receipt image under 15 MB.');
 const image=new Image(),url=URL.createObjectURL(file);
 const release=()=>{image.onload=image.onerror=null;image.src='';URL.revokeObjectURL(url);};
 try{await ReceiptScanner.deadline(new Promise((resolve,reject)=>{image.onload=resolve;image.onerror=()=>reject(Error('This photo could not be opened. Try a JPEG or PNG.'));image.src=url;}),12000,signal,release);
  const source={width:image.naturalWidth||image.width,height:image.naturalHeight||image.height};if(source.width*source.height>40000000)throw Error('This photo is too large to process safely. Use closer photos of shorter receipt sections.');
  let horizontalCrop=null;
  if(options.ai){const sample=document.createElement('canvas');sample.width=256;sample.height=Math.max(1,Math.min(2048,Math.round(source.height*256/source.width)));try{const ctx=sample.getContext('2d',{willReadFrequently:true});if(ctx){ctx.drawImage(image,0,0,sample.width,sample.height);const bound=receiptPaperBounds(ctx.getImageData(0,0,sample.width,sample.height));if(bound){const left=Math.max(0,Math.floor(bound.left*source.width/256)),right=Math.min(source.width,Math.ceil((bound.left+bound.width)*source.width/256));horizontalCrop={left,width:right-left};}}}finally{sample.width=sample.height=1;}}
  const plan=sectionPlan(source.width,source.height,{...options,horizontalCrop});
  return {source,plan,release,async page(index){
   if(signal?.aborted)throw Error('Scan cancelled.');const section=plan.sections[index],canvas=document.createElement('canvas');canvas.width=section.width;canvas.height=section.height;
   try{
    const context=canvas.getContext('2d');if(!context)throw Error('Photo processing is unavailable on this device.');context.fillStyle='#fff';context.fillRect(0,0,canvas.width,canvas.height);context.drawImage(image,section.left/plan.scale,section.top/plan.scale,section.width/plan.scale,section.height/plan.scale,0,0,canvas.width,canvas.height);
    return await ReceiptScanner.deadline(new Promise((resolve,reject)=>canvas.toBlob(value=>value?resolve(value):reject(Error('Photo processing failed.')),options.ai?'image/jpeg':'image/png',0.9)),10000,signal);
   }finally{canvas.width=canvas.height=1;}
  }};
 }catch(error){release();throw error;}
}
