import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { openTestCdp } from './android-test-cdp.mjs';

const dir='output/m35-transition-install-20261022';
const evidence='supabase/attestation/evidence/m35_transition_install_20261022';
const adb='C:/Android/Sdk/platform-tools/adb.exe', serial='RZCW9056RRJ';
const target='com.coachflow.app.test', ref='njoazsdgeehxvaieyodw';
const candidate='output/android-ota/CoachFlow-Test-transition-auth-20261022-v5.apk';
const expectedHash='a3e5cf90cade6d544625f024aa6d0cdfb7a4806777b3c298d2bccf03a9cd2ed3';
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
const mode=process.argv[2];
if(mode==='--before')await capture('before');
else if(mode==='--install'){
 const baseline=JSON.parse(readFileSync(evidence+'/native-upgrade-before.json'));
 assert(Date.now()-Date.parse(baseline.checked_at)<15*60*1000,'Baseline too old; recapture first');
 assert(phone('get-state')==='device','Authorized Samsung missing');
 const dump=phone('shell','dumpsys','package',target);
 assert(Number(dump.match(/versionCode=(\d+)/)?.[1])===4,'Installed Test is not v4; STOP');
 assert(createHash('sha256').update(readFileSync(candidate)).digest('hex')===expectedHash,'Candidate file changed');
 const badging=run('C:/Android/Sdk/build-tools/36.0.0/aapt2.exe',['dump','badging',candidate]);
 assert(badging.startsWith("package: name='"+target+"' versionCode='5'"),'Candidate identity/version mismatch');
 const cert=run('C:/Program Files/Eclipse Adoptium/jdk-21.0.12.101-hotspot/bin/java.exe',['-jar','C:/Android/Sdk/build-tools/36.0.0/lib/apksigner.jar','verify','--print-certs',candidate]);
 assert(cert.includes('Signer #1 certificate SHA-256 digest: '+expectedCert),'Candidate signature mismatch');
 const inspected=JSON.parse(readFileSync(dir+'/device-packages.json')).packages.find(p=>p.applicationId===target);
 assert(inspected.signaturesVerified&&inspected.versionCode===4&&inspected.certificateSha256===expectedCert,'Installed signer baseline mismatch');
 run('C:/Users/Владик/.cache/codex-runtimes/codex-primary-runtime/dependencies/native/powershell/pwsh.exe',['-NoProfile','-NonInteractive','-File','scripts/inspect-android-ota-test.ps1','-Apk',candidate]);
 assert(phone('shell','dumpsys','activity','activities').split(/\r?\n/).some(x=>x.includes('topResumedActivity=')&&x.includes(target+'/')),'Test must be foreground and idle');
 const now=await capture('preinstall');
 const s=now.state;
 assert(s.runtime.applicationId===target&&s.runtime.environment==='test'&&s.runtime.supabaseRef===ref&&s.runtime.versionCode===4,'Runtime isolation mismatch');
 assert(s.authenticated&&!s.activeWorkout&&!s.dirtyRecovery&&!s.visibleForms&&!s.savingVisible&&!s.unsavedVisible&&!s.inert,'Unsafe app state; no install');
 assert(!now.observedNetwork.inFlight&&!now.observedNetwork.productionRequests&&!now.observedNetwork.failures.length,'Unsafe network state; no install');
 assert(s.authIdentityHash===baseline.state.authIdentityHash&&s.recoveryHash===baseline.state.recoveryHash,'Baseline changed; recapture');
 assert(JSON.stringify(now.server)===JSON.stringify(baseline.server),'Test server data changed since baseline; stop before install');
 console.log(phone('install','-r',candidate));
 writeFileSync(evidence+'/native-upgrade-install.json',JSON.stringify({installed_at:new Date().toISOString(),applicationId:target,from:4,to:5,candidateSha256:expectedHash,certificateSha256:expectedCert,user_authorized:true,installMethod:'adb install -r',uninstall:false,clearData:false,workingPackageModified:false},null,2));
 console.log(phone('shell','am','start','-n',target+'/com.coachflow.app.MainActivity'));
}else if(['--after','--restart','--final'].includes(mode))await capture(mode.slice(2));
else throw Error('Use --before, --install (explicitly authorized Test v5 only), --after or --restart');
