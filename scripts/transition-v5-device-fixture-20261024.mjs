import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,existsSync} from 'node:fs';
import {createHash,randomBytes,randomUUID} from 'node:crypto';
import {openTestCdp} from './android-test-cdp.mjs';
import {identityGate,apiKeys,request,must,sql,quote,TARGET} from './pro-trial-hosted-tools.mjs';
const dir='output/m35-transition-install-20261024',file=dir+'/owned-upgrade-fixture.json';
const hash=x=>createHash('sha256').update(x).digest('hex');
identityGate();const keys=apiKeys();let c=await openTestCdp();
try{
 const account=await c.evaluate("(()=>{const a=JSON.parse(localStorage.getItem('coachflowTestAuthSession')??sessionStorage.getItem('coachflowTestAuthSession')??'null');return {id:a?.user?.id,token:a?.access_token}})()");
 assert(account.id&&account.token,'Current Test account must be authenticated');
 const verified=must(await request(keys,'/auth/v1/user',{token:account.token}),'Verify only current Test identity');assert.equal(verified.id,account.id);
 const rest=(path,opt={})=>request(keys,'/rest/v1/'+path,{token:account.token,...opt});
 const rpc=(name,body)=>rest('rpc/'+name,{method:'POST',body});
 const mode=process.argv[2];
 async function snapshot(wid){const w=must(await rest('workouts?id=eq.'+wid+'&select=id,client_id,name,status,scheduled_date,scheduled_time,completed_at'),'Read fixture workout')[0];assert(w);const exercises=must(await rest('workout_exercises?workout_id=eq.'+wid+'&select=id,exercise_id,notes,rest_seconds,order_index,workout_exercise_sets(id,set_number,weight,reps,rpe,variation_value,completed)&order=order_index.asc'),'Read fixture sets');for(const e of exercises)e.workout_exercise_sets.sort((a,b)=>a.set_number-b.set_number);return {workout:w,exercises};}
 if(mode==='--create'){
  const resume=process.argv.includes('--resume');
  assert(!existsSync(file)||resume,'Own fixture already exists; never overwrite');
  const partial=resume?JSON.parse(readFileSync(file,'utf8')):null;
  if(partial){assert.equal(partial.trainerId,account.id);assert(partial.tag.startsWith('Transition-v5-20261024-')&&!partial.dataHash&&partial.workoutIds.length===1);const own=must(await rpc('get_my_client',{p_client_id:partial.clientId}),'Verify partial fixture owner');assert.equal(own.trainer_id,account.id);assert.equal(own.notes,partial.tag);}
  const initial=JSON.parse(readFileSync('supabase/attestation/evidence/m35_transition_install_20261024/native-upgrade-before.json','utf8'));assert.equal(hash(account.id),initial.state.authIdentityHash);
  const ent=must(await rpc('get_my_entitlement',{}),'Trial entitlement');assert.equal(ent.plan,'pro');assert.equal(ent.source,'trial');
  const tag=partial?.tag??'Transition-v5-20261024-'+randomBytes(5).toString('hex');
  const client=partial?{id:partial.clientId}:must(await rest('clients?select=id',{method:'POST',headers:{Prefer:'return=representation'},body:{trainer_id:account.id,first_name:'Проверка обновления',last_name:'Служебный пример',notes:tag}}),'Create own upgrade client')[0];
  const fixture=partial??{tag,trainerId:account.id,authIdentityHash:hash(account.id),clientId:client.id,workoutIds:[],at:new Date().toISOString()};writeFileSync(file,JSON.stringify(fixture,null,2));
  const groupId=randomUUID();
  for(const label of ['История','План']){if(fixture.workoutIds.length>['История','План'].indexOf(label))continue;const id=must(await rpc('save_workout_plan_atomic',{p_workout_id:null,p_template_id:null,p_client_id:client.id,p_name:'Проверка перехода · '+label,p_scheduled_date:'2026-10-25',p_scheduled_time:null,p_entries:label==='История'?[{exercise_id:'22222222-2222-2222-2222-222222222201',sets:3,reps:9,rest_seconds:60}]:[0,1].map(i=>({exercise_id:'22222222-2222-2222-2222-22222222220'+(i+1),sets:2,reps:9,rest_seconds:60,group_id:groupId,group_slot_id:randomUUID(),group_order:i,continuation_index:0,round_offset:0,group_rest_between_exercises_seconds:0,group_rest_between_rounds_seconds:90})),p_expected_updated_at:null}),'Create own fixture plan');fixture.workoutIds.push(id);writeFileSync(file,JSON.stringify(fixture,null,2));}
  const history=await snapshot(fixture.workoutIds[0]);must(await rpc('begin_workouts',{p_workout_ids:[history.workout.id]}),'Server start receipt');
  for(const s of history.exercises.flatMap(e=>e.workout_exercise_sets))must(await rest('workout_exercise_sets?id=eq.'+s.id+'&select=id',{method:'PATCH',headers:{Prefer:'return=representation'},body:{weight:42,reps:9,completed:true}}),'Save fixture set');
  const completed=must(await rest('workouts?id=eq.'+history.workout.id+'&select=id,status',{method:'PATCH',headers:{Prefer:'return=representation'},body:{status:'completed',completed_at:new Date().toISOString()}}),'Finish own fixture history');assert.equal(completed[0].status,'completed');
  const data=await Promise.all(fixture.workoutIds.map(snapshot));fixture.dataHash=hash(JSON.stringify(data));
  const plan=data[1];fixture.recoveryKey='coachflowWorkoutRecovery:'+account.id+':'+plan.workout.id;
  const recovery={clientId:client.id,name:plan.workout.name,status:plan.workout.status,scheduledDate:plan.workout.scheduled_date,scheduledTime:plan.workout.scheduled_time,exercises:plan.exercises.map(e=>({id:e.id,exerciseId:e.exercise_id,notes:e.notes??'',restSeconds:e.rest_seconds,sets:e.workout_exercise_sets.map(s=>({...s,weight:Number(s.weight),rpe:s.rpe==null?null:Number(s.rpe)}))})),dirty:false};
  const serialized=JSON.stringify(recovery);fixture.recoveryHash=hash(serialized);
  await c.evaluate('(()=>{const key='+JSON.stringify(fixture.recoveryKey)+';if(localStorage.getItem(key)!==null)throw Error("Refuse overwrite existing recovery");localStorage.setItem(key,'+JSON.stringify(serialized)+');return true})()');
  writeFileSync(file,JSON.stringify(fixture,null,2));console.log(JSON.stringify({status:'PASS own fixture created',testRef:TARGET,clients:1,workouts:2,sets:7,completedHistory:1,savedLocalPlan:1,accountChanged:false,credentialsSaved:false,trialDays:ent.remaining_days}));
 }else{
  const fixture=JSON.parse(readFileSync(file,'utf8'));assert.equal(fixture.trainerId,account.id);assert.equal(fixture.authIdentityHash,hash(account.id));
  if(mode==='--verify'){
   const data=await Promise.all(fixture.workoutIds.map(snapshot));assert.equal(hash(JSON.stringify(data)),fixture.dataHash,'Fixture history/plan/set values changed');
   const local=await c.evaluate('(async()=>{const s=localStorage.getItem('+JSON.stringify(fixture.recoveryKey)+');return {exists:s!==null,hash:s===null?null:Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(s)))).map(x=>x.toString(16).padStart(2,"0")).join("")}})()');assert(local.exists);assert.equal(local.hash,fixture.recoveryHash);
   console.log(JSON.stringify({status:'PASS same account, client, two workouts, seven sets and exact local plan',tokensPrinted:false}));
  }else if(mode==='--write-check'){
   const data=await Promise.all(fixture.workoutIds.map(snapshot));assert.equal(hash(JSON.stringify(data)),fixture.dataHash);
   const set=data[1].exercises[0].workout_exercise_sets[0];
   const args={base:'https://'+TARGET+'.supabase.co',anon:keys.anon,token:account.token,id:set.id,weight:Number(set.weight),reps:Number(set.reps)};
   const check=await c.evaluate('(async(args)=>{const h={apikey:args.anon,Authorization:"Bearer "+args.token,"Content-Type":"application/json",Prefer:"return=representation"};async function patch(fromW,fromR,toW,toR){const u=args.base+"/rest/v1/workout_exercise_sets?id=eq."+args.id+"&weight=eq."+fromW+"&reps=eq."+fromR+"&select=id,weight,reps";const r=await fetch(u,{method:"PATCH",headers:h,body:JSON.stringify({weight:toW,reps:toR})});const rows=await r.json();if(!r.ok||!Array.isArray(rows)||rows.length!==1)throw Error("Fixture save not acknowledged");return rows[0];}async function read(){const r=await fetch(args.base+"/rest/v1/workout_exercise_sets?id=eq."+args.id+"&select=weight,reps",{headers:h});const rows=await r.json();if(!r.ok||rows.length!==1)throw Error("Readback failed");return rows[0];}await patch(args.weight,args.reps,args.weight+5,args.reps+1);let v=await read();if(Number(v.weight)!==args.weight+5||Number(v.reps)!==args.reps+1)throw Error("Persisted save mismatch");await patch(args.weight+5,args.reps+1,args.weight,args.reps);v=await read();if(Number(v.weight)!==args.weight||Number(v.reps)!==args.reps)throw Error("Restore mismatch");return {writeReadback:true,originalValuesRestored:true};})('+JSON.stringify(args)+')');
   assert(check.writeReadback&&check.originalValuesRestored);const restored=await Promise.all(fixture.workoutIds.map(snapshot));assert.equal(hash(JSON.stringify(restored)),fixture.dataHash);
   writeFileSync('supabase/attestation/evidence/m35_transition_install_20261024/webview-write-readback.json',JSON.stringify({status:'PASS',testRef:TARGET,realAndroidWebViewFetch:true,writeReadback:true,originalFixtureValuesRestored:true,productionRequests:0},null,2));
   console.log(JSON.stringify({status:'PASS real Test v5 WebView save/readback; fixture values restored'}));
  }else if(mode==='--cleanup'){
   const unchanged=await Promise.all(fixture.workoutIds.map(snapshot));assert.equal(hash(JSON.stringify(unchanged)),fixture.dataHash,'Fixture was edited; do not delete');
   const own=sql('SELECT id FROM public.clients WHERE id='+quote(fixture.clientId)+'::uuid AND trainer_id='+quote(account.id)+'::uuid AND notes='+quote(fixture.tag));assert.equal(own.length,1);
   for(const id of fixture.workoutIds){const owned=sql('SELECT id FROM public.workouts WHERE id='+quote(id)+'::uuid AND trainer_id='+quote(account.id)+'::uuid AND client_id='+quote(fixture.clientId)+'::uuid');assert.equal(owned.length,1);const removed=must(await rest('workouts?id=eq.'+id+'&trainer_id=eq.'+account.id+'&select=id',{method:'DELETE',headers:{Prefer:'return=representation'}}),'Delete only own upgrade workout');assert.equal(removed.length,1);}
   sql('BEGIN;DO $$ BEGIN IF EXISTS(SELECT 1 FROM public.workouts WHERE client_id='+quote(fixture.clientId)+'::uuid) THEN RAISE EXCEPTION \'Other workout appeared; do not remove fixture client\'; END IF;END $$;DELETE FROM public.clients WHERE id='+quote(fixture.clientId)+'::uuid AND trainer_id='+quote(account.id)+'::uuid AND notes='+quote(fixture.tag)+';COMMIT;');
   const removedLocal=await c.evaluate('(()=>{const key='+JSON.stringify(fixture.recoveryKey)+';const s=localStorage.getItem(key);if(s&&JSON.parse(s).dirty)throw Error("Edited fixture recovery; retain it");localStorage.removeItem(key);return true})()');assert(removedLocal);
   fixture.cleanedAt=new Date().toISOString();writeFileSync(file,JSON.stringify(fixture,null,2));console.log(JSON.stringify({status:'PASS only own upgrade examples removed',newUserAccountPreserved:true,priorRecoveryRecordsPreserved:true}));
  }else throw Error('Use --create/--verify/--cleanup');
 }
}finally{c.close();}
