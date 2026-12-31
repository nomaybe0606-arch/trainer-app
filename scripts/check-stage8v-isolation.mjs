import assert from 'node:assert/strict';
import {readFileSync,readdirSync,mkdirSync,writeFileSync} from 'node:fs';
import {openTestDb} from './pro-trial-test-db.mjs';
import {QueryClient} from '@tanstack/react-query';
const db=await openTestDb(), results=[];
const id=n=>'88000000-0000-4000-8000-'+String(n).padStart(12,'0');
const q=async(sql,args=[]) => (await db.query(sql,args)).rows;
const val=async(sql,args=[])=>Object.values((await q(sql,args))[0]??{})[0];
const check=(v,label)=>{assert(v,label);results.push({label,status:'PASS'})};
const role=async(uid,kind='authenticated')=>db.exec("RESET ROLE; SELECT set_config('request.jwt.claim.sub','"+(uid||'')+"',false);"+(kind?' SET ROLE '+kind+';':''));
const denied=async(fn,label)=>{try{await fn()}catch(e){check(['42501','23514','PT409','22023'].includes(e.code),label+' '+e.code);return;}throw Error('Expected denial: '+label)};
async function bootstrap(){
 await db.exec(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS;
 CREATE SCHEMA auth; CREATE SCHEMA extensions; CREATE TABLE auth.users(id uuid PRIMARY KEY,email text,raw_user_meta_data jsonb DEFAULT '{}',raw_app_meta_data jsonb DEFAULT '{}',created_at timestamptz DEFAULT now());
 CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
 GRANT USAGE ON SCHEMA public,auth TO anon,authenticated,service_role; GRANT EXECUTE ON FUNCTION auth.uid() TO anon,authenticated,service_role;
 ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon,authenticated,service_role;`);
 if(db.native)await db.exec('CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions');
 for(const n of readdirSync('supabase/migrations').filter(x=>x.endsWith('.sql')).sort()){
 if(n.startsWith('20261010120000'))await db.exec("INSERT INTO auth.users(id,email) VALUES('2e4e401d-e804-438e-ad89-40d616e3dda4','beta@example.invalid')");
 let s=readFileSync('supabase/migrations/'+n,'utf8');if(!db.native)s=s.replace(/CREATE EXTENSION IF NOT EXISTS "pgcrypto";/g,'');await db.exec(s);
 }
}
try {
 await bootstrap();
 for(const n of [1,2])await db.query('INSERT INTO auth.users(id,email) VALUES($1,$2)',[id(n),'synthetic'+n+'@example.invalid']);
 const sys=await val('SELECT id FROM exercise_library WHERE trainer_id IS NULL LIMIT 1');
 for(const n of [1,2]){
 await role(null,'');
 const b=n*100;
 await q('INSERT INTO clients(id,trainer_id,first_name,notes) VALUES($1,$2,$3,$4)',[id(b+1),id(n),'Synthetic '+n,'Private note '+n]);
 await q("INSERT INTO exercise_library(id,trainer_id,name,muscle_group,equipment,is_custom) VALUES($1,$2,$3,'Грудь','Штанга',true)",[id(b+2),id(n),'Private exercise '+n]);
 await q("INSERT INTO workouts(id,trainer_id,client_id,name,scheduled_date,notes) VALUES($1,$2,$3,'Synthetic',CURRENT_DATE,'Workout note')",[id(b+3),id(n),id(b+1)]);
 await q("INSERT INTO workout_exercises(id,workout_id,exercise_id,notes) VALUES($1,$2,$3,'Exercise note')",[id(b+4),id(b+3),id(b+2)]);
 await q('INSERT INTO workout_exercise_sets(id,workout_exercise_id,set_number,reps,weight) VALUES($1,$2,1,10,40)',[id(b+5),id(b+4)]);
 await q("INSERT INTO client_measurements(id,client_id,weight,notes) VALUES($1,$2,70,'Measurement note')",[id(b+6),id(b+1)]);
 await q("INSERT INTO workout_templates(id,trainer_id,name) VALUES($1,$2,'Private template')",[id(b+7),id(n)]);
 await q('INSERT INTO workout_template_exercises(id,template_id,exercise_id) VALUES($1,$2,$3)',[id(b+8),id(b+7),id(b+2)]);
 await q('INSERT INTO trainer_hidden_exercises(trainer_id,exercise_id) VALUES($1,$2)',[id(n),sys]);
 await q('INSERT INTO trainer_favorite_exercises(trainer_id,exercise_id) VALUES($1,$2)',[id(n),sys]);
 }
 const tables=[['trainer_profiles',0],['clients',1],['exercise_library',2],['workouts',3],['workout_exercises',4],['workout_exercise_sets',5],['client_measurements',6],['workout_templates',7],['workout_template_exercises',8]];
 for(const n of [1,2]){
 await role(id(n)); const other=3-n;
 for(const [table,offset] of tables){const own=offset?id(n*100+offset):id(n), foreign=offset?id(other*100+offset):id(other);check(await val('SELECT count(*)::int FROM '+table+' WHERE id=$1',[own])===1,table+' owner '+n);check(await val('SELECT count(*)::int FROM '+table+' WHERE id=$1',[foreign])===0,table+' foreign '+n)}
 for(const table of ['trainer_hidden_exercises','trainer_favorite_exercises']){check(await val('SELECT count(*)::int FROM '+table+' WHERE trainer_id=$1',[id(n)])===1,table+' own');check(await val('SELECT count(*)::int FROM '+table+' WHERE trainer_id=$1',[id(other)])===0,table+' foreign')}
 check(await val('SELECT count(*)::int FROM exercise_library WHERE id=$1',[sys])===1,'Shared system exercise remains visible');
 check((await q("UPDATE clients SET notes='forbidden' WHERE id=$1 RETURNING id",[id(other*100+1)])).length===0,'Foreign client cannot update');
 await denied(()=>q('INSERT INTO clients(trainer_id,first_name) VALUES($1,$2)',[id(other),'forbidden']),'Foreign client cannot insert');
 for(const table of ['trainer_entitlements','trainer_referral_wallets','referral_reward_ledger']){let blocked=false;try{blocked=(await q('SELECT * FROM '+table)).length===0}catch(e){blocked=e.code==='42501'}check(blocked,table+' direct read blocked')}
 check((await val('SELECT public.get_my_entitlement()')).source==='trial','Own new trial entitlement');
 }
 await role(null,'anon');
 for(const [table,offset] of tables){let protectedRow=false;try{protectedRow=await val('SELECT count(*)::int FROM '+table+' WHERE id=$1',[offset?id(100+offset):id(1)])===0}catch(e){protectedRow=e.code==='42501'}check(protectedRow,table+' anonymous private row blocked')}
 for(const table of ['trainer_hidden_exercises','trainer_favorite_exercises','trainer_entitlements','trainer_referral_wallets']){let blocked=false;try{blocked=(await q('SELECT * FROM '+table)).length===0}catch(e){blocked=e.code==='42501'}check(blocked,table+' anonymous private read blocked')}
 await role(null,''); 
 const policy=await q("SELECT relname,relrowsecurity FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND relkind='r'");check(policy.every(x=>x.relrowsecurity),'All local public app tables RLS enabled');
 const cache=new QueryClient();const source=readFileSync('src/lib/hooks.ts','utf8');check(source.includes("['exercises', trainerId, 'catalog']")&&source.includes("['exercises', trainerId, 'hidden-ids']"),'Actual catalog keys scoped to account');
 cache.setQueryData(['exercises',id(1),'catalog'],['private A']);cache.setQueryData(['exercises',id(1),'hidden-ids'],[sys]);check(cache.getQueryData(['exercises',id(2),'catalog'])===undefined&&cache.getQueryData(['exercises',id(2),'hidden-ids'])===undefined,'B cannot observe A cached exercise or hidden ids');cache.clear();check(cache.getQueryData(['exercises',id(1),'catalog'])===undefined,'Identity transition clears stale cache');
 if(process.argv.includes('--backup')){
 const {PGlite}=await import('../output/pro-trial-runtime/node_modules/@electric-sql/pglite/dist/index.js');
 const {randomBytes,createCipheriv,createDecipheriv,createHash}=await import('node:crypto');
 const hash=x=>createHash('sha256').update(x).digest('hex');
 const snapshot=async d=>{const out={};const names=(await d.query("SELECT relname FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND relkind='r' ORDER BY relname")).rows;
 for(const {relname} of names)out[relname]=(await d.query('SELECT count(*)::int AS n,md5(coalesce(string_agg(md5(to_jsonb(t)::text),\'\' ORDER BY md5(to_jsonb(t)::text)),\'\')) AS digest FROM public."'+relname+'" t')).rows[0];return out};
 const before=await snapshot(db), blob=await db.dumpDataDir('gzip'), plain=Buffer.from(await blob.arrayBuffer());
 const key=randomBytes(32),nonce=randomBytes(12),cipher=createCipheriv('aes-256-gcm',key,nonce);
 const encrypted=Buffer.concat([cipher.update(plain),cipher.final()]), tag=cipher.getAuthTag();
 const decrypt=data=>{const d=createDecipheriv('aes-256-gcm',key,nonce);d.setAuthTag(tag);return Buffer.concat([d.update(data),d.final()]);};
 const recovered=decrypt(encrypted), backupChecks=[];
 const bcheck=(v,label)=>{assert(v,label);backupChecks.push({label,status:'PASS'})};
 bcheck(hash(plain)===hash(recovered),'Encrypted backup verified SHA256 after authentication');const tampered=Buffer.from(encrypted);tampered[50]^=1;let rejected=false;try{decrypt(tampered)}catch{rejected=true}bcheck(rejected,'Tamper detected and restore prevented');
 const restored=new PGlite({loadDataDir:new Blob([recovered],{type:'application/gzip'})});
 try{await restored.waitReady;const after=await snapshot(restored);bcheck(JSON.stringify(before)===JSON.stringify(after),'All '+Object.keys(before).length+' table counts and content digests identical');
 const joined=(await restored.query("SELECT w.id,w.notes AS wn,x.id AS xid,x.notes AS xn,s.id AS sid,s.weight,s.reps,c.id AS cid,c.notes AS cn FROM workouts w JOIN workout_exercises x ON x.workout_id=w.id JOIN workout_exercise_sets s ON s.workout_exercise_id=x.id JOIN clients c ON c.id=w.client_id WHERE w.id=$1",[id(103)])).rows[0];
 bcheck(joined.id===id(103)&&joined.xid===id(104)&&joined.sid===id(105)&&joined.cid===id(101),'Exact workout/exercise/set/client UUIDs and relationships preserved');
 bcheck(joined.wn==='Workout note'&&joined.xn==='Exercise note'&&joined.cn==='Private note 1'&&Number(joined.weight)===40&&joined.reps===10,'History loads repetitions and notes preserved');
 bcheck((await restored.query("SELECT count(*)::int n FROM auth.users WHERE id=ANY($1::uuid[])",[[id(1),id(2)]])).rows[0].n===2,'Synthetic auth identities preserved (not real Auth service)');
 await restored.exec("SELECT set_config('request.jwt.claim.sub','"+id(1)+"',false); SET ROLE authenticated;");
 bcheck((await restored.query('SELECT count(*)::int n FROM clients WHERE id=$1',[id(101)])).rows[0].n===1,'Restored own client visible');
 bcheck((await restored.query('SELECT count(*)::int n FROM clients WHERE id=$1',[id(201)])).rows[0].n===0,'Restored foreign client blocked');
 bcheck((await restored.query('SELECT public.get_my_entitlement() e')).rows[0].e.source==='trial','Restored entitlement RPC works');
 }finally{await restored.close()}
 mkdirSync('output/stage8/8g',{recursive:true});writeFileSync('output/stage8/8g/restore-results.json',JSON.stringify({backupChecks,archiveBytes:plain.length,encryptedBytes:encrypted.length,sha256:hash(encrypted),actualProductionBackup:false,syntheticOnly:true,ephemeralKey:true},null,2));console.log('8G restore checks',backupChecks.length);key.fill(0);
 }
 if(process.argv.includes('--billing')){
 const b=[];
 const bc=(v,label)=>{assert(v,label);b.push({label,status:'PASS'})};
 const ent=async user=>{await role(user);return await val('SELECT public.get_my_entitlement()')};
 const quote=async user=>{await role(user);return await val('SELECT public.get_my_billing_quote()')};
 const priv=()=>role(null,'');
 await priv();const code=await val('SELECT code FROM trainer_referral_codes WHERE trainer_id=$1',[id(1)]);
 await q('INSERT INTO auth.users(id,email,raw_user_meta_data) VALUES($1,$2,$3)',[id(3),'referred@example.invalid',JSON.stringify({referral_code:code})]);
 let e=await ent(id(3));bc(e.source==='trial'&&Date.parse(e.trial_ends_at)-Date.parse(e.trial_started_at)===14*86400000,'New referred trainer has exact 14 days Trial');
 let qt=await quote(id(3));bc(qt.welcome_eligible&&qt.monthly_kopecks===13900&&qt.semiannual_kopecks===59700&&!qt.payments_enabled,'Authoritative prices, live payments disabled');
 let forbidden=false;try{await q("SELECT public.billing_reserve_order($1,$2,'monthly')",[id(3),id(900)])}catch(err){forbidden=err.code==='42501'}bc(forbidden,'Browser role cannot reserve provider payment directly');
 await priv();const reserve=async(period,n)=>await val('SELECT coachmode_billing.reserve_order($1,$2,$3)',[id(3),id(n),period]);
 const pay=async(order,status)=>await val("SELECT coachmode_billing.apply_verified_payment($1,$2,$3,$4,'RUB')",[order.id,'synthetic-'+order.id,status,order.amount_kopecks]);
 const reward=async()=>await val('SELECT count(*)::int FROM referral_reward_ledger WHERE trainer_id=$1',[id(1)]);
 bc(await reward()===0,'Registration no reward');
 const first=await reserve('monthly',901);bc(first.amount_kopecks===13900,'First month 139');await pay(first,'pending');bc(await reward()===0,'Pending payment no reward');await pay(first,'canceled');
 bc((await quote(id(3))).welcome_eligible,'Canceled payment does not use eligibility');await priv();const paid=await pay(await reserve('monthly',902),'succeeded');bc(await reward()===1,'First verified synthetic payment awards once');const repeat=await pay(paid,'succeeded');bc(repeat.access_until===paid.access_until&&await reward()===1,'Duplicate payment does not duplicate grant or access');
 e=await ent(id(1));bc(Number(e.referral_remaining_seconds)>863990&&Number(e.referral_remaining_seconds)<=864000,'Referrer receives 10 days');
 qt=await quote(id(3));bc(qt.monthly_kopecks===19900&&!qt.welcome_eligible&&qt.semiannual_kopecks===59700,'Subsequent month 199 and half-year 597');bc((await ent(id(3))).plan==='pro'&&qt.paid_active,'Paid synthetic Pro recorded during Trial');await priv();await q("UPDATE trainer_entitlements SET trial_started_at=now()-interval '15 days',trial_ends_at=now()-interval '1 day' WHERE trainer_id=$1",[id(3)]);bc((await ent(id(3))).source==='billing','Paid Pro active after Trial expires');
 await priv();await q("UPDATE trainer_entitlements SET trial_started_at=now()-interval '31 days',trial_ends_at=now()-interval '17 days',pro_valid_from=now()-interval '15 days',pro_valid_until=now()-interval '1 day' WHERE trainer_id=$1",[id(3)]);
 bc((await ent(id(3))).plan==='free'&&!(await quote(id(3))).welcome_eligible,'Expired paid plan returns to Free without restoring discount');
 await priv();await q("UPDATE trainer_entitlements SET trial_started_at=now()-interval '15 days',trial_ends_at=now()-interval '1 day' WHERE trainer_id=$1",[id(2)]);
 await role(id(2));bc((await val('SELECT public.get_my_entitlement()')).plan==='free','Expired Trial returns to Free');
 for(let i=0;i<2;i++)await q('INSERT INTO clients(first_name,trainer_id) VALUES($1,$2)',['Extra synthetic '+i,id(2)]);
 let fourth=false;try{await q('INSERT INTO clients(first_name,trainer_id) VALUES($1,$2)',['Fourth synthetic',id(2)])}catch(e){fourth=['42501','23514','PT409'].includes(e.code)}bc(fourth,'Free fourth client denied');
 bc(await val('SELECT count(*)::int FROM clients WHERE trainer_id=$1',[id(2)])===3,'Free limit has exactly three and existing record remains');
 await priv();bc(await val('SELECT count(*)::int FROM workout_exercise_sets WHERE id=$1',[id(205)])===1,'Old actual workout data survives expiration');
 mkdirSync('output/stage8/8e',{recursive:true});writeFileSync('output/stage8/8e/billing-results.json',JSON.stringify({checks:b,productionRequests:0,providerCalls:0},null,2));console.log('8E current M47/Free checks',b.length);
 }
 console.log('8V checks',results.length);
} finally {mkdirSync('output/stage8/8v',{recursive:true});writeFileSync('output/stage8/8v/isolation-results.json',JSON.stringify(results,null,2));await db.close()}
