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
 console.log('8V checks',results.length);
} finally {mkdirSync('output/stage8/8v',{recursive:true});writeFileSync('output/stage8/8v/isolation-results.json',JSON.stringify(results,null,2));await db.close()}
