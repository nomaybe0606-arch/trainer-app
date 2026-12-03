import assert from 'node:assert/strict';
import {resolve,join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {once} from 'node:events';
import {readFile} from 'node:fs/promises';
const directory=resolve(process.argv[2]??'output/timeweb-m46/runtime');process.chdir(directory);
process.env.AI_BETA_ENABLED='true';process.env.AI_STORAGE_MODE='relational';
process.env.SUPABASE_URL='http://127.0.0.1:9';process.env.SUPABASE_ANON_KEY='synthetic-key';process.env.SUPABASE_SERVICE_ROLE_KEY='synthetic-service-key';
const nativeFetch=globalThis.fetch;let externalCalls=0;
globalThis.fetch=(url,options)=>{if(new URL(url).hostname!=='127.0.0.1'){externalCalls++;throw Error('External requests forbidden in runtime smoke');}return nativeFetch(url,options);};
const {createCoachflowServer}=await import(pathToFileURL(join(directory,'server/timeweb/host.mjs')));
const server=createCoachflowServer();server.listen(0,'127.0.0.1');await once(server,'listening');
try{
 const result=await fetch('http://127.0.0.1:'+server.address().port+'/api/coachflow-ai?path=status');assert.equal(result.status,401);assert.equal((await result.json()).code,'AUTH_REQUIRED');
 const {MvpLunaRuntime,LUNA_TEST_POLICY,manualProposal}=await import(pathToFileURL(join(directory,'experiments/coachflow-ai/src/mvp/luna/runtime.ts')));
 const manifest=JSON.parse(await readFile(join(directory,'execution-manifest.json'),'utf8'));assert.equal(manifest.executionSha256,manualProposal().planHash);
 // Readiness only: no generate, no reservation/debit, no provider/network call.
 const financialHash='a'.repeat(64),snapshot={ceilingMicros:100e6,usedMicros:38e6,entries:Array.from({length:19},(_,i)=>({id:'synthetic-'+i,reservedMicros:2e6,status:'completed'}))},before=JSON.stringify(snapshot);
 const storage={authorization:async()=>({ownerApproved:true,planHash:financialHash,policy:LUNA_TEST_POLICY}),snapshot:async()=>structuredClone(snapshot)};
 const env={AI_API_KEY:'synthetic-key',LOCAL_AI_ENABLE_PAID:'true',LOCAL_AI_APPROVED_PLAN_SHA256:financialHash,LOCAL_AI_APPROVED_EXECUTION_SHA256:manifest.executionSha256};
 const ready=await new MvpLunaRuntime(env,{storage}).status();assert.equal(ready.ready,true);assert.equal(ready.budget.calls,19);assert.equal(ready.budget.heldRub,38);assert.equal(JSON.stringify(snapshot),before);
 assert.equal((await new MvpLunaRuntime({...env,LOCAL_AI_APPROVED_EXECUTION_SHA256:'b'.repeat(64)},{storage}).status()).ready,false);
 assert.equal(externalCalls,0);
 console.log('PASS compiled API/Auth; reviewed execution fingerprint accepts unchanged synthetic financial approval (100 RUB / 75 calls, retained 19 calls / 38 RUB); stale fingerprint rejected; zero upstream calls.');
}finally{await new Promise(r=>server.close(r));}
