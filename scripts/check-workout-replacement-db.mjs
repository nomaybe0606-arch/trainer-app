import assert from 'node:assert/strict';
import {readFileSync,readdirSync,mkdirSync,writeFileSync} from 'node:fs';
import {openTestDb} from './pro-trial-test-db.mjs';
const db=await openTestDb(),results=[];
const id=n=>'c4000000-0000-4000-8000-'+String(n).padStart(12,'0');
const trainer='2e4e401d-e804-438e-ad89-40d616e3dda4';
const q=async(sql,args=[]) => (await db.query(sql,args)).rows;
const value=async(sql,args=[])=>Object.values((await q(sql,args))[0])[0];
const check=(ok,label)=>{assert(ok,label);results.push({label,status:'PASS'});};
const asUser=async uid=>db.exec(`RESET ROLE;SELECT set_config('request.jwt.claim.sub','${uid}',false);SET ROLE authenticated;`);
const admin=async()=>db.exec("RESET ROLE;SELECT set_config('request.jwt.claim.sub','',false);");
const denied=async(fn,label)=>{let failed=false;try{await fn();}catch{failed=true;}check(failed,label);};
try{
 await db.exec(`CREATE ROLE anon;CREATE ROLE authenticated;CREATE ROLE service_role BYPASSRLS;
 CREATE SCHEMA auth;CREATE SCHEMA extensions;
 CREATE TABLE auth.users(id uuid PRIMARY KEY,email text,raw_user_meta_data jsonb DEFAULT '{}',raw_app_meta_data jsonb DEFAULT '{}',created_at timestamptz DEFAULT now());
 CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
 GRANT USAGE ON SCHEMA public,auth TO anon,authenticated,service_role;GRANT EXECUTE ON FUNCTION auth.uid() TO anon,authenticated,service_role;
 ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon,authenticated,service_role;`);
 if(db.native)await db.exec('CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions');
 for(const name of readdirSync('supabase/migrations').filter(n=>n.endsWith('.sql')).sort()){
  if(name.startsWith('20261010120000'))await db.exec(`INSERT INTO auth.users(id,email) VALUES('${trainer}','beta@coachflow.test')`);
  let sql=readFileSync('supabase/migrations/'+name,'utf8');if(!db.native)sql=sql.replace(/CREATE EXTENSION IF NOT EXISTS "pgcrypto";/g,'');
  await db.exec(sql);
 }
 await asUser(trainer);
 await db.query('INSERT INTO public.clients(id,trainer_id,first_name,last_name) VALUES($1,$2,$3,$4)',[id(1),trainer,'Synthetic','Replacement']);
 for(const [n,type] of [[2,'grip_width'],[3,'stance_width'],[4,'grip_width']])await db.query(`INSERT INTO public.exercise_library(id,trainer_id,name,muscle_group,equipment,is_custom,variation_type) VALUES($1,$2,$3,'Грудь','Штанга',true,$4)`,[id(n),trainer,'Fixture '+n,type]);
 const entries=[{exercise_id:id(2),sets:3,reps:8,rpe:7,rest_seconds:90,weight:60}];
 const wid=await value('SELECT public.save_workout_plan_atomic(NULL,NULL,$1,$2,NULL,NULL,$3::jsonb,NULL)',[id(1),'Atomic fixture',JSON.stringify(entries)]);
 let ex=(await q('SELECT id FROM public.workout_exercises WHERE workout_id=$1',[wid]))[0].id;
 await db.query("UPDATE public.workout_exercise_sets SET variation_value='wide',completed=(set_number=1) WHERE workout_exercise_id=$1",[ex]);
 const sets=await q('SELECT * FROM public.workout_exercise_sets WHERE workout_exercise_id=$1 ORDER BY set_number',[ex]);
 const call=async(target,current,remaining=false,ids=sets.map(s=>s.id),done=sets.filter(s=>s.completed).map(s=>s.id),order=[ex])=>value('SELECT public.replace_workout_exercise_atomic($1,$2,$3,$4,$5,$6,$7)',[ex,target,current,remaining,order,ids,done]);
 await call(id(4),id(2));
 let after=await q('SELECT * FROM public.workout_exercise_sets WHERE workout_exercise_id=$1 ORDER BY set_number',[ex]);
 check(JSON.stringify(after)===JSON.stringify(sets),'Same parameter type preserves all set IDs, weight/reps/RPE/completion/variation');
 await denied(()=>call(id(3),id(2)),'Stale exercise identity is rejected');
 await denied(()=>call(id(3),id(4),false,sets.slice(1).map(s=>s.id)),'Changed set membership is rejected');
 await denied(()=>call(id(3),id(4),false,sets.map(s=>s.id),[]),'Changed completion flags are rejected');
 await admin();await db.exec(`CREATE FUNCTION public.fixture_reject_reset() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.variation_value IS NULL THEN RAISE EXCEPTION 'Injected reset failure'; END IF;RETURN NEW;END $$;
 CREATE TRIGGER fixture_reject_reset BEFORE UPDATE ON public.workout_exercise_sets FOR EACH ROW EXECUTE FUNCTION public.fixture_reject_reset();`);await asUser(trainer);
 await denied(()=>call(id(3),id(4)),'Failure clearing variation rejects the entire all-sets replacement');
 check(await value('SELECT exercise_id FROM public.workout_exercises WHERE id=$1',[ex])===id(4),'Failed all-sets replacement rolls back exercise identity');
 check((await q('SELECT variation_value FROM public.workout_exercise_sets WHERE workout_exercise_id=$1',[ex])).every(s=>s.variation_value==='wide'),'Failed all-sets replacement rolls back every set parameter');
 await denied(()=>call(id(3),id(4),true),'Failure clearing variation rejects remaining-sets replacement');
 check(Number(await value('SELECT count(*) FROM public.workout_exercises WHERE workout_id=$1',[wid]))===1,'Failed remaining replacement rolls back inserted continuation');
 check((await q('SELECT * FROM public.workout_exercise_sets WHERE workout_exercise_id=$1 ORDER BY set_number',[ex])).length===3,'Failed remaining replacement rolls back moved sets');
 await admin();await db.exec('DROP TRIGGER fixture_reject_reset ON public.workout_exercise_sets');await asUser(trainer);
 const replacement=await call(id(3),id(4),true);
 const oldSets=await q('SELECT * FROM public.workout_exercise_sets WHERE workout_exercise_id=$1',[ex]);
 const newSets=await q('SELECT * FROM public.workout_exercise_sets WHERE workout_exercise_id=$1 ORDER BY set_number',[replacement]);
 check(oldSets.length===1&&oldSets[0].id===sets[0].id&&oldSets[0].completed&&oldSets[0].variation_value==='wide','Completed source set and its parameter remain with A');
 check(newSets.length===2&&newSets.every((s,i)=>s.id===sets[i+1].id&&s.weight==60&&s.reps===8&&s.rpe==7&&!s.completed&&s.variation_value===null&&s.set_number===i+1),'Remaining IDs and values move to B; incompatible parameters clear atomically');
 // A canonical global library exercise must work under invoker RLS too.
 const currentSets=await q('SELECT * FROM public.workout_exercise_sets WHERE workout_exercise_id=$1',[ex]);
 await value('SELECT public.replace_workout_exercise_atomic($1,$2,$3,false,$4,$5,$6)',[ex,'22222222-2222-2222-2222-222222222201',id(4),[],currentSets.map(s=>s.id),currentSets.map(s=>s.id)]);
 check(true,'Canonical global replacement remains available under RLS');

 // Existing group/continuation semantics are delegated to the guarded M33 RPC.
 const grouped=[{exercise_id:id(2),sets:3,reps:8,rpe:7,rest_seconds:90,weight:60,group_id:id(50),group_slot_id:id(51),group_order:0,group_rest_between_exercises_seconds:0,group_rest_between_rounds_seconds:90},{exercise_id:id(4),sets:3,reps:8,rpe:7,rest_seconds:90,weight:60,group_id:id(50),group_slot_id:id(52),group_order:1,group_rest_between_exercises_seconds:0,group_rest_between_rounds_seconds:90}];
 const gw=await value('SELECT public.save_workout_plan_atomic(NULL,NULL,$1,$2,NULL,NULL,$3::jsonb,NULL)',[id(1),'Grouped replacement',JSON.stringify(grouped)]);
 const gx=await q('SELECT * FROM public.workout_exercises WHERE workout_id=$1 ORDER BY order_index',[gw]);
 await db.query("UPDATE public.workout_exercise_sets SET variation_value='wide',completed=(set_number=1) WHERE workout_exercise_id=$1",[gx[0].id]);
 const gs=await q('SELECT * FROM public.workout_exercise_sets WHERE workout_exercise_id=$1 ORDER BY set_number',[gx[0].id]);
 const gr=await value('SELECT public.replace_workout_exercise_atomic($1,$2,$3,true,$4,$5,$6)',[gx[0].id,id(3),id(2),gx.map(x=>x.id),gs.map(x=>x.id),gs.filter(x=>x.completed).map(x=>x.id)]);
 const continuation=(await q('SELECT * FROM public.workout_exercises WHERE id=$1',[gr]))[0];
 check(continuation.group_slot_id===gx[0].group_slot_id&&continuation.continuation_index===1&&continuation.round_offset===1,'Grouped replacement preserves slot, continuation and round offset');
 check((await q('SELECT * FROM public.workout_exercise_sets WHERE workout_exercise_id=$1',[gr])).every(x=>x.variation_value===null&&!x.completed),'Grouped remaining parameters clear only for the moved sets');
 if(db.native){
  const cw=await value('SELECT public.save_workout_plan_atomic(NULL,NULL,$1,$2,NULL,NULL,$3::jsonb,NULL)',[id(1),'Concurrent replacement',JSON.stringify(entries)]);
  const cx=(await q('SELECT id FROM public.workout_exercises WHERE workout_id=$1',[cw]))[0].id;
  const cs=await q('SELECT id FROM public.workout_exercise_sets WHERE workout_exercise_id=$1',[cx]);
  const a=await db.newClient(),b=await db.newClient();
  try{
   for(const session of [a,b]){await session.query("SELECT set_config('request.jwt.claim.sub',$1,false)",[trainer]);await session.query('SET ROLE authenticated');}
   const sql='SELECT public.replace_workout_exercise_atomic($1,$2,$3,false,$4,$5,$6)',args=[cx,id(4),id(2),[],cs.map(x=>x.id),[]];
   await a.query('BEGIN');await a.query(sql,args);
   const waiting=b.query(sql,[cx,id(3),id(2),[],cs.map(x=>x.id),[]]).then(()=>false,e=>e.code==='PT409');
   await new Promise(r=>setTimeout(r,50));await a.query('COMMIT');
   check(await waiting,'Concurrent stale replacement waits for lock then rejects the obsolete source');
   check(await value('SELECT exercise_id FROM public.workout_exercises WHERE id=$1',[cx])===id(4),'Concurrent replacements cannot partially combine their targets');
  }finally{await a.end();await b.end();}
 }
 await admin();await db.query('INSERT INTO auth.users(id,email) VALUES($1,$2)',[id(99),'other@fixture.invalid']);await asUser(id(99));
 await denied(()=>value('SELECT public.replace_workout_exercise_atomic($1,$2,$3,false,$4,$5,$6)',[ex,id(3),id(4),[],[],[]]),'Another trainer cannot replace these sets');
 await admin();
 check(!await value("SELECT has_function_privilege('anon','public.replace_workout_exercise_atomic(uuid,uuid,uuid,boolean,uuid[],uuid[],uuid[])','EXECUTE')"),'Anonymous execution denied');

 // A separately created Trial account can finish an already-started locked
 // workout during its grace window, but cannot mutate it after completion.
 await db.query('INSERT INTO auth.users(id,email) VALUES($1,$2)',[id(98),'grace@fixture.invalid']);
 await asUser(id(98));const graceClients=[];
 for(let n=0;n<4;n++)graceClients.push(await value('INSERT INTO public.clients(trainer_id,first_name) VALUES($1,$2) RETURNING id',[id(98),'Grace '+n]));
 const graceEntries=[{exercise_id:'22222222-2222-2222-2222-222222222201',sets:3,reps:8,rpe:7,rest_seconds:90,weight:60}];
 const graceWorkout=await value('SELECT public.save_workout_plan_atomic(NULL,NULL,$1,$2,NULL,NULL,$3::jsonb,NULL)',[graceClients[3],'Grace replacement',JSON.stringify(graceEntries)]);
 await db.query('SELECT public.begin_workouts(ARRAY[$1]::uuid[])',[graceWorkout]);
 const graceExercise=await value('SELECT id FROM public.workout_exercises WHERE workout_id=$1',[graceWorkout]);
 await db.query("UPDATE public.workout_exercise_sets SET completed=(set_number=1),variation_value='wide' WHERE workout_exercise_id=$1",[graceExercise]);
 const graceSets=await q('SELECT * FROM public.workout_exercise_sets WHERE workout_exercise_id=$1 ORDER BY set_number',[graceExercise]);
 await admin();await db.query("UPDATE public.trainer_entitlements SET trial_started_at=clock_timestamp()-interval '14 days',trial_ends_at=clock_timestamp()-interval '1 hour' WHERE trainer_id=$1",[id(98)]);
 await db.query("UPDATE public.workout_start_receipts SET started_at=now()-interval '2 hours',trial_ends_at=now()-interval '1 hour',completion_deadline=now()+interval '2 hours' WHERE workout_id=$1",[graceWorkout]);
 await asUser(id(98));
 const graceReplacement=await value('SELECT public.replace_workout_exercise_atomic($1,$2,$3,true,$4,$5,$6)',[graceExercise,'22222222-2222-2222-2222-222222222211','22222222-2222-2222-2222-222222222201',[graceExercise],graceSets.map(x=>x.id),graceSets.filter(x=>x.completed).map(x=>x.id)]);
 check(!!graceReplacement,'New atomic RPC preserves active Trial grace replacement');
 await db.query("UPDATE public.workouts SET status='completed',completed_at=clock_timestamp() WHERE id=$1",[graceWorkout]);
 const remainingIds=(await q('SELECT id FROM public.workout_exercise_sets WHERE workout_exercise_id=$1',[graceReplacement])).map(x=>x.id);
 await denied(()=>value('SELECT public.replace_workout_exercise_atomic($1,$2,$3,false,$4,$5,$6)',[graceReplacement,'22222222-2222-2222-2222-222222222201','22222222-2222-2222-2222-222222222211',[],remainingIds,[]]),'Completed locked grace workout cannot be changed through the new RPC');
 await admin();
 if(db.native){
  await db.exec('CREATE TABLE public.fixture_serialization_probe(id int PRIMARY KEY,active boolean NOT NULL);INSERT INTO public.fixture_serialization_probe VALUES(1,true),(2,true)');
  const a=await db.newClient(),b=await db.newClient();let actualCode;
  try{await a.query('BEGIN ISOLATION LEVEL SERIALIZABLE');await b.query('BEGIN ISOLATION LEVEL SERIALIZABLE');await a.query('SELECT count(*) FROM public.fixture_serialization_probe WHERE active');await b.query('SELECT count(*) FROM public.fixture_serialization_probe WHERE active');await a.query('UPDATE public.fixture_serialization_probe SET active=false WHERE id=1');await b.query('UPDATE public.fixture_serialization_probe SET active=false WHERE id=2');await a.query('COMMIT');try{await b.query('COMMIT')}catch(e){actualCode=e.code;await b.query('ROLLBACK')}check(actualCode==='40001','Real PostgreSQL SERIALIZABLE write-skew still raises engine40001, never PT409');check(Number(await value('SELECT count(*) FROM public.fixture_serialization_probe WHERE active'))===1,'Real serialization failure aborts the losing transaction without partial writes');}finally{await a.query('ROLLBACK').catch(()=>{});await b.query('ROLLBACK').catch(()=>{});await a.end();await b.end()}
 }
 // Grace completion is guarded by existing entitlement triggers, unchanged.
 await db.query("UPDATE public.trainer_entitlements SET pro_source=NULL,pro_valid_from=NULL,pro_valid_until=NULL,free_access_fixed_at=clock_timestamp(),trial_ends_at=now()-interval '1 day',policy_version='trial14',trial_started_at=now()-interval '15 days' WHERE trainer_id=$1",[trainer]);
 await db.query('DELETE FROM public.trainer_client_access WHERE trainer_id=$1',[trainer]);await asUser(trainer);
 await denied(()=>value('SELECT public.replace_workout_exercise_atomic($1,$2,$3,false,$4,$5,$6)',[ex,id(3),'22222222-2222-2222-2222-222222222201',[],currentSets.map(s=>s.id),currentSets.map(s=>s.id)]),'Expired access cannot use the new RPC to bypass Trial/Free guards');
}finally{await db.close();mkdirSync('output/workout-editor-audit-20261025',{recursive:true});writeFileSync('output/workout-editor-audit-20261025/replacement-db.json',JSON.stringify({backend:db.native?'native PostgreSQL':'isolated PGlite PostgreSQL',results},null,2));}
console.log(JSON.stringify(results,null,2));
