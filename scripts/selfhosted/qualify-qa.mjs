import assert from 'node:assert/strict';
import {randomUUID,randomBytes} from 'node:crypto';
import {writeFile} from 'node:fs/promises';
import {performance} from 'node:perf_hooks';
import {createClient as supabaseClient} from '@supabase/supabase-js';
import {connect} from '../timeweb/migrate.mjs';
import {workoutPlanPayload} from '../../src/lib/workoutPlanPayload.ts';
import {createClientWithTransport} from '../../src/lib/clientCreation.ts';

const env=process.env;
const qaDirectory=env.COACHFLOW_QA_DIRECTORY??'/opt/coachmode/qa';
assert.equal(env.COACHFLOW_PROJECT_ID,'beget-coachmode-qa');
assert.equal(new URL(env.SUPABASE_PUBLIC_URL).hostname,'127.0.0.1');
assert.equal(new URL(env.TARGET_DATABASE_URL).hostname,'127.0.0.1');
const db=await connect(env.TARGET_DATABASE_URL),checks=[],timings=[];
const options={auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}};
const client=()=>supabaseClient(env.SUPABASE_PUBLIC_URL,env.SUPABASE_ANON_KEY,options);
const must=r=>{if(r.error)throw Error('QA API error '+r.error.code+': '+r.error.message);return r.data;};
const check=(condition,label)=>{assert.ok(condition,label);checks.push(label);};
const privateUsers=[];
async function signup(metadata={}){
 const c=client(),email='beget-qa-'+randomUUID()+'@example.invalid',password=randomBytes(24).toString('base64url');
 const user=must(await c.auth.signUp({email,password,options:{data:metadata}})).user;
 check(Boolean(user?.id),'Real HTTP registration with synthetic email');
 must(await c.auth.signOut());must(await c.auth.signInWithPassword({email,password}));
 check(Boolean(must(await c.auth.refreshSession()).session?.access_token),'Auth token refresh');
 privateUsers.push({id:user.id,email,password});return {id:user.id,c,email};
}
async function createClient(user,name){return createClientWithTransport({first_name:name,goal:'Synthetic strength goal'},{trainerId:user.id,authorize:async()=>{must(await user.c.auth.getUser());},insert:async row=>must(await user.c.from('clients').insert(row).select('id').single())});}
async function plan(user,person,exercise,name='Synthetic QA workout'){
 const date=new Date().toISOString().slice(0,10),operation=randomUUID();
 const payload=workoutPlanPayload({clientId:person.id,name,scheduledDate:date,scheduledTime:'16:30',entries:[{exercise,sets:2,reps:10,rpe:null,rest:90,weight:30,weightUnit:'kg',measurementType:'reps'}]});
 const args={p_workout_id:null,p_expected_revision:null,p_operation_id:operation,p_command:'plan',p_payload:payload};
 const receipt=must(await user.c.rpc('mutate_workout_atomic',args));
 check(must(await user.c.rpc('mutate_workout_atomic',args)).replayed,'Plan operation idempotency');
 return receipt.workout_id;
}
try{
 check((await db.query('SELECT id FROM coachflow_migration_control.identity')).rows[0].id===env.COACHFLOW_PROJECT_ID,'Explicit isolated target identity');
 check(Number((await db.query('SELECT count(*) n FROM supabase_migrations.schema_migrations')).rows[0].n)===46,'M46 migration ledger');
 check(Number((await db.query("SELECT count(*) n FROM pg_tables WHERE schemaname='public'")).rows[0].n)===43,'43 public tables');
 const a=await signup();
 check(must(await a.c.rpc('get_my_entitlement')).source==='trial','Registration grants server Trial');
 const referral=must(await a.c.rpc('get_my_referrals',{}));
 check(must(await a.c.rpc('validate_referral_code',{p_code:referral.code}))===true,'Referral code validation over HTTP');
 const b=await signup({referral_code:referral.code});
 check(must(await a.c.rpc('get_my_referrals',{})).items.length===1,'Referral binding from Auth metadata');
 const own=await createClient(a,'Synthetic Alpha'),foreign=await createClient(b,'Synthetic Beta');
 check(must(await b.c.from('clients').select('id').eq('id',own.id)).length===0,'Second trainer cannot read foreign client');
 must(await a.c.from('clients').update({notes:'Synthetic edited notes'}).eq('id',own.id));
 check(must(await a.c.rpc('get_my_client',{p_client_id:own.id})).notes==='Synthetic edited notes','Client editing persists');
 const illegal=await b.c.from('clients').update({trainer_id:a.id}).eq('id',foreign.id).select('id');
 check(Boolean(illegal.error)||illegal.data.length===0,'Client ownership reassignment rejected');
 const exercise=must(await a.c.from('exercise_library').select('*').eq('is_custom',false).limit(1).single());
 const wid=await plan(a,own,exercise);
 let snapshot=must(await a.c.rpc('get_workout_edit_snapshot',{p_workout_id:wid}));
 check(Boolean(snapshot.workout_exercises.length),'Saved plan readback');
 check(Boolean((await b.c.rpc('get_workout_edit_snapshot',{p_workout_id:wid})).error),'Foreign workout access rejected');
 must(await a.c.rpc('begin_workouts',{p_workout_ids:[wid]}));
 snapshot=must(await a.c.rpc('get_workout_edit_snapshot',{p_workout_id:wid}));
 const sets=snapshot.workout_exercises.flatMap(e=>e.workout_exercise_sets.map(s=>({id:s.id,weight:32.5,reps:10,duration_seconds:null,rpe:7,variation_value:null,completed:true})));
 const finish={p_workout_id:wid,p_expected_revision:snapshot.edit_revision,p_operation_id:randomUUID(),p_command:'snapshot',p_payload:{measurement_version:1,sets,notes:snapshot.workout_exercises.map(e=>({id:e.id,notes:'Synthetic execution'})),finish:true}};
 must(await a.c.rpc('mutate_workout_atomic',finish));
 check(must(await a.c.rpc('mutate_workout_atomic',finish)).replayed,'Completion operation idempotency');
 const saved=must(await a.c.from('workouts').select('*').eq('id',wid).single());
 check(saved.status==='completed','Actual completion persisted');
 check(saved.scheduled_date===new Date().toISOString().slice(0,10)&&saved.scheduled_time.startsWith('16:30'),'Calendar date and time persisted');
 const history=must(await a.c.rpc('get_workout_edit_snapshot',{p_workout_id:wid}));
 check(history.workout_exercises.flatMap(e=>e.workout_exercise_sets).every(s=>s.completed&&Number(s.weight)===32.5&&s.reps===10),'History retains actual values rather than planned values');
 for(const [offset,weight] of [[1,73],[0,72.5]]){const date=new Date(Date.now()-offset*86400000).toISOString().slice(0,10);must(await a.c.from('client_measurements').insert({client_id:own.id,measured_at:date,weight}));}
 const measurements=must(await a.c.from('client_measurements').select('weight').eq('client_id',own.id));
 check(measurements.length===2&&measurements.some(x=>Number(x.weight)===72.5),'Measurements and analytics source data');
 check(must(await b.c.from('client_measurements').select('id').eq('client_id',own.id)).length===0,'Measurement RLS');
 for(let i=0;i<3;i++)await createClient(a,'Synthetic Free '+i);
 await db.query("UPDATE trainer_entitlements SET trial_started_at=now()-interval '16 days',trial_ends_at=now()-interval '2 days' WHERE trainer_id=$1",[a.id]);
 check(must(await a.c.rpc('get_my_entitlement')).plan==='free','Expired Trial becomes Free');
 check(must(await a.c.rpc('list_my_clients')).filter(x=>!x.access_locked).length===3,'Free fixed three-client roster');
 check(Boolean((await a.c.from('clients').insert({trainer_id:a.id,first_name:'Synthetic overflow'})).error),'Free overflow blocked on server');
 await db.query("UPDATE trainer_entitlements SET pro_source='manual',pro_valid_from=now(),pro_valid_until=now()+interval '30 days' WHERE trainer_id=$1",[a.id]);
 check(must(await a.c.rpc('get_my_entitlement')).plan==='pro','Manual synthetic Pro entitlement');
 const feedback=must(await a.c.from('feedback').insert({user_id:a.id,type:'bug',message:'Synthetic QA support request'}).select('id').single());
 check(must(await b.c.from('feedback').select('id').eq('id',feedback.id)).length===0,'Support requests private to trainer');
 check(Boolean((await a.c.from('user_roles').update({role:'admin'}).eq('user_id',a.id)).error),'Trainer cannot self-promote');
 await db.query("UPDATE user_roles SET role='admin' WHERE user_id=$1",[b.id]);
 check(must(await b.c.rpc('is_admin'))===true,'Admin role RPC');
 check(must(await b.c.from('feedback').select('id').eq('id',feedback.id)).length===1,'Administrator reads support request');
 must(await b.c.from('feedback').update({status:'resolved'}).eq('id',feedback.id));
 check(must(await a.c.from('feedback').select('status').eq('id',feedback.id).single()).status==='resolved','Support workflow update');
 const persistenceWorkout=await plan(b,foreign,exercise,'Synthetic persistence sentinel');
 // Bounded read-only workload; never AI/model endpoints.
 await Promise.all(Array.from({length:4},async()=>{for(let i=0;i<15;i++){const started=performance.now();must(await b.c.rpc('get_my_entitlement'));timings.push(performance.now()-started);}}));
 must(await a.c.rpc('delete_trainer_account'));
 check(Number((await db.query('SELECT count(*) n FROM auth.users WHERE id=$1',[a.id])).rows[0].n)===0,'Ordinary account deletion including workout history');
 check(Number((await db.query('SELECT count(*) n FROM clients WHERE trainer_id=$1',[a.id])).rows[0].n)===0,'Deleted account client cleanup');
 await writeFile(qaDirectory+'/synthetic-users.json',JSON.stringify({owner:privateUsers.find(u=>u.id===b.id),clientId:foreign.id,workoutId:persistenceWorkout},null,2),{mode:0o600});
 const sorted=timings.toSorted((a,b)=>a-b);
 const result={status:'PASS',syntheticOnly:true,paidCalls:0,registrationAutoconfirmForQa:true,smtpDeliveryTested:false,checks,apiLoad:{requests:timings.length,concurrency:4,p50Ms:sorted[Math.floor(sorted.length*.5)],p95Ms:sorted[Math.floor(sorted.length*.95)],maxMs:sorted.at(-1)}};
 await writeFile(qaDirectory+'/qualification.json',JSON.stringify(result,null,2),{mode:0o600});console.log(JSON.stringify(result,null,2));
}finally{await db.end();}
