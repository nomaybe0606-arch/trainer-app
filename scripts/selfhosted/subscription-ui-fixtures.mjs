import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {randomUUID,randomBytes} from 'node:crypto';
import {createClient} from '@supabase/supabase-js';
import {connect} from '../timeweb/migrate.mjs';
assert.equal(process.env.COACHFLOW_PROJECT_ID,'beget-coachmode-production');
const path='/opt/coachmode/production-ready/pricing-test-users.json',url='https://db.coachmode.ru';
const admin=createClient(url,process.env.SUPABASE_SERVICE_ROLE_KEY,{auth:{persistSession:false}});
const client=()=>createClient(url,process.env.SUPABASE_ANON_KEY,{auth:{persistSession:false}});
const must=r=>{if(r.error)throw Error('Fixture API failure '+r.error.code+': '+r.error.message);return r.data;};
if(process.argv[2]==='cleanup'){
 const users=JSON.parse(await readFile(path,'utf8'));
 for(const user of Object.values(users)){
  assert.ok(user.email.startsWith('pricing-')&&user.email.endsWith('@example.invalid'));
  const c=client();must(await c.auth.signInWithPassword({email:user.email,password:user.password}));
  must(await c.rpc('delete_trainer_account'));
 }
 const db=await connect(process.env.TARGET_DATABASE_URL);
 try{
  const counts=(await db.query('SELECT (SELECT count(*) FROM auth.users) users,(SELECT count(*) FROM clients) clients,(SELECT count(*) FROM workouts) workouts,(SELECT count(*) FROM workout_exercise_sets) sets')).rows[0];
  assert.deepEqual(counts,{users:'8',clients:'33',workouts:'221',sets:'2816'});
  console.log(JSON.stringify({cleaned:true,counts}));
 }finally{await db.end();}
}else{
 const users={};
 async function add(name,code){
  const email='pricing-'+randomUUID()+'@example.invalid',password=randomBytes(24).toString('base64url');
  const created=must(await admin.auth.admin.createUser({email,password,email_confirm:true,user_metadata:{full_name:'Synthetic pricing '+name,...(code?{referral_code:code}:{})}}));
  const c=client();must(await c.auth.signInWithPassword({email,password}));users[name]={id:created.user.id,email,password};
  return c;
 }
 const newcomer=await add('newcomer'),referral=must(await newcomer.rpc('get_my_referrals'));
 const paid=await add('paid',referral.code);await add('pending',referral.code);
 const order=must(await admin.rpc('billing_reserve_order',{p_trainer:users.paid.id,p_request:randomUUID(),p_period:'semiannual'}));
 assert.equal(order.amount_kopecks,59700);
 must(await admin.rpc('billing_apply_verified_payment',{p_order:order.id,p_payment:'synthetic-ui-'+order.id,p_status:'succeeded',p_amount:order.amount_kopecks,p_currency:'RUB'}));
 const nq=must(await newcomer.rpc('get_my_billing_quote')),pq=must(await paid.rpc('get_my_billing_quote'));
 assert.equal(nq.monthly_kopecks,13900);assert.equal(pq.monthly_kopecks,19900);assert.equal(pq.paid_active,true);
 const anonymous=await client().rpc('get_my_billing_quote');assert.ok(anonymous.error);
 const forbidden=await newcomer.rpc('billing_apply_verified_payment',{p_order:order.id,p_payment:'forged',p_status:'succeeded',p_amount:1,p_currency:'RUB'});assert.ok(forbidden.error);
 await writeFile(path,JSON.stringify(users),{mode:0o600});
 console.log(JSON.stringify({status:'PASS',syntheticUsers:3,realPayments:0,quotesVerified:true,browserCannotForgePayment:true,referrals:must(await newcomer.rpc('get_my_referrals')).items.map(x=>x.stage)}));
}
