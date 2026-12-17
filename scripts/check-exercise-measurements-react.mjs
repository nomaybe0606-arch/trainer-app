// Real editors, services, edit session and history; deterministic in-memory RPC adapter.
// SQL semantics/RLS are checked independently on loopback PostgreSQL.
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { JSDOM } from '../output/pro-trial-runtime/node_modules/jsdom/lib/api.js';
const out=resolve('output/exercise-measurements-20261119/react');mkdirSync(out,{recursive:true});
const dom=new JSDOM('<div id="root"></div>',{url:'https://coachflow.invalid',pretendToBeVisual:true});
for(const name of ['window','document','localStorage','sessionStorage','HTMLElement','Element','Node','HTMLInputElement','HTMLSelectElement','HTMLTextAreaElement','Event','KeyboardEvent'])globalThis[name]=dom.window[name];
Object.defineProperty(globalThis,'navigator',{value:dom.window.navigator,configurable:true});globalThis.getComputedStyle=window.getComputedStyle.bind(window);globalThis.IS_REACT_ACT_ENVIRONMENT=true;
window.matchMedia=()=>({matches:false,addEventListener(){},removeEventListener(){}});window.scrollTo=()=>{};
dom.window.HTMLElement.prototype.getBoundingClientRect=function(){return{top:100,bottom:128,left:30,right:180,width:150,height:this.getAttribute('role')==='menu'?90:28};};
const alerts=[];globalThis.alert=x=>alerts.push(x);
const copy=x=>structuredClone(x),calls=[],receipts=new Map(),db=new Map(),templates=[],templateRows=[];
const library={id:'library',name:'Жим лёжа',muscle_group:'Грудь',equipment:'Штанга',variation_type:'none',is_custom:false,trainer_id:null};
const plank={...library,id:'plank',name:'Планка на локтях',muscle_group:'Пресс',equipment:'Без оборудования'};
const client={id:'client',first_name:'Клиент',last_name:'Тест',access_locked:false};
let revision=0,lost=false,contract=44;
function exercise(id='exercise',weight=60){return{id,exercise_id:library.id,order_index:0,prescribed_sets:2,prescribed_reps:10,prescribed_rpe:null,rest_seconds:90,notes:'Keep note',group_slot_id:null,group_slot:null,continuation_index:0,round_offset:0,exercise:library,weight_unit:'kg',measurement_type:'reps',prescribed_weight:weight,prescribed_duration_seconds:null,workout_exercise_sets:[1,2].map(n=>({id:id+'-set-'+n,workout_exercise_id:id,set_number:n,weight,reps:10,duration_seconds:null,rpe:null,variation_value:null,completed:false}))};}
function workout(id,ex=exercise()){return{id,trainer_id:'fixture',client_id:client.id,name:'Workout '+id,status:'scheduled',template_id:null,scheduled_date:'2026-11-19',scheduled_time:null,completed_at:null,updated_at:'2026-11-19T10:00:00Z',edit_revision:'r'+(++revision),workout_exercises:[ex]};}
db.set('a',workout('a'));const historical=workout('history',exercise('old',45.359237));historical.status='completed';historical.completed_at='2026-11-18T10:00:00Z';historical.workout_exercises[0].weight_unit='lb';historical.workout_exercises[0].workout_exercise_sets.forEach(s=>s.completed=true);db.set('history',historical);
const sdk={
 from(table){let filters=[],inserted,range=null;
  const rows=()=>{let result=inserted??(table==='workouts'?[...db.values()]:table==='workout_templates'?templates:table==='workout_template_exercises'?templateRows:table==='exercise_library'?[library,plank]:[]);result=result.filter(row=>filters.every(fn=>fn(row)));return copy(range?result.slice(range[0],range[1]+1):result);};
  const query={select(){return query;},eq(k,v){filters.push(row=>k==='workout_exercises.exercise_id'?row.workout_exercises.some(x=>x.exercise_id===v):row[k]===v);return query;},neq(k,v){filters.push(row=>row[k]!==v);return query;},in(k,v){filters.push(row=>k==='workout_exercises.exercise_id'?row.workout_exercises.some(x=>v.includes(x.exercise_id)):v.includes(row[k]));return query;},order(){return query;},range(a,b){range=[a,b];return query;},limit(){return query;},is(k,v){filters.push(row=>row[k]==v);return query;},ilike(){return query;},or(){return query;},not(k,op,v){filters.push(row=>row[k]!==v);return query;},abortSignal(){return query;},
   insert(value){inserted=(Array.isArray(value)?value:[value]).map((row,i)=>({...copy(row),id:row.id??table+'-'+(templates.length+templateRows.length+i)}));(table==='workout_templates'?templates:templateRows).push(...inserted);return query;},
   async maybeSingle(){return{data:rows()[0]??null,error:null};},then(resolve){return Promise.resolve({data:rows(),error:null}).then(resolve);}};return query;
 },
 rpc(name,args={}){return{abortSignal:async()=>{
  if(name==='workout_repeat_contract')return{data:1,error:null};
  if(name==='workout_measurement_contract')return{data:contract,error:null};
  if(name==='begin_workouts')return{data:{server_now:new Date().toISOString(),completion_deadlines:{}},error:null};
  if(name==='get_workout_edit_snapshot')return{data:copy(db.get(args.p_workout_id)),error:null};
  assert.equal(name,'mutate_workout_atomic');calls.push(copy(args));
  const old=receipts.get(args.p_operation_id);if(old)return{data:{...copy(old),replayed:true,snapshot:copy(db.get(old.workout_id))},error:null};
  const p=args.p_payload;let w=db.get(args.p_workout_id),result={};
  if(w&&w.edit_revision!==args.p_expected_revision)return{error:{code:'PT409',message:'Changed on another device'},status:409};
  if(args.p_command==='plan'){
   if(!w){w=workout('new-'+db.size);w.workout_exercises=[];db.set(w.id,w);}
   w.name=p.name;w.scheduled_date=p.scheduled_date;
   w.workout_exercises=p.entries.map((entry,index)=>{const ex=exercise('plan-'+index,entry.weight);Object.assign(ex,{exercise_id:entry.exercise_id,exercise:entry.exercise_id===plank.id?plank:library,order_index:index,prescribed_sets:entry.sets,prescribed_reps:entry.reps,prescribed_weight:entry.weight,weight_unit:entry.weight_unit,measurement_type:entry.measurement_type,prescribed_duration_seconds:entry.duration_seconds});ex.workout_exercise_sets=Array.from({length:entry.sets},(_,i)=>({...ex.workout_exercise_sets[0],...entry.initial_sets?.[i],completed:false,id:ex.id+'-set-'+i,set_number:i+1,reps:entry.initial_sets?.[i]?.reps??entry.reps,weight:entry.initial_sets?.[i]?entry.initial_sets[i].weight:entry.weight,duration_seconds:entry.initial_sets?.[i]?entry.initial_sets[i].duration_seconds:entry.duration_seconds}));return ex;});
  }else if(args.p_command==='measurement'){
   const ex=w.workout_exercises.find(x=>x.id===p.exercise_id);if(ex.measurement_type!==p.measurement_type){ex.workout_exercise_sets.forEach(s=>{s.reps=0;s.duration_seconds=null;});ex.prescribed_reps=0;ex.prescribed_duration_seconds=null;}ex.weight_unit=p.weight_unit;ex.measurement_type=p.measurement_type;
  }else if(args.p_command==='patch_set'){
   const ex=w.workout_exercises.find(x=>x.id===p.exercise_id),set=ex.workout_exercise_sets.find(s=>s.id===p.set_id);set[p.field]=p.value;
  }else if(args.p_command==='patch_note'){w.workout_exercises.find(x=>x.id===p.exercise_id).notes=p.notes;
  }else if(args.p_command==='snapshot'){
   for(const ex of w.workout_exercises){ex.notes=p.notes.find(n=>n.id===ex.id).notes;for(const set of ex.workout_exercise_sets)Object.assign(set,p.sets.find(s=>s.id===set.id));}if(p.finish)w.status='completed';
  }else assert.fail('Unexpected mutation '+args.p_command);
  w.edit_revision='r'+(++revision);const receipt={workout_id:w.id,operation_id:args.p_operation_id,applied_revision:w.edit_revision,replayed:false,result,snapshot:copy(w)};receipts.set(args.p_operation_id,copy(receipt));
  if(lost&&args.p_command==='measurement'){lost=false;throw Error('Injected response loss after commit');}
  return{data:receipt,error:null};
 }};}
};
globalThis.__measurementFixture={sdk,client,library:[library,plank]};
const mocks={
 supabase:"const f=globalThis.__measurementFixture;export const supabase=f.sdk;export const getTrainerId=()=> 'fixture';export const ensureTrainerProfile=async()=>{};export const captureTrainerIdentity=()=>({trainerId:'fixture',generation:1});export const isTrainerIdentityCurrent=()=>true;",
 hooks:"const f=globalThis.__measurementFixture;export const useClient=()=>({client:f.client});export const useClients=()=>({clients:[f.client]});export const useExercises=()=>({exercises:f.library,hiddenExercises:[],loading:false,reload(){},showExercise(){}});export const useFavoriteExercises=()=>({favoriteIds:new Set(),toggleFavorite:async()=>{}});export const useTemplates=()=>({templates:[],reload:async()=>{}});export const clientWorkoutsQueryKey=(...x)=>['workouts',...x];export const dashboardDayWorkoutsQueryKey=(...x)=>['day',...x];export const dashboardMonthWorkoutsQueryKey=(...x)=>['month',...x];export const scheduleSlotsQueryKey=(...x)=>['slots',...x];",
 preferencesContext:"export const usePreferences=()=>({theme:'light',language:'ru'});",
 useAndroidBack:'export const useAndroidBack=()=>{};',nativeRuntime:'export const getNativeRuntime=()=>null;',diagnostics:'export const recordSafeError=()=>{};',entitlementAccess:'export const loadEntitlement=async()=>null;',
};
const bundle=await build({stdin:{contents:"export {default as Active} from './src/components/ProgressionView';export {default as Builder} from './src/components/WorkoutBuilder';export * from './src/lib/templateService';export {saveWorkoutPlan} from './src/lib/workoutService';export {copiedWorkoutExercisePlan} from './src/lib/workoutCopy';export {WorkoutEditSession} from './src/lib/workoutEditSession';export * from './src/lib/previousWorkoutCopy';export {QueryClient,QueryClientProvider} from '@tanstack/react-query';",resolveDir:process.cwd()},bundle:true,write:false,format:'esm',platform:'node',mainFields:['module','main'],jsx:'automatic',plugins:[{name:'fixture',setup(b){b.onResolve({filter:/^react-dom$/},()=>({path:pathToFileURL(resolve('output/pro-trial-runtime/node_modules/react-dom/index.js')).href,external:true}));b.onResolve({filter:/^react(?:\/jsx-runtime)?$/},a=>({path:pathToFileURL(resolve('output/pro-trial-runtime/node_modules/react',a.path==='react'?'index.js':'jsx-runtime.js')).href,external:true}));b.onResolve({filter:/\/(supabase|hooks|preferencesContext|useAndroidBack|nativeRuntime|diagnostics|entitlementAccess)$/},a=>({path:a.path.split('/').at(-1),namespace:'fixture'}));b.onLoad({filter:/.*/,namespace:'fixture'},a=>({contents:mocks[a.path]}));}}]});
writeFileSync(resolve(out,'editors.mjs'),bundle.outputFiles[0].text);const m=await import(pathToFileURL(resolve(out,'editors.mjs')));
const React=(await import('../output/pro-trial-runtime/node_modules/react/index.js')).default,{act}=React;
const{createRoot}=await import('../output/pro-trial-runtime/node_modules/react-dom/client.js');const{Simulate}=await import('../output/pro-trial-runtime/node_modules/react-dom/test-utils.js');
const cache=new m.QueryClient({defaultOptions:{queries:{retry:false},mutations:{retry:false}}}),root=createRoot(document.getElementById('root'));
const checks=[],routes=[];let draft,renderKey=0;
const check=(v,label)=>{assert(v,label);checks.push(label);};const settle=()=>act(async()=>{await new Promise(r=>setTimeout(r,70));});
const render=async(builder=false,initialDraft)=>{await act(async()=>root.render(React.createElement(m.QueryClientProvider,{client:cache},React.createElement('div',{className:'cf-app'},React.createElement(builder?m.Builder:m.Active,{key:++renderKey,workoutId:builder?undefined:'a',clientId:'client',initialDraft,onDraftChange:d=>{draft=d;},onNavigate:(s,d)=>routes.push({s,d})})))));await settle();await settle();};
const button=text=>[...document.querySelectorAll('button')].find(b=>b.textContent.trim()===text);
const click=async b=>{assert(b,'Missing button; available: '+[...document.querySelectorAll('button')].map(x=>x.getAttribute('aria-label')??x.textContent.trim()).join(' | '));await act(async()=>b.click());await settle();await settle();};
const heading=kind=>document.querySelector('[data-measurement-heading="'+kind+'"]');
const choose=async(kind,text)=>{await click(heading(kind));assert(document.querySelector('[role=menu]')?.parentElement===document.body);await click(button(text));};
const input=(placeholder)=>document.querySelector('input[placeholder="'+placeholder+'"]');
const change=async(el,value)=>{assert(el);await act(async()=>{el.focus();Simulate.change(el,{target:{value}});});await settle();await settle();};
try{
 await render();await click([...document.querySelectorAll('button')].find(b=>b.textContent.startsWith('Жим лёжа')));
 check(document.querySelectorAll('[data-measurement-heading]').length===2&&heading('weight').textContent.includes('кг'),'Real running editor adds only the two column headings');
 check(document.body.textContent.includes('100 lb')&&!document.body.textContent.includes('132% от базы'),'Microhistory keeps original lb without comparison across different unit settings');
 await choose('weight','Фунты (lb)');
 check(db.get('a').workout_exercises[0].weight_unit==='lb'&&db.get('a').workout_exercises[0].workout_exercise_sets[0].weight===60&&input('Вес').value==='132.28','Unit change persists display preference without changing canonical kg');
 await change(input('Вес'),'100');
 check(db.get('a').workout_exercises[0].workout_exercise_sets[0].weight===45.359237,'Real UI emits canonical kg once through existing autosave');
 for(let i=0;i<6;i++)await choose('weight',i%2?'Фунты (lb)':'Килограммы (кг)');
 check(db.get('a').workout_exercises[0].workout_exercise_sets[0].weight===45.359237,'Repeated UI unit switches do not accumulate rounding errors');
 const beforeCancel=calls.length;
 await choose('second','Время (секунды)');check(!!button('Изменить')&&db.get('a').workout_exercises[0].measurement_type==='reps','Filled second values stay intact until confirmation');
 await click(button('Отмена'));check(calls.length===beforeCancel&&input('Повт').value==='10','Cancel preserves original mode and values without a write');
 await choose('second','Время (секунды)');await click(button('Изменить'));
 check(db.get('a').workout_exercises[0].measurement_type==='time'&&db.get('a').workout_exercises[0].workout_exercise_sets.every(s=>s.reps===0&&s.duration_seconds===null)&&db.get('a').workout_exercises[0].notes==='Keep note','Confirmed active switch atomically clears seconds/reps only and retains comment');
 check(!document.body.textContent.includes('% от базы'),'Time mode never compares its seconds to historical repetitions');
 await change(input('Сек'),'90');await change(input('Вес'),'');
 check(db.get('a').workout_exercises[0].workout_exercise_sets[0].duration_seconds===90&&db.get('a').workout_exercises[0].workout_exercise_sets[0].weight===null,'Timed autosave supports ninety seconds with genuinely absent weight');
 await choose('weight','Килограммы (кг)');lost=true;await choose('weight','Фунты (lb)');
 const original=calls.at(-1),commits=receipts.size;
 check(alerts.length&&Object.values(localStorage).some(x=>String(x).includes('"command":"measurement"')),'Lost response retains original metadata operation in durable recovery');
 await render();await click(button('Повторить сохранение'));await settle();
 check(receipts.size===commits&&calls.some((c,i)=>i<calls.length-1&&c.p_operation_id===original.p_operation_id)&&db.get('a').workout_exercises[0].weight_unit==='lb','Cold editor recovery confirms original nonce without converting or clearing twice');
 await click([...document.querySelectorAll('button')].find(b=>b.textContent.startsWith('Жим лёжа')));
 check(heading('weight').textContent.includes('lb')&&input('Сек').value==='90','Reopened active editor restores display unit and seconds');
 check(document.body.textContent.includes('100 lb'),'Recovery also retains correctly labelled microhistory');
 db.get('a').edit_revision='other-device';
 await choose('weight','Килограммы (кг)');
 check(db.get('a').workout_exercises[0].weight_unit==='lb'&&heading('weight').textContent.includes('lb')&&document.body.textContent.includes('Сохранённая тренировка отличается'),'Other-device revision conflict leaves local measurement and server data intact');
 const copySource=workout('copy-source',exercise('copy-old',45.359237));copySource.status='completed';copySource.workout_exercises[0].weight_unit='lb';copySource.workout_exercises[0].workout_exercise_sets[1].weight=54.4310844;copySource.workout_exercises[0].workout_exercise_sets.forEach(s=>s.completed=true);db.set(copySource.id,copySource);
 const previous=await m.loadPreviousWorkoutPlan(copySource.id),previousExercise=previous.exercises[0];
 const copyId=await m.saveWorkoutPlan({clientId:'client',name:'Copied fixture',scheduledDate:'2026-11-21',scheduledTime:null,editSession:new m.WorkoutEditSession('fixture',null),entries:[{exercise:library,...m.copiedWorkoutExercisePlan(previousExercise)}]});
 check(db.get(copyId).workout_exercises[0].weight_unit==='lb'&&db.get(copyId).workout_exercises[0].workout_exercise_sets.every((s,i)=>s.weight===previousExercise.performedSets[i].weight&&s.reps===previousExercise.performedSets[i].reps&&s.duration_seconds===null&&!s.completed),'Copy preserves individual targets and lb display with no completed flags');
 check(previousExercise.performedSets[0].weight===45.359237&&previousExercise.performedSets[1].weight===54.4310844,'Copy does not change canonical historical weights');
 for(const weightUnit of ['kg','lb'])for(const measurementType of ['reps','time']){
  const seed={...previousExercise,weightUnit,measurementType,durationSeconds:90};
  const plan=m.copiedWorkoutExercisePlan(seed,'structure');
  check(plan.weightUnit===weightUnit&&plan.measurementType===measurementType&&plan.sets===2&&plan.weight===null&&plan.reps===0&&plan.durationSeconds===null&&plan.rpe===null&&plan.initialSets.every(s=>s.weight===null&&s.reps===0&&s.duration_seconds===null),'Structure copy leaves empty targets while preserving '+weightUnit+'/'+measurementType);
 }
 const template=await m.createWorkoutTemplate('Timed fixture','trainer',[{exercise:library,sets:2,reps:0,rpe:null,rest:90,weight:45.359237,weightUnit:'lb',measurementType:'time',durationSeconds:60}]);
 check(template.ok&&templateRows[0].weight_unit==='lb'&&templateRows[0].target_weight===45.359237&&templateRows[0].target_duration_seconds===60,'Actual template service preserves canonical prescriptions and display units');
 contract=43;const beforeUnsupported=templateRows.length;
 await assert.rejects(m.createWorkoutTemplate('Unsupported fixture','trainer',[{exercise:library,sets:1,reps:0,rpe:null,rest:90,weightUnit:'lb',measurementType:'time',durationSeconds:30}]),error=>error.code==='CF_M44_REQUIRED');
 check(templateRows.length===beforeUnsupported,'M43-only backend cannot silently discard unit/time prescriptions');contract=44;
 const initial={selectedClientId:'client',workoutName:'Builder fixture',workoutDate:'2026-11-20',workoutTime:'',entries:[{tempId:'entry',exercise:library,sets:2,reps:10,rpe:null,rest:90,weight:60}],templateName:'',dirty:false,expanded:'entry'};
 await render(true,initial);await choose('weight','Фунты (lb)');
 check(draft.entries[0].weight===60&&draft.entries[0].weightUnit==='lb','Builder shares heading behavior and retains canonical weight in its draft');
 await choose('second','Время (секунды)');await click(button('Отмена'));check(draft.entries[0].reps===10,'Builder cancellation preserves repetitions');
 await choose('second','Время (секунды)');await click(button('Изменить'));check(draft.entries[0].measurementType==='time'&&draft.entries[0].reps===0&&draft.entries[0].measurementClearConfirmed,'Builder confirmation retains clear intent for later versioned plan save');
 const seconds=document.querySelector('input[aria-label="Время, сек"]');await change(seconds,'60');
 await render(true,copy(draft));check(document.querySelector('input[aria-label="Время, сек"]').value==='60'&&heading('weight').textContent.includes('lb'),'Restored builder draft preserves seconds and display unit');
 const saves=[...document.querySelectorAll('button')].filter(b=>b.textContent.trim()==='Сохранить');assert(saves.length,'Builder save button');await click(saves[0]);
 const created=[...db.values()].find(w=>w.name==='Builder fixture');
 check(created?.workout_exercises[0].weight_unit==='lb'&&created.workout_exercises[0].workout_exercise_sets.every(s=>s.weight===60&&s.duration_seconds===60&&s.reps===0),'Actual builder saves canonical values and time through the shared plan RPC');
 const emptyDraft=copy(initial);emptyDraft.entries[0].weight=null;emptyDraft.entries[0].reps=0;
 check(!draft.entries[0].measurementClearConfirmed&&!draft.entries[0].initialSets,'Acknowledged plan retires consumed clear/copy intent from the local draft');
 await render(true,emptyDraft);
 check(document.querySelector('input[aria-label="Вес (кг)"]').value===''&&document.querySelector('input[aria-label="Повторы"]').value==='','Unassigned builder numbers remain visibly empty instead of rendering a hidden zero');
 // Both entry points seed a new plan without execution flags.
 const emptyCopyDraft={...copy(initial),workoutName:'',entries:[],expanded:null};
 await render(true,emptyCopyDraft);
 await click(document.querySelector('button[aria-label="Повторить тренировку Workout copy-source"]'));
 check(draft.entries[0].weightUnit==='lb'&&draft.entries[0].sets===2&&draft.entries[0].reps===10&&draft.entries[0].weight===45.359237&&draft.entries[0].initialSets.map(s=>s.weight).join()==='45.359237,54.4310844','Real builder copies individual lb targets');
 const copiedDraft=copy(draft);await render(true,copiedDraft);
 check(draft.entries[0].initialSets.map(s=>s.weight).join()==='45.359237,54.4310844','Restoring copied draft retains independent targets');
 await click(button('Сохранить'));
 const savedBuilder=[...db.values()].filter(w=>w.id!=='copy-source'&&w.name==='Workout copy-source').at(-1);
 check(savedBuilder?.workout_exercises[0].workout_exercise_sets.every((s,i)=>s.weight===previousExercise.performedSets[i].weight&&s.reps===10&&!s.completed),'Real builder persists copied targets via actual plan service');
 const activeCopy=workout('a');activeCopy.workout_exercises=[];db.set('a',activeCopy);
 await act(async()=>root.render(null));cache.clear();localStorage.clear();sessionStorage.clear();
 await render();
 for(let i=0;i<20&&!document.querySelector('button[aria-label="Повторить тренировку Workout copy-source"]');i++)await settle();
 await click(document.querySelector('button[aria-label="Повторить тренировку Workout copy-source"]'));
 check(db.get('a').workout_exercises[0].weight_unit==='lb'&&db.get('a').workout_exercises[0].workout_exercise_sets.every((s,i)=>s.weight===previousExercise.performedSets[i].weight&&s.reps===10&&!s.completed),'Real empty active workout copies independent targets through actual service');
 await render();await click([...document.querySelectorAll('button')].find(b=>b.textContent.startsWith('Жим лёжа')));
 check(input('Вес').value==='100'&&heading('weight').textContent.includes('lb'),'Reopened copied workout retains first lb target');
 check(db.get('copy-source').workout_exercises[0].workout_exercise_sets.map(s=>s.weight).join()==='45.359237,54.4310844','Neither copy entry point modifies completed source workout');
 console.log('Measurement editors checks PASS:',checks.length);
}finally{writeFileSync(resolve(out,'results.json'),JSON.stringify({checks,calls:calls.map(c=>({command:c.p_command,operation:c.p_operation_id})),realEditorsAndServices:true,backend:'in-memory RPC adapter; SQL suite is separate',iphoneHardware:false},null,2));await act(async()=>root.unmount());cache.clear();dom.window.close();}
