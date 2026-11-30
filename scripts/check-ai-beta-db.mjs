// Executes the proposed SQL ONLY in a freshly created loopback PostgreSQL cluster.
import {spawn} from 'node:child_process';
import {createServer} from 'node:net';
import {mkdtempSync,mkdirSync,readFileSync,writeFileSync,rmSync} from 'node:fs';
import {resolve,sep} from 'node:path';
import {randomUUID} from 'node:crypto';
import assert from 'node:assert/strict';
import pg from '../output/pro-trial-runtime/node_modules/pg/lib/index.js';
const root=resolve('output/coachflow-ai-beta/db-tests'),bin=resolve('output/pro-trial-runtime/node_modules/@embedded-postgres/windows-x64/native/bin');mkdirSync(root,{recursive:true});
const directory=mkdtempSync(root+'/pg-'),checks=[];let started=false,client;
const run=(name,args)=>new Promise((yes,no)=>{const p=spawn(resolve(bin,name),args,{windowsHide:true,stdio:['ignore','pipe','pipe']});let log='';p.stdout.on('data',d=>log+=d);p.stderr.on('data',d=>log+=d);p.on('error',no);p.on('exit',code=>{p.stdout.destroy();p.stderr.destroy();code===0?yes():no(Error(log.slice(-2500)));});});
const port=await new Promise(r=>{const s=createServer();s.listen(0,'127.0.0.1',()=>{const port=s.address().port;s.close(()=>r(port));});});
const pass=name=>{checks.push(name);console.log('PASS '+name);};
try{
 await run('initdb.exe',['-D',directory,'-U','postgres','-A','trust','--encoding=UTF8','--locale=C']);
 await run('pg_ctl.exe',['-D',directory,'-l',directory+'/server.log','-o','-h 127.0.0.1 -p '+port,'-w','start']);started=true;
 client=new pg.Client({host:'127.0.0.1',port,user:'postgres',database:'postgres'});await client.connect();
 await client.query('create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls; create schema auth; create table auth.users(id uuid primary key); create table public.clients(id int primary key); insert into public.clients values(1);');
 await client.query(readFileSync('docs/ai-beta/PROPOSED-STORAGE.sql','utf8'));pass('Proposed SQL parses/applies in disposable PostgreSQL only');
 const owner=randomUUID(),token=randomUUID(),other=randomUUID();await client.query('insert into auth.users values($1),($2)',[owner,other]);
 const privileges=(await client.query("select relrowsecurity as rls,has_table_privilege('authenticated','public.coachflow_ai_beta_state','select') as direct,has_function_privilege('authenticated','public.coachflow_ai_beta_acquire(uuid,uuid)','execute') as browser,has_function_privilege('service_role','public.coachflow_ai_beta_acquire(uuid,uuid)','execute') as server from pg_class where oid='public.coachflow_ai_beta_state'::regclass")).rows[0];assert.deepEqual(privileges,{rls:true,direct:false,browser:false,server:true});pass('RLS enabled; browser table/RPC access denied; service-role RPC allowed');
 const acquire=(id,t)=>client.query('select public.coachflow_ai_beta_acquire($1,$2) as row',[id,t]);
 const first=(await acquire(owner,token)).rows[0].row;assert.equal(first.trainer_id,owner);assert.equal(Number(first.revision),0);
 await assert.rejects(acquire(owner,randomUUID()),e=>e.code==='55P03');pass('Concurrent writer is rejected by persistent lease');
 const checkpoint=(t,rev,state,release)=>client.query('select public.coachflow_ai_beta_checkpoint($1,$2,$3,$4,$5) as revision',[owner,t,rev,state,release]);
 await assert.rejects(checkpoint(randomUUID(),0,{version:1},false),e=>e.code==='40001');await assert.rejects(checkpoint(token,2,{version:1},false),e=>e.code==='40001');pass('Wrong lease token and stale revision cannot commit');
 const state={version:1,budget:{ceilingMicros:50e6,entries:[{id:'synthetic-uncertain',reservedMicros:2e6,status:'uncertain'}]},app:{credits:1500},authorization:null};
 assert.equal(Number((await checkpoint(token,0,state,true)).rows[0].revision),1);pass('Durable checkpoint retains credits and uncertain reserve');
 const nextToken=randomUUID();const loaded=(await acquire(owner,nextToken)).rows[0].row;assert.deepEqual(loaded.payload,state);assert.equal(Number(loaded.revision),1);pass('State survives reacquisition with no balance/reserve reset');
 await assert.rejects(checkpoint(nextToken,1,{version:2},false));pass('Unknown payload versions rejected');
 await checkpoint(nextToken,1,state,true);const otherRow=(await acquire(other,randomUUID())).rows[0].row;assert.equal(otherRow.payload,null);assert.notEqual(otherRow.trainer_id,owner);pass('Separate trainer row has no other trainer data');
 assert.equal((await client.query('select count(*)::int as n from public.clients')).rows[0].n,1);pass('Existing domain table is untouched');
 writeFileSync(root+'/results.json',JSON.stringify({status:'PASS',productionTouched:false,paidCalls:0,checks},null,2));
}finally{
 await client?.end();if(started)await run('pg_ctl.exe',['-D',directory,'-w','-m','fast','stop']);
 assert(resolve(directory).startsWith(root+sep),'Cleanup must stay in the disposable test directory');assert.equal(readFileSync(directory+'/PG_VERSION','utf8').trim(),'18');rmSync(directory,{recursive:true,force:true});
}
