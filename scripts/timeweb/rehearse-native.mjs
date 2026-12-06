import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {createServer} from 'node:net';
import {mkdtemp,mkdir,readFile,writeFile,access,cp,unlink} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {randomUUID,randomBytes} from 'node:crypto';
import pg from 'pg';
import {loadMigrations} from '../lib/migrations.mjs';
import {exportPackage,restorePackage,verifyPackage,initializeTarget,recoverFiles} from './migrate.mjs';
import {decryptFile,encryptFile,fileHash} from './archive.mjs';
import {inventory,assertM46} from './inventory.mjs';

const binary=resolve(process.env.COACHFLOW_PG_BIN??'output/release-review-20261025/tools/pgsql/bin');
const exe=name=>join(binary,name+(process.platform==='win32'?'.exe':''));
try{await access(exe('postgres'));}catch{throw Error('Provide PostgreSQL 17 binaries using COACHFLOW_PG_BIN');}
const dir=resolve('output/timeweb-m46');await mkdir(dir,{recursive:true});
const data=await mkdtemp(join(dir,'pg17-')),checks=[];
function run(name,args){return new Promise((accept,reject)=>{const p=spawn(exe(name),args,{windowsHide:true,stdio:['ignore','pipe','pipe']}),out=[];p.stdout.on('data',b=>out.push(b));p.stderr.on('data',b=>out.push(b));p.on('error',reject);p.on('exit',code=>code===0?accept(Buffer.concat(out).toString()):reject(Error(Buffer.concat(out).toString().slice(-1800))));});}
const port=await new Promise(accept=>{const s=createServer();s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(()=>accept(p));});});
process.env.COACHFLOW_PG_BIN=binary;
let started=false,admin,db;
const url=name=>`postgresql://postgres@127.0.0.1:${port}/${name}`;
const check=(condition,label)=>{assert.ok(condition,label);checks.push(label);};
async function open(name){const c=new pg.Client({connectionString:url(name)});await c.connect();return c;}
async function managed(c,version){await c.query(`
 CREATE SCHEMA auth;CREATE SCHEMA storage;CREATE SCHEMA extensions;CREATE EXTENSION pgcrypto WITH SCHEMA extensions;
 CREATE TABLE auth.users(id uuid PRIMARY KEY,email text,encrypted_password text,email_confirmed_at timestamptz,raw_user_meta_data jsonb DEFAULT '{}',raw_app_meta_data jsonb DEFAULT '{}',created_at timestamptz DEFAULT now());
 CREATE TABLE auth.schema_migrations(version text PRIMARY KEY);INSERT INTO auth.schema_migrations VALUES('${version}');
 CREATE TYPE auth.qa_challenge_method AS ENUM('plain','s256');CREATE TABLE auth.qa_flow_state(id uuid PRIMARY KEY,method auth.qa_challenge_method);
 CREATE TABLE storage.migrations(id bigint PRIMARY KEY,name text);INSERT INTO storage.migrations VALUES(1,'${version}');
 CREATE TABLE storage.buckets(id text PRIMARY KEY,name text);CREATE TABLE storage.objects(id uuid PRIMARY KEY,bucket_id text REFERENCES storage.buckets(id),name text);
 CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
 GRANT USAGE ON SCHEMA public,auth,extensions TO anon,authenticated,service_role;
 GRANT EXECUTE ON FUNCTION auth.uid() TO anon,authenticated,service_role;
 ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon,authenticated,service_role;
 `);}
const asUser=async id=>{await db.query('RESET ROLE');await db.query("SELECT set_config('request.jwt.claim.sub',$1,false)",[id??'']);if(id)await db.query('SET ROLE authenticated');};
const scalar=async(sql,args)=>(await db.query(sql,args)).rows[0].v;
async function deny(f,label){let denied=false;try{await f();}catch(e){denied=['42501','23514','P0001','PT409'].includes(e.code);}check(denied,label);}
const A=randomUUID(),B=randomUUID(),C=randomUUID(),D=randomUUID();
async function user(id,meta={}){await asUser(null);await db.query("INSERT INTO auth.users(id,email,encrypted_password,email_confirmed_at,raw_user_meta_data) VALUES($1,$2,extensions.crypt('synthetic-password',extensions.gen_salt('bf')),now(),$3)",[id,id+'@example.invalid',meta]);}
async function client(owner,name){await asUser(owner);return scalar('INSERT INTO public.clients(trainer_id,first_name,last_name,goal,notes) VALUES($1,$2,\'Test\',\'Strength\',\'Synthetic\') RETURNING id v',[owner,name]);}
async function workout(owner,clientId,exerciseId){
 await asUser(owner);
 const operation=randomUUID(),payload={measurement_version:1,client_id:clientId,name:'Synthetic M46',scheduled_date:'2026-12-03',scheduled_time:null,entries:[{exercise_id:exerciseId,sets:2,reps:10,weight:30,weight_unit:'kg',measurement_type:'reps',rest_seconds:90,rpe:null}]};
 const receipt=await scalar('SELECT public.mutate_workout_atomic(NULL,NULL,$1,\'plan\',$2) v',[operation,payload]);
 const replay=await scalar('SELECT public.mutate_workout_atomic(NULL,NULL,$1,\'plan\',$2) v',[operation,payload]);check(replay.workout_id===receipt.workout_id&&replay.replayed,'Atomic plan replay does not duplicate workout');
 const id=receipt.workout_id;await scalar('SELECT public.begin_workouts(ARRAY[$1::uuid]) v',[id]);
 const snap=await scalar('SELECT public.get_workout_edit_snapshot($1) v',[id]);
 const sets=snap.workout_exercises.flatMap(e=>e.workout_exercise_sets.map(s=>({id:s.id,weight:32.5,reps:10,duration_seconds:null,rpe:7,variation_value:null,completed:true})));
 await scalar('SELECT public.mutate_workout_atomic($1,$2,$3,\'snapshot\',$4) v',[id,snap.edit_revision,randomUUID(),{measurement_version:1,sets,notes:snap.workout_exercises.map(e=>({id:e.id,notes:''})),finish:true}]);
 return id;
}
try{
 check((await run('postgres',['--version'])).includes('17.6'),'Actual PostgreSQL 17.6 runtime');
 await run('initdb',['-D',data,'-U','postgres','-A','trust','--encoding=UTF8','--locale=C']);
 await run('pg_ctl',['-D',data,'-l',join(data,'server.log'),'-o',`-h 127.0.0.1 -p ${port}`,'-w','start']);started=true;
 admin=await open('postgres');await admin.query('CREATE ROLE anon;CREATE ROLE authenticated;CREATE ROLE service_role BYPASSRLS');
 for(const name of ['cf_source','cf_target','cf_recovery','cf_faulty']){await admin.query('CREATE DATABASE '+name);if(name!=='cf_source')await admin.query('ALTER DATABASE '+name+' SET search_path=auth,public');}
 db=await open('cf_source');await managed(db,'source-auth-version');
 await db.query('CREATE SCHEMA supabase_migrations;CREATE TABLE supabase_migrations.schema_migrations(version text PRIMARY KEY,name text,statements text[])');
 for(const migration of loadMigrations()){
  await db.query('BEGIN');try{await db.query(migration.sql);await db.query('INSERT INTO supabase_migrations.schema_migrations VALUES($1,$2,$3)',[migration.version,migration.filename,[migration.sql]]);await db.query('COMMIT');}catch(e){await db.query('ROLLBACK');throw Error('Migration '+migration.filename+': '+e.message);}
 }
 const baseline=await inventory(db);assertM46(baseline);await writeFile(join(dir,'m46-schema-inventory.json'),JSON.stringify(baseline,null,2));check(true,'All 46 original migrations applied; exact 43 public tables');
 for(const id of [A,B,C])await user(id);
 await asUser(A);const trial=await scalar('SELECT public.get_my_entitlement() v');check(trial.source==='trial'&&trial.plan==='pro','Registration issues server Trial');
 const own=await client(A,'Alpha'),foreign=await client(B,'Beta');
 await asUser(B);check((await db.query('SELECT id FROM public.clients WHERE id=$1',[own])).rowCount===0,'Second trainer cannot read another trainer client');
 await deny(()=>db.query('UPDATE public.clients SET trainer_id=$1 WHERE id=$2 RETURNING id',[A,foreign]),'Trainer ownership cannot be reassigned');
 await asUser(A);const exercise=await scalar('SELECT id v FROM public.exercise_library WHERE is_custom=false LIMIT 1');
 const wid=await workout(A,own,exercise);
 check(await scalar('SELECT status v FROM public.workouts WHERE id=$1',[wid])==='completed','Training saved and completed through existing atomic RPC');
 check(Number(await scalar('SELECT count(*)::text v FROM public.workout_exercise_sets s JOIN public.workout_exercises e ON e.id=s.workout_exercise_id WHERE e.workout_id=$1 AND s.completed',[wid]))===2,'History contains two actually completed sets');
 await db.query('INSERT INTO public.client_measurements(client_id,measured_at,weight) VALUES($1,current_date,72.5)',[own]);
 await asUser(B);check((await db.query('SELECT * FROM public.client_measurements WHERE client_id=$1',[own])).rowCount===0,'Measurements tenant isolation');
 await deny(()=>scalar('SELECT public.get_workout_edit_snapshot($1) v',[wid]),'Foreign workout snapshot denied');
 for(let i=0;i<3;i++)await client(A,'Free '+i);
 await asUser(null);await db.query("UPDATE public.trainer_entitlements SET trial_started_at=now()-interval '16 days',trial_ends_at=now()-interval '2 days' WHERE trainer_id=$1",[A]);
 await asUser(A);const free=await scalar('SELECT public.get_my_entitlement() v');check(free.plan==='free','Trial expiry becomes server Free');
 const roster=await scalar('SELECT jsonb_agg(x) v FROM public.list_my_clients() x');check(roster.filter(x=>!x.access_locked).length===3,'Free exposes only three fixed client slots');
 await deny(()=>db.query("INSERT INTO public.clients(trainer_id,first_name) VALUES($1,'Overflow')",[A]),'Fourth active Free client cannot bypass server limit');
 await asUser(null);await db.query("UPDATE public.trainer_entitlements SET pro_source='manual',pro_valid_from=now(),pro_valid_until=now()+interval '30 days' WHERE trainer_id=$1",[A]);
 await asUser(A);check((await scalar('SELECT public.get_my_entitlement() v')).plan==='pro','Server Pro source restores access');
 const code=await scalar('SELECT (public.get_my_referrals())->>\'code\' v');
 await user(D,{referral_code:code});const dc1=await client(D,'Referred 1'),dc2=await client(D,'Referred 2'),ws=[];
 for(let i=0;i<4;i++)ws.push(await workout(D,i%2?dc1:dc2,exercise));
 // Controlled clock fixture only in this disposable database; never backdate production events.
 await asUser(null);await db.query("UPDATE public.trainer_referrals SET bound_at=now()-interval '5 days' WHERE invitee_id=$1",[D]);
 for(let i=0;i<4;i++)await db.query("UPDATE public.referral_workout_events SET completed_on=current_date-$2::int WHERE workout_id=$1",[ws[i],i<2?2:1]);
 await workout(D,dc1,exercise);await asUser(null);
 check(Number((await db.query('SELECT days FROM public.referral_reward_ledger WHERE trainer_id=$1',[A])).rows[0]?.days)===10,'Referral qualifies and grants exactly ten days');
 const deleteClient=await client(C,'Delete with history');await workout(C,deleteClient,exercise);await db.query('INSERT INTO public.client_measurements(client_id,measured_at,weight) VALUES($1,current_date,60)',[deleteClient]);
 await asUser(C);await scalar('SELECT public.delete_trainer_account() v');await asUser(null);check(!(await db.query('SELECT id FROM auth.users WHERE id=$1',[C])).rowCount,'Ordinary account deletion with workout history and measurements succeeds on M46');
 check(!(await db.query('SELECT id FROM public.clients WHERE trainer_id=$1',[C])).rowCount&&!(await db.query('SELECT operation_id FROM coachflow_private.workout_write_operations WHERE trainer_id=$1',[C])).rowCount,'Account deletion removes domain rows and private operation receipts');
 await db.query("INSERT INTO public.coachflow_ai_beta_state(trainer_id,payload) VALUES($1,'{\"synthetic\":true}')",[A]);
 await db.query("INSERT INTO public.coachflow_ai_accounts(trainer_id,metadata,ceiling_micros,max_calls,mode,legacy_checksum) VALUES($1,'{\"synthetic\":true}',100000000,75,'relational','synthetic-legacy-checksum')",[A]);
 for(const name of ['conversations','messages','operations','steps','drafts','usage','reservations','credit_lots','credit_ledger','diagnostics','versions','context','workout_links'])await db.query(`INSERT INTO public.coachflow_ai_${name}(trainer_id,record_key,value) VALUES($1,'synthetic',$2)`,[A,{synthetic:true,status:name==='reservations'?'uncertain':'preserve',reservedMicros:2000000,credits:1500}]);
 await asUser(B);check(!(await db.query('SELECT * FROM public.coachflow_ai_messages')).rowCount,'Ordinary trainer cannot read owner AI conversation');await asUser(null);
 await deny(()=>db.query("UPDATE public.coachflow_ai_beta_state SET payload='{}' WHERE trainer_id=$1",[A]),'Frozen legacy AI writer remains rejected');
 await db.query(await readFile('supabase/timeweb/freeze-source.sql','utf8'));
 await assert.rejects(db.query("UPDATE public.clients SET notes='must not save' WHERE id=$1",[own]),e=>e.code==='55000');check(true,'Cutover freeze blocks even administrative source writes without changing rows');
 const keyFile=join(data,'backup.key'),key=randomBytes(32);await writeFile(keyFile,key,{mode:0o600});
 const backup=join(data,'source-package');const exported=await exportPackage(url('cf_source'),backup,{keyFile});check(exported.encrypted&&exported.publicTables===43,'Encrypted consistent snapshot export covers full M46');
 const targetDb=await open('cf_target');await managed(targetDb,'target-owned-version');await targetDb.end();await initializeTarget(url('cf_target'),'cf-target');check((await restorePackage(url('cf_target'),backup,'cf-target',{keyFile})).verified,'Migration restore verifies every table, function, index, RLS and ACL');
 const configDir=join(data,'config');await mkdir(join(configDir,'certs'),{recursive:true});for(const name of ['.env','coachflow-api.env','certs/fullchain.pem','certs/privkey.pem'])await writeFile(join(configDir,name),'synthetic secret '+name,{mode:0o600});
 const targetBackup=join(data,'target-backup');await exportPackage(url('cf_target'),targetBackup,{keyFile,configDirectory:configDir});
 const recoveryDb=await open('cf_recovery');await managed(recoveryDb,'recovery-version');await recoveryDb.end();await initializeTarget(url('cf_recovery'),'cf-recovery');check((await restorePackage(url('cf_recovery'),targetBackup,'cf-recovery',{keyFile})).verified,'Backup of migrated target restores into independent database');
 const recovered=join(data,'recovered-files');await recoverFiles(targetBackup,recovered,{keyFile});check(await readFile(join(recovered,'certs/privkey.pem'),'utf8')==='synthetic secret certs/privkey.pem','Encrypted configuration/TLS recovery preserves bytes without activating services');
 check((await verifyPackage(url('cf_target'),backup,{keyFile})).verified,'Independent repeated read matches all copied records');
 await assert.rejects(restorePackage(url('cf_target'),backup,'cf-target',{keyFile}),/already imported/);check(true,'Repeated import is refused without duplicating reserves or credits');
 const target=await open('cf_target');check((await target.query('SELECT version FROM auth.schema_migrations')).rows[0].version==='target-owned-version','Target Auth internal migration version is not overwritten');check((await target.query('SELECT encrypted_password FROM auth.users WHERE id=$1',[A])).rows[0].encrypted_password===(await db.query('SELECT encrypted_password FROM auth.users WHERE id=$1',[A])).rows[0].encrypted_password,'Auth UUID and bcrypt hash preserved');await target.end();
 const writable=await open('cf_recovery');check((await writable.query("SELECT count(*)::int n FROM pg_trigger WHERE tgname='cf_transfer_freeze'")).rows[0].n===0,'Temporary source freeze is never activated on restored target');
 const original=db;db=writable;
 try{
  const signupId=randomUUID();await user(signupId);
  check(Number((await db.query('SELECT count(*) n FROM public.trainer_profiles WHERE id=$1',[signupId])).rows[0].n)===1,'Restored Auth signup still creates exactly one trainer profile');
  await asUser(signupId);check((await scalar('SELECT public.get_my_entitlement() v')).source==='trial','Restored Auth signup grants Trial without replaying existing users');await asUser(null);
  const savedAgain=await workout(A,own,exercise);check(await scalar('SELECT status v FROM public.workouts WHERE id=$1',[savedAgain])==='completed','Restored target can save, complete and reread another workout');
  await asUser(B);check(!(await db.query('SELECT id FROM public.clients WHERE id=$1',[own])).rowCount,'Restored target still enforces two-trainer RLS');
  await asUser(null);await deny(()=>db.query("UPDATE public.coachflow_ai_beta_state SET payload='{}' WHERE trainer_id=$1",[A]),'Restored frozen legacy writer remains rejected');
  const reserve=(await db.query('SELECT value FROM public.coachflow_ai_reservations WHERE trainer_id=$1',[A])).rows[0].value;
  check(reserve.status==='uncertain'&&reserve.reservedMicros===2000000,'Uncertain financial reservation preserved through both restores');
 }finally{db=original;await writable.end();}
 await assert.rejects(initializeTarget(url('cf_source'),'accidental-source'),/not empty/);check(true,'Existing source cannot be initialized as a restore target');
 const faulty=join(data,'faulty-package');await cp(backup,faulty,{recursive:true});const plain=join(data,'fixture-manifest.json');await decryptFile(join(faulty,'manifest.json.aes'),plain,key);const changed=JSON.parse(await readFile(plain,'utf8'));changed.state.tables.find(t=>t.schema==='public'&&t.name==='clients').count='999';await writeFile(plain,JSON.stringify(changed));await unlink(join(faulty,'manifest.json.aes'));await encryptFile(plain,join(faulty,'manifest.json.aes'),key);const envelope=JSON.parse(await readFile(join(faulty,'package.json'),'utf8'));envelope.manifestSha256=await fileHash(join(faulty,'manifest.json.aes'));await writeFile(join(faulty,'package.json'),JSON.stringify(envelope));
 const faultyDb=await open('cf_faulty');await managed(faultyDb,'fault-test');await initializeTarget(url('cf_faulty'),'cf-faulty');await assert.rejects(restorePackage(url('cf_faulty'),faulty,'cf-faulty',{keyFile}),/psql failed/);check((await faultyDb.query("SELECT count(*)::int n FROM pg_tables WHERE schemaname='public'")).rows[0].n===0&&(await faultyDb.query('SELECT count(*)::int n FROM auth.users')).rows[0].n===0&&(await faultyDb.query('SELECT count(*)::int n FROM coachflow_migration_control.imports')).rows[0].n===0,'Checksum failure rolls back Auth, application and import receipt atomically');await faultyDb.end();
 const state=await inventory(db);await writeFile(join(dir,'m46-inventory.json'),JSON.stringify(state,null,2));
 await writeFile(join(dir,'native-results.json'),JSON.stringify({status:'PASS',checks,postgres:'17.6',dockerStackTested:false,authHttpTested:false,paidCalls:0,syntheticOnly:true,sourcePackage:backup},null,2));
 console.log(JSON.stringify({status:'PASS',checks:checks.length,postgres:'17.6',dockerStackTested:false,paidCalls:0},null,2));
}finally{
 await db?.end().catch(()=>{});await admin?.end().catch(()=>{});
 if(started)await run('pg_ctl',['-D',data,'-w','-m','fast','stop']);
}
