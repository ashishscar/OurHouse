import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../',import.meta.url));
// Public binding IDs and flags only. Secrets remain on the existing Workers.
export function prepareDeployment(){
 const app=JSON.parse(readFileSync(path.join(root,'deployment/production.json'),'utf8'));
 const care=JSON.parse(readFileSync(path.join(root,'maintenance/wrangler.json'),'utf8'));
 const reader=JSON.parse(readFileSync(path.join(root,'deployment/receipt-reader.json'),'utf8'));
 const bound=app.services?.filter(b=>b.binding==='RECEIPT_OCR')||[];
 if(bound.length!==1||bound[0].service!==reader.service||
    !/^ourhouse-ocr-reader-[a-f0-9]{12}$/.test(reader.service)||
    !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(reader.version)){
  throw Error('Production OCR must target the verified private reader and version');
 }
 app.main=path.resolve(root,app.main);app.assets.directory=path.resolve(root,app.assets.directory);
 care.main=path.resolve(root,'maintenance',care.main);care.account_id=app.account_id;
 mkdirSync(path.join(root,'work'),{recursive:true});
 const readerConfig={name:reader.service,account_id:app.account_id};
 for(const [name,config] of [['standalone',app],['care',care],['receipt-reader',readerConfig]])writeFileSync(path.join(root,'work/wrangler-'+name+'.json'),JSON.stringify(config,null,2)+'\n');
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url))prepareDeployment();
