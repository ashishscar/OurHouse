// Minimal JPEG header. No actual photo is needed to exercise receipt access.
export const SYNTHETIC_RECEIPT_IMAGE=Buffer.from([255,216,255,192,0,11,8,0,10,0,10,1,1,17,0,255,217]).toString('base64');
export const SYNTHETIC_RECEIPT_LINES=['QA RICE 500G $2.00','TOTAL $2.00'];
export const SYNTHETIC_RECEIPT_LABELS=[{line:0,name:'Rice',section:'pantry'}];
export const SYNTHETIC_OCR_MODE='release-check-v1';

export const syntheticReceiptAI={
 async run(_model,input){
  const parts=input.messages?.find(message=>message.role==='user')?.content;
  const image=Array.isArray(parts)?parts.find(part=>part.type==='image_url')?.image_url?.url:null;
  if(image!=='data:image/jpeg;base64,'+SYNTHETIC_RECEIPT_IMAGE||input.store!==false)throw Error('Synthetic receipt fixture required');
  const result={lines:SYNTHETIC_RECEIPT_LINES};
  if(input.response_format?.json_schema?.schema?.properties?.labels){
   result.labels=SYNTHETIC_RECEIPT_LABELS.map(({line,name,section})=>({line,shortName:name,section}));
  }
  if(!input.stream)return {response:result};
  const event='data: '+JSON.stringify({choices:[{delta:{content:JSON.stringify(result)},finish_reason:'stop'}]})+'\n\n';
  return new ReadableStream({start(controller){
   controller.enqueue(new TextEncoder().encode(event));
   controller.close();
  }});
 },
};
