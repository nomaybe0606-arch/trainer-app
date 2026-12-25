// Native PostgreSQL on loopback; creates only new synthetic test clusters.
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {createServer} from 'node:net';
import {mkdirSync,writeFileSync,readFileSync,existsSync} from 'node:fs';
import {resolve,sep} from 'node:path';
import {randomUUID} from 'node:crypto';
import pg from '../output/pro-trial-runtime/node_modules/pg/lib/index.js';
const out=resolve('output/workout-editor-fixes-20261026');mkdirSync(out,{recursive:true});
const bin=resolve('output/pro-trial-runtime/node_modules/@embedded-postgres/windows-x64/native/bin');
const run=(exe,args,extra={})=>new Promise((yes,no)=>{const p=spawn(exe,args,{windowsHide:true,stdio:['ignore','pipe','pipe'],...extra});let log='';p.stdout.on('data',b=>log+=b);p.stderr.on('data',b=>log+=b);p.on('error',no);p.on('exit',code=>{p.stdout.destroy();p.stderr.destroy();yes({code,log});});});
const results=[];
const historicalEvidence='supabase/attestation/evidence/referrals/database.json';
const evidenceBefore=readFileSync(historicalEvidence);
for(const [suite,scripts] of process.argv.includes('--active') ? [['active',['check-repeat-workout-db']]] : [
 ['replacement',['check-workout-replacement-db']],
 ['existing-access',['check-pro-trial-db','check-pro-trial-regressions','check-referrals-db']],
]){
 const data=resolve(out,'pg-'+randomUUID()),token=randomUUID();assert(data.startsWith(out+sep)&&!existsSync(data));
 const port=await new Promise(r=>{const server=createServer();server.listen(0,'127.0.0.1',()=>{const p=server.address().port;server.close(()=>r(p));});});
 let started=false;
 try{
  let r=await run(resolve(bin,'initdb.exe'),['-D',data,'-U','postgres','-A','trust','--encoding=UTF8','--locale=C']);assert.equal(r.code,0,r.log);
  r=await run(resolve(bin,'pg_ctl.exe'),['-D',data,'-l',resolve(data,'server.log'),'-o',`-h 127.0.0.1 -p ${port}`,'-w','start']);assert.equal(r.code,0,r.log);started=true;
  const db=new pg.Client({host:'127.0.0.1',port,user:'postgres',database:'postgres'});await db.connect();await db.query('CREATE TABLE public.coachflow_local_test_marker(token uuid PRIMARY KEY)');await db.query('INSERT INTO public.coachflow_local_test_marker VALUES($1)',[token]);await db.end();
  for(const script of scripts){r=await run(process.execPath,['scripts/'+script+'.mjs'],{env:{...process.env,COACHFLOW_TRIAL_TEST_PORT:String(port),COACHFLOW_TRIAL_TEST_TOKEN:token}});writeFileSync(resolve(out,script+'.log'),r.log);results.push({suite,script,status:r.code===0?'PASS':'FAIL'});assert.equal(r.code,0,r.log.slice(-2200));console.log(script+' PASS');}
 }finally{
  if(started){assert(data.startsWith(out+sep)&&readFileSync(resolve(data,'PG_VERSION'),'utf8').trim()==='18');const r=await run(resolve(bin,'pg_ctl.exe'),['-D',data,'-w','-m','fast','stop']);assert.equal(r.code,0,r.log);}
  if(existsSync(historicalEvidence)){if(suite==='existing-access')writeFileSync(resolve(out,'referrals-db.json'),readFileSync(historicalEvidence));writeFileSync(historicalEvidence,evidenceBefore);}
  writeFileSync(resolve(out,'native-db.json'),JSON.stringify({results,stopped:true,productionRequests:0},null,2));
 }
}
