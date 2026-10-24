import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
const BETA='2e4e401d-e804-438e-ad89-40d616e3dda4',exercise='22222222-2222-2222-2222-222222222201';
export async function prepareLegacyBeta(db,http,check){
 await db.query('INSERT INTO auth.users(id,email) VALUES($1,$2)',[BETA,'beta@isolated.test']);
 for(let i=0;i<5;i++){const r=await http(BETA,'/clients?select=id','POST',{trainer_id:BETA,first_name:'Local beta '+i,color_label:'olive'});assert(r.ok);}
 const r=await http(BETA,'/clients?select=id,color_label');check(r.ok&&r.data.length===5&&r.data.every(c=>c.color_label==='olive'),'Synthetic local beta keeps existing M35 unlimited clients and stored color labels');
}
export async function verifyModernHttpRights(db,http,check){
 let r=await http(BETA,'/rpc/get_my_entitlement','POST',{});check(r.ok&&r.data.plan==='pro'&&r.data.source==='beta'&&r.data.trial_started_at===null,'M36 preserves synthetic legacy beta as permanent server Pro without a Trial');
 r=await http(BETA,'/rpc/list_my_clients','POST',{});check(r.ok&&r.data.length===5&&r.data.every(c=>!c.access_locked&&c.color_label==='olive'),'M37 beta reads all five clients and Pro labels only through authorized roster RPC');
 r=await http(BETA,'/clients?select=*');check(r.status===403&&r.data.code==='42501','Raw SELECT* remains denied even for beta; privileged columns stay behind server RPC');
 const id=randomUUID();await db.query('INSERT INTO auth.users(id,email) VALUES($1,$2)',[id,'new-local@isolated.test']);
 r=await http(id,'/rpc/get_my_entitlement','POST',{});check(r.ok&&r.data.source==='trial'&&r.data.remaining_days===14&&Date.parse(r.data.trial_ends_at)-Date.parse(r.data.trial_started_at)===14*86400000,'Post-M36 Auth-row trigger grants exactly fourteen server days in native PostgreSQL');
 const clients=[];for(let i=0;i<4;i++){const q=await http(id,'/clients?select=id','POST',{trainer_id:id,first_name:'Trial '+i,notes:'Retained protected note',color_label:'olive'});assert(q.ok);clients.push(q.data[0].id);}
 assert((await http(id,'/rpc/set_my_accent_theme','POST',{p_theme:'olive'})).ok);
 assert((await http(id,'/trainer_favorite_exercises','POST',{trainer_id:id,exercise_id:exercise})).ok);
 const workouts=[];for(let i=0;i<2;i++){const q=await http(id,'/rpc/save_workout_plan_atomic','POST',{p_workout_id:null,p_template_id:null,p_client_id:clients[3],p_name:'Grace '+i,p_scheduled_date:new Date().toISOString().slice(0,10),p_scheduled_time:null,p_entries:[{exercise_id:exercise,sets:2,reps:10,rest_seconds:30}],p_expected_updated_at:null});assert(q.ok,JSON.stringify(q.data));workouts.push(q.data);}
 const sets=(await db.query('SELECT s.id,x.workout_id FROM public.workout_exercise_sets s JOIN public.workout_exercises x ON x.id=s.workout_exercise_id WHERE x.workout_id=ANY($1::uuid[]) ORDER BY x.workout_id,s.set_number',[workouts])).rows;
 await db.query("UPDATE public.trainer_entitlements SET trial_started_at=statement_timestamp()-interval '14 days'+interval '2 seconds',trial_ends_at=statement_timestamp()+interval '2 seconds' WHERE trainer_id=$1",[id]);
 r=await http(id,'/rpc/begin_workouts','POST',{p_workout_ids:workouts});assert(r.ok);const deadlines=Object.values(r.data.completion_deadlines);check(deadlines.length===2&&deadlines.every(x=>Date.parse(x)-Date.parse(r.data.trial_ends_at)===3*3600000),'Real HTTP parallel start issues two workout-specific server receipts bounded to Trial+3h');
 await new Promise(resolve=>setTimeout(resolve,2200));
 r=await http(id,'/rpc/get_my_entitlement','POST',{});check(r.ok&&r.data.plan==='free'&&r.data.preferred_accent_theme==='olive'&&r.data.effective_accent_theme==='standard','Natural server-clock expiry switches to Free and Standard while retaining preferred Pro theme');
 r=await http(id,'/rpc/list_my_clients','POST',{});check(r.ok&&r.data.length===4&&r.data.slice(0,3).every(c=>!c.access_locked)&&r.data[3].id===clients[3]&&r.data[3].access_locked&&r.data.every(c=>c.color_label===null)&&r.data[3].notes==='','Expiry fixes exact first three clients; fourth remains a visible lock with protected data redacted');
 const fav=await http(id,'/trainer_favorite_exercises?select=*'),color=await http(id,'/clients?select=color_label'),theme=await http(id,'/rpc/set_my_accent_theme','POST',{p_theme:'sand'});
 check(fav.ok&&fav.data.length===0&&color.status===403&&theme.status===403,'Free HTTP denies all Pro personalization: favorite reads, raw color and additional theme writes');
 const ended=await Promise.all([http(id,'/rpc/claim_trial_notice','POST',{}),http(id,'/rpc/claim_trial_notice','POST',{})]);check(ended.every(x=>x.ok)&&ended.filter(x=>x.data==='ended').length===1&&ended.filter(x=>x.data===null).length===1,'Concurrent sessions receive exactly one account-level Trial-ended notice');
 const first=sets.find(s=>s.workout_id===workouts[0]);r=await http(id,'/workout_exercise_sets?id=eq.'+first.id+'&select=id','PATCH',{weight:73},{Prefer:'return=representation'});check(r.ok&&r.data.length===1&&Number((await db.query('SELECT weight FROM public.workout_exercise_sets WHERE id=$1',[first.id])).rows[0].weight)===73,'Locked client permits only previously receipted workout save inside completion window');
 r=await http(id,'/workouts?id=eq.'+workouts[0]+'&select=id,status','PATCH',{status:'completed',completed_at:new Date().toISOString()},{Prefer:'return=representation'});check(r.ok&&r.data[0]?.status==='completed','Previously started workout completes through real RLS within its own grace window');
 const newLocked=await http(id,'/workouts?select=id','POST',{trainer_id:id,client_id:clients[3]});check(!newLocked.ok,'Grace receipt does not permit starting or creating another locked-client workout');
 await db.query("WITH n AS(SELECT clock_timestamp() t) UPDATE public.workout_start_receipts SET started_at=n.t-interval '5 hours',trial_ends_at=n.t-interval '4 hours',completion_deadline=n.t-interval '1 hour' FROM n WHERE trainer_id=$1 AND workout_id=$2",[id,workouts[1]]);
 const second=sets.find(s=>s.workout_id===workouts[1]);r=await http(id,'/workout_exercise_sets?id=eq.'+second.id+'&select=id','PATCH',{weight:999},{Prefer:'return=representation'});const actual=Number((await db.query('SELECT weight FROM public.workout_exercise_sets WHERE id=$1',[second.id])).rows[0].weight);check((!r.ok||r.data.length===0)&&actual!==999,'After three-hour deadline API cannot save; zero affected rows cannot masquerade as acknowledged data');
 assert((await http(id,'/rpc/archive_my_client','POST',{p_client_id:clients[2]})).ok);
 const race=await Promise.all([0,1].map(i=>http(id,'/clients?select=id','POST',{trainer_id:id,first_name:'Free slot race '+i})));check(race.filter(x=>x.ok).length===1,'Two simultaneous Free inserts cannot consume the same last available slot');
 r=await http(id,'/rpc/list_my_clients','POST',{});check(r.ok&&r.data.filter(c=>!c.access_locked).length===3&&r.data.find(c=>c.id===clients[3])?.access_locked,'Archiving and concurrent creation fill a vacancy without unlocking previously restricted fourth client');
 const foreign=await http(BETA,'/workouts?id=eq.'+workouts[1]+'&select=id');check(foreign.ok&&foreign.data.length===0,'Different authenticated trainer cannot read another trainer grace workout');
 const preserved=(await db.query('SELECT count(*)::int AS n FROM public.workout_exercise_sets s JOIN public.workout_exercises x ON x.id=s.workout_exercise_id WHERE x.workout_id=ANY($1::uuid[])',[workouts])).rows[0].n;
 assert.equal(preserved,4);assert.equal((await db.query('SELECT notes FROM public.clients WHERE id=$1',[clients[3]])).rows[0].notes,'Retained protected note');
 await db.query("UPDATE public.trainer_entitlements SET pro_source='manual',pro_valid_from=clock_timestamp() WHERE trainer_id=$1",[id]);
 const rights=await http(id,'/rpc/get_my_entitlement','POST',{}),roster=await http(id,'/rpc/list_my_clients','POST',{}),favorites=await http(id,'/trainer_favorite_exercises?select=*'),history=await http(id,'/workouts?id=eq.'+workouts[1]+'&select=id');
 check(rights.ok&&rights.data.plan==='pro'&&rights.data.effective_accent_theme==='olive'&&roster.data.every(c=>!c.access_locked)&&roster.data.find(c=>c.id===clients[3])?.color_label==='olive'&&favorites.data.length===1&&history.data.length===1,'Pro restoration returns theme, labels, favorites and restricted history without restoring deleted data or a backup');
 check((await http(id,'/workout_exercise_sets?id=eq.'+second.id+'&select=id','PATCH',{weight:74},{Prefer:'return=representation'})).data?.length===1,'Restored Pro safely continues the previously expired workout');
}
