import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {createClient} from '@supabase/supabase-js';
import {randomBytes,randomUUID} from 'node:crypto';
import {writeFileSync,mkdirSync} from 'node:fs';
import {TARGET,BASE,identityGate,reviewedHashes,apiKeys,request,must,sql,quote,assertOwn,createFixture} from './pro-trial-hosted-tools.mjs';
identityGate();reviewedHashes();const keys=apiKeys(),tag='ota-'+randomBytes(5).toString('hex'),checks=[];
const check=(ok,label)=>{assert.ok(ok,label);checks.push({label,status:'PASS'});};
const compiled=await build({stdin:{contents:"export * from './src/lib/updateSafety';export * from './src/lib/workoutService';",resolveDir:process.cwd(),loader:'ts'},bundle:true,write:false,format:'esm',platform:'node',plugins:[{name:'scoped-sdk',setup(b){b.onResolve({filter:/^\.\/supabase$/},()=>({path:'sdk',namespace:'fixture'}));b.onLoad({filter:/.*/,namespace:'fixture'},()=>({contents:'export const supabase=globalThis.__otaHostedSdk;export const getTrainerId=()=>globalThis.__otaHostedTrainer;export const ensureTrainerProfile=async()=>{};',loader:'js'}));}}]});
// Import once for the guard, once after SDK assignment for the real service functions.
const guardBuild=await build({entryPoints:['src/lib/updateSafety.ts'],bundle:true,write:false,format:'esm',platform:'node'});
const guard=await import('data:text/javascript;base64,'+Buffer.from(guardBuild.outputFiles[0].text).toString('base64'));
let networkCalls=0;
const sdk=createClient(BASE,keys.anon,{global:{fetch:guard.protectedFetch(async(input,init)=>{networkCalls++;return fetch(input,{...init,redirect:'error'});})},auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
globalThis.__otaHostedSdk=sdk;let u=null,failure=null;const report={target:TARGET,checked_at:new Date().toISOString(),checks,android_device_e2e:false};
try {
 const settings=must(await request(keys,'/auth/v1/settings'),'Test Auth settings');
 const email=`cf-trial-${tag}@example.com`,password=randomBytes(24).toString('base64url')+'aA1!';
 if(settings.mailer_autoconfirm===true){
  const {data,error}=await sdk.auth.signUp({email,password,options:{data:{coachflow_trial_test_run:tag,first_name:'OTA Test',last_name:tag}}});
  if(data?.user?.id)u={id:data.user.id};if(error)throw error;check(Boolean(data.session&&u),'Real public signup through guarded SDK returns authenticated test session');report.public_signup='PASS';
 }else{
  const fixture=await createFixture(keys,tag,'guarded');u={id:fixture.id};
  const {data,error}=await sdk.auth.signInWithPassword({email:fixture.email,password:fixture.password});if(error)throw error;
  check(Boolean(data.session),'Real password sign-in through guarded SDK returns authenticated test session');report.public_signup='BLOCKED: Confirm email ON; SMTP/confirmation not prepared';
 }
 assertOwn(u,tag);globalThis.__otaHostedTrainer=u.id;
 const service=await import('data:text/javascript;base64,'+Buffer.from(compiled.outputFiles[0].text).toString('base64'));
 const rightsResult=await sdk.rpc('get_my_entitlement');if(rightsResult.error)throw rightsResult.error;const rights=rightsResult.data;
 check(rights.plan==='pro'&&rights.source==='trial'&&rights.remaining_days===14,'Guarded SDK receives real automatic 14-day Pro Trial');
 check(Date.parse(rights.trial_ends_at)-Date.parse(rights.trial_started_at)===14*86400000,'Trial dates are fourteen server days');
 const clients=[];for(let i=0;i<5;i++){const r=await sdk.from('clients').insert({trainer_id:u.id,first_name:'OTA client '+i,last_name:'Fixture',color_label:'olive'}).select('id').single();if(r.error)throw r.error;clients.push(r.data.id);}
 const groupId=randomUUID(),entries=[0,1].map(i=>({exercise:{id:'22222222-2222-2222-2222-22222222220'+(i+1)},sets:2,reps:10,rpe:null,rest:30,groupId,groupSlotId:randomUUID(),groupOrder:i}));
 const workout=await service.saveWorkoutPlan({clientId:clients[0],name:'OTA retained group',scheduledDate:null,scheduledTime:null,entries});
 await service.beginWorkouts([workout]);
 const set=sql(`SELECT s.id FROM public.workout_exercise_sets s JOIN public.workout_exercises e ON e.id=s.workout_exercise_id WHERE e.workout_id=${quote(workout)}::uuid ORDER BY e.order_index,s.set_number LIMIT 1`)[0];
 await service.updateWorkoutSetValue(set.id,'weight',42);
 check(Number(sql(`SELECT weight FROM public.workout_exercise_sets WHERE id=${quote(set.id)}::uuid`)[0].weight)===42,'Actual current workout service persists a grouped workout set through guarded SDK');
 check(guard.getUpdateSafety().operations===0,'All real registration/RPC/save response bodies release the update guard');
 const beforeCalls=networkCalls;check(guard.acquireUpdateLock(()=>true),'Idle real SDK can acquire activation lock');
 const denied=await sdk.from('clients').update({first_name:'Forbidden while switching'}).eq('id',clients[0]);
 check(Boolean(denied.error)&&networkCalls===beforeCalls,'Native update lock blocks actual SDK write before any HTTP request');
 guard.releaseUpdateLock();
 check(sql(`SELECT first_name FROM public.clients WHERE id=${quote(clients[0])}::uuid`)[0].first_name==='OTA client 0','Blocked write did not mutate user data');
 await service.finishWorkout(workout);
 check(sql(`SELECT status FROM public.workouts WHERE id=${quote(workout)}::uuid`)[0].status==='completed','Grouped workout actually finishes after guard release');
 assertOwn(u,tag);sql(`UPDATE public.trainer_entitlements SET trial_started_at=clock_timestamp()-interval '15 days',trial_ends_at=clock_timestamp()-interval '1 second' WHERE trainer_id=${quote(u.id)}::uuid`);
 const free=await sdk.rpc('get_my_entitlement');if(free.error)throw free.error;
 const roster=await sdk.rpc('list_my_clients');if(roster.error)throw roster.error;
 check(free.data.plan==='free'&&roster.data.length===5&&roster.data.filter(c=>!c.access_locked).length===3,'Guarded current contract switches to Free with fixed three accessible and two locked');
 check(roster.data.every(c=>c.color_label===null),'Free masks all Pro colors through actual SDK');
 assertOwn(u,tag);sql(`UPDATE public.trainer_entitlements SET pro_source='manual',pro_valid_from=clock_timestamp() WHERE trainer_id=${quote(u.id)}::uuid`);
 const restored=await sdk.rpc('list_my_clients');if(restored.error)throw restored.error;
 check(restored.data.every(c=>!c.access_locked&&c.color_label==='olive'),'Pro restoration retains all clients/colors');
 check(sql(`SELECT count(*)::int AS n FROM public.workout_exercise_sets s JOIN public.workout_exercises e ON e.id=s.workout_exercise_id WHERE e.workout_id=${quote(workout)}::uuid`)[0].n===4,'Grouped history remains intact across entitlement transitions');
 check(guard.getUpdateSafety().operations===0,'No leaked guarded operations after Auth/PostgREST/RPC lifecycle');
 report.status='PASS';
}catch(error){failure=error;report.status='FAIL';report.error=error.message;console.error(error.message);}
finally{
 guard.releaseUpdateLock();
 try {for(const own of sql(`SELECT id FROM auth.users WHERE raw_user_meta_data->>'coachflow_trial_test_run'=${quote(tag)}`)){assertOwn(own,tag);must(await request(keys,'/auth/v1/admin/users/'+own.id,{method:'DELETE',admin:true}),'Clean own OTA hosted fixture');}report.cleanup={status:'PASS'};}
 catch(error){failure??=error;report.cleanup={status:'FAIL',error:error.message};}
 mkdirSync('supabase/attestation/evidence/android_ota_20261014',{recursive:true});writeFileSync('supabase/attestation/evidence/android_ota_20261014/guarded-hosted.json',JSON.stringify(report,null,2));
 delete globalThis.__otaHostedSdk;delete globalThis.__otaHostedTrainer;
 console.log(JSON.stringify({status:report.status,checks:checks.length,cleanup:report.cleanup,device_e2e:false}));
}
if(failure)process.exitCode=1;
