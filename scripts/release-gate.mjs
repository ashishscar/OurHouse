import {createHash} from 'node:crypto';
import {readFileSync,writeFileSync,readdirSync,existsSync,mkdirSync} from 'node:fs';
import {spawn,execFileSync} from 'node:child_process';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {RELEASE} from '../launch/release.mjs';
import {prepareDeployment} from './prepare-deployment.mjs';
import {stageSmoke} from '../staging/smoke.mjs';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');process.chdir(root);
const gatePath='work/release-gate.json',wrangler='node_modules/wrangler/bin/wrangler.js',appConfig='work/wrangler-standalone.json',careConfig='work/wrangler-care.json';
const readerManifest='deployment/receipt-reader.json',readerConfig='work/wrangler-receipt-reader.json',nameReaderConfig='work/wrangler-receipt-name-reader.json';
const env={...process.env,PATH:path.dirname(process.execPath)+path.delimiter+process.env.PATH,WRANGLER_WRITE_LOGS:'false',WRANGLER_SEND_METRICS:'false'};
function files(directory){return readdirSync(directory,{withFileTypes:true}).filter(entry=>entry.name!=='.wrangler'&&entry.name!=='.DS_Store').flatMap(entry=>entry.isDirectory()?files(path.join(directory,entry.name)):[path.join(directory,entry.name)]).sort();}
const receiptReaders=()=>JSON.parse(readFileSync(readerManifest,'utf8'));
export function buildFingerprint(){const hash=createHash('sha256');for(const file of [...['dist/client','dist/server','standalone','maintenance','staging','lib','crypto','launch','recipes','receipts','ui','drizzle'].flatMap(files),'build/split-shell.mjs','scripts/release-gate.mjs','scripts/prepare-deployment.mjs',appConfig,careConfig,readerManifest,readerConfig,...(receiptReaders().nameReview?[nameReaderConfig]:[])].filter(file=>file!=='staging/build-meta.mjs'))hash.update(file).update(readFileSync(file));return hash.digest('hex');}
function state(){return existsSync(gatePath)?JSON.parse(readFileSync(gatePath)):{release:RELEASE};}
function save(value){mkdirSync('work',{recursive:true});writeFileSync(gatePath,JSON.stringify(value,null,2)+'\n');}
function command(args,{capture=false}={}){return new Promise((resolve,reject)=>{const child=spawn(process.execPath,args,{env,stdio:['ignore',capture?'pipe':'inherit','inherit']});let output='';if(capture)child.stdout.on('data',chunk=>output+=chunk);child.on('error',reject);child.on('exit',code=>code===0?resolve(output):reject(Error('Release command failed: '+args.slice(0,3).join(' '))));});}
function ready(report){if(report.release!==RELEASE||report.fingerprint!==buildFingerprint()||!report.validated||!report.stage?.passed||!Number.isFinite(Date.parse(report.stage.checkedAt))||Date.now()-Date.parse(report.stage.checkedAt)>3600000)throw Error('Run validate and stage against this exact build before uploading or promoting');}
function isolated(){const config=JSON.parse(readFileSync('staging/wrangler.json'));if(config.name!=='ourhouse-staging'||config.workers_dev!==false||config.preview_urls!==false||config.d1_databases?.[0]?.database_id==='695864ff-5edc-4090-b286-205ef76d567a'||config.d1_databases?.[0]?.database_name!=='ourhouse-staging'||config.services||config.r2_buckets||Object.keys(config.vars||{}).some(key=>/SUPABASE|GOOGLE|ACCOUNT_KEY/.test(key)))throw Error('Staging must have separate data and no production identity or secret bindings');}
async function active(config){const deployments=JSON.parse(await command([wrangler,'deployments','list','--config',config,'--json'],{capture:true}));const latest=deployments.sort((a,b)=>Date.parse(b.created_on)-Date.parse(a.created_on))[0];if(latest?.versions?.length!==1||latest.versions[0].percentage!==100)throw Error('Record an explicit rollback plan for an existing split deployment');return latest.versions[0].version_id;}
async function verifiedReader(){
 const reader=receiptReaders();
 if(await active(readerConfig)!==reader.version)throw Error('The private OCR service version changed after validation');
 if(reader.nameReview&&await active(nameReaderConfig)!==reader.nameReview.version)throw Error('The optional private name reader version changed after validation');
 return reader;
}
function sameReader(a,b){return a.service===b?.service&&a.version===b.version&&
 a.nameReview?.service===b.nameReview?.service&&a.nameReview?.version===b.nameReview?.version;}
async function upload(config){const output=await command([wrangler,'versions','upload','--config',config,'--message','OurHouse release '+RELEASE+'; staged and gated'],{capture:true});process.stdout.write(output);const id=output.match(/Version ID:\s*([a-f0-9-]{36})/i)?.[1];if(!id)throw Error('Cloudflare did not return a candidate version ID');return id;}
async function deploy(config,id,message,dry=false){if(!/^[a-f0-9-]{36}$/.test(id||''))throw Error('Invalid recorded version');await command([wrangler,'versions','deploy',id+'@100','--config',config,'--yes','--message',message,...(dry?['--dry-run']:[])]);}
export async function waitForRelease(probe,pause=ms=>new Promise(resolve=>setTimeout(resolve,ms)),attempts=8){let observed='unavailable';for(let attempt=0;attempt<attempts;attempt++){try{const response=await probe(),health=await response.json();observed=String(response.status)+' / release '+String(health.release);if(response.status===200&&health.ok===true&&health.release===RELEASE)return;}catch{}if(attempt<attempts-1)await pause(1000);}throw Error('Production health/release check failed (observed '+observed+', expected '+RELEASE+')');}
export async function publicSmoke(fetcher=fetch,{attempts=30,pause=ms=>new Promise(resolve=>setTimeout(resolve,ms))}={}){
 const origin='https://ourhouse.ashishpatelaaa0.workers.dev';
 const deadline=AbortSignal.timeout(40000);
 const readPublic=url=>fetcher(origin+url,{cache:'no-store',signal:AbortSignal.any([deadline,AbortSignal.timeout(5000)])});
 const local=readFileSync('public/app-shell.html','utf8');
 // The receipt script is served outside /assets/ and its cache version is
 // part of the URL installed clients load. Check the shell and that exact URL.
 const receiptScript=/<script\b[^>]*\ssrc="(\/ourhouse-(?:receipts|receipt-review)\.js(?:\?[^"#]*)?)"/g;
 const receiptBundles=html=>[...html.matchAll(receiptScript)].map(match=>match[1]);
 const expectedReceipt=receiptBundles(local);
 if(expectedReceipt.length!==2||!expectedReceipt[0].startsWith('/ourhouse-receipts.js')||
    !expectedReceipt[1].startsWith('/ourhouse-receipt-review.js'))throw Error('Prepared shell must reference both receipt bundles in order');
 const assets=[...new Set([...local.matchAll(/(?:src|href)="(\/assets\/[^"?]+)/g)].map(match=>match[1]))];
 assets.push(...expectedReceipt);
 const expectedAssets=assets.map(url=>[url,readFileSync('public'+new URL(url,origin).pathname)]);
 // Health, HTML and assets may reach the edge on different requests.
 for(let attempt=1;;attempt++){
  try{
   await waitForRelease(()=>readPublic('/api/health'),pause,1);
   const shell=await readPublic('/');
   if(shell.status!==200)throw Error('Production app shell was not published');
   const html=await shell.text();
   const liveReceipt=receiptBundles(html);
   if(liveReceipt.length!==expectedReceipt.length||liveReceipt.some((url,index)=>url!==expectedReceipt[index])){
    throw Error('Production receipt bundle reference does not match the prepared shell');
   }
   if(!html.includes('ourhouse-features.js')||!html.includes('ourhouse-metrics.js'))throw Error('Production startup scripts were not published');
   for(const [url,bytes] of expectedAssets){
    const remote=await readPublic(url);
    if(remote.status!==200||!Buffer.from(await remote.arrayBuffer()).equals(bytes)){
     throw Error('Production public asset integrity check failed: '+url);
    }
   }
   break;
  }catch(error){
   if(deadline.aborted||attempt>=attempts)throw error;
   await pause(1000);
  }
 }
 const rejected=await fetcher(origin+'/api/performance',{method:'POST',headers:{origin,'content-type':'application/json'},signal:AbortSignal.timeout(5000),body:JSON.stringify({metrics:[{metric:'SYNC',bucket:'FAST',count:1}]})});
 if(rejected.status!==401)throw Error('Anonymous performance mutation was not rejected');
 return {passed:true,checkedAt:new Date().toISOString(),release:RELEASE};
}
async function main(){const [mode,arg]=process.argv.slice(2);prepareDeployment();isolated();if(mode==='validate'){
  await command(['scripts/prepare-ui.mjs']);const tests=readdirSync('tests').filter(file=>file.endsWith('.test.mjs')).map(file=>'tests/'+file);await command(['--test',...tests]);await command(['node_modules/typescript/bin/tsc','--noEmit']);await command(['scripts/run-framework.mjs','build']);
  const htmlBytes=Buffer.byteLength(readFileSync('public/app-shell.html'));if(htmlBytes>90000)throw Error('Startup HTML exceeded the 90 KB budget');for(const config of [appConfig,careConfig,'staging/wrangler.json'])await command([wrangler,'deploy','--dry-run','--config',config]);const fingerprint=buildFingerprint();writeFileSync('staging/build-meta.mjs',"// Generated by the release gate; public build hash only.\nexport const stagingBuild='"+fingerprint+"';\n");save({release:RELEASE,fingerprint,validated:true,validatedAt:new Date().toISOString(),htmlBytes});console.log('Local release gates passed. Production remains unchanged.');
 }else if(mode==='stage'){const report=state();if(!report.validated||report.fingerprint!==buildFingerprint())throw Error('Validate this exact build first');report.stage=await stageSmoke(arg,fetch,report.fingerprint);save(report);console.log(JSON.stringify(report.stage));
 }else if(mode==='upload'){const report=state();ready(report);if(execFileSync('git',['status','--porcelain'],{encoding:'utf8'}).trim())throw Error('Save and package the exact source through the source workflow before upload');report.sourceCommit=execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim();report.reader=await verifiedReader();report.previous={app:await active(appConfig),care:await active(careConfig)};report.candidates={app:await upload(appConfig),care:await upload(careConfig)};delete report.rollback;save(report);console.log('Candidate versions uploaded without changing production traffic.');
 }else if(mode==='promote'){const report=state();ready(report);const reader=await verifiedReader();if(!sameReader(reader,report.reader))throw Error('Upload a candidate bound to the verified OCR services');if(report.rollback?.app!==report.previous?.app||report.rollback?.care!==report.previous?.care||!report.rollback?.checkedAt)throw Error('Verify both rollback targets before promotion');if(await active(appConfig)!==report.previous?.app||await active(careConfig)!==report.previous?.care)throw Error('Production changed after candidate upload. Review the new rollback target first');
  let careChanged=false,appChanged=false;try{careChanged=true;await deploy(careConfig,report.candidates.care,'Gated OurHouse '+RELEASE);appChanged=true;await deploy(appConfig,report.candidates.app,'Gated OurHouse '+RELEASE);report.production=await publicSmoke();save(report);console.log('Production promotion passed public smoke checks.');}catch(error){if(appChanged)await deploy(appConfig,report.previous.app,'Automatic rollback after failed release check');if(careChanged)await deploy(careConfig,report.previous.care,'Automatic rollback after failed release check');throw error;}
 }else if(mode==='rollback-check'){const report=state();if(!report.previous)throw Error('No rollback targets recorded');await deploy(appConfig,report.previous.app,'OurHouse rollback check',true);await deploy(careConfig,report.previous.care,'OurHouse rollback check',true);report.rollback={...report.previous,checkedAt:new Date().toISOString()};save(report);console.log('Both recorded rollback commands validated without changing traffic.');
 }else if(mode==='rollback'){const report=state();if(!report.previous)throw Error('No rollback targets recorded');await deploy(appConfig,report.previous.app,'OurHouse controlled rollback');await deploy(careConfig,report.previous.care,'OurHouse controlled rollback');
 }else throw Error('Use validate, stage <local-proxy-url>, upload, promote, rollback-check or rollback');}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url))main().catch(error=>{console.error(error.message);process.exitCode=1;});
