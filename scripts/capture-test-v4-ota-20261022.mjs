import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { openTestCdp } from './android-test-cdp.mjs';

const dir='output/android-ota/v4-20261022';
const evidence='supabase/attestation/evidence/android_ota_v4_20261022';
const adb='C:/Android/Sdk/platform-tools/adb.exe', serial='RZCW9056RRJ';
const target='com.coachflow.app.test', ref='njoazsdgeehxvaieyodw';
const candidate='output/android-ota/CoachFlow-Test-release-preflight-20261015-v4.apk';
const expectedHash='f758100b85b0a99fbaac0ea2323ab6bc68016bb9e25a780e8f4879bbe11580f7';
const expectedCert='b994befd4df16fccf5ca0fd3092a3ed6e703a4409b2c6011bf41fc9f79cfe8ed';
const run=(exe,args)=>execFileSync(exe,args,{encoding:'utf8',windowsHide:true,stdio:['ignore','pipe','pipe'],timeout:90000,maxBuffer:3*1024*1024}).trim();
const phone=(...args)=>run(adb,['-s',serial,...args]);
const assert=(v,label)=>{if(!v)throw Error(label);};
const sql=query=>JSON.parse(run(process.execPath,['node_modules/supabase/dist/supabase.js','db','query','--linked','--project-ref',ref,'--output','json',`BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY; SET LOCAL statement_timeout='15s'; ${query}; ROLLBACK;`])).rows;
const q=s=>"'"+s.replaceAll("'","''")+"'";
const identifier=s=>'"'+s.replaceAll('"','""')+'"';
function serverSnapshot(){
 const tables=sql("SELECT n.nspname AS schema,c.relname AS name FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE c.relkind IN ('r','p') AND n.nspname IN ('public','coachflow_private') ORDER BY n.nspname,c.relname");
 assert(tables.length>0,'No Test tables');
 return sql(tables.map(t=>`SELECT ${q(t.schema+'.'+t.name)} AS table_name,count(*)::int AS rows,md5(coalesce(string_agg(to_jsonb(t)::text,E'\\n' ORDER BY to_jsonb(t)::text),'')) AS row_digest FROM ${identifier(t.schema)}.${identifier(t.name)} t`).join(' UNION ALL '));
}
async function capture(label){
 const c=await openTestCdp();
 try {
  const active=new Set();let productionRequests=0;const failures=[];
  const off=c.onEvent(e=>{
   if(e.method==='Network.requestWillBeSent'){
    const url=new URL(e.params.request.url);if(url.hostname==='hcmkxgdavtxeeekvucis.supabase.co')productionRequests++;
    if(url.hostname.endsWith('.supabase.co'))active.add(e.params.requestId);
   }
   if(e.method==='Network.loadingFinished'||e.method==='Network.loadingFailed')active.delete(e.params.requestId);
   if(e.method==='Network.responseReceived'){
    const u=new URL(e.params.response.url);if(u.hostname===ref+'.supabase.co'&&e.params.response.status>=400)failures.push({status:e.params.response.status,endpoint:u.pathname.split('/').slice(0,4).join('/')});
   }
  });
  await c.call('Network.enable');
  await new Promise(r=>setTimeout(r,4000));
  const state=await c.evaluate(readFileSync(dir+'/test-upgrade-snapshot.js','utf8'));
  off();
  const snapshot={checked_at:new Date().toISOString(),label,state,observedNetwork:{inFlight:active.size,productionRequests,failures},server:serverSnapshot()};
  mkdirSync(evidence,{recursive:true});writeFileSync(`${evidence}/native-upgrade-${label}.json`,JSON.stringify(snapshot,null,2));
  console.log(JSON.stringify({label,runtime:state.runtime,bundle:state.bundle,badge:state.badge,authenticated:state.authenticated,recoveryCount:state.recoveryCount,dirtyRecovery:state.dirtyRecovery,activeWorkout:state.activeWorkout,visibleForms:state.visibleForms,inFlight:active.size,serverTables:snapshot.server.length}));
  return snapshot;
 }finally{c.close();}
}
await capture(process.argv[2]??"initial");
