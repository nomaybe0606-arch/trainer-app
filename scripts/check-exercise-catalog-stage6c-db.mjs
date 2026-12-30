
import assert from 'node:assert/strict'; import fs from 'node:fs'; import {openTestDb} from './pro-trial-test-db.mjs';
if(process.env.COACHFLOW_TRIAL_TEST_PORT)throw Error('Use isolated PGlite for this test');
const db=await openTestDb();
const trainer='2e4e401d-e804-438e-ad89-40d616e3dda4', client='66cc0000-0000-4000-8000-000000000001', custom='66cc0000-0000-4000-8000-000000000002', workout='66cc0000-0000-4000-8000-000000000003', row='66cc0000-0000-4000-8000-000000000004', set='66cc0000-0000-4000-8000-000000000005';
const hidden='22222222-2222-2222-2222-222222222213';
const sqls=fs.readdirSync('supabase/migrations').filter(n=>n.endsWith('.sql')).sort();
const last=sqls.pop();assert(last.includes('coachmode_exercise_catalog'));
const query=async(q,args)=> (await db.query(q,args)).rows;
const migration=fs.readFileSync('supabase/migrations/'+last,'utf8');
try{
await db.exec(`CREATE ROLE anon;CREATE ROLE authenticated;CREATE ROLE service_role BYPASSRLS;
CREATE SCHEMA auth;CREATE SCHEMA extensions;CREATE TABLE auth.users(id uuid PRIMARY KEY,email text,raw_user_meta_data jsonb DEFAULT '{}',raw_app_meta_data jsonb DEFAULT '{}',created_at timestamptz DEFAULT now());
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
GRANT USAGE ON SCHEMA public,auth TO anon,authenticated,service_role;GRANT EXECUTE ON FUNCTION auth.uid() TO anon,authenticated,service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon,authenticated,service_role;`);
for(const name of sqls){if(name.startsWith('20261010120000'))await db.exec(`INSERT INTO auth.users(id,email) VALUES('${trainer}','beta@coachflow.test')`);await db.exec(fs.readFileSync('supabase/migrations/'+name,'utf8').replace(/CREATE EXTENSION IF NOT EXISTS "pgcrypto";/g,''));}
if(process.argv.includes('--production-shape'))await db.exec("DELETE FROM public.exercise_library WHERE id='33333333-3333-4333-8333-000000000072' AND trainer_id IS NULL AND NOT is_custom");
const initial=await query('select id,name from public.exercise_library where trainer_id is null and not is_custom and not is_archived order by id');assert.equal(initial.length,process.argv.includes('--production-shape')?293:294);
const archived=await query('select id,name from public.exercise_library where trainer_id is null and not is_custom and is_archived order by id');
await db.query("insert into public.exercise_library(id,trainer_id,name,muscle_group,equipment,is_custom,variation_type) values ($1,$2,'Synthetic custom','Грудь','Штанга',true,'none')",[custom,trainer]);
await db.query("insert into public.clients(id,trainer_id,first_name,last_name) values($1,$2,'Synthetic','Client')",[client,trainer]);
await db.query("insert into public.workouts(id,trainer_id,client_id,name,status) values($1,$2,$3,'Synthetic history','draft')",[workout,trainer,client]);
await db.query("insert into public.workout_exercises(id,workout_id,exercise_id,order_index,prescribed_sets,prescribed_reps) values($1,$2,$3,0,1,10)",[row,workout,hidden]);
await db.query("insert into public.workout_exercise_sets(id,workout_exercise_id,set_number,weight,reps,completed) values($1,$2,1,30,10,true)",[set,row]);
const before=await query("select w.exercise_id,s.id,s.weight,s.reps,s.completed from public.workout_exercises w join public.workout_exercise_sets s on w.id=s.workout_exercise_id where w.id=$1",[row]);
await db.exec(migration);
const select="select id,name,catalog_meta,is_archived from public.exercise_library where trainer_id is null and not is_custom and not is_archived order by id";
const once=await query(select);
assert.equal(once.length,364);assert.equal(once.filter(r=>!r.catalog_meta.hidden).length,360);assert.equal(once.filter(r=>r.catalog_meta.hidden).length,4);assert(initial.every(i=>once.some(x=>x.id===i.id)));
const after=await query("select w.exercise_id,s.id,s.weight,s.reps,s.completed from public.workout_exercises w join public.workout_exercise_sets s on w.id=s.workout_exercise_id where w.id=$1",[row]);assert.deepEqual(before,after);
assert.equal((await query("select name,catalog_meta from public.exercise_library where id=$1",[custom]))[0].catalog_meta,null);
assert.deepEqual(archived,await query('select id,name from public.exercise_library where trainer_id is null and not is_custom and is_archived order by id'));
await db.exec(migration);
const twice=await query(select);assert.deepEqual(once,twice);
console.log('PASS preserved '+initial.length+' baseline UUIDs; '+(364-initial.length)+' newly inserted; 360 available, 4 legacy rows, history/custom/archive unchanged, idempotent install');
}finally{await db.close()}
