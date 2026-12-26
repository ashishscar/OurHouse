import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../',import.meta.url));
const versionPattern=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
export function receiptReaderPins(services,reader){
 const pins=[
  ['RECEIPT_OCR','receipt-reader',reader,/^ourhouse-ocr-reader-[a-f0-9]{12}$/],
  ['RECEIPT_NAME_READER','receipt-name-reader',reader.nameReview,/^ourhouse-name-stage-[a-f0-9]{12}$/]
 ];
 if(services.some(service=>service.binding==='RECEIPT_OCR_SECONDARY'))throw Error('Production cannot use an unverified alternate OCR binding');
 return pins.flatMap(([binding,config,pin,pattern])=>{
  const matches=services.filter(service=>service.binding===binding);
  if(binding==='RECEIPT_NAME_READER'&&pin===undefined&&matches.length===0)return [];
  if(!pin||matches.length!==1||matches[0].service!==pin.service||
     !pattern.test(pin.service)||!versionPattern.test(pin.version)){
   throw Error('Production '+binding+' must target its verified private service and version');
  }
  return [{config,service:pin.service,version:pin.version}];
 });
}
// Public binding IDs and flags only. Secrets remain on the existing Workers.
export function prepareDeployment(){
 const app=JSON.parse(readFileSync(path.join(root,'deployment/production.json'),'utf8'));
 const care=JSON.parse(readFileSync(path.join(root,'maintenance/wrangler.json'),'utf8'));
 const reader=JSON.parse(readFileSync(path.join(root,'deployment/receipt-reader.json'),'utf8'));
 const pins=receiptReaderPins(app.services||[],reader);
 app.main=path.resolve(root,app.main);app.assets.directory=path.resolve(root,app.assets.directory);
 care.main=path.resolve(root,'maintenance',care.main);care.account_id=app.account_id;
 mkdirSync(path.join(root,'work'),{recursive:true});
 const readerConfigs=pins.map(pin=>[pin.config,{name:pin.service,account_id:app.account_id}]);
 for(const [name,config] of [['standalone',app],['care',care],...readerConfigs])writeFileSync(path.join(root,'work/wrangler-'+name+'.json'),JSON.stringify(config,null,2)+'\n');
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url))prepareDeployment();
