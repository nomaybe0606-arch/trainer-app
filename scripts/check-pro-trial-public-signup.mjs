import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {TARGET,identityGate,reviewedHashes,apiKeys,sql,quote,request,must,signin,assertOwn,save} from './pro-trial-hosted-tools.mjs';

identityGate();reviewedHashes();
const keys=apiKeys(),tag='public-'+randomBytes(6).toString('hex');
const email=`cf-trial-${tag}@example.com`,password=randomBytes(24).toString('base64url')+'aA1!';
const report={target:TARGET,started_at:new Date().toISOString(),checks:[],signup:null,cleanup:null,status:'RUNNING'};
const check=(condition,label)=>{assert.ok(condition,label);report.checks.push({label,status:'PASS'});};
const rpc=token=>request(keys,'/rest/v1/rpc/get_my_entitlement',{method:'POST',body:{},token}).then(r=>must(r,'Entitlement'));
const same=(a,b)=>a.trial_started_at===b.trial_started_at&&a.trial_ends_at===b.trial_ends_at&&b.plan==='pro'&&b.source==='trial';
const counts=()=>sql(`SELECT jsonb_build_object('auth_users',(SELECT count(*) FROM auth.users),'profiles',(SELECT count(*) FROM public.trainer_profiles),'clients',(SELECT count(*) FROM public.clients),'workouts',(SELECT count(*) FROM public.workouts),'entitlements',(SELECT count(*) FROM public.trainer_entitlements),'allocations',(SELECT count(*) FROM public.trainer_client_access),'personalization',(SELECT count(*) FROM public.trainer_personalization),'notices',(SELECT count(*) FROM public.trainer_trial_notices),'receipts',(SELECT count(*) FROM public.workout_start_receipts),'favorites',(SELECT count(*) FROM public.trainer_favorite_exercises),'measurements',(SELECT count(*) FROM public.client_measurements)) AS counts`)[0].counts;
let user=null,failure=null;
report.before_counts=counts();
try {
 const settings=must(await request(keys,'/auth/v1/settings'),'Public Auth settings');
 report.auth_settings={mailer_autoconfirm:settings.mailer_autoconfirm,disable_signup:settings.disable_signup};
 check(settings.mailer_autoconfirm===true,'Confirm email disabled in isolated test project');
 check(settings.disable_signup!==true,'Public registration enabled');
 const signup=await request(keys,'/auth/v1/signup',{method:'POST',body:{email,password,data:{coachflow_trial_test_run:tag,first_name:'Public signup fixture',last_name:'Disposable'}}});
 report.signup={http_status:signup.status,code:signup.data?.error_code??signup.data?.code??null};
 if(signup.ok&&signup.data?.user?.id)user={id:signup.data.user.id,email,password};
 const data=must(signup,'Public signup');
 check(Boolean(user?.id),'Public signup returns a new Auth account');
 assertOwn(user,tag);
 check(Boolean(data.access_token&&data.refresh_token),'Signup returns real session without admin confirmation');
 const verified=must(await request(keys,'/auth/v1/user',{token:data.access_token}),'Verify Auth user');
 check(verified.id===user.id,'Signup JWT verified by real Supabase Auth');
 const initial=await rpc(data.access_token);
 check(initial.trainer_id===user.id&&initial.plan==='pro'&&initial.source==='trial','Public signup automatically grants Pro Trial to exact new trainer');
 check(initial.remaining_days===14,'New trial reports 14 remaining calendar days');
 const db=sql(`SELECT e.policy_version, e.trial_started_at, e.trial_ends_at, abs(extract(epoch FROM e.trial_started_at-u.created_at))<10 AS registration_clock_close, e.trial_ends_at=((e.trial_started_at AT TIME ZONE 'Europe/Moscow')+interval '14 days') AT TIME ZONE 'Europe/Moscow' AS calendar_14_days, e.trial_started_at<=clock_timestamp() AND clock_timestamp()<e.trial_ends_at AS active_by_server, e.pro_source IS NULL AS no_other_pro FROM public.trainer_entitlements e JOIN auth.users u ON u.id=e.trainer_id WHERE e.trainer_id=${quote(user.id)}::uuid`)[0];
 check(db.policy_version==='trial14'&&db.calendar_14_days,'PostgreSQL stores exactly 14 calendar days in Europe/Moscow');
 check(db.registration_clock_close&&db.active_by_server&&db.no_other_pro,'Trial starts at server registration time with no synthetic Pro grant');
 check(Date.parse(db.trial_started_at)===Date.parse(initial.trial_started_at)&&Date.parse(db.trial_ends_at)===Date.parse(initial.trial_ends_at),'PostgREST entitlement dates match authoritative PostgreSQL dates');
 report.trial={started_at:initial.trial_started_at,ends_at:initial.trial_ends_at,remaining_days:initial.remaining_days};
 const second=await signin(keys,user);
 check(second.access_token!==data.access_token,'Independent second password session receives distinct JWT');
 check(same(initial,await rpc(second.access_token)),'Second session sees same trial without extension');
 const refreshed=must(await request(keys,'/auth/v1/token?grant_type=refresh_token',{method:'POST',body:{refresh_token:data.refresh_token}}),'Refresh signup session');
 check(same(initial,await rpc(refreshed.access_token)),'Refresh does not reissue trial');
 must(await request(keys,'/rest/v1/trainer_profiles?id=eq.'+user.id,{method:'PATCH',token:second.access_token,body:{first_name:'Recovered public fixture'}}),'Restore profile');
 check(same(initial,await rpc(second.access_token)),'Profile restoration cannot reset trial');
 const duplicate=await request(keys,'/auth/v1/signup',{method:'POST',body:{email,password,data:{coachflow_trial_test_run:tag}}});
 report.duplicate_signup={http_status:duplicate.status,code:duplicate.data?.error_code??duplicate.data?.code??null};
 check(!duplicate.ok&&[400,422].includes(duplicate.status),'Duplicate registration of confirmed account rejected');
 const unique=sql(`SELECT count(*)::int AS n FROM auth.users WHERE email=${quote(email)}`)[0];
 check(unique.n===1&&same(initial,await rpc(second.access_token)),'Duplicate signup leaves one account and unchanged trial');
 const tamper=await request(keys,'/rest/v1/trainer_entitlements?trainer_id=eq.'+user.id,{method:'PATCH',token:second.access_token,body:{trial_ends_at:'2099-01-01T00:00:00Z'}});
 check(!tamper.ok&&[401,403].includes(tamper.status),'Direct user API cannot extend trial');
 check(same(initial,await rpc(second.access_token)),'Server dates remain unchanged after forbidden API write');
 const sessions=await Promise.all([rpc(second.access_token),rpc(refreshed.access_token)]);
 check(sessions.every(e=>same(initial,e)),'Concurrent sessions agree on identical server entitlement');
 report.status='PASS';
} catch(e) {
 failure=e;report.status='FAIL';report.failure=e.message;console.error(e.message);
} finally {
 try {
  // Recover only this exact tagged/email fixture even if HTTP response was interrupted.
  const rows=sql(`SELECT id FROM auth.users WHERE email=${quote(email)} AND raw_user_meta_data->>'coachflow_trial_test_run'=${quote(tag)}`);
  for(const row of rows){const own={id:row.id};assertOwn(own,tag);must(await request(keys,'/auth/v1/admin/users/'+row.id,{admin:true,method:'DELETE'}),'Delete exact public signup fixture');}
  const after=counts();
  const remnants=sql(`SELECT (SELECT count(*) FROM auth.users WHERE email=${quote(email)} OR raw_user_meta_data->>'coachflow_trial_test_run'=${quote(tag)})::int AS auth_count`)[0];
  assert.equal(remnants.auth_count,0,'No own public signup Auth fixtures remain');
  assert.deepEqual(after,report.before_counts,'All related table counts restored to pre-test baseline');
  report.cleanup={status:'PASS',after_counts:after};
 } catch(e) {report.cleanup={status:'FAIL',error:e.message};report.status='FAIL';failure??=e;}
 report.finished_at=new Date().toISOString();save('public-signup-20261014.json',report);
 console.log(JSON.stringify({target:TARGET,status:report.status,checks:report.checks.length,signup:report.signup,cleanup:report.cleanup,trial:report.trial},null,2));
}
if(failure)process.exitCode=1;
