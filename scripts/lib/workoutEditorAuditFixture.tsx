import { builderUxData } from './builderUxData';
// Test-only backend. No Supabase client, credentials, or external requests.
import React from 'react';
import { createRoot } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import ProgressionView from '../../src/components/ProgressionView';
import WorkoutBuilder from '../../src/components/WorkoutBuilder';
import ExerciseVariationPicker from '../../src/components/ExerciseVariationPicker';
import { pwaSaveSafety } from '../../src/lib/pwaSaveSafety';
import { installMobileBehavior } from '../../src/lib/mobileBehavior';
const clone = x => structuredClone(x);
const backend=async(path,body)=>{if(!window.auditPgUrl)return;const r=await fetch(window.auditPgUrl+path,body===undefined?{}:{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});if(!r.ok)throw Error('Isolated database adapter failed: '+await r.text());return r.json();};
const library = ['A', 'B', 'C'].map((id, i) => ({id, name: `Exercise ${id}`, muscle_group: i === 1 ? 'Ноги' : 'Грудь', equipment: 'Штанга', variation_type: i === 1 ? 'stance_width' : 'grip_width', is_custom: false}));
const clients = ['a', 'b'].map(id => ({id: `client-${id}`, first_name: 'Client', last_name: id, access_locked: false}));
const empty = [], db = new Map(), gates = new Map(), calls = [];
const historyItem = (client, exercise) => audit.ux ? audit.ux.history(exercise)[0] : exercise === 'C' ? undefined : ({workoutId: `previous-${client}-${exercise}`, workoutName: `Previous ${client} ${exercise}`, date: '2026-10-20', setCount: 2, avgWeight: 80, repsRange: '8-12', lastWeight: client === 'client-b' ? 222 : exercise === 'A' ? 111 : 77, lastReps: 8, notes: null, performedSets:[{setNumber:1,weight:client === 'client-b'?222:exercise === 'A'?111:77,reps:8,durationSeconds:null,variation:client === 'client-b'?'medium':exercise === 'A'?'wide':'medium'}], variations: client === 'client-b' ? ['medium'] : exercise === 'A' ? ['narrow', 'wide'] : ['medium']});
const waitGate = async key => {const gate = gates.get(key); if(gate){gates.delete(key);await gate.promise;}};
const locate = id => [...db.values()].flatMap(w=>w.workout_exercises).flatMap(e=>e.workout_exercise_sets).find(s=>s.id===id);
const fetchWorkout = async id => {if(audit.rejectRead){audit.rejectRead=false;throw Error('Injected read failure');}const snapshot=window.auditPgUrl?await backend("/workout?id="+id):clone(db.get(id));calls.push({read:id});await waitGate('read');return snapshot;};
// Historical UI fixture: nominal receipt shape only. 11B atomicity, nonce replay and database semantics are tested in the dedicated save-integrity suites.
const acknowledge=(workout,session)=>{workout.edit_revision=String(Number(workout.edit_revision)+1);const snapshot=clone(workout);session?.acceptServer(snapshot);return {snapshot};};
const service = {
 beginWorkouts: async()=>{calls.push({begin:true});return {server_now:new Date().toISOString(),completion_deadlines:{}};},
 updateWorkoutSetValue:async(id,field,value)=>{calls.push({write:id,field,value});await waitGate('write');if(audit.rejectWrite){audit.rejectWrite=false;throw Error('Injected write failure');}await backend('/write',{id,field,value});Object.assign(locate(id),{[field]:value});},
 replaceWorkoutExercise:async(id,exerciseId,snapshot,session)=>{const workout=[...db.values()].find(w=>w.workout_exercises.some(e=>e.id===id));const ex=workout.workout_exercises.find(e=>e.id===id);if(snapshot.exerciseId!==ex.exercise_id)throw Error('Changed identity');const exercise=library.find(e=>e.id===exerciseId),clear=exercise.variation_type!==ex.exercise.variation_type;if(clear&&audit.rejectWrite){audit.rejectWrite=false;throw Object.assign(Error('Injected atomic reset failure'),{code:'PT409',status:409});}await backend('/replace',{id,exercise,clear});ex.exercise_id=exerciseId;ex.exercise=exercise;if(clear)ex.workout_exercise_sets.forEach(s=>{s.variation_value=null;});for(const set of ex.workout_exercise_sets){const value=snapshot.replacementValues?.find(v=>v.id===set.id);if(value)Object.assign(set,value);}if(audit.commitThenReject){audit.commitThenReject=false;if(audit.rejectReadAfterCommit){audit.rejectReadAfterCommit=false;audit.rejectRead=true;}throw Error('Injected response lost after commit');}acknowledge(workout,session);return id;},
 addWorkoutSet:async(id,n)=>{
   const ex=db.get('a').workout_exercises.find(e=>e.id===id);
   const set={id:crypto.randomUUID(),workout_exercise_id:id,set_number:n,reps:0,weight:0,completed:false,variation_value:null,rpe:null};
   ex.workout_exercise_sets.push(set);return set;
 },
 deleteWorkoutSet:async(id,exId,_remaining,session)=>{
   const ex=db.get('a').workout_exercises.find(e=>e.id===exId);
   ex.workout_exercise_sets=ex.workout_exercise_sets.filter(s=>s.id!==id).map((s,i)=>({...s,set_number:i+1}));return acknowledge(db.get('a'),session);
 },
 deleteWorkoutExercise:async(id,ids,session)=>{const w=db.get('a');w.workout_exercises=w.workout_exercises.filter(e=>!(ids??[id]).includes(e.id));w.workout_exercises.forEach((e,i)=>e.order_index=i);return acknowledge(w,session);},
 replaceRemainingWorkoutExerciseSets:async(id,exerciseId,order,expected,session)=>{
   const workout=db.get('a'),index=order.indexOf(id),ex=workout.workout_exercises[index];
   if(window.auditPgUrl||ex.exercise_id!==expected.exerciseId)throw Error('Invalid split fixture');
   const next={...ex,id:crypto.randomUUID(),exercise_id:exerciseId,exercise:library.find(row=>row.id===exerciseId),notes:''};
   next.workout_exercise_sets=ex.workout_exercise_sets.filter(row=>!row.completed).map((row,i)=>({...row,set_number:i+1,workout_exercise_id:next.id}));
   ex.workout_exercise_sets=ex.workout_exercise_sets.filter(row=>row.completed);
   workout.workout_exercises.splice(index+1,0,next);
   workout.workout_exercises.forEach((row,i)=>row.order_index=i);
   for(const set of next.workout_exercise_sets){const value=expected.replacementValues?.find(v=>v.id===set.id);if(value)Object.assign(set,value);}acknowledge(workout,session);return next.id;
 },
 saveWorkoutSets:async sets=>{for(const set of sets){for(const field of ['weight','reps','rpe','variation_value','completed'])await backend('/write',{id:set.id,field,value:set[field]});Object.assign(locate(set.id),set);}},
 finishWorkout:async id=>{db.get(id).status='completed';await backend('/finish',{id});},
};
// Current editor persistence boundary. Snapshot writes acknowledge the graph,
// including revision, just as the real service does through its guarded RPC.
service.readWorkoutEditSnapshot=fetchWorkout;
service.requireMeasurementContract=async()=>{};
service.saveWorkoutSnapshot=async(sets,notes,finish,session)=>session.execute('snapshot',{sets,notes,finish},async operation=>{
 await service.saveWorkoutSets(sets);
 const workout=db.get(session.workoutId);
 for(const note of notes){const ex=workout.workout_exercises.find(e=>e.id===note.id);ex.notes=note.notes;await backend('/note',note);}
 if(finish){calls.push({finish:workout.id});await waitGate('finish');if(audit.rejectFinish){audit.rejectFinish=false;throw Error('Synthetic completion error');}await service.finishWorkout(workout.id);}
 workout.edit_revision=String(Number(workout.edit_revision)+1);
 await backend('/revision',{id:workout.id,revision:workout.edit_revision});
 if(finish && audit.failConfirmation){audit.failConfirmation=false;await waitGate('confirmation');}
 const snapshot=await fetchWorkout(workout.id);
 snapshot.edit_revision=workout.edit_revision;
 return {workout_id:workout.id,operation_id:operation.operationId,applied_revision:snapshot.edit_revision,replayed:false,result:{},snapshot};
});
const supabase={from:(table)=>{let id,patch,selection;const q={abortSignal:()=>q,select:value=>{selection=value;return q},neq:()=>q,range:()=>q,eq:(k,v)=>{if(k==='id')id=v;return q;},update:v=>{patch=v;return q;},in:()=>q,not:()=>q,order:()=>q,limit:()=>q,maybeSingle:async()=>{if(table==='workouts'&&selection==='status')return {data:{status:db.get(id)?.status},error:null};if(patch?.notes!==undefined){const ex=[...db.values()].flatMap(w=>w.workout_exercises).find(e=>e.id===id);ex.notes=patch.notes;await backend('/note',{id,notes:patch.notes});}return {data:audit.copySources?.find(w=>w.id===id)??{id},error:null};},then:r=>Promise.resolve({data:table==='workouts'&&selection?.includes('client:clients')?[...db.values()]:table==='workouts'?audit.copySources??[]:(audit.copySources??[]).flatMap(w=>w.workout_exercises),error:null}).then(r)};return q;}};
let root=createRoot(document.getElementById('root')),cache,generation=0;
const audit={
 ux:null,copySources:[],library,clients,empty,service,supabase,fetchWorkout,calls,rejectWrite:false,rejectRead:false,rejectReadAfterCommit:false,commitThenReject:false,lastDraft:null,
 latest:async args=>{const item=clone(historyItem(args.clientId,args.exerciseId));calls.push({latest:args});await waitGate('latest');return item;},
 batch:async args=>{if(args.completedReview && audit.historyFailure)throw Error('Synthetic history error');const items=Object.fromEntries(args.targets.map(t=>[t.id,historyItem(args.clientId,t.id)]));calls.push({batch:args});await waitGate('batch');return clone(items);},
 history:async args=>{if(audit.ux)return {items:audit.ux.history(args.exerciseId),nextPage:null};const item=clone(historyItem(args.clientId,args.exerciseId));calls.push({history:args});await waitGate('history');return {items:item?[item]:[],nextPage:null};},
 hold:key=>{let release;const promise=new Promise(r=>{release=r;});gates.set(key,{promise,release});audit.releases[key]=release;},
 releases:{},release:key=>audit.releases[key]?.(),
 refetch:()=>{void cache.refetchQueries({queryKey:['workouts','fixture','detail','a'],exact:true});},
 retry:()=>pwaSaveSafety.retryUnsaved(),
 persisted:()=>clone(db.get('a')),
 reopen:()=>{generation++;root.unmount();cache.clear();root=createRoot(document.getElementById('root'));cache=new QueryClient({defaultOptions:{queries:{retry:false,gcTime:0}}});root.render(<QueryClientProvider client={cache}><div className="cf-app"><ProgressionView key={generation} workoutId="a" clientId="client-a" onNavigate={(screen,args)=>calls.push({navigate:screen,args})}/></div></QueryClientProvider>);},
 reset:async(mode,options={})=>{
  generation++;gates.forEach(g=>g.release());gates.clear();root.unmount();cache?.clear();root=createRoot(document.getElementById('root'));
  if(!options.reload){localStorage.clear();sessionStorage.clear();}calls.length=0;audit.lastDraft=null;audit.rejectWrite=false;audit.rejectRead=false;audit.rejectReadAfterCommit=false;audit.commitThenReject=false;
  for(const id of ['a','b'])db.set(id,{id,client_id:`client-${id}`,trainer_id:'fixture',name:`Workout ${id}`,status:'planned',edit_revision:'1',template_id:null,scheduled_date:'2026-10-25',scheduled_time:null,updated_at:'2026-10-25T10:00:00Z',workout_exercises:[{id:`ex-${id}`,exercise_id:'A',order_index:0,notes:'',rest_seconds:90,group_slot_id:null,group_slot:null,continuation_index:0,round_offset:0,exercise:library[0],prescribed_sets:1,prescribed_reps:10,prescribed_rpe:null,workout_exercise_sets:[{id:`set-${id}`,workout_exercise_id:`ex-${id}`,set_number:1,weight:0,reps:10,rpe:null,variation_value:null,completed:false}]}]});
  if(options.historySets)for(const w of db.values())w.workout_exercises[0].workout_exercise_sets=options.historySets.map((set,i)=>({id:'set-'+w.id+'-'+i,workout_exercise_id:'ex-'+w.id,set_number:i+1,weight:40,reps:15,rpe:null,variation_value:null,completed:false,...set}));
  audit.copySources=options.repeat?[{id:'repeat-source',client_id:'client-a',name:'Нагрузки по подходам',notes:'Old workout comment',status:'completed',scheduled_date:'2026-12-10',workout_exercises:[{id:'source-ex',workout_id:'repeat-source',order_index:0,exercise_id:'A',notes:'Old exercise comment',rest_seconds:90,prescribed_sets:4,prescribed_reps:15,prescribed_weight:40,prescribed_rpe:7,exercise:library[0],workout_exercise_sets:[40,60,80,80].map((weight,i)=>({set_number:i+1,weight,reps:[15,12,8,7][i],rpe:9,variation_value:i<2?'narrow':'wide',completed:true}))}]}]:[];
  if(options.ux){audit.ux=builderUxData();library.splice(0,library.length,...audit.ux.library);clients[0].first_name='София';clients[0].last_name='Смирнова';clients[1].first_name='Никита';clients[1].last_name='Орлов';audit.copySources=options.noHistory?[]:audit.ux.sources;}else audit.ux=null;
  if(options.repeat){const extra=clone(audit.copySources[0].workout_exercises[0]);extra.id='source-second';extra.exercise_id='B';extra.exercise=library[1];audit.copySources[0].workout_exercises.push(extra);}
  if(options.reload)db.set('a',options.reload);
  if(options.parallel)sessionStorage.setItem('coachflowParallelWorkoutGroups:fixture',JSON.stringify([{
    id:'parallel',participants:['a','b'].map(id=>({workoutId:id,clientId:'client-'+id,clientName:id==='a'?'Алина Крылова':'Михаил Белов',workoutName:'Силовая',scheduledDate:'2026-10-25',scheduledTime:null})),
  }]));
  await backend('/reset',[...db.values()]);
  cache=new QueryClient({defaultOptions:{queries:{retry:false,gcTime:0}}});
  const draft={selectedClientId:'client-a',workoutName:'Unsaved workout',workoutDate:'',workoutTime:'',entries:options.repeat?[]:[{tempId:'entry',exercise:library[0],sets:3,reps:10,rpe:null,rest:90,weight:0}],templateName:'',dirty:false,expanded:options.collapsed?null:'entry'};
  if(options.ux){draft.workoutName='План на следующую тренировку';draft.entries=options.empty?[]:audit.ux.entries;draft.expanded=null;}
  if(options.manySets){draft.entries[1].sets=options.manySets;draft.entries[1].initialSets=Array.from({length:options.manySets},(_,i)=>({...draft.entries[1].initialSets[i%3]}));}
  if(options.restore)Object.assign(draft,options.restore);
  root.render(<QueryClientProvider client={cache}><div className="cf-app">{mode==='builder'?<WorkoutBuilder key={generation} initialDraft={draft} onDraftChange={d=>{audit.lastDraft=clone(d);}} onNavigate={()=>{}}/>:<ProgressionView key={generation} workoutId="a" clientId="client-a" onNavigate={(screen,args)=>calls.push({navigate:screen,args})}/>}</div></QueryClientProvider>);
 },
 picker:(type,bottom=false)=>{root.unmount();cache?.clear();root=createRoot(document.getElementById('root'));function Case(){const [value,setValue]=React.useState('wide');return <div className="cf-app" style={{paddingTop:bottom?innerHeight-64:100,paddingLeft:24}}><ExerciseVariationPicker type={type} value={value} onChange={setValue}/><button id="outside">Outside</button></div>;}root.render(<Case/>);},
};
window.audit=audit;window.alert=message=>calls.push({alert:message});installMobileBehavior();audit.ready=audit.reset('progression',{reload:JSON.parse(sessionStorage.getItem('fixtureReload')??'null')});
