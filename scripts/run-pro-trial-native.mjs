import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createServer } from 'node:net';
import { randomUUID } from 'node:crypto';
import pg from '../output/pro-trial-runtime/node_modules/pg/lib/index.js';
const nativeDir=resolve('output/pro-trial-runtime/node_modules/@embedded-postgres/windows-x64/native/bin');
const dataDir=mkdtempSync(resolve('output/pro-trial-pg-'));
const run=(exe,args,options={})=>new Promise((accept,reject)=>{
 const p=spawn(exe,args,{windowsHide:true,stdio:['ignore','pipe','pipe'],...options});
 let output='';p.stdout.on('data',d=>output+=d);p.stderr.on('data',d=>output+=d);
 p.on('error',reject);p.on('exit',code=>code===0?accept(output):reject(new Error(output.slice(-3500))));
});
const port=await new Promise(resolvePort=>{const s=createServer();s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(()=>resolvePort(p));});});
const token=randomUUID();
let started=false;
try{
 await run(resolve(nativeDir,'initdb.exe'),['-D',dataDir,'-U','postgres','-A','trust','--encoding=UTF8','--locale=C']);
 await run(resolve(nativeDir,'pg_ctl.exe'),['-D',dataDir,'-l',resolve(dataDir,'server.log'),'-o',`-h 127.0.0.1 -p ${port}`,'-w','start']);
 started=true;
 const client=new pg.Client({host:'127.0.0.1',port,user:'postgres',database:'postgres'});
 await client.connect();
 await client.query('CREATE TABLE public.coachflow_local_test_marker(token uuid PRIMARY KEY)');
 await client.query('INSERT INTO public.coachflow_local_test_marker VALUES($1)',[token]);
 await client.end();
 const env={...process.env,COACHFLOW_TRIAL_TEST_PORT:String(port),COACHFLOW_TRIAL_TEST_TOKEN:token};
 console.log('Native PostgreSQL isolated on loopback. Data:',dataDir);
 for(const script of ['scripts/check-pro-trial-db.mjs','scripts/check-pro-trial-regressions.mjs']){
   const output=await run(process.execPath,[script],{env});
   console.log(output.trim());
 }
}finally{
 if(started) await run(resolve(nativeDir,'pg_ctl.exe'),['-D',dataDir,'-w','-m','fast','stop']);
 console.log('Isolated PostgreSQL stopped.');
}
