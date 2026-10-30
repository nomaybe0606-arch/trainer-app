import { openTestDb } from './pro-trial-test-db.mjs';
import { readFileSync, readdirSync } from 'node:fs';
import assert from 'node:assert/strict';
process.on('uncaughtException', e => { console.error('TEST FAILURE:',e.message,'SQLSTATE:',e.code, e.query ?? ''); process.exit(1); });
const db = await openTestDb();
let checks=0;
const check=(value,label)=>{assert.ok(value,label); checks++;};
const query=async(sql,args=[])=> (await db.query(sql,args)).rows;
const scalar=async(sql,args=[])=> Object.values((await query(sql,args))[0]??{})[0];
const uid=n=>'a3600000-0000-4000-8000-'+String(n).padStart(12,'0');
async function asUser(id){await db.exec("RESET ROLE; SELECT set_config('request.jwt.claim.sub','"+id+"',false); SET ROLE authenticated;");}
async function admin(){await db.exec("RESET ROLE; SELECT set_config('request.jwt.claim.sub','',false);");}
async function denied(sql,label){try{await db.exec(sql);}catch(e){check(e.code==='42501'||e.code==='23514'||e.code==='PT409',label+': '+e.message);return;}throw new Error('Expected denial: '+label);}
await db.exec(`
 CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS;
 CREATE SCHEMA auth; CREATE SCHEMA extensions;
 CREATE TABLE auth.users(id uuid PRIMARY KEY, email text, raw_user_meta_data jsonb DEFAULT '{}',
 raw_app_meta_data jsonb DEFAULT '{}', created_at timestamptz DEFAULT now());
 CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
 SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
 GRANT USAGE ON SCHEMA public,auth TO anon,authenticated,service_role;
 GRANT EXECUTE ON FUNCTION auth.uid() TO anon,authenticated,service_role;
 ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon,authenticated,service_role;
`);
if(db.native) await db.exec('CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions');
for(const name of readdirSync('supabase/migrations').filter(f=>f.endsWith('.sql')&&f<'20261029200000').sort()){
 if(name.startsWith('20261010120000')){
   await db.exec("INSERT INTO auth.users(id,email) VALUES('2e4e401d-e804-438e-ad89-40d616e3dda4','beta@coachflow.test'),('"+uid(900)+"','legacy@coachflow.test')");
 }
 let sql=readFileSync('supabase/migrations/'+name,'utf8');
 if(!db.native) sql=sql.replace(/CREATE EXTENSION IF NOT EXISTS "pgcrypto";/g,'');
 try{await db.exec(sql);}catch(e){console.error('Migration failed:',name,e.message);throw e;}
}
console.log('Historical M1–M41 migrations executed in isolated PostgreSQL. Native:',Boolean(db.native));
await asUser('2e4e401d-e804-438e-ad89-40d616e3dda4');
let ent=await scalar('SELECT public.get_my_entitlement()');
check(ent.plan==='pro'&&ent.source==='beta'&&!ent.trial_started_at,'beta preserved without trial');
await asUser(uid(900)); ent=await scalar('SELECT public.get_my_entitlement()');
check(ent.plan==='free'&&!ent.trial_started_at,'old account receives no trial');

for(let count=0;count<=6;count++){
 const trainer=uid(count+1); await admin();
 await db.query('INSERT INTO auth.users(id,email) VALUES($1,$2)',[trainer,'trial'+count+'@coachflow.test']);
 await asUser(trainer);
 const before=await scalar('SELECT public.get_my_entitlement()');
 check(before.plan==='pro'&&before.source==='trial','new registration Pro '+count);
 check(Date.parse(before.trial_ends_at)-Date.parse(before.trial_started_at)===14*86400000,'14 calendar days '+count);
 for(let i=0;i<count;i++){
  await db.query("INSERT INTO public.clients(id,trainer_id,first_name,notes,goal,color_label) VALUES($1,$2,$3,'private history','private goal','olive')",[uid(1000+count*10+i),trainer,'Client '+i]);
 }
 await db.exec("UPDATE public.trainer_profiles SET first_name='Restored' WHERE id='"+trainer+"'");
 check((await scalar('SELECT public.get_my_entitlement()')).trial_ends_at===before.trial_ends_at,'profile/login cannot reset '+count);
 if(count===6){
   await db.exec("SELECT public.set_my_accent_theme('olive'); INSERT INTO public.trainer_favorite_exercises(trainer_id,exercise_id) VALUES('"+trainer+"','22222222-2222-2222-2222-222222222201');");
   for(let i=0;i<3;i++){
     const wid=uid(2000+i), client=uid(1063+i);
     await db.query("INSERT INTO public.workouts(id,trainer_id,client_id,name) VALUES($1,$2,$3,'Grace workout')",[wid,trainer,client]);
     await db.query("INSERT INTO public.workout_exercises(id,workout_id,exercise_id) VALUES($1,$2,'22222222-2222-2222-2222-222222222201')",[uid(3000+i),wid]);
     await db.query("INSERT INTO public.workout_exercise_sets(id,workout_exercise_id,set_number,reps) VALUES($1,$2,1,10)",[uid(4000+i),uid(3000+i)]);
     await db.query('INSERT INTO public.client_measurements(client_id,measured_at,weight) VALUES($1,current_date,75)',[client]);
   }
   await scalar("SELECT public.begin_workouts(ARRAY['"+uid(2000)+"','"+uid(2001)+"']::uuid[])");
   await denied("UPDATE public.workout_start_receipts SET started_at=now()",'start receipt cannot be forged');
   await denied("UPDATE public.trainer_entitlements SET trial_ends_at=now()+interval '10 years'",'trial cannot be extended through API');
 }
 await admin();
 await db.query("UPDATE public.trainer_entitlements SET trial_started_at=clock_timestamp()-interval '15 days',trial_ends_at=clock_timestamp()-interval '1 hour' WHERE trainer_id=$1",[trainer]);
 if(count===6){
   await db.query("WITH t AS (SELECT clock_timestamp() n) UPDATE public.workout_start_receipts SET started_at=t.n-interval '2 hours',trial_ends_at=t.n-interval '1 hour',completion_deadline=t.n+interval '2 hours' FROM t WHERE trainer_id=$1",[trainer]);
 }
 await asUser(trainer); ent=await scalar('SELECT public.get_my_entitlement()');
 check(ent.plan==='free'&&ent.remaining_days===0,'expired Free '+count);
 let roster=await query('SELECT public.list_my_clients() AS client');
 let available=roster.filter(r=>!r.client.access_locked);
 check(available.length===Math.min(count,3),'first three count '+count);
 check(roster.length===count,'locked clients remain visible '+count);
 check(available.every((r,i)=>r.client.id===uid(1000+count*10+i)),'fixed order '+count);
 check(roster.every(r=>r.client.color_label===null),'colors masked '+count);
 if(count>3)check(roster.filter(r=>r.client.access_locked).every(r=>!r.client.notes&&!r.client.goal),'roster redaction '+count);
 if(count>=3)await denied("INSERT INTO public.clients(trainer_id,first_name) VALUES('"+trainer+"','Fourth')",'direct API fourth denied '+count);
 await denied("SELECT color_label FROM public.clients",'raw color unavailable '+count);
 if(count>0){
   await denied("UPDATE public.clients SET created_at=now()-interval '1 year' WHERE id='"+uid(1000+count*10)+"'",'sorting cannot change allocation '+count);
   await db.exec("SELECT public.archive_my_client('"+uid(1000+count*10)+"')");
   await db.query("INSERT INTO public.clients(id,trainer_id,first_name) VALUES($1,$2,'New client')",[uid(5000+count),trainer]);
   check((await query('SELECT public.list_my_clients() AS client')).filter(r=>!r.client.access_locked).length===Math.min(count,3),'new client fills freed slot '+count);
   check((await query("UPDATE public.clients SET is_active=true WHERE id='"+uid(1000+count*10)+"' RETURNING id")).length===0,'archive cannot rotate old clients '+count);
 }
 if(count>3){
   const locked=uid(1000+count*10+3);
   check(await scalar("SELECT count(*)::int FROM public.clients WHERE id='"+locked+"'")===0,'locked protected profile hidden '+count);
   check(await scalar("SELECT public.get_my_client('"+locked+"')")===null,'locked detail RPC hidden '+count);
   const frozen=ent.free_access_fixed_at;
   check((await scalar('SELECT public.get_my_entitlement()')).free_access_fixed_at===frozen,'freeze cannot reset '+count);
 }
}
const trainer=uid(7); await asUser(trainer);
check(await scalar('SELECT count(*)::int FROM public.trainer_favorite_exercises')===0,'Free favorites hidden');
await denied("INSERT INTO public.trainer_favorite_exercises VALUES('"+trainer+"','22222222-2222-2222-2222-222222222202',now())",'Free favorites insert denied');
await denied("SELECT public.set_my_accent_theme('sand')",'Free theme denied');
await denied("UPDATE public.clients SET color_label='rose' WHERE id='"+uid(1061)+"'",'Free color write denied');
check(await scalar("SELECT count(*)::int FROM public.client_measurements")===0,'locked measurements hidden even during grace');
check(await scalar("SELECT count(*)::int FROM public.workouts")===2,'only individually started parallel workouts available during grace');
await db.exec("UPDATE public.workout_exercise_sets SET reps=12 WHERE id='"+uid(4000)+"'");
check(await scalar("SELECT reps FROM public.workout_exercise_sets WHERE id='"+uid(4000)+"'")===12,'grace save allowed');
await denied("SELECT public.begin_workouts(ARRAY['"+uid(2002)+"']::uuid[])",'new locked workout cannot start');
await denied("INSERT INTO public.workouts(trainer_id,client_id) VALUES('"+trainer+"','"+uid(1063)+"')",'grace cannot create workouts');
await denied("UPDATE public.workouts SET client_id='"+uid(1061)+"' WHERE id='"+uid(2000)+"'",'grace cannot reparent workout');
await denied("SELECT public.reschedule_workout_atomic('"+uid(2000)+"',current_date,NULL,true,NULL)",'grace cannot reschedule');
await db.exec("UPDATE public.workouts SET status='completed' WHERE id='"+uid(2000)+"'");
check(await scalar("SELECT status FROM public.workouts WHERE id='"+uid(2000)+"'")==='completed','grace completion allowed');
await denied("UPDATE public.workout_exercise_sets SET reps=99 WHERE id='"+uid(4000)+"'",'completed grace cannot be edited');
await admin();
await db.query("WITH t AS (SELECT clock_timestamp() n) UPDATE public.workout_start_receipts SET started_at=t.n-interval '5 hours',trial_ends_at=t.n-interval '4 hours',completion_deadline=t.n-interval '1 hour' FROM t WHERE trainer_id=$1",[trainer]);
await asUser(trainer);
check(await scalar('SELECT count(*)::int FROM public.workouts')===0,'three hour window expires');
await denied("SELECT public.replace_remaining_workout_sets_atomic('"+uid(3001)+"','22222222-2222-2222-2222-222222222202',ARRAY['"+uid(3001)+"']::uuid[])",'RPC rejects expired grace');
await asUser(uid(1));
await denied("SELECT public.begin_workouts(ARRAY['"+uid(2001)+"']::uuid[])",'cross-account receipt denied');
check(await scalar("SELECT count(*)::int FROM public.workouts WHERE id='"+uid(2001)+"'")===0,'cross-account reads denied');

await admin();
check(await scalar("SELECT count(*)::int FROM public.clients WHERE trainer_id='"+trainer+"'")===7,'client data retained including archive');
check(await scalar("SELECT count(*)::int FROM public.workouts WHERE trainer_id='"+trainer+"'")===3,'all workout history retained');
check(await scalar("SELECT count(*)::int FROM public.client_measurements")===3,'all measurements retained');
check(await scalar("SELECT count(*)::int FROM public.trainer_favorite_exercises WHERE trainer_id='"+trainer+"'")===1,'favorite retained');
await db.query("UPDATE public.trainer_entitlements SET pro_source='manual',pro_valid_from=clock_timestamp() WHERE trainer_id=$1",[trainer]);
await asUser(trainer);
ent=await scalar('SELECT public.get_my_entitlement()');
check(ent.plan==='pro'&&ent.effective_accent_theme==='olive','Pro and theme restored');
check((await query('SELECT public.list_my_clients() AS client')).every(r=>!r.client.access_locked),'Pro unlocks all nonarchived clients');
check(await scalar('SELECT count(*)::int FROM public.trainer_favorite_exercises')===1,'Pro favorites restored');
check(await scalar('SELECT count(*)::int FROM public.workouts')===3,'Pro history restored');
await db.exec("UPDATE public.workout_exercise_sets SET reps=13 WHERE id='"+uid(4001)+"'");
check(await scalar("SELECT reps FROM public.workout_exercise_sets WHERE id='"+uid(4001)+"'")===13,'Pro resumes expired workout');

await denied('SELECT public.begin_workouts(NULL)','NULL workout list denied');
await denied("SELECT public.begin_workouts(ARRAY[]::uuid[])",'empty workout list denied');
await denied("SELECT public.begin_workouts(ARRAY[NULL]::uuid[])",'NULL workout member denied');
const noticeTrainer=uid(1); await admin();
await db.query("UPDATE public.trainer_entitlements SET trial_started_at=clock_timestamp()-interval '11 days',trial_ends_at=clock_timestamp()+interval '3 days' WHERE trainer_id=$1",[noticeTrainer]);
await asUser(noticeTrainer);
check(await scalar('SELECT public.claim_trial_notice()')==='three_days','three-day stage');
check(await scalar('SELECT public.claim_trial_notice()')===null,'three-day once per account');
await admin();await db.query("UPDATE public.trainer_entitlements SET trial_ends_at=clock_timestamp()+interval '1 day' WHERE trainer_id=$1",[noticeTrainer]);await asUser(noticeTrainer);
check(await scalar('SELECT public.claim_trial_notice()')==='one_day','one-day stage');
const claims=await Promise.all([scalar('SELECT public.claim_trial_notice()'),scalar('SELECT public.claim_trial_notice()')]);
check(claims.every(c=>c===null),'duplicate notice claims denied (serialized PostgreSQL runtime)');
await admin();await db.query("UPDATE public.trainer_entitlements SET trial_ends_at=clock_timestamp()-interval '1 second' WHERE trainer_id=$1",[noticeTrainer]);await asUser(noticeTrainer);
check(await scalar('SELECT public.claim_trial_notice()')==='ended','ended stage');
check(await scalar('SELECT public.claim_trial_notice()')===null,'ended once');
await admin();
await db.query("UPDATE public.trainer_entitlements SET trial_ends_at=clock_timestamp()+interval '1 day',pro_source='manual',pro_valid_from=clock_timestamp() WHERE trainer_id=$1",[noticeTrainer]);
await db.query('DELETE FROM public.trainer_trial_notices WHERE trainer_id=$1',[noticeTrainer]);await asUser(noticeTrainer);
check(await scalar('SELECT public.claim_trial_notice()')===null,'other Pro entitlement suppresses downgrade warning');
await admin();await db.exec('SET ROLE anon;');
await denied('SELECT public.get_my_entitlement()','anonymous RPC denied');
await admin();
check(await scalar("SELECT has_function_privilege('authenticated','public.save_workout_plan_atomic_m37_base(uuid,uuid,uuid,text,date,time without time zone,jsonb,timestamptz)','EXECUTE')")===false,'M37 base not publicly executable');
check(await scalar("SELECT has_function_privilege('authenticated','public.save_workout_plan_atomic_m32_base(uuid,uuid,uuid,text,date,time without time zone,jsonb,timestamptz)','EXECUTE')")===false,'M32 base stays protected');
await admin();const returningTrainer=uid(888);
await db.query('INSERT INTO auth.users(id,email) VALUES($1,$2)',[returningTrainer,'returning@coachflow.test']);await asUser(returningTrainer);
const returningClient=await scalar("INSERT INTO public.clients(trainer_id,first_name) VALUES('"+returningTrainer+"','Returning Pro') RETURNING id");
check(Boolean(returningClient),'Pro INSERT RETURNING allowed under client SELECT RLS');
check(Boolean(await scalar("INSERT INTO public.workouts(trainer_id,client_id) VALUES('"+returningTrainer+"','"+returningClient+"') RETURNING id")),'Pro workout INSERT RETURNING allowed');
await admin();await db.query("UPDATE public.trainer_entitlements SET trial_started_at=clock_timestamp()-interval '15 days',trial_ends_at=clock_timestamp()-interval '1 hour' WHERE trainer_id=$1",[returningTrainer]);await asUser(returningTrainer);
check(Boolean(await scalar("INSERT INTO public.clients(trainer_id,first_name) VALUES('"+returningTrainer+"','Returning Free') RETURNING id")),'Free vacancy INSERT RETURNING allowed');
check(Boolean(await scalar("INSERT INTO public.workouts(trainer_id,client_id) VALUES('"+returningTrainer+"','"+returningClient+"') RETURNING id")),'Free workout INSERT RETURNING allowed');
console.log('Pro Trial PostgreSQL/RLS assertions passed:',checks);
console.log(db.native ? 'Native PostgreSQL runtime; no remote connections.' : 'No remote connections; PGlite serializes queries, so native races run separately.');
await db.close();
