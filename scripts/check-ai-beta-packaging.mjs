import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdtempSync,mkdirSync,readFileSync,writeFileSync,rmSync} from 'node:fs';
import {resolve,dirname,sep} from 'node:path';
import picomatch from 'picomatch';

const root=resolve('output/coachflow-ai-beta/packaging');mkdirSync(root,{recursive:true});
const directory=mkdtempSync(root+'/function-');
try{
 const config=JSON.parse(readFileSync('vercel.json','utf8')),pattern=config.functions['api/coachflow-ai.ts'].includeFiles;
 assert(pattern.length<=256);const match=picomatch(pattern,{dot:true});
 const paths=execFileSync('git',['ls-files','-z']).toString().split('\0').filter(p=>p&&match(p));
 for(const p of paths){mkdirSync(dirname(resolve(directory,p)),{recursive:true});writeFileSync(resolve(directory,p),readFileSync(p));}
 writeFileSync(resolve(directory,'package.json'),'{"type":"module"}');
 writeFileSync(resolve(directory,'verify.mjs'),`
 import assert from 'node:assert/strict';import {Readable} from 'node:stream';
 import {betaHandler} from './experiments/coachflow-ai/src/beta/server.ts';
 import {MemoryBetaDatabase} from './experiments/coachflow-ai/src/beta/testing.ts';
 import {manualProposal,LUNA_TEST_POLICY} from './experiments/coachflow-ai/src/mvp/luna/runtime.ts';
 let paidCalls=0;globalThis.fetch=async()=>{paidCalls++;throw Error('Network forbidden');};
 const owner='11111111-1111-4111-8111-111111111111',email='synthetic@example.invalid',origin='https://example.invalid';
 const plan=manualProposal(),database=new MemoryBetaDatabase();
 const env={AI_BETA_ENABLED:'true',AI_BETA_OWNER_ID:owner,AI_BETA_OWNER_EMAIL:email,AI_BETA_ALLOWED_ORIGIN:origin};
 const deps={env,database,verify:async()=>({id:owner,email,email_confirmed_at:'confirmed'})};
 async function call(path,body){let value,status;const req=Readable.from(body?[JSON.stringify(body)]:[]);req.method=body?'POST':'GET';req.url='/?path='+path;req.headers={authorization:'Bearer synthetic',origin,'content-type':'application/json'};await betaHandler(deps)(req,{setHeader(){},set statusCode(n){status=n},end(s){value=JSON.parse(s)}});assert.equal(status,200);return value;}
 const status=await call('status');assert.equal(status.planHash,plan.planHash);
 const boot=await call('bootstrap');assert.equal(boot.credits.total,1500);assert.equal(boot.syntheticOnly,true);
 const state=database.rows.get(owner).payload;state.authorization={ownerApproved:true,planHash:plan.planHash,policy:LUNA_TEST_POLICY};
 Object.assign(env,{AI_BETA_PAID_ENABLED:'true',AI_BETA_APPROVED_PLAN_SHA256:plan.planHash,AI_API_KEY:'synthetic-not-a-real-key'});
 const luna=await call('provider',{provider:'luna'});assert.equal(luna.providerInfo.ready,true);assert.equal(paidCalls,0);
 console.log(JSON.stringify({status:'PASS',nativeImport:true,packagedPlanHash:plan.planHash,bootstrapCredits:1500,lunaReadiness:true,paidCalls}));
 `);
 const output=execFileSync(process.execPath,['--experimental-strip-types',resolve(directory,'verify.mjs')],{cwd:directory,encoding:'utf8',stdio:['ignore','pipe','pipe'],timeout:30000});console.log(output.trim());
}finally{
 const target=resolve(directory);assert(target.startsWith(root+sep)&&target!==root);rmSync(target,{recursive:true,force:true});
}
