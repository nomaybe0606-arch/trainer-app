import assert from 'node:assert/strict';
import {readFileSync,readdirSync,mkdirSync,writeFileSync,existsSync} from 'node:fs';
import {openTestDb} from './pro-trial-test-db.mjs';
const db=await openTestDb(),results=[];const legacy=process.argv.includes('--legacy-replacement')||!existsSync('supabase/migrations/20261231150000_preserve_source_note_on_remaining_replacement.sql');
const integrity=!legacy&&existsSync('supabase/migrations/20270101180000_workout_save_integrity.sql');
const id=n=>'c4000000-0000-4000-8000-'+String(n).padStart(12,'0');
const trainer='2e4e401d-e804-438e-ad89-40d616e3dda4';
const q=async(sql,args=[]) => (await db.query(sql,args)).rows;
const value=async(sql,args=[])=>Object.values((await q(sql,args))[0])[0];
const check=(ok,label)=>{assert(ok,label);results.push({label,status:'PASS'});};
const asUser=async uid=>db.exec(`RESET ROLE;SELECT set_config('request.jwt.claim.sub','${uid}',false);SET ROLE authenticated;`);
const admin=async()=>db.exec("RESET ROLE;SELECT set_config('request.jwt.claim.sub','',false);");
const denied=async(fn,label)=>{let failed=false;try{await fn();}catch{failed=true;}check(failed,label);};
try{
 await db.exec(`CREATE ROLE anon;CREATE ROLE authenticated;CREATE ROLE service_role BYPASSRLS;
 CREATE SCHEMA auth;CREATE SCHEMA extensions;
 CREATE TABLE auth.users(id uuid PRIMARY KEY,email text,raw_user_meta_data jsonb DEFAULT '{}',raw_app_meta_data jsonb DEFAULT '{}',created_at timestamptz DEFAULT now());
 CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
 GRANT USAGE ON SCHEMA public,auth TO anon,authenticated,service_role;GRANT EXECUTE ON FUNCTION auth.uid() TO anon,authenticated,service_role;
 ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon,authenticated,service_role;`);
 if(db.native)await db.exec('CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions');
 for(const name of readdirSync('supabase/migrations').filter(n=>n.endsWith('.sql')).sort()){
  if(legacy&&(name.startsWith('20261231150000')||name.startsWith('20270101180000')))continue;
  if(name.startsWith('20261010120000'))await db.exec(`INSERT INTO auth.users(id,email) VALUES('${trainer}','beta@coachflow.test')`);
  let sql=readFileSync('supabase/migrations/'+name,'utf8');if(!db.native)sql=sql.replace(/CREATE EXTENSION IF NOT EXISTS "pgcrypto";/g,'');
  await db.exec(sql);
 }
 await asUser(trainer);
 await db.query('INSERT INTO public.clients(id,trainer_id,first_name,last_name) VALUES($1,$2,$3,$4)',[id(1),trainer,'Synthetic','Replacement']);
 for(const [n,type] of [[2,'grip_width'],[3,'stance_width'],[4,'grip_width']])await db.query(`INSERT INTO public.exercise_library(id,trainer_id,name,muscle_group,equipment,is_custom,variation_type) VALUES($1,$2,$3,'Грудь','Штанга',true,$4)`,[id(n),trainer,'Fixture '+n,type]);

 const seed=[{weight:40,reps:15,rpe:7,variation_value:'narrow'},{weight:60,reps:12,rpe:7,variation_value:'medium'},{weight:80,reps:8,rpe:7,variation_value:'wide'},{weight:80,reps:7,rpe:7,variation_value:'wide'}];
 const entry={exercise_id:id(2),sets:4,reps:15,rpe:7,rest_seconds:90,weight:40,weight_unit:'kg',measurement_type:'reps',initial_sets:seed};
 const plan={measurement_version:1,client_id:id(1),name:'Repeated synthetic plan',scheduled_date:null,scheduled_time:null,entries:[entry]};
 const mutate=async(wid,revision,operation,command,payload)=>value('SELECT public.mutate_workout_atomic($1,$2,$3,$4,$5::jsonb)',[wid,revision,operation,command,JSON.stringify(integrity?{...payload,save_integrity_version:'1'}:payload)]);
 const created=await mutate(null,null,id(200),'plan',plan),wid=created.workout_id;
 let snapshot=created.snapshot,ex=snapshot.workout_exercises[0];
 check(ex.workout_exercise_sets.map(s=>Number(s.weight)).join()===seed.map(s=>s.weight).join(),'New plan preserves every distinct weight');
 check(ex.workout_exercise_sets.map(s=>s.reps).join()==='15,12,8,7','New plan preserves every repetition target');
 check(ex.workout_exercise_sets.every(s=>!s.completed),'Repeated sets are uncompleted');
 check(ex.notes===null||ex.notes==='','No historical comments inherited');
 const originalIds=ex.workout_exercise_sets.map(s=>s.id);
 const changed={...plan,entries:[{...entry,workout_exercise_id:ex.id,initial_sets:seed.map((s,i)=>({...s,weight:i===1?65:s.weight}))}]};
 const saved=await mutate(wid,snapshot.edit_revision,id(201),'plan',changed);snapshot=saved.snapshot;ex=snapshot.workout_exercises[0];
 check(Number(ex.workout_exercise_sets[1].weight)===65,'Reopened plan saves one independently edited set');
 check(ex.workout_exercise_sets.map(s=>s.id).join()===originalIds.join(),'Editing individual targets preserves set identity');
 const replay=await mutate(wid,created.snapshot.edit_revision,id(201),'plan',changed);check(replay.replayed===true,'Repeated save operation is idempotent');
 const executed=ex.workout_exercise_sets.map((s,i)=>({...s,weight:i===0?45:s.weight,reps:i===0?13:s.reps,completed:i===0}));
 const finished=await mutate(wid,snapshot.edit_revision,id(202),'snapshot',{measurement_version:1,sets:executed,notes:[{id:ex.id,notes:''}],finish:true});
 check(finished.snapshot.status==='completed','Repeated workout finishes successfully');
 check(finished.snapshot.workout_exercises[0].workout_exercise_sets.filter(s=>s.completed).length===1,'Completion does not mark skipped sets as performed');
 check(Number(finished.snapshot.workout_exercises[0].workout_exercise_sets[0].weight)===45,'Actual execution may differ from copied plan');
 const before=JSON.stringify(finished.snapshot);
 const copied=await mutate(null,null,id(203),'plan',{...plan,name:'Second independent copy'});
 check(copied.workout_id!==wid,'Copy gets a new workout identity');
 check(!copied.snapshot.workout_exercises[0].workout_exercise_sets.some(s=>originalIds.includes(s.id)),'Copy gets new set identities');
 check(JSON.stringify(await value('SELECT public.get_workout_edit_snapshot($1)',[wid]))===before,'Source remains unchanged after creating another plan');
 check(Number(await value('SELECT public.workout_repeat_contract()'))===1,'Repeat contract advertised for authenticated user');
 // Active workout: use the real revisioned snapshot + split RPC, then read after finish.
 let active=copied.snapshot, op=301;
 const apply=async(command,payload)=>{
   const receipt=await mutate(copied.workout_id,active.edit_revision,id(op++),command,payload);
   active=receipt.snapshot;
 };
 const save=async(finish=false)=>apply('snapshot',{measurement_version:1,finish,
   sets:active.workout_exercises.flatMap(row=>row.workout_exercise_sets),
   notes:active.workout_exercises.map(({id,notes})=>({id,notes:notes??''}))});
 for(const [from,to,weight] of [[2,3,40],[3,2,30]]){
   const row=active.workout_exercises.at(-1),sets=row.workout_exercise_sets;
   check(row.exercise_id===id(from),'Original identity '+from);
   Object.assign(sets[0],{weight,reps:10,completed:true});
   const sourceNote='Synthetic note for '+from; row.notes=sourceNote;
   await save();
   const replacementValues=active.workout_exercises.at(-1).workout_exercise_sets.slice(1).map(set=>({id:set.id,weight:null,reps:0,rpe:null,variation_value:null,duration_seconds:null}));
   if(!integrity){
     for(const set of active.workout_exercises.at(-1).workout_exercise_sets.slice(1))Object.assign(set,{weight:null,reps:0,rpe:null,variation_value:null,duration_seconds:null});
     await save();
   }
   await apply('replace',{measurement_version:1,exercise_id:row.id,replacement_id:id(to),expected_exercise_id:id(from),
     remaining_only:true,order:active.workout_exercises.map(r=>r.id),set_ids:sets.map(s=>s.id),completed_ids:[sets[0].id],...(integrity?{replacement_values:replacementValues}:{})});
   check(active.workout_exercises.at(-1).workout_exercise_sets.every(s=>!s.completed&&!s.weight&&!s.reps),'Destination has no inherited load '+to);
   check(active.workout_exercises.find(e=>e.id===row.id).notes===sourceNote,'Completed source note preserved '+from);
   check((active.workout_exercises.at(-1).notes??'')===(legacy?sourceNote:''),legacy?'Legacy backend duplicates note but preserves original '+to:'New exercise has no copied source note '+to);
 }
 await save(true);
 const reread=await value('SELECT public.get_workout_edit_snapshot($1)',[copied.workout_id]);
 const facts=reread.workout_exercises.flatMap(row=>row.workout_exercise_sets.filter(s=>s.completed).map(s=>[row.exercise_id,s.weight*s.reps]));
 check(reread.status==='completed' && JSON.stringify(facts)===JSON.stringify([[id(2),400],[id(3),300]]),'A → B → A preserves both completed rows after readback');
 await admin();await db.exec('SET ROLE anon');await denied(()=>value('SELECT public.workout_repeat_contract()'),'Anonymous caller cannot access repeat contract');
}finally{await db.close();mkdirSync('output/repeat-workouts-20261217',{recursive:true});writeFileSync(legacy?'output/repeat-workouts-20261217/database-legacy.json':'output/repeat-workouts-20261217/database.json',JSON.stringify({results,productionRequests:0},null,2));}
console.log(JSON.stringify(results,null,2));
