import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {publicSmoke,waitForRelease} from '../scripts/release-gate.mjs';
import {RELEASE} from '../launch/release.mjs';
test('release verification tolerates a brief prior version but requires the healthy exact release',async()=>{let calls=0;const delays=[];await waitForRelease(async()=>Response.json({ok:true,release:++calls<3?RELEASE-1:RELEASE}),async ms=>delays.push(ms));assert.equal(calls,3);assert.deepEqual(delays,[1000,1000]);});
test('release verification fails closed after bounded attempts for stale or unhealthy production',async()=>{for(const health of [{ok:true,release:RELEASE-1},{ok:false,release:RELEASE}]){let calls=0;await assert.rejects(waitForRelease(async()=>{calls++;return Response.json(health);},async()=>{},3),/Production health\/release check failed/);assert.equal(calls,3);}});

test('public smoke rejects a stale receipt bundle reference or bytes',async()=>{
 const shell=readFileSync('public/app-shell.html','utf8');
 const receiptPath='/ourhouse-receipts.js';
 const receiptBytes=readFileSync('public'+receiptPath);
 const receiptRoute=receiptPath+'?v='+createHash('sha256').update(receiptBytes).digest('hex').slice(0,12);
 const fetched=[];
 const fixture=({html=shell,receipt=receiptBytes}={})=>async input=>{
  const {pathname,search}=new URL(input);
  fetched.push(pathname+search);
  if(pathname==='/api/health')return Response.json({ok:true,release:RELEASE});
  if(pathname==='/')return new Response(html);
  if(pathname==='/api/performance')return new Response(null,{status:401});
  if(pathname===receiptPath)return new Response(receipt);
  return new Response(readFileSync('public'+pathname));
 };

 assert.equal((await publicSmoke(fixture())).passed,true);
 assert.ok(fetched.includes(receiptRoute),'the script must be fetched with its prepared cache version');
 await assert.rejects(
  publicSmoke(fixture({html:shell.replace(receiptRoute,receiptPath+'?v=prior')}),{attempts:1}),
  /Production receipt bundle reference/
 );
 await assert.rejects(
  publicSmoke(fixture({receipt:'same URL with stale asset bytes'}),{attempts:1}),
  /Production public asset integrity check failed: \/ourhouse-receipts\.js/
 );
 const delays=[];
 const mixedEdge=fixture({html:shell.replace(receiptRoute,receiptPath+'?v=prior')});
 const liveEdge=fixture();
 fetched.length=0;
 assert.equal((await publicSmoke(input=>(delays.length?liveEdge:mixedEdge)(input),{
  attempts:2,
  pause:async ms=>delays.push(ms)
 })).passed,true);
 assert.deepEqual(delays,[1000]);
 assert.equal(fetched.filter(path=>path==='/api/performance').length,1);
});
