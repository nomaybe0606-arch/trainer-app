import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {randomBytes,randomUUID,createHash} from 'node:crypto';
import {resolve} from 'node:path';
import {build} from 'esbuild';
import {createClient} from '@supabase/supabase-js';
import {TARGET,BASE,identityGate,reviewedHashes,apiKeys,sql,quote,request,must,createFixture,signin,assertOwn} from './pro-trial-hosted-tools.mjs';

// Diagnostic release gate: passed assertions do NOT mean that old clients are compatible.
// Exit 2 means a reproduced incompatibility, exit 1 an unexpected test/cleanup failure.
const directory='supabase/attestation/evidence/pro_trial_compatibility_20261014';
mkdirSync(directory,{recursive:true});
const oldRef='f60ca7ea4aa4daf5280bddec20e4a005008ecb1a';
const old=file=>execFileSync('git',['show',`${oldRef}:${file}`],{encoding:'utf8'});
const oldSources={service:old('src/lib/workoutService.ts'),detail:old('src/lib/workoutDetail.ts'),config:old('src/lib/subscriptionConfig.ts')};
const report={target:TARGET,checked_at:new Date().toISOString(),legacy_source_ref:oldRef,source_hashes:Object.fromEntries(Object.entries(oldSources).map(([k,v])=>[k,createHash('sha256').update(v).digest('hex')])),checks:[],observations:[],compatibility:'BLOCKED',cleanup:null};
const check=(value,label)=>{assert.ok(value,label);report.checks.push({label,status:'PASS'});};
async function moduleFor(kind){
 const legacy=kind==='legacy';
 const result=await build({stdin:{contents:`export * from '${kind}-service';export {loadWorkoutDetail} from '${kind}-detail';export {hasProAccess} from '${kind}-config';${legacy?'':"export {setEntitlementSnapshot} from './src/lib/entitlementState.ts';"}`,resolveDir:process.cwd(),loader:'ts'},bundle:true,write:false,format:'esm',platform:'node',plugins:[{name:'isolated-real-sdk',setup(b){
  b.onResolve({filter:/^(legacy|current)-(service|detail|config)$/},a=>({path:a.path,namespace:'fixture-source'}));
  b.onLoad({filter:/.*/,namespace:'fixture-source'},a=>{const key=a.path.split('-')[1];const path={service:'src/lib/workoutService.ts',detail:'src/lib/workoutDetail.ts',config:'src/lib/subscriptionConfig.ts'}[key];return {contents:legacy?oldSources[key]:readFileSync(path,'utf8'),loader:'ts',resolveDir:resolve('src/lib')};});
  b.onResolve({filter:/^\.\/supabase$/},()=>({path:'test-supabase',namespace:'fixture-sdk'}));
  b.onLoad({filter:/.*/,namespace:'fixture-sdk'},()=>({contents:'export const supabase=globalThis.__cfLegacySdk;export const getTrainerId=()=>globalThis.__cfLegacyTrainer;export const ensureTrainerProfile=async()=>{};',loader:'js'}));
 }}]});
 return import('data:text/javascript;base64,'+Buffer.from(result.outputFiles[0].text).toString('base64'));
}
identityGate();reviewedHashes();
const baseline=sql('SELECT (SELECT count(*) FROM auth.users)::int AS users,(SELECT count(*) FROM public.clients)::int AS clients,(SELECT count(*) FROM public.workouts)::int AS workouts')[0];
assert.deepEqual(baseline,{users:0,clients:0,workouts:0},'Diagnostic requires empty disposable test user data');
const keys=apiKeys(),tag='compat'+randomBytes(5).toString('hex'),users=[];
const rpc=(name,token,body={})=>request(keys,'/rest/v1/rpc/'+name,{method:'POST',token,body}).then(r=>must(r,name));
const rest=(path,token,options={})=>request(keys,'/rest/v1/'+path,{token,...options});
const insert=async(table,token,body)=>must(await rest(table+'?select=id',token,{method:'POST',body,headers:{Prefer:'return=representation'}}),'Insert '+table)[0];
const ownedSql=(user,query)=>{assertOwn(user,tag);return sql(query);};
let unexpected=null;
try {
 const apk=resolve('android/app/build/outputs/apk/debug/app-debug.apk');
 const inspect=String.raw`Add-Type -AssemblyName System.IO.Compression.FileSystem; $z=[IO.Compression.ZipFile]::OpenRead('C:\Dev\project\android\app\build\outputs\apk\debug\app-debug.apk'); try { $e=@($z.Entries | Where-Object { $_.FullName -match '^assets/public/assets/index-.*\.js$' }); if($e.Count -ne 1){throw 'Expected one main bundle'}; $r=[IO.StreamReader]::new($e[0].Open()); try{$s=$r.ReadToEnd()}finally{$r.Dispose()}; [pscustomobject]@{entry=$e[0].FullName;has_begin=$s.Contains('begin_workouts');has_entitlement=$s.Contains('get_my_entitlement');has_roster_rpc=$s.Contains('list_my_clients');has_beta_uuid=$s.Contains('2e4e401d-e804-438e-ad89-40d616e3dda4');has_select_star=[regex]::IsMatch($s,'from\("clients"\)\.select\("\*"\)');has_missing_row_error=$s.Contains('Workout access expired or unavailable')} | ConvertTo-Json -Compress }finally{$z.Dispose()}`;
 report.local_apk={sha256:createHash('sha256').update(readFileSync(apk)).digest('hex'),...JSON.parse(execFileSync('powershell.exe',['-NoProfile','-NonInteractive','-Command',inspect],{encoding:'utf8'}))};
 check(report.local_apk.has_select_star&&!report.local_apk.has_begin&&!report.local_apk.has_entitlement&&!report.local_apk.has_roster_rpc&&report.local_apk.has_beta_uuid&&!report.local_apk.has_missing_row_error,'Actual local APK contains legacy contract, not entitlement/start/save verification');
 const u=await createFixture(keys,tag,'trial');users.push(u);const session=await signin(keys,u),second=await signin(keys,u);
 globalThis.__cfLegacyTrainer=u.id;
 globalThis.__cfLegacySdk=createClient(BASE,keys.anon,{global:{headers:{Authorization:'Bearer '+session.access_token}},auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
 const legacy=await moduleFor('legacy'),current=await moduleFor('current');
 const entitlement=await rpc('get_my_entitlement',session.access_token);current.setEntitlementSnapshot(entitlement);
 check(entitlement.plan==='pro'&&entitlement.source==='trial','New account really has server Pro Trial');
 check(!legacy.hasProAccess(u.id)&&current.hasProAccess(u.id),'Legacy code denies Pro for real Trial; current code consumes server entitlement');
 const clients=[];for(let i=0;i<5;i++)clients.push(await insert('clients',session.access_token,{trainer_id:u.id,first_name:'Compatibility '+i,last_name:'Fixture',color_label:'olive',notes:'Protected retained history',goal:'Private goal'}));
 const trialRaw=await rest(`clients?select=*&trainer_id=eq.${u.id}&is_active=eq.true&order=created_at.asc`,session.access_token);
 check(trialRaw.status===403&&trialRaw.data?.code==='42501','Exact old list request gets 403/42501 even for Trial Pro');
 report.observations.push({scenario:'legacy_trial_roster',http:trialRaw.status,code:trialRaw.data?.code});
 check((await rpc('list_my_clients',session.access_token)).every(c=>c.color_label==='olive'&&!c.access_locked),'Current roster returns all Trial clients and authorized colors');
 const makeEntries=()=>{const groupId=randomUUID();return [0,1].map(i=>({exercise_id:'22222222-2222-2222-2222-22222222220'+(i+1),sets:2,reps:10,rest_seconds:30,group_id:groupId,group_slot_id:randomUUID(),group_order:i,group_rest_between_exercises_seconds:0,group_rest_between_rounds_seconds:60}));};
 const workouts=[];
 for(const [i,index] of [0,3,4,3].entries())workouts.push(await rpc('save_workout_plan_atomic',session.access_token,{p_workout_id:null,p_template_id:null,p_client_id:clients[index].id,p_name:'Compatibility workout '+i,p_scheduled_date:null,p_scheduled_time:null,p_entries:makeEntries(),p_expected_updated_at:null}));
 const details=[];for(const id of workouts)details.push(await legacy.loadWorkoutDetail(u.id,id));
 check(details.every(w=>w?.workout_exercises.length===2&&w.workout_exercises.every(e=>e.workout_exercise_sets.length===2&&e.group_slot)),'Old nested workout detail really loads grouped exercises/sets before expiry');
 check(sql(`SELECT count(*)::int AS n FROM public.workout_start_receipts WHERE trainer_id=${quote(u.id)}::uuid`)[0].n===0,'Old workout screen reads create no server-confirmed start receipt');
 const activeSet=details[0].workout_exercises[0].workout_exercise_sets[0];
 await legacy.updateWorkoutSetValue(activeSet.id,'weight',12);
 check(Number(sql(`SELECT weight FROM public.workout_exercise_sets WHERE id=${quote(activeSet.id)}::uuid`)[0].weight)===12,'Old autosave updates real accessible workout data');
 const embedded=must(await rest(`workouts?select=*,client:clients(first_name,last_name)&trainer_id=eq.${u.id}&order=created_at.desc&limit=8`,session.access_token),'Old recent workouts embedding');
 check(embedded.length===4&&embedded.every(w=>w.client?.first_name),'Old FK embedding works when only permitted client columns requested');
 ownedSql(u,`UPDATE public.trainer_entitlements SET trial_ends_at=clock_timestamp()+interval '12 seconds' WHERE trainer_id=${quote(u.id)}::uuid`);
 const begun=await rpc('begin_workouts',second.access_token,{p_workout_ids:workouts.slice(1,3)});
 check(Object.keys(begun.completion_deadlines).length===2,'Current parallel start records two exact workout receipts');
 check((await legacy.loadWorkoutDetail(u.id,workouts[3]))?.id===workouts[3],'Old workout can be opened before expiry without calling begin');
 await new Promise(r=>setTimeout(r,Math.max(0,Date.parse(begun.trial_ends_at)-Date.parse(begun.server_now)+350)));
 const free=await rpc('get_my_entitlement',session.access_token);current.setEntitlementSnapshot(free);
 check(free.plan==='free'&&!current.hasProAccess(u.id),'Current client applies server Free after actual expiry');
 const roster=await rpc('list_my_clients',second.access_token);
 check(roster.length===5&&roster.filter(c=>!c.access_locked).map(c=>c.id).join()===clients.slice(0,3).map(c=>c.id).join(),'Current contract retains five names, fixed first three and lock state');
 check(roster.every(c=>c.color_label===null)&&roster.filter(c=>c.access_locked).every(c=>!c.notes&&!c.goal),'Current Free roster masks Pro colors and locked private fields');
 check((await rest(`clients?select=*&trainer_id=eq.${u.id}&is_active=eq.true&order=created_at.asc`,session.access_token)).status===403,'Old full-column list still fails for Free');
 const subset=must(await rest(`clients?select=id,first_name,last_name&trainer_id=eq.${u.id}`,session.access_token),'Safe explicit columns');
 check(subset.length===3,'Changing SELECT columns alone hides locked clients and cannot supply old lock UI');
 check(await rpc('get_my_client',session.access_token,{p_client_id:clients[3].id})===null,'Current locked client detail stays protected');
 const lockedSet=details[3].workout_exercises[0].workout_exercise_sets[0];
 check(sql(`SELECT count(*)::int AS n FROM public.workout_start_receipts WHERE workout_id=${quote(workouts[3])}::uuid`)[0].n===0,'Old-opened workout has no receipt at expiry');
 check(await legacy.loadWorkoutDetail(u.id,workouts[3])===null,'Unconfirmed old workout cannot acquire grace by having read data earlier');
 const beforeWeight=Number(sql(`SELECT weight FROM public.workout_exercise_sets WHERE id=${quote(lockedSet.id)}::uuid`)[0].weight);
 const silent=await rest(`workout_exercise_sets?id=eq.${lockedSet.id}`,session.access_token,{method:'PATCH',body:{weight:81}});
 check(silent.status===204,'Old minimal PATCH gets HTTP 204 for an RLS-filtered row');
 await legacy.updateWorkoutSetValue(lockedSet.id,'weight',82);
 await legacy.saveWorkoutSets([{id:lockedSet.id,weight:83,reps:10,rpe:null,variation_value:null,completed:true}]);
 check(Number(sql(`SELECT weight FROM public.workout_exercise_sets WHERE id=${quote(lockedSet.id)}::uuid`)[0].weight)===beforeWeight,'Actual legacy save functions resolve without persisting blocked data: reproduced false save');
 await assert.rejects(()=>current.updateWorkoutSetValue(lockedSet.id,'weight',84),/Workout access expired or unavailable/);
 check(true,'Actual current autosave rejects zero-row save instead of announcing success');
 await assert.rejects(()=>current.saveWorkoutSets([{id:lockedSet.id,weight:85,reps:10,rpe:null,variation_value:null,completed:true}]),/Workout access expired or unavailable/);
 check(true,'Actual current bulk set save rejects zero-row save');
 report.observations.push({scenario:'legacy_silent_save',http:silent.status,old_function_resolves:true,persisted:false,current_function_rejects:true});
 for(let i=1;i<=2;i++){
  const detail=await current.loadWorkoutDetail(u.id,workouts[i]);check(Boolean(detail),'Current parallel participant remains readable under own grace '+i);
  await current.updateWorkoutSetValue(detail.workout_exercises[0].workout_exercise_sets[0].id,'weight',20+i);
  await current.finishWorkout(workouts[i]);
  check(sql(`SELECT status FROM public.workouts WHERE id=${quote(workouts[i])}::uuid`)[0].status==='completed','Concrete grouped/parallel workout actually completed during grace '+i);
 }
 await legacy.updateWorkoutSetValue(activeSet.id,'weight',22);
 check(Number(sql(`SELECT weight FROM public.workout_exercise_sets WHERE id=${quote(activeSet.id)}::uuid`)[0].weight)===22,'Old standard autosave still works for accessible Free client');
 await legacy.finishWorkout(workouts[0]);
 check(sql(`SELECT status FROM public.workouts WHERE id=${quote(workouts[0])}::uuid`)[0].status==='completed','Old accessible-client workout actually finishes');
 const startDenied=await rest('rpc/begin_workouts',session.access_token,{method:'POST',body:{p_workout_ids:[workouts[3]]}});
 check(!startDenied.ok,'Cannot retrospectively declare old locked workout started after expiry');
 const deleteDenied=await rest(`clients?id=eq.${clients[0].id}&trainer_id=eq.${u.id}&select=id`,session.access_token,{method:'DELETE',headers:{Prefer:'return=representation'}});
 check(deleteDenied.status===403,'Old hard-delete profile action is incompatible with retained-data guarantee');
 report.observations.push({scenario:'legacy_delete_client',http:deleteDenied.status});
 const archived=await rest(`clients?id=eq.${clients[0].id}&trainer_id=eq.${u.id}`,session.access_token,{method:'PATCH',body:{is_active:false}});
 report.observations.push({scenario:'legacy_archive_client',http:archived.status,code:archived.data?.code});
 check(!archived.ok&&archived.status===403,'Old direct archive PATCH is rejected by active-row RLS; it is not compatible');
 await rpc('archive_my_client',session.access_token,{p_client_id:clients[0].id});
 check(sql(`SELECT is_active FROM public.clients WHERE id=${quote(clients[0].id)}::uuid`)[0].is_active===false,'Current archive RPC actually archives the permitted client without deleting history');
 check((await rpc('list_my_clients',session.access_token)).find(c=>c.id===clients[3].id)?.access_locked,'Old archive never promotes a previously locked client');
 const foreign=await createFixture(keys,tag,'foreign');users.push(foreign);const other=await signin(keys,foreign);
 check(await rpc('get_my_client',other.access_token,{p_client_id:clients[1].id})===null,'Other trainer cannot read own diagnostic client through new contract');
 check(must(await rest(`clients?select=id&trainer_id=eq.${u.id}`,other.access_token),'Foreign raw read').length===0,'Other trainer cannot read permitted raw columns either');
 const beta=await createFixture(keys,tag,'beta','2e4e401d-e804-438e-ad89-40d616e3dda4');users.push(beta);
 ownedSql(beta,`UPDATE public.trainer_entitlements SET policy_version='legacy',trial_started_at=NULL,trial_ends_at=NULL,pro_source='beta',pro_valid_from=clock_timestamp() WHERE trainer_id=${quote(beta.id)}::uuid`);
 const betaSession=await signin(keys,beta),betaEnt=await rpc('get_my_entitlement',betaSession.access_token);
 const bc=await insert('clients',betaSession.access_token,{trainer_id:beta.id,first_name:'Synthetic beta',last_name:'Fixture',color_label:'rose'});
 check(betaEnt.source==='beta'&&betaEnt.plan==='pro'&&legacy.hasProAccess(beta.id),'Synthetic preserved beta identity agrees with server Pro');
 check((await rest('clients?select=*&trainer_id=eq.'+beta.id,betaSession.access_token)).status===403,'Exact same old SELECT fails for beta-Pro too: table ACL, not expired entitlement');
 check((await rpc('get_my_client',betaSession.access_token,{p_client_id:bc.id})).color_label==='rose','New beta profile sees authorized saved color');
 ownedSql(u,`UPDATE public.trainer_entitlements SET pro_source='manual',pro_valid_from=clock_timestamp() WHERE trainer_id=${quote(u.id)}::uuid`);
 const restored=await rpc('get_my_entitlement',second.access_token);current.setEntitlementSnapshot(restored);
 check(current.hasProAccess(u.id)&&!legacy.hasProAccess(u.id),'Server Pro restoration recognized by new client but invisible to old hardcoded gate');
 check((await rpc('list_my_clients',second.access_token)).every(c=>!c.access_locked&&c.color_label==='olive'),'Stored nonarchived colors and access restored without copying or deleting rows');
 check(sql(`SELECT count(*)::int AS n FROM public.workouts WHERE trainer_id=${quote(u.id)}::uuid`)[0].n===4,'All workout history preserved throughout compatibility tests');
 report.safety_checks='PASS';
 report.blockers=['Legacy APK has no server entitlement/start protocol','Legacy client silently succeeds on filtered zero-row saves','Legacy hard-delete conflicts with required preservation','SELECT * requires changing old client or replacing full REST table contract; a masked view alone does not fix the other failures'];
} catch(error){unexpected=error;report.safety_checks='FAIL';report.error=error.message;console.error(error.message);}
finally {
 try {const cleanupUsers=sql(`SELECT id FROM auth.users WHERE raw_user_meta_data->>'coachflow_trial_test_run'=${quote(tag)}`);for(const u of cleanupUsers){assertOwn(u,tag);must(await request(keys,'/auth/v1/admin/users/'+u.id,{method:'DELETE',admin:true}),'Clean own compatibility fixture');}
  const counts=sql(`SELECT (SELECT count(*) FROM auth.users)::int AS auth_users,(SELECT count(*) FROM auth.identities)::int AS identities,(SELECT count(*) FROM auth.sessions)::int AS sessions,(SELECT count(*) FROM auth.refresh_tokens)::int AS refresh_tokens,(SELECT count(*) FROM public.clients)::int AS clients,(SELECT count(*) FROM public.workouts)::int AS workouts,(SELECT count(*) FROM public.workout_exercise_sets)::int AS sets,(SELECT count(*) FROM public.workout_exercise_groups)::int AS groups,(SELECT count(*) FROM public.workout_exercise_group_slots)::int AS slots,(SELECT count(*) FROM public.trainer_entitlements)::int AS entitlements,(SELECT count(*) FROM public.workout_start_receipts)::int AS receipts,(SELECT count(*) FROM public.trainer_client_access)::int AS allocations,(SELECT count(*) FROM public.trainer_personalization)::int AS personalization,(SELECT count(*) FROM public.trainer_trial_notices)::int AS notices`)[0];
  assert(Object.values(counts).every(n=>n===0),'Compatibility fixtures remain');report.cleanup={status:'PASS',counts};
 }catch(error){report.cleanup={status:'FAIL',error:error.message};unexpected??=error;}
 delete globalThis.__cfLegacySdk;delete globalThis.__cfLegacyTrainer;
 report.expected_node_exit_code=unexpected?1:2;report.finished_at=new Date().toISOString();writeFileSync(directory+'/legacy-contract.json',JSON.stringify(report,null,2));
 console.log(JSON.stringify({target:TARGET,assertions:report.checks.length,safety_checks:report.safety_checks,legacy_compatibility:report.compatibility,cleanup:report.cleanup},null,2));
}
process.exitCode=unexpected?1:2;
