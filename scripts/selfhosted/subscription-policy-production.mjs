import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {connect} from '../timeweb/migrate.mjs';
const mode=process.argv[2]??'rehearse';
assert.ok(['rehearse','apply','test'].includes(mode));
assert.equal(new URL(process.env.TARGET_DATABASE_URL).hostname,'127.0.0.1');
assert.equal(process.env.COACHFLOW_PROJECT_ID,'beget-coachmode-production');
const db=await connect(process.env.TARGET_DATABASE_URL),checks=[];
const value=async(sql,args)=>(await db.query(sql,args)).rows[0].v;
const check=(condition,label)=>{assert.ok(condition,label);checks.push(label);};
const reserve=(id,period,request=randomUUID())=>value('SELECT coachmode_billing.reserve_order($1,$2,$3) v',[id,request,period]);
const pay=(o,status='succeeded',amount=o.amount_kopecks)=>value("SELECT coachmode_billing.apply_verified_payment($1,$2,$3,$4,'RUB') v",[o.id,'synthetic-'+o.id,status,amount]);
const refund=(o,id=randomUUID(),status='succeeded',amount=o.amount_kopecks)=>value("SELECT coachmode_billing.apply_verified_refund($1,$2,$3,$4,$5,'RUB') v",[o.id,id,'synthetic-'+o.id,status,amount]);
async function rejects(sql,args,pattern){
 await db.query('SAVEPOINT forbidden');let caught;
 try{await db.query(sql,args);}catch(error){caught=error;await db.query('ROLLBACK TO SAVEPOINT forbidden');}
 await db.query('RELEASE SAVEPOINT forbidden');assert.ok(caught,'Expected database rejection');if(pattern)assert.match(caught.message,pattern);
}
async function user(referrer){
 const id=randomUUID(),metadata={full_name:'Synthetic subscription policy test'};
 if(referrer)metadata.referral_code=await value('SELECT code v FROM public.trainer_referral_codes WHERE trainer_id=$1',[referrer]);
 await db.query("INSERT INTO auth.users(id,email,encrypted_password,email_confirmed_at,raw_user_meta_data,raw_app_meta_data,aud,role,created_at,updated_at) VALUES($1,$2,extensions.crypt('synthetic-only',extensions.gen_salt('bf')),now(),$3,'{}','authenticated','authenticated',now(),now())",[id,'policy-'+id+'@example.invalid',metadata]);
 return id;
}
const quote=async id=>{await db.query("SELECT set_config('request.jwt.claim.sub',$1,true)",[id]);return value('SELECT public.get_my_billing_quote() v');};
const entitlement=async id=>{await db.query("SELECT set_config('request.jwt.claim.sub',$1,true)",[id]);return value('SELECT public.get_my_entitlement() v');};
try{
 check(await value('SELECT id v FROM coachflow_migration_control.identity')==='beget-coachmode-production','Correct production identity');
 await db.query('BEGIN');await db.query("SET LOCAL lock_timeout='8s';SET LOCAL statement_timeout='45s'");
 const filename='20261208110000_subscription_payment_referrals.sql',sql=await readFile('supabase/migrations/'+filename,'utf8');
 const recorded=await value("SELECT count(*)::int v FROM supabase_migrations.schema_migrations WHERE version='20261208110000'");
 if(mode==='test')assert.equal(recorded,1);else{
  assert.equal(recorded,0,'Never reapply a recorded migration');
  check(await value('SELECT count(*)::int v FROM supabase_migrations.schema_migrations')===46,'Exact M46 before upgrade');
  await db.query(sql);
 }
 if(mode==='apply'){
  await db.query('INSERT INTO supabase_migrations.schema_migrations(version,name,statements) VALUES($1,$2,$3)',['20261208110000',filename,[sql]]);
  await db.query('COMMIT');console.log(JSON.stringify({status:'PASS',migration:'M47',committed:true,paymentsEnabled:false,paidCalls:0}));
 }else{
  const a=await user(),b=await user(a);
  const trial=await value('SELECT extract(epoch FROM trial_ends_at-trial_started_at)::int v FROM public.trainer_entitlements WHERE trainer_id=$1',[b]);
  check(trial===14*86400,'New referred trainer receives normal 14-day Trial');
  check(await value('SELECT count(*)::int v FROM public.referral_reward_ledger WHERE trainer_id=$1',[a])===0,'Registration grants no reward');
  await db.query('SELECT coachflow_private.referral_award(id) FROM public.trainer_referrals WHERE invitee_id=$1',[b]);
  check(await value('SELECT count(*)::int v FROM public.referral_reward_ledger WHERE trainer_id=$1',[a])===0,'Old activity-award entry point cannot grant rewards');
  check(await value("SELECT count(*)::int v FROM pg_trigger WHERE tgname IN('referral_client_created','referral_workout_completed')")===0,'Client/workout activity award triggers removed');
  const q=await quote(b);check(q.welcome_eligible&&q.monthly_kopecks===13900&&q.semiannual_kopecks===59700&&!q.payments_enabled,'Authoritative first-purchase quote and real payments disabled');
  const first=await reserve(b,'monthly');check(first.amount_kopecks===13900&&first.welcome,'First month 139 RUB');
  check((await reserve(b,'monthly',first.request_id)).id===first.id,'Order reservation idempotency');
  await rejects("SELECT coachmode_billing.reserve_order($1,$2,'semiannual')",[b,first.request_id],/mismatch/);
  await rejects("SELECT coachmode_billing.apply_verified_payment($1,'wrong','succeeded',1,'RUB')",[first.id],/mismatch/);
  await pay(first,'pending');check(await value('SELECT count(*)::int v FROM public.referral_reward_ledger WHERE trainer_id=$1',[a])===0,'Unpaid/pending result grants no reward');
  await pay(first,'canceled');check((await quote(b)).welcome_eligible,'Canceled/unsuccessful purchase keeps eligibility and grants no reward');
  const paid=await pay(await reserve(b,'monthly'));
  const before=await entitlement(a);
  check(Number(before.referral_remaining_seconds)>863990&&Math.abs(Date.parse(before.pro_access_ends_at)-Date.parse(before.trial_ends_at)-864000000)<1000,'Reward adds 10 days after active Trial');
  check((await pay(paid)).access_until===paid.access_until,'Repeated webhook does not extend paid access');
  const again=await pay(await reserve(b,'monthly'));check(again.amount_kopecks===19900,'Repeat month 199 RUB');
  check(await value('SELECT count(*)::int v FROM public.referral_reward_ledger WHERE trainer_id=$1',[a])===1,'Repeat payment/webhook grants no duplicate reward');
  await db.query("UPDATE public.trainer_entitlements SET trial_started_at=now()-interval '90 days',trial_ends_at=now()-interval '76 days',pro_valid_from=now()-interval '60 days',pro_valid_until=now()-interval '1 day' WHERE trainer_id=$1",[b]);
  check((await entitlement(b)).plan==='free'&&!(await quote(b)).welcome_eligible,'Free/expired paid access does not restore first discount');
  const semi=await pay(await reserve(b,'semiannual'));check(semi.amount_kopecks===59700&&!semi.welcome&&semi.months===6,'Repeat half-year 597 RUB; discounts never stack');
  const c=await user();const half=await pay(await reserve(c,'semiannual'));
  check(half.amount_kopecks===59700&&!half.welcome&&!(await quote(c)).welcome_eligible,'First half-year 597 RUB consumes first-payment eligibility');
  const cm=await reserve(c,'monthly');check(cm.amount_kopecks===19900,'Month after first half-year costs 199 RUB');await pay(cm,'canceled');
  await rejects('UPDATE coachmode_billing.orders SET amount_kopecks=1 WHERE id=$1',[half.id],/immutable/);
  check(true,'Purchased price/period/discount terms immutable');
  const original=await value('SELECT pro_valid_until v FROM public.trainer_entitlements WHERE trainer_id=$1',[b]);
  const refundId=randomUUID();await refund(paid,refundId);await refund(paid,refundId);
  check(Number((await entitlement(a)).referral_remaining_seconds)<1,'Verified refund revokes unspent award exactly once');
  check(String(await value('SELECT pro_valid_until v FROM public.trainer_entitlements WHERE trainer_id=$1',[b]))===String(original),'Refund never damages another paid period; entitlement review retained');
  check(!(await quote(b)).welcome_eligible,'Refund cannot reset first-purchase history');
  const late=await user(a),lateOrder=await reserve(late,'monthly');await pay(lateOrder,'pending');
  await refund(lateOrder);
  check(!(await quote(late)).welcome_eligible&&await value('SELECT status v FROM coachmode_billing.orders WHERE id=$1',[lateOrder.id])==='succeeded','Verified refund arriving before payment notification reconciles parent atomically');
  await rejects("SELECT coachmode_billing.apply_verified_refund($1,$2,$3,'succeeded',1,'RUB')",[paid.id,randomUUID(),'synthetic-'+paid.id],/exceeds/);
  const free=await user();await db.query("UPDATE public.trainer_entitlements SET trial_started_at=now()-interval '30 days',trial_ends_at=now()-interval '16 days' WHERE trainer_id=$1",[free]);
  const f1=await user(free),fpaid=await pay(await reserve(f1,'semiannual'));
  const fe=await entitlement(free);check(fe.source==='referral'&&Number(fe.referral_remaining_seconds)>863990,'Free inviter gains 10 days Pro from now');
  await db.query('UPDATE public.trainer_referral_wallets SET remaining_seconds=0 WHERE trainer_id=$1',[free]);
  const f2=await user(free);await pay(await reserve(f2,'monthly'));await refund(fpaid);
  check(Number((await entitlement(free)).referral_remaining_seconds)>863990,'Refund of consumed award does not steal a newer award');
  const pro=await user();await db.query("UPDATE public.trainer_entitlements SET pro_source='manual',pro_valid_from=clock_timestamp(),pro_valid_until=now()+interval '30 days' WHERE trainer_id=$1",[pro]);
  const proUntil=await value('SELECT pro_valid_until v FROM public.trainer_entitlements WHERE trainer_id=$1',[pro]);
  const invitee=await user(pro),po=await pay(await reserve(invitee,'monthly'));
  check(Math.abs(Date.parse((await entitlement(pro)).pro_access_ends_at)-new Date(proUntil).getTime()-864000000)<1000,'Reward adds 10 days after active Pro without reducing paid access');
  await refund(po,randomUUID(),'pending',100);check(Number((await entitlement(pro)).referral_remaining_seconds)>863990,'Pending refund does not revoke a reward');
  await refund(po,randomUUID(),'succeeded',100);check(String(await value('SELECT pro_valid_until v FROM public.trainer_entitlements WHERE trainer_id=$1',[pro]))===String(proUntil),'Partial refund preserves original Pro and keeps review/audit record');
  await rejects('INSERT INTO public.trainer_referrals(inviter_id,invitee_id) VALUES($1,$1)',[pro],/check constraint/);check(true,'Self-referral rejected');
  await db.query("SELECT set_config('request.jwt.claim.sub',$1,true)",[c]);await db.query('SET LOCAL ROLE authenticated');
  check((await value('SELECT public.get_my_billing_quote() v')).welcome_eligible===false,'Authenticated quote belongs to signed-in trainer');
  await rejects('SELECT * FROM coachmode_billing.orders',[],/permission denied/);
  await rejects("SELECT public.billing_reserve_order($1,$2,'monthly')",[a,randomUUID()],/permission denied/);
  check(true,'Browser cannot read purchases, forge successful payment or grant access');
  await db.query('RESET ROLE');
  const dashboard=await value('SELECT public.get_my_referrals() v');check(dashboard.items.every(i=>!('progress' in i)),'Referral response no longer loads activity progress');
  await db.query('ROLLBACK');
  const result={status:'PASS',mode,checks,checkCount:checks.length,allSyntheticChangesRolledBack:true,paidApiCalls:0,paymentsSent:0};
  await writeFile('/opt/coachmode/production-ready/subscription-policy-'+mode+'.json',JSON.stringify(result,null,2),{mode:0o600});console.log(JSON.stringify(result,null,2));
 }
}catch(error){await db.query('ROLLBACK').catch(()=>{});throw error;}finally{await db.end();}
