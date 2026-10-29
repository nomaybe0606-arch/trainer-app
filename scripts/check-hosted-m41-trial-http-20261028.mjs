import {writeFileSync} from 'node:fs';
const save=(name,value)=>writeFileSync('output/hosted-m41-20261028/'+name,JSON.stringify(value,null,2));
import assert from 'node:assert/strict';import {randomBytes,randomUUID} from 'node:crypto';
import {TARGET,identityGate,apiKeys,sql,quote,request,must,createFixture,signin,assertOwn} from './lib/hostedM41Test.mjs';
identityGate();const keys=apiKeys(),tag=randomBytes(6).toString('hex'),users=[],checks=[],blockers=[];
const check=(value,label)=>{assert.ok(value,label);checks.push({label,status:'PASS'});};
const rest=(table,token,options={})=>request(keys,'/rest/v1/'+table,{token,...options});
const rpc=(name,token,body={})=>rest('rpc/'+name,token,{method:'POST',body});
const read=(table,token)=>rest(table,token).then(r=>must(r,'Read '+table));
const insert=(table,token,body)=>rest(table+'?select=id',token,{method:'POST',body,headers:{Prefer:'return=representation'}}).then(r=>must(r,'Insert '+table)[0]);
const deny=async(promise,label)=>{const r=await promise;check(!r.ok||(Array.isArray(r.data)&&r.data.length===0)||r.data===null,label);return r;};
const setDates=(u,delta)=>{assertOwn(u,tag);sql(`UPDATE public.trainer_entitlements SET trial_started_at=clock_timestamp()-interval '15 days',trial_ends_at=clock_timestamp()+interval '${delta}' WHERE trainer_id=${quote(u.id)}::uuid`);};
async function newUser(label){const u=await createFixture(keys,tag,label);users.push(u);const s=await signin(keys,u);return {...u,token:s.access_token};}
let signupStatus=null;
try{
 const password=randomBytes(24).toString('base64url')+'aA1!',email=`cf-trial-${tag}-signup@example.com`;
 const signup=await request(keys,'/auth/v1/signup',{method:'POST',body:{email,password,data:{coachflow_trial_test_run:tag,first_name:'Signup fixture'}}});
 signupStatus={http_status:signup.status,code:signup.data?.error_code??signup.data?.code??null};
 if(signup.ok&&signup.data?.user?.id){
   const u={id:signup.data.user.id,email,password,label:'signup'};users.push(u);assertOwn(u,tag);
   if(!signup.data.access_token)must(await request(keys,'/auth/v1/admin/users/'+u.id,{admin:true,method:'PUT',body:{email_confirm:true}}),'Confirm only synthetic signup');
   const s=await signin(keys,u),ent=must(await rpc('get_my_entitlement',s.access_token),'Signup entitlement');
   check(ent.source==='trial'&&ent.plan==='pro'&&Date.parse(ent.trial_ends_at)-Date.parse(ent.trial_started_at)===14*86400000,'Public Auth signup automatically grants 14 calendar days');
 }else{blockers.push({test:'Public Auth signup',status:'FAIL',...signupStatus,message:signup.data?.msg??signup.data?.message??'Signup did not return an account'});}
 console.log('Public signup HTTP status:',signup.status,'(credentials not printed)');
 for(let count=0;count<=6;count++){
  const u=await newUser('count'+count);const e=must(await rpc('get_my_entitlement',u.token),'Initial entitlement');
  check(e.plan==='pro'&&e.source==='trial'&&e.remaining_days===14,'Auth registration Trial '+count);
  check(Date.parse(e.trial_ends_at)-Date.parse(e.trial_started_at)===14*86400000,'Server 14-day duration '+count);
  const another=await signin(keys,u);check(another.access_token!==u.token,'Independent device JWT '+count);
  const e2=must(await rpc('get_my_entitlement',another.access_token),'Second-device rights');check(e2.trial_ends_at===e.trial_ends_at,'Login does not reset trial '+count);
  must(await rest('trainer_profiles?id=eq.'+u.id,u.token,{method:'PATCH',body:{first_name:'Recovered fixture'}}),'Restore profile');check(must(await rpc('get_my_entitlement',u.token),'Restored entitlement').trial_ends_at===e.trial_ends_at,'Profile restoration does not reset trial '+count);
  const clients=[];for(let i=0;i<count;i++)clients.push(await insert('clients',u.token,{trainer_id:u.id,first_name:'Client '+i,last_name:'Synthetic',notes:'History survives',goal:'Private goal',color_label:'olive'}));
  await deny(rest('trainer_entitlements?trainer_id=eq.'+u.id,u.token,{method:'PATCH',body:{trial_ends_at:'2099-01-01T00:00:00Z'}}),'Direct entitlement tampering denied '+count);
  for(const theme of ['olive','sand','dusty-rose'])check(must(await rpc('set_my_accent_theme',u.token,{p_theme:theme}),'Pro theme').effective_accent_theme===theme,'Pro theme stored '+theme+' '+count);
  must(await rpc('set_my_accent_theme',u.token,{p_theme:'olive'}),'Save desired Olive');
  must(await rest('trainer_favorite_exercises',u.token,{method:'POST',body:{trainer_id:u.id,exercise_id:'22222222-2222-2222-2222-222222222201'}}),'Save Pro favorite');
  let workouts=[],groupedEntries=[];
  if(count===6){
    const groupId=randomUUID();groupedEntries=[0,1].map(i=>({exercise_id:'22222222-2222-2222-2222-22222222220'+(i+1),sets:2,reps:8+i,rest_seconds:30,group_id:groupId,group_slot_id:randomUUID(),group_order:i,group_rest_between_exercises_seconds:0,group_rest_between_rounds_seconds:60}));
    for(let i=0;i<3;i++){
     const wid=must(await rpc('save_workout_plan_atomic',u.token,{p_workout_id:null,p_template_id:null,p_client_id:clients[3+i].id,p_name:'Trial group '+i,p_scheduled_date:null,p_scheduled_time:null,p_entries:i===0?groupedEntries:[{exercise_id:'22222222-2222-2222-2222-222222222201',sets:2,reps:10,rest_seconds:30}],p_expected_updated_at:null}),'Create atomic workout');workouts.push(wid);
     await insert('client_measurements',u.token,{client_id:clients[3+i].id,measured_at:new Date().toISOString().slice(0,10),weight:75});
    }
    setDates(u,'5 seconds');
    const started=must(await rpc('begin_workouts',u.token,{p_workout_ids:workouts.slice(0,2)}),'Begin two concrete workouts');
    check(Object.keys(started.completion_deadlines).length===2,'Independent server receipts for parallel workouts');
    await deny(rest('workout_start_receipts',u.token,{method:'POST',body:{workout_id:workouts[2],trainer_id:u.id,client_id:clients[5].id,started_at:new Date().toISOString()}}),'Cannot forge third workout start receipt');
    const waitMs=Date.parse(started.trial_ends_at)-Date.parse(started.server_now)+350;await new Promise(r=>setTimeout(r,Math.max(0,waitMs)));
  }else setDates(u,'-1 hour');
  const free=must(await rpc('get_my_entitlement',u.token),'Expired entitlement');check(free.plan==='free'&&free.remaining_days===0,'Trial becomes Free '+count);
  const roster=must(await rpc('list_my_clients',u.token),'Expired roster'),active=roster.filter(c=>!c.access_locked);
  check(roster.length===count&&active.length===Math.min(3,count),'0..6 client limits '+count);
  check(active.every((c,i)=>c.id===clients[i].id),'First three fixed in existing order '+count);
  check(roster.every(c=>c.color_label===null),'Free client colors masked '+count);
  check(roster.filter(c=>c.access_locked).every(c=>!c.goal&&!c.notes),'Locked profile redaction '+count);
  check(free.preferred_accent_theme==='olive'&&free.effective_accent_theme==='standard','Saved theme retained, Standard effective '+count);
  check((await read('trainer_favorite_exercises?select=exercise_id',u.token)).length===0,'Free favorites hidden '+count);
  await deny(rpc('set_my_accent_theme',u.token,{p_theme:'sand'}),'Free theme mutation rejected '+count);
  await deny(rest('trainer_favorite_exercises',u.token,{method:'POST',body:{trainer_id:u.id,exercise_id:'22222222-2222-2222-2222-222222222202'}}),'Free favorite insert rejected '+count);
  await deny(rest('clients?select=color_label',u.token),'Raw Pro column cannot be read '+count);
  if(count>0){
   await deny(rest('clients?id=eq.'+clients[0].id+'&select=id',u.token,{method:'PATCH',body:{color_label:'rose'},headers:{Prefer:'return=representation'}}),'Free colors cannot be altered '+count);
   await deny(rest('clients?id=eq.'+clients[0].id+'&select=id',u.token,{method:'PATCH',body:{created_at:'2000-01-01T00:00:00Z'},headers:{Prefer:'return=representation'}}),'Cannot change ordering through API '+count);
  }
  if(count>3){
   check(must(await rpc('get_my_client',u.token,{p_client_id:clients[3].id}),'Locked detail')===null,'Locked detail RPC hidden '+count);
   check((await read('clients?select=id,notes&id=eq.'+clients[3].id,u.token)).length===0,'Locked raw profile hidden '+count);
   await deny(rest('clients?id=eq.'+clients[3].id+'&select=id',u.token,{method:'PATCH',body:{notes:'Bypass'},headers:{Prefer:'return=representation'}}),'Locked profile write denied '+count);
   check((await read('client_measurements?select=id&client_id=eq.'+clients[3].id,u.token)).length===0,'Locked measurements hidden even during grace '+count);
  }
  if(count===6){
   check((await read('workouts?select=id',u.token)).length===2,'Only actually started parallel workouts remain visible');
   await deny(rpc('begin_workouts',u.token,{p_workout_ids:[workouts[2]]}),'New locked workout cannot start');
   await deny(rest('workouts?select=id',u.token,{method:'POST',body:{trainer_id:u.id,client_id:clients[3].id},headers:{Prefer:'return=representation'}}),'Grace cannot create a workout');
   await deny(rest('workouts?id=eq.'+workouts[0]+'&select=id',u.token,{method:'PATCH',body:{client_id:clients[0].id},headers:{Prefer:'return=representation'}}),'Grace cannot reparent a workout');
   await deny(rpc('reschedule_workout_atomic',u.token,{p_workout_id:workouts[0],p_scheduled_date:'2099-01-01',p_scheduled_time:null,p_update_time:true,p_name:null}),'Grace cannot change schedule');
   must(await rpc('save_workout_plan_atomic',u.token,{p_workout_id:workouts[0],p_template_id:null,p_client_id:clients[3].id,p_name:'Grace group saved',p_scheduled_date:null,p_scheduled_time:null,p_entries:groupedEntries,p_expected_updated_at:null}),'Save grouped workout in grace');
   const grouped=await read('workout_exercises?select=id,group_slot_id&workout_id=eq.'+workouts[0]+'&order=order_index',u.token);
   check(grouped.length===2&&grouped.every(x=>x.group_slot_id),'Group graph intact in grace');
   const completedSet=(await read('workout_exercise_sets?select=id&workout_exercise_id=eq.'+grouped[0].id+'&order=set_number',u.token))[0];
   must(await rest('workout_exercise_sets?id=eq.'+completedSet.id,u.token,{method:'PATCH',body:{completed:true}}),'Preserve completed grouped set');
   const replacementId=must(await rpc('replace_remaining_workout_sets_atomic',u.token,{p_workout_exercise_id:grouped[0].id,p_replacement_exercise_id:'22222222-2222-2222-2222-222222222203',p_ordered_workout_exercise_ids:grouped.map(x=>x.id)}),'Partial group replacement in grace');
   check((await read('workout_exercise_sets?select=id,completed&id=eq.'+completedSet.id,u.token))[0]?.completed===true,'Partial replacement retains completed result');
   const set=(await read('workout_exercise_sets?select=id&workout_exercise_id=eq.'+replacementId,u.token))[0];
   must(await rest('workout_exercise_sets?id=eq.'+set.id+'&select=id',u.token,{method:'PATCH',body:{reps:12},headers:{Prefer:'return=representation'}}),'Grace set update');
   const finished=must(await rest('workouts?id=eq.'+workouts[0]+'&select=id,status',u.token,{method:'PATCH',body:{status:'completed'},headers:{Prefer:'return=representation'}}),'Finish concrete grace workout');check(finished[0]?.status==='completed','Grace workout completion persisted');
   await deny(rest('workout_exercise_sets?id=eq.'+set.id+'&select=id',u.token,{method:'PATCH',body:{reps:99},headers:{Prefer:'return=representation'}}),'Completed grace workout cannot be edited');
   assertOwn(u,tag);sql(`WITH n AS(SELECT clock_timestamp() t) UPDATE public.workout_start_receipts SET started_at=n.t-interval '5 hours',trial_ends_at=n.t-interval '4 hours',completion_deadline=n.t-interval '1 hour' FROM n WHERE trainer_id=${quote(u.id)}::uuid`);
   check((await read('workouts?select=id',u.token)).length===0,'Expired three-hour window hides locked workouts');
   await deny(rpc('save_workout_plan_atomic',u.token,{p_workout_id:workouts[1],p_template_id:null,p_client_id:clients[4].id,p_name:'Blocked save',p_scheduled_date:null,p_scheduled_time:null,p_entries:[],p_expected_updated_at:null}),'Expired grace aggregate save denied');
  }
  // Fill vacancies only with new clients, then race for exactly the last slot.
  if(count===2){const race=await Promise.all([rest('clients?select=id',u.token,{method:'POST',body:{trainer_id:u.id,first_name:'Race A'},headers:{Prefer:'return=representation'}}),rest('clients?select=id',another.access_token,{method:'POST',body:{trainer_id:u.id,first_name:'Race B'},headers:{Prefer:'return=representation'}})]);check(race.filter(r=>r.ok).length===1,'Two real PostgREST sessions cannot both claim last Free slot');}
  else for(let i=count;i<3;i++)await insert('clients',u.token,{trainer_id:u.id,first_name:'New allowed '+i});
  await deny(rest('clients?select=id',u.token,{method:'POST',body:{trainer_id:u.id,first_name:'Over limit'},headers:{Prefer:'return=representation'}}),'Direct API fourth client denied '+count);
  if(count>0){
   must(await rpc('archive_my_client',u.token,{p_client_id:clients[0].id}),'Archive fixed client');
   await insert('clients',u.token,{trainer_id:u.id,first_name:'New after archive'});
   const after=must(await rpc('list_my_clients',another.access_token),'Other-device roster after archive');check(after.filter(c=>!c.access_locked).length===3,'Archive slot reused only by new client '+count);
   if(count>3)check(after.find(c=>c.id===clients[3].id)?.access_locked===true,'Fourth old client never auto-promoted '+count);
   await deny(rest('clients?id=eq.'+clients[0].id+'&select=id',u.token,{method:'PATCH',body:{is_active:true},headers:{Prefer:'return=representation'}}),'Cannot rotate archived old client '+count);
  }
  check(must(await rpc('get_my_entitlement',another.access_token),'Repeat freeze').free_access_fixed_at===free.free_access_fixed_at,'Fixed selection stable across devices '+count);
  // Only server-trusted test control may grant Pro. All ordinary HTTP calls stay authenticated.
  assertOwn(u,tag);sql(`UPDATE public.trainer_entitlements SET pro_source='manual',pro_valid_from=clock_timestamp() WHERE trainer_id=${quote(u.id)}::uuid`);
  const restored=must(await rpc('get_my_entitlement',u.token),'Restore Pro');check(restored.plan==='pro'&&restored.effective_accent_theme==='olive','Pro and saved theme restored '+count);
  check(must(await rpc('list_my_clients',u.token),'Restored roster').every(c=>!c.access_locked),'Pro unlocks all nonarchived clients '+count);
  check((await read('trainer_favorite_exercises?select=exercise_id',u.token)).length===1,'Saved favorite restored '+count);
  if(count>1)check(must(await rpc('get_my_client',u.token,{p_client_id:clients[1].id}),'Restored colors').color_label==='olive','Stored color restored '+count);
  if(count===6){check((await read('workouts?select=id',u.token)).length===3,'All history retained and restored');check((await read('client_measurements?select=id',u.token)).length===3,'All measurements retained and restored');must(await rpc('begin_workouts',u.token,{p_workout_ids:[workouts[1]]}),'Resume after Pro restoration');}
  console.log('Real Auth/PostgREST/RPC cohort passed: client count',count,'checks:',checks.length);
 }
 const u=await newUser('notices'),s2=await signin(keys,u);
 for(const [delta,stage] of [['3 days','three_days'],['1 day','one_day'],['-1 second','ended']]){
  setDates(u,delta);const r=await Promise.all([rpc('claim_trial_notice',u.token),rpc('claim_trial_notice',s2.access_token)]);check(r.filter(x=>x.ok&&x.data===stage).length===1,'One notification claim across real devices '+stage);check(must(await rpc('claim_trial_notice',u.token),'Repeat claim')===null,'Notice stage does not repeat '+stage);
 }
 const other=await newUser('idor');
 await deny(rpc('get_my_entitlement',undefined),'Anonymous entitlement denied');
 check(must(await rpc('get_my_client',other.token,{p_client_id:sql(`SELECT id FROM public.clients WHERE trainer_id=${quote(users.find(x=>x.label==='count6').id)}::uuid LIMIT 1`)[0].id}),'Foreign client RPC')===null,'Other trainer cannot read protected profile');
 await deny(rest('clients?select=id',other.token,{method:'POST',body:{trainer_id:u.id,first_name:'Spoof'},headers:{Prefer:'return=representation'}}),'Spoofing trainer_id denied');
 await deny(rpc('save_workout_plan_atomic_m37_base',other.token,{p_workout_id:null,p_template_id:null,p_client_id:randomUUID(),p_name:'Bypass',p_scheduled_date:null,p_scheduled_time:null,p_entries:[],p_expected_updated_at:null}),'M37 base RPC cannot be called directly');
 console.log('Hosted HTTP checks passed:',checks.length,'public signup blockers:',blockers.length);
}catch(e){blockers.push({test:'HTTP integration execution',status:'FAIL',message:e.message});console.error('Integration stopped at:',e.message);process.exitCode=1;}
finally{
 save('http-integration.json',{target:TARGET,tag,checked_at:new Date().toISOString(),checks,blockers,signup:signupStatus,fixture_ids:users.map(u=>u.id),tokens_saved:false});
 for(const u of users){try{assertOwn(u,tag);must(await request(keys,'/auth/v1/admin/users/'+u.id,{method:'DELETE',admin:true}),'Clean own synthetic fixture');}catch(e){console.error('Fixture cleanup requires attention:',u.id,e.message);process.exitCode=1;}}
 console.log('Own Auth fixtures cleaned; no password/token files written.');
}
