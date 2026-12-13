import test from 'node:test';import assert from 'node:assert/strict';import {Miniflare} from 'miniflare';import {readFileSync,readdirSync} from 'node:fs';
import {stagingWorker} from '../staging/worker.mjs';import {stageSmoke} from '../staging/smoke.mjs';
import {RELEASE} from '../launch/release.mjs';
test('receipt release checks reject staging without a confirmed synthetic reader before opening accounts',async()=>{
 let requests=0;
 await assert.rejects(()=>stageSmoke('http://127.0.0.1',async url=>{
  requests++;
  assert.equal(new URL(url).pathname,'/__qa/meta');
  return Response.json({staging:true,release:RELEASE,identity:'synthetic-only',publicRoutes:false});
 }),/synthetic receipt OCR/);
 assert.equal(requests,1);
});
test('private staging fails closed without its separate database marker and passes the complete synthetic release gate',async()=>{
 const worker=stagingWorker();assert.equal((await worker.fetch(new Request('http://127.0.0.1/'),{DB:{prepare(){assert.fail('A non-staging worker cannot access data');}}})).status,404);assert.equal((await worker.fetch(new Request('http://127.0.0.1/'),{OURHOUSE_STAGING:'isolated'})).status,503);
 const config=JSON.parse(readFileSync(new URL('../staging/wrangler.json',import.meta.url)));assert.equal(config.workers_dev,false);assert.equal(config.preview_urls,false);assert.notEqual(config.d1_databases[0].database_id,'695864ff-5edc-4090-b286-205ef76d567a');for(const key of ['r2_buckets','services'])assert.equal(config[key],undefined);assert.ok(!Object.keys(config.vars).some(key=>/SUPABASE|GOOGLE|ACCOUNT_KEY/.test(key)));
 await assert.rejects(()=>stageSmoke('https://ourhouse.ashishpatelaaa0.workers.dev'),/local private-worker proxy/);
 const mf=new Miniflare({modules:true,script:'export default {fetch(){return new Response("QA")}}',compatibilityDate:'2026-05-15',d1Databases:['DB'],cf:false});
 try{const db=await mf.getD1Database('DB');for(const file of readdirSync(new URL('../drizzle/',import.meta.url)).filter(f=>f.endsWith('.sql')).sort())for(const sql of readFileSync(new URL('../drizzle/'+file,import.meta.url),'utf8').split('--> statement-breakpoint'))if(sql.trim())await db.prepare(sql).run();await db.exec(readFileSync(new URL('../staging/database.sql',import.meta.url),'utf8'));
  let providerCalls=0;
  const env={DB:db,OURHOUSE_STAGING:'isolated',OURHOUSE_ACCOUNT_SIGNIN:'managed',OURHOUSE_ACCOUNT_KEY:'ab'.repeat(32),ASSETS:{fetch:async()=>new Response(readFileSync(new URL('../public/app-shell.html',import.meta.url)))},RECEIPT_AI:{run:async()=>{providerCalls++;assert.fail('The release check must never call the configured provider');}}};
  const page=await worker.fetch(new Request('http://127.0.0.1/'),env),html=await page.text();assert.match(html,/synthetic families only/);assert.doesNotMatch(html,/<script[^>]*src="\/ourhouse-auth/);assert.match(html,/OurHouseRuntime=\{staging:true\}/);assert.equal(page.headers.get('cache-control'),'no-store');
  const report=await stageSmoke('http://127.0.0.1',(url,options)=>worker.fetch(new Request(url,options),env));assert.equal(report.passed,true);
  assert.ok(report.checks.some(check=>check.name==='receipt reading enforces actor, household, role and consent'&&check.passed));
  assert.ok(report.checks.some(check=>check.name==='receipt reading rejects a demoted member'&&check.passed));
  assert.equal(providerCalls,0);
  assert.deepEqual(await db.prepare('SELECT count(*) n, min(calls) low, max(calls) high FROM receipt_ai_budget').first(),{n:2,low:2,high:2});
  assert.equal((await db.prepare('SELECT count(*) n FROM accounts').first()).n,0);assert.equal((await db.prepare('SELECT count(*) n FROM secure_houses').first()).n,0);assert.equal((await db.prepare('SELECT count(*) n FROM staging_blobs').first()).n,0);
 }finally{await mf.dispose();}
});
