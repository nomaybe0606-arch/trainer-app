import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { openTestDb } from './pro-trial-test-db.mjs';
const db=await openTestDb();
process.on('uncaughtException',e=>{console.error('REGRESSION FAILURE:',e.message,e.code??'');process.exit(1)});
if(!db.native) throw new Error('Use run-pro-trial-native.mjs; these races require independent connections.');
// Execute existing SQL fixtures with assertion-compatible functions.
// This is not the pgTAP extension; equality, liveness, SQLSTATE/message and plan counts are checked.
await db.exec(`
 CREATE TABLE extensions.trial_tap_counts(actual int NOT NULL,planned int NOT NULL);
 INSERT INTO extensions.trial_tap_counts VALUES(0,0);
 GRANT SELECT,UPDATE ON extensions.trial_tap_counts TO authenticated,anon;
 GRANT USAGE ON SCHEMA extensions TO authenticated,anon;
 CREATE FUNCTION extensions.plan(n int) RETURNS text LANGUAGE plpgsql AS $$
 BEGIN UPDATE extensions.trial_tap_counts SET actual=0,planned=n;RETURN 'plan '||n;END $$;
 CREATE FUNCTION extensions.is(a anyelement,b anyelement,d text) RETURNS text LANGUAGE plpgsql AS $$
 BEGIN IF a IS DISTINCT FROM b THEN RAISE EXCEPTION 'Assertion failed: %; actual %, expected %',d,a,b;END IF;
 UPDATE extensions.trial_tap_counts SET actual=actual+1;RETURN 'ok '||d;END $$;
 CREATE FUNCTION extensions.lives_ok(q text,d text) RETURNS text LANGUAGE plpgsql AS $$
 BEGIN EXECUTE q; UPDATE extensions.trial_tap_counts SET actual=actual+1;RETURN 'ok '||d;END $$;
 CREATE FUNCTION extensions.throws_ok(q text,c text,m text,d text) RETURNS text LANGUAGE plpgsql AS $$
 DECLARE thrown boolean:=false; actual_code text; actual_message text;
 BEGIN
   BEGIN EXECUTE q; EXCEPTION WHEN OTHERS THEN
     GET STACKED DIAGNOSTICS actual_code=RETURNED_SQLSTATE,actual_message=MESSAGE_TEXT;thrown:=true;
   END;
   IF NOT thrown OR (c IS NOT NULL AND actual_code<>c) OR (m IS NOT NULL AND actual_message<>m) THEN
     RAISE EXCEPTION 'Assertion failed: %; error % / %, expected % / %',d,actual_code,actual_message,c,m;
   END IF;
   UPDATE extensions.trial_tap_counts SET actual=actual+1;RETURN 'ok '||d;
 END $$;
 CREATE FUNCTION extensions.results_eq(q text,expected anyarray,d text) RETURNS text LANGUAGE plpgsql AS $$
 DECLARE item record; result_rows jsonb:='[]'::jsonb; field text;
 BEGIN
 FOR item IN EXECUTE q LOOP
  SELECT key INTO field FROM jsonb_object_keys(to_jsonb(item)) key LIMIT 1;
  result_rows:=result_rows||jsonb_build_array(to_jsonb(item)->field);
 END LOOP;
 IF result_rows IS DISTINCT FROM to_jsonb(expected) THEN RAISE EXCEPTION 'Assertion failed: %; actual %, expected %',d,result_rows,expected; END IF;
 UPDATE extensions.trial_tap_counts SET actual=actual+1;RETURN 'ok '||d;
 END $$;
 CREATE FUNCTION extensions.finish() RETURNS SETOF text LANGUAGE plpgsql AS $$
 DECLARE a int;p int;
 BEGIN SELECT actual,planned INTO a,p FROM extensions.trial_tap_counts;
 IF a<>p THEN RAISE EXCEPTION 'Plan mismatch: % vs %',a,p;END IF;RETURN NEXT 'passed '||a;END $$;
`);
for(const name of ['transactional_workout_mutations.test.sql','exercise_groups.test.sql','rpc_idor_matrix.test.sql','rls_global_content.test.sql']){
 const sql=readFileSync('supabase/tests/database/'+name,'utf8').replace(/CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;/g,'');
 await db.exec(sql);
 console.log('Existing SQL regression passed:',name);
}
let races=0;
const id=n=>'a3700000-0000-4000-8000-'+String(n).padStart(12,'0');
const sessions=[];
async function session(trainer){const c=await db.newClient();sessions.push(c);await c.query("SELECT set_config('request.jwt.claim.sub',$1,false)",[trainer]);await c.query('SET ROLE authenticated');return c;}
async function fixture(n,count,expiry="-interval '1 hour'"){
 const trainer=id(n);
 await db.query('INSERT INTO auth.users(id,email) VALUES($1,$2)',[trainer,'race'+n+'@coachflow.test']);
 for(let i=0;i<count;i++)await db.query('INSERT INTO public.clients(id,trainer_id,first_name) VALUES($1,$2,$3)',[id(n*100+i),trainer,'Race '+i]);
 await db.query("UPDATE public.trainer_entitlements SET trial_started_at=clock_timestamp()-interval '14 days',trial_ends_at=clock_timestamp()"+expiry+" WHERE trainer_id=$1",[trainer]);
 return trainer;
}
try{
 for(let n=1;n<=12;n++){
   const trainer=await fixture(n,2);
   const a=await session(trainer),b=await session(trainer);
   const results=await Promise.allSettled([a.query('INSERT INTO public.clients(trainer_id,first_name) VALUES($1,$2)',[trainer,'A']),b.query('INSERT INTO public.clients(trainer_id,first_name) VALUES($1,$2)',[trainer,'B'])]);
   assert.equal(results.filter(r=>r.status==='fulfilled').length,1,'Only one last-slot insert may succeed');
   assert.equal((await db.query('SELECT count(*)::int n FROM public.trainer_client_access WHERE trainer_id=$1 AND slot IS NOT NULL',[trainer])).rows[0].n,3);
   races++;await a.end();await b.end();sessions.splice(-2);
 }
 {
   const trainer=await fixture(30,4);
   const a=await session(trainer),b=await session(trainer);
   const results=await Promise.all([a.query('SELECT public.claim_trial_notice() n'),b.query('SELECT public.claim_trial_notice() n')]);
   assert.equal(results.filter(r=>r.rows[0].n==='ended').length,1,'One notification winner across devices');races++;
   await a.end();await b.end();sessions.splice(-2);
 }
 {
   const trainer=await fixture(31,4);
   const a=await session(trainer),b=await session(trainer);
   await Promise.all([a.query('SELECT public.get_my_entitlement()'),b.query('SELECT public.archive_my_client($1)',[id(3100)])]);
   const rows=(await a.query('SELECT public.list_my_clients() c')).rows;
   assert.equal(rows.find(r=>r.c.id===id(3103)).c.access_locked,true,'Archiving cannot promote the fourth');
   assert.equal((await db.query('SELECT free_access_fixed_at FROM public.trainer_entitlements WHERE trainer_id=$1',[trainer])).rows[0].free_access_fixed_at instanceof Date,true);
   races++;await a.end();await b.end();sessions.splice(-2);
 }
 {
   // Expiry is checked after waiting for the account lock, not from transaction start.
   const trainer=await fixture(32,4,"+interval '10 seconds'");
   const wid=id(3201);
   await db.query('INSERT INTO public.workouts(id,trainer_id,client_id) VALUES($1,$2,$3)',[wid,trainer,id(3203)]);
   const a=await session(trainer),b=await session(trainer);
   await a.query('BEGIN; SELECT public.get_my_entitlement()');
   await db.query("UPDATE public.workouts SET name='Waiting start' WHERE id=$1",[wid]);
   // Set the deadline under A's already-owned row lock via test-only superuser.
   await a.query('RESET ROLE');
   await a.query("UPDATE public.trainer_entitlements SET trial_ends_at=clock_timestamp()+interval '150 milliseconds' WHERE trainer_id=$1",[trainer]);
   await a.query('SET ROLE authenticated');
   const pending=b.query('SELECT public.begin_workouts(ARRAY[$1]::uuid[])',[wid]).then(()=>false,e=>e.code==='42501');
   await new Promise(r=>setTimeout(r,300));await a.query('COMMIT');
   assert.equal(await pending,true,'Cannot mint pre-expiry receipt after lock wait');
   assert.equal((await db.query('SELECT count(*)::int n FROM public.workout_start_receipts WHERE workout_id=$1',[wid])).rows[0].n,0);
   races++;await a.end();await b.end();sessions.splice(-2);
 }
 // Exercise-group aggregate saves remain atomic inside the concrete grace window.
 {
   const trainer=await fixture(40,4,"+interval '1 day'");
   const a=await session(trainer),gid=id(40001),slotA=id(40002),slotB=id(40003);
   const entries=[{exercise_id:'22222222-2222-2222-2222-222222222201',sets:2,reps:8,rest_seconds:30,group_id:gid,group_slot_id:slotA,group_order:0,group_rest_between_exercises_seconds:0,group_rest_between_rounds_seconds:60},{exercise_id:'22222222-2222-2222-2222-222222222202',sets:2,reps:9,rest_seconds:30,group_id:gid,group_slot_id:slotB,group_order:1,group_rest_between_exercises_seconds:0,group_rest_between_rounds_seconds:60}];
   const wid=(await a.query('SELECT public.save_workout_plan_atomic(NULL,NULL,$1,$2,NULL,NULL,$3::jsonb,NULL) id',[id(4003),'Trial group',JSON.stringify(entries)])).rows[0].id;
   await a.query('SELECT public.begin_workouts(ARRAY[$1]::uuid[])',[wid]);
   await db.query("UPDATE public.trainer_entitlements SET trial_ends_at=clock_timestamp()-interval '1 hour' WHERE trainer_id=$1",[trainer]);
   await db.query("WITH t AS MATERIALIZED (SELECT clock_timestamp() n) UPDATE public.workout_start_receipts SET started_at=t.n-interval '2 hours',trial_ends_at=t.n-interval '1 hour',completion_deadline=t.n+interval '2 hours' FROM t WHERE workout_id=$1",[wid]);
   await a.query('SELECT public.get_my_entitlement()');
   await a.query('SELECT public.save_workout_plan_atomic($1,NULL,$2,$3,NULL,NULL,$4::jsonb,NULL)',[wid,id(4003),'Trial group saved',JSON.stringify(entries)]);
   assert.equal((await a.query('SELECT count(*)::int n FROM public.workout_exercise_group_slots WHERE workout_id=$1',[wid])).rows[0].n,2);
   const ordered=(await a.query('SELECT id FROM public.workout_exercises WHERE workout_id=$1 ORDER BY order_index',[wid])).rows.map(r=>r.id);
   await a.query('SELECT public.replace_remaining_workout_sets_atomic($1,$2,$3::uuid[])',[ordered[0],'22222222-2222-2222-2222-222222222203',ordered]);
   await a.query("UPDATE public.workouts SET status='completed' WHERE id=$1",[wid]);
   assert.equal((await a.query('SELECT status FROM public.workouts WHERE id=$1',[wid])).rows[0].status,'completed');
   await a.end();sessions.pop();console.log('Grouped grace aggregate save, partial replacement and completion passed.');
 }
 // Explicit deletion must remain functional even for locked history.
 const disposable='a3600000-0000-4000-8000-000000000006';
 const deletion=await session(disposable);await deletion.query('SELECT public.delete_trainer_account()');await deletion.end();sessions.pop();
 assert.equal((await db.query('SELECT count(*)::int n FROM auth.users WHERE id=$1',[disposable])).rows[0].n,0);
 console.log('True two-connection races passed:',races,'plus explicit own-account deletion.');
}finally{
 for(const c of sessions)await c.end().catch(()=>{});
 await db.close();
}
