import assert from 'node:assert/strict';
import {randomUUID,randomBytes} from 'node:crypto';
import {createClient} from '@supabase/supabase-js';
import {connect} from './migrate.mjs';
import {workoutPlanPayload} from '../../src/lib/workoutPlanPayload.ts';
const env=process.env,url=new URL(env.SUPABASE_PUBLIC_URL??'http://invalid');
if(env.COACHFLOW_SELFHOSTED_SMOKE!=='SYNTHETIC_TARGET_ONLY'||url.hostname.endsWith('.supabase.co'))throw Error('Explicit isolated self-hosted target required; Supabase Cloud is forbidden');
const db=await connect(env.TARGET_DATABASE_URL),created=[],checks=[];
const options={auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}};
const admin=createClient(url.href,env.SUPABASE_SERVICE_ROLE_KEY,options);
const must=result=>{if(result.error)throw Error(result.error.code??'Supabase operation failed');return result.data;};
const check=(v,label)=>{assert.ok(v,label);checks.push(label);};
try{
 const marker=(await db.query('SELECT id FROM coachflow_migration_control.identity')).rows[0]?.id;
 if(marker!==env.COACHFLOW_PROJECT_ID)throw Error('Target identity mismatch');
 const users=[];
 for(let i=0;i<2;i++){const password=randomBytes(24).toString('base64url'),email='migration-'+randomUUID()+'@example.invalid';const user=must(await admin.auth.admin.createUser({email,password,email_confirm:true})).user;created.push(user.id);const c=createClient(url.href,env.SUPABASE_ANON_KEY,options);const session=must(await c.auth.signInWithPassword({email,password}));check(session.user.id===user.id,'Real Supabase Auth password login '+i);users.push({id:user.id,c,token:session.session.access_token});}
 const[a,b]=users,client=must(await a.c.from('clients').insert({trainer_id:a.id,first_name:'Synthetic migration',last_name:'Test',goal:'Strength'}).select('id').single());
 check(must(await b.c.from('clients').select('id').eq('id',client.id)).length===0,'Actual PostgREST/RLS blocks second trainer');
 check(must(await a.c.rpc('get_my_entitlement')).source==='trial','Actual RPC returns server Trial');
 const exercise=must(await a.c.from('exercise_library').select('id').eq('is_custom',false).limit(1).single());
 const payload=workoutPlanPayload({clientId:client.id,name:'Synthetic M46 smoke',scheduledDate:new Date().toISOString().slice(0,10),scheduledTime:null,entries:[{exercise,sets:2,reps:10,rpe:null,rest:90,weight:30,weightUnit:'kg',measurementType:'reps'}]});
 const operation=randomUUID(),args={p_workout_id:null,p_expected_revision:null,p_operation_id:operation,p_command:'plan',p_payload:payload};
 const receipt=must(await a.c.rpc('mutate_workout_atomic',args));check(must(await a.c.rpc('mutate_workout_atomic',args)).replayed,'Actual RPC is idempotent');
 must(await a.c.rpc('begin_workouts',{p_workout_ids:[receipt.workout_id]}));const snapshot=must(await a.c.rpc('get_workout_edit_snapshot',{p_workout_id:receipt.workout_id}));
 const sets=snapshot.workout_exercises.flatMap(e=>e.workout_exercise_sets.map(s=>({id:s.id,weight:32.5,reps:10,duration_seconds:null,rpe:7,variation_value:null,completed:true})));
 must(await a.c.rpc('mutate_workout_atomic',{p_workout_id:receipt.workout_id,p_expected_revision:snapshot.edit_revision,p_operation_id:randomUUID(),p_command:'snapshot',p_payload:{measurement_version:1,sets,notes:snapshot.workout_exercises.map(e=>({id:e.id,notes:''})),finish:true}}));
 check(must(await a.c.from('workouts').select('status').eq('id',receipt.workout_id).single()).status==='completed','Actual persisted workout completion confirmed');
 must(await a.c.from('client_measurements').insert({client_id:client.id,measured_at:new Date().toISOString().slice(0,10),weight:72.5}));check(must(await b.c.from('client_measurements').select('id').eq('client_id',client.id)).length===0,'Actual measurement RLS');
 if(env.APP_PUBLIC_URL){const r=await fetch(new URL('/api/coachflow-ai?path=status',env.APP_PUBLIC_URL),{headers:{Authorization:'Bearer '+b.token},signal:AbortSignal.timeout(10000)});check(r.status===404||(r.ok&&(await r.json()).enabled===false),'Ordinary account has no AI; no generation request sent');}
 must(await a.c.rpc('delete_trainer_account'));check(!(await db.query('SELECT id FROM auth.users WHERE id=$1',[a.id])).rowCount,'Actual ordinary account deletion confirmed');
 console.log(JSON.stringify({status:'PASS',checks,paidCalls:0,syntheticOnly:true},null,2));
}finally{
 // Only exact IDs created by this invocation; never delete existing accounts.
 for(const id of created){try{const {data}=await admin.auth.admin.getUserById(id);if(data?.user){await db.query("SELECT set_config('request.jwt.claim.sub',$1,false)",[id]);await db.query('SELECT public.delete_trainer_account()');}}catch{console.error('Synthetic cleanup requires inspection: '+id);}}
 await db.end();
}
