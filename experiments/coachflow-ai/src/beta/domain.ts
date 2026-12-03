import type {SupabaseClient} from '@supabase/supabase-js';
import {createHash} from 'node:crypto';
import {LocalMvpStore} from '../mvp/store.ts';
import type {SavedClient,SavedWorkout} from '../mvp/store.ts';
import {SyntheticTrainingRepository,AccessDenied} from '../server/ports.ts';
import type {Principal} from '../server/ports.ts';
import type {FixtureData,DemoClient} from '../contracts.ts';
import type {ExplainedDraft} from '../server/programV3.ts';
import {createClientWithTransport} from '../../../../src/lib/clientCreation.ts';
import {workoutPlanPayload} from '../../../../src/lib/workoutPlanPayload.ts';
import type {WorkoutDetail} from '../../../../src/lib/workoutDetail.ts';
import {toCoachFlowPreview,toCoachFlowReviewedPreview} from '../coachflowBridge.ts';
import {toLocalDateValue} from '../../../../src/lib/localCalendarDate.ts';
import type {Client} from '../../../../src/lib/types.ts';
import {recommendedMeasurement} from '../../../../src/lib/exerciseMeasurements.ts';

/** Stable domain operation IDs survive HTTP retries/cold starts; never derived by the model. */
export function domainId(owner:string,key:string){const s=createHash('sha256').update(owner+'\0'+key).digest('hex');return `${s.slice(0,8)}-${s.slice(8,12)}-4${s.slice(13,16)}-a${s.slice(17,20)}-${s.slice(20,32)}`;}
export interface DomainOperation {signature:string;status:'pending'|'completed'|'uncertain'|'rejected';resource?:{kind:'client'|'workout';command?:string;clientId?:string;workoutId?:string};rejectedAttempts?:Array<{signature:string;error?:{name:string;message:string;cause?:unknown}}>;result?:unknown;error?:{name:string;message:string;cause?:unknown}}
export interface DomainState {clientAliases?:import('./clientNames.ts').ConfirmedClientAlias[];operations:Record<string,DomainOperation>;rules:Array<{id:string;clientId:string|null;text:string;quote:string;at:string}>;syntheticClientIds:string[];reviews?:Record<string,{revision:number;remainingOnly:boolean;time?:string|null;scheduledWorkoutId?:string;scheduledRevision?:string}>}
export const initialDomainState=():DomainState=>({operations:{},rules:[],syntheticClientIds:[]});
/** Unrelated free notes are not copied wholesale into external model context. */
export const trainingNotes=(value:string)=>value.split(/\r?\n/).filter(line=>/возраст|рост|опыт|предпочт|тренир|огранич|цел[ьи]|самочувств|сон|восстанов/iu.test(line)).join('\n').slice(0,4000);
const emptyExplanation=()=>({summary:'Действующая программа CoachMode. Обоснование модели отсутствует.',decisions:[],evidenceIds:[],assumptions:[],hypotheses:[],trainerPreferenceIds:[]});
/** A factual snapshot for revision, never presented as a previous model recommendation. */
export function snapshotDraft(w:WorkoutDetail):ExplainedDraft{return{schemaVersion:'coachflow.ai/v3',id:'stored-'+w.id+'-'+(w.edit_revision??'initial'),clientId:w.client_id,date:w.scheduled_date??toLocalDateValue(new Date()),title:w.name,revision:0,status:'unreviewed',persisted:false,warnings:[],modelExplanation:emptyExplanation(),explanationOrigin:'stored',exercises:w.workout_exercises.map(e=>({exerciseId:e.exercise_id,measurement:e.measurement_type??'reps',weightUnit:e.weight_unit??'kg',sets:e.workout_exercise_sets.map(s=>({weightKg:s.weight==null?null:Number(s.weight)*(e.weight_unit==='lb'?0.45359237:1),reps:e.measurement_type==='time'?null:s.reps,seconds:e.measurement_type==='time'?s.duration_seconds??null:null})),restSeconds:e.rest_seconds,reasonCode:'first_exposure',evidenceIds:[],explanation:'Существующее назначение; не является фактически выполненным результатом.',historyEvidence:[],warnings:[],variationValue:e.workout_exercise_sets[0]?.variation_value as 'narrow'|'medium'|'wide'|null??null,targetRir:e.prescribed_rpe==null?null:10-e.prescribed_rpe,recommendationReasons:[],recommendationExplanation:'Объяснение AI отсутствует.',historicalExplanation:'Фактические результаты хранятся отдельно.',professionalSources:[],methodologySources:[],expertExampleSources:[],missingData:[],sourceIds:[],modelExplanation:emptyExplanation(),explanationOrigin:'stored',loadMode:'unknown',trainingFormat:{kind:e.group_slot?.group_id?'circuit':'straight',groupId:e.group_slot?.group_id??null}}))};}

class DefiniteDomainRejection extends Error {override name='DefiniteDomainRejection';}
/** Uses the caller's bearer client (RLS + existing entitlement triggers/RPC), never service_role. */
export class HostedDomain extends LocalMvpStore {
 includeHistory=true;includeTemplates=true;historyClientIds?:string[];workoutIds?:string[];deferCompleted=false;skipCatalog=false;reuseRequestReads=false;private loaded=false;
 lockEntities?:(keys:string[])=>Promise<void>;
 expectedDraftLinks?:Array<{draftId:string;workoutId:string;revision:string|null|undefined}>;
 localDay=toLocalDateValue(new Date());
 readonly owner:string;readonly db:SupabaseClient;readonly journal:DomainState;readonly durable:()=>Promise<void>;

 metric?: (stage:string,ms:number)=>void;private catalogRows:any[]=[];private templateRows:any[]=[];
 repository!:SyntheticTrainingRepository;clients:Client[]=[];snapshots:WorkoutDetail[]=[];fixture!:FixtureData;
 constructor(db:SupabaseClient,owner:string,journal:DomainState,durable:()=>Promise<void>){super(null);this.db=db;this.owner=owner;this.journal=journal;this.durable=durable;}
 private check(p:Principal){if(p.trainerId!==this.owner)throw new AccessDenied();}
 async once<T>(key:string,input:unknown,run:(id:string)=>Promise<T>,resource?:DomainOperation['resource']):Promise<T>{
  const signature=createHash('sha256').update(JSON.stringify(input)).digest('hex'),prior=this.journal.operations[key];
  if(prior&&prior.status!=='rejected'){if(prior.signature!==signature)throw new AccessDenied();if(prior.status==='completed')return structuredClone(prior.result) as T;throw Error('Требуется проверка результата предыдущей операции. Повторная запись остановлена.');}
  if(!resource&&input&&typeof input==='object'&&typeof (input as any).clientId==='string')resource={kind:'client',command:'record',clientId:(input as any).clientId};
  if(resource?.kind==='client'&&!resource.clientId)resource={...resource,clientId:domainId(this.owner,key)};
  this.journal.operations[key]={signature,status:'pending',...(resource?{resource}:{}),...(prior?.status==='rejected'?{rejectedAttempts:[...(prior.rejectedAttempts??[]),{signature:prior.signature,error:prior.error}]}:{})};await this.durable();
  try{const started=performance.now(),result=await run(domainId(this.owner,key));this.metric?.('supabase_mutation',performance.now()-started);this.journal.operations[key]={...this.journal.operations[key],signature,status:'completed',result:structuredClone(result)};if(!this.deferCompleted)await this.durable();return result;}
  catch(e){this.journal.operations[key].status=e instanceof DefiniteDomainRejection?'rejected':'uncertain';this.journal.operations[key].error={name:e instanceof Error?e.name:'Error',message:e instanceof Error?e.message:'Unknown domain error',...(e instanceof Error&&e.cause?{cause:e.cause}:{})};await this.durable();throw e;}
 }
 async refresh(date=this.localDay){
  const started=performance.now();
  const scoped=this.historyClientIds!==undefined,full=this.includeHistory&&!scoped,reuse=this.reuseRequestReads&&this.loaded;
  const timed=async<T>(label:string,query:T)=>{const t=performance.now();try{return await query;}finally{this.metric?.(label,performance.now()-t);}};
  const [clients,catalog,workouts,templates,history]=await Promise.all([
   reuse?Promise.resolve({data:this.clients,error:null,count:this.clients.length}):timed('domain_clients_query',this.db.rpc('list_my_clients',{}, {count:'exact'})),
   this.skipCatalog?Promise.resolve({data:[],error:null,count:0}):reuse?Promise.resolve({data:this.catalogRows,error:null,count:this.catalogRows.length}):timed('domain_catalog_query',this.db.from('exercise_library').select('*',{count:'exact'}).eq('is_archived',false).order('id').limit(1000)),
   this.workoutIds?.length===0?Promise.resolve({data:[],error:null,count:0}):reuse&&!full?Promise.resolve({data:this.snapshots,error:null,count:this.snapshots.length}):timed('domain_workouts_query',(()=>{let q=this.db.from('workouts').select(full?'*,workout_exercises(*,group_slot:workout_exercise_group_slots!workout_exercises_group_slot_fk(id,group_id,position),workout_exercise_sets(*))':'id,trainer_id,client_id,name,status,scheduled_date,scheduled_time,edit_revision',{count:'exact'}).eq('trainer_id',this.owner);if(this.workoutIds)q=q.in('id',this.workoutIds);return q.order('scheduled_date',{ascending:false}).limit(1000);})()),
   this.includeHistory&&this.includeTemplates?timed('domain_templates_query',this.db.from('workout_templates').select('id,name,workout_template_exercises(*),workout_template_exercise_groups(*)').or(`trainer_id.eq.${this.owner},is_global.eq.true`).limit(501)):Promise.resolve({data:[],error:null}),
   this.includeHistory&&scoped&&this.historyClientIds!.length?timed('domain_history_query',this.db.from('workouts').select('*,workout_exercises(*,group_slot:workout_exercise_group_slots!workout_exercises_group_slot_fk(id,group_id,position),workout_exercise_sets(*))',{count:'exact'}).eq('trainer_id',this.owner).in('client_id',this.historyClientIds!).order('scheduled_date',{ascending:false}).limit(1000)):Promise.resolve({data:[],error:null,count:0}),
  ]);
  if(clients.error||!clients.data||clients.data.length>1000||(clients.count??0)>1000||clients.data.some((c:Client)=>c.trainer_id!==this.owner))throw Error('Клиент недоступен или превышен размер контекста.');
  if(history.error||(history.count??0)>1000||catalog.error||workouts.error||templates.error||catalog.data!.length>1000||(catalog.count??0)>1000||(workouts.count??0)>1000||workouts.data!.length>1000||templates.data!.length>500)throw Error('Не удалось получить полный доступный контекст. Ничего не отправлено.');
  this.clients=(clients.data as Client[]).filter(c=>!c.access_locked);this.catalogRows=catalog.data!;this.templateRows=templates.data!;const detailed=new Map((history.data as unknown as WorkoutDetail[]).map(w=>[w.id,w]));this.snapshots=(workouts.data as unknown as WorkoutDetail[]).map(w=>detailed.get(w.id)??({...w,workout_exercises:full||reuse?w.workout_exercises??[]:[]}));this.rebuild(date);this.loaded=true;this.metric?.('domain_initial_read',performance.now()-started);
 }
 async refreshClients(){const started=performance.now(),r=await this.db.rpc('list_my_clients',{}, {count:'exact'});if(r.error||!r.data||r.data.length>1000||(r.count??0)>1000||r.data.some((c:Client)=>c.trainer_id!==this.owner))throw new AccessDenied();this.clients=(r.data as Client[]).filter(c=>!c.access_locked);this.rebuild();this.metric?.('domain_clients_read',performance.now()-started);}
 private rebuild(date=this.localDay){const catalog={data:this.catalogRows},templates={data:this.templateRows},workouts={data:this.snapshots};
  const allowed=new Set(this.clients.map(c=>c.id));this.snapshots=(workouts.data as unknown as WorkoutDetail[]).filter(w=>allowed.has(w.client_id)).map(w=>({...w,workout_exercises:w.workout_exercises.sort((a,b)=>a.order_index-b.order_index).map(e=>({...e,workout_exercise_sets:e.workout_exercise_sets.sort((a,b)=>a.set_number-b.set_number)}))}));
  const data:FixtureData={source:'authorized',asOf:date,trainerId:this.owner,catalogSource:{file:'public.exercise_library',sha256:createHash('sha256').update(JSON.stringify(catalog.data)).digest('hex'),identity:'authenticated-database'},
   catalog:catalog.data!.map(e=>({id:e.id,name:e.name,muscleGroup:e.muscle_group??'',equipment:e.equipment??'',pattern:e.pattern??'',goal:e.goal??'',safetyTags:[],variationType:e.variation_type??'none',measurement:recommendedMeasurement(e.name),seedNumber:0,loadProfile:{kind:e.equipment==='Гравитрон'?'assisted' as const:e.equipment==='Без оборудования'?'bodyweight' as const:'unknown' as const,source:'explicit-catalog-equipment',version:'v1'}})),
   clients:this.clients.map(c=>this.clientContext(c)),history:[],templates:templates.data!.map(t=>({id:t.id,name:t.name,exerciseIds:t.workout_template_exercises.map((e:{exercise_id:string})=>e.exercise_id),entries:t.workout_template_exercises,groups:t.workout_template_exercise_groups??[]}))};
  // Only actual completed observations, never a prescribed field or an unchecked set.
  for(const w of this.snapshots.filter(w=>w.scheduled_date&&w.scheduled_date<=date)){
   const sets=w.workout_exercises.flatMap(e=>e.workout_exercise_sets.filter(s=>s.completed).flatMap(s=>{
    const time=e.measurement_type==='time',seconds=s.duration_seconds??null,reps=time?null:s.reps;
    if(time?seconds===null||seconds<=0:reps===null||reps<=0)return[];
    return[{id:s.id,exerciseId:e.exercise_id,measurement:time?'time' as const:'reps' as const,weightKg:s.weight==null?null:Number(s.weight)*(e.weight_unit==='lb'?0.45359237:1),reps,seconds:time?seconds:null,rpe:s.rpe==null?null:Number(s.rpe),completed:true,variationValue:s.variation_value as 'narrow'|'medium'|'wide'|null}];
   }));if(sets.length)data.history.push({id:w.id,clientId:w.client_id,date:w.scheduled_date!,sets});
  }
  // The catalog's measurement isn't an equipment property. Permit observed time uses explicitly.
  for(const set of data.history.flatMap(w=>w.sets)){const e=data.catalog.find(e=>e.id===set.exerciseId);if(e&&set.measurement==='time')e.measurement='time';}
  this.fixture=data;if(this.repository)this.repository.replaceAuthorized(data);else this.repository=new SyntheticTrainingRepository(data);
  const previous=new Map(this.state.workouts.map(w=>[w.snapshot.id,w]));
  this.state={version:1,clients:this.clients.map(c=>({id:c.id,key:'database:'+c.id,row:{trainer_id:c.trainer_id,first_name:c.first_name,last_name:c.last_name,goal:c.goal??'',weight:c.weight,limitations:c.limitations??'',notes:c.notes??'',is_active:true,phone:c.phone,email:c.email}})),workouts:this.snapshots.map(snapshot=>{const p=previous.get(snapshot.id),aiMetadata=p&&p.snapshot.edit_revision===snapshot.edit_revision?p.aiMetadata:snapshotDraft(snapshot);return{key:p?.key??'database:'+snapshot.id,draftId:aiMetadata.id,draftRevision:aiMetadata.revision,snapshot,aiMetadata};})};
 }
 private clientContext(c:Client):DemoClient{return{id:c.id,alias:[c.first_name,c.last_name].filter(Boolean).join(' '),goal:/сил/iu.test(c.goal)?'strength':/масс|мышц/iu.test(c.goal)?'hypertrophy':'fitness',experience:'Не указан; не выводить из истории',preferredUnit:'kg',preferredExerciseIds:[],availableEquipment:[],equipmentAvailability:'unknown',excludedExerciseIds:[],notes:`Цель со слов тренера: ${c.goal||'не указана'}.\nОграничения со слов тренера: ${c.limitations||'не указаны'}.\n${trainingNotes(c.notes??'')}\nОборудование не подтверждено.`};}
 override async createClient(p:Principal,key:string,input:Parameters<typeof createClientWithTransport>[0]):Promise<SavedClient>{this.check(p);
  if(this.lockEntities){await this.lockEntities(['client-name:'+createHash('sha256').update([input.first_name,input.last_name??''].join(' ').toLocaleLowerCase().trim()).digest('hex')]);const latest=await this.db.from('clients').select('id').eq('trainer_id',this.owner).eq('first_name',input.first_name.trim()).eq('last_name',input.last_name?.trim()??'');if(latest.error)throw new AccessDenied();if(latest.data?.some(row=>!this.clients.some(c=>c.id===row.id)))throw Error('Клиент с таким именем только что создан. Уточните, нужна ли отдельная карточка.');}
  const result=await this.once(key,input,id=>createClientWithTransport(input,{trainerId:this.owner,authorize:async()=>this.check(p),insert:async row=>{const r=await this.db.from('clients').insert({id,...row}).select('id').single();if(r.error)throw new Error('Клиент не создан: '+r.error.code,{cause:r.error});return{key,id:r.data.id,row};}}),{kind:'client'});await this.refreshClients();return result;
 }
 async snapshot(id:string){const started=performance.now(),r=await this.db.rpc('get_workout_edit_snapshot',{p_workout_id:id});if(r.error||!r.data||r.data.trainer_id!==this.owner)throw new AccessDenied();this.metric?.('supabase_snapshot',performance.now()-started);return r.data as WorkoutDetail;}
 async mutate(key:string,id:string|null,revision:string|null,command:string,payload:Record<string,unknown>){
  if(this.lockEntities)await this.lockEntities([...(id?['workout:'+id]:[]),...(typeof payload.client_id==='string'?['client:'+payload.client_id]:id&&this.snapshots.find(w=>w.id===id)?['client:'+this.snapshots.find(w=>w.id===id)!.client_id]:[])]);
  // The existing atomic RPC checks RLS and expected revision inside its transaction.
  // Callers already obtained either a fresh snapshot or the preceding confirmed RPC receipt.
  const receipt=await this.once(key,{id,revision,command,payload},async operationId=>{const r=await this.db.rpc('mutate_workout_atomic',{p_workout_id:id,p_expected_revision:revision,p_operation_id:operationId,p_command:command,p_payload:{measurement_version:1,...payload}});if(r.error?.code==='22023'&&!r.data)throw new DefiniteDomainRejection('База отклонила запись: изменения не сохранены.',{cause:r.error});if(r.error||!r.data?.snapshot&&command!=='delete_workout')throw new Error('Не удалось сохранить тренировку: '+(r.error?.code??'unknown'),{cause:r.error??'Missing receipt'});if(r.data.operation_id!==operationId||r.data.snapshot&&(r.data.snapshot.trainer_id!==this.owner||r.data.snapshot.id!==r.data.workout_id||r.data.snapshot.edit_revision!==r.data.applied_revision))throw Error('Domain receipt does not confirm owner/revision');return r.data;},{kind:'workout',command,...(typeof payload.client_id==='string'?{clientId:payload.client_id}:id&&this.snapshots.find(w=>w.id===id)?{clientId:this.snapshots.find(w=>w.id===id)!.client_id}:{}),...(id?{workoutId:id}:{})});
  if(receipt.snapshot){this.snapshots=this.snapshots.filter(w=>w.id!==receipt.workout_id).concat(receipt.snapshot as WorkoutDetail);this.rebuild();}else if(command==='delete_workout'){this.snapshots=this.snapshots.filter(w=>w.id!==id);this.rebuild();}return receipt;
 }
 override async saveWorkout(p:Principal,key:string,draft:ExplainedDraft,options:{time?:string|null;confirmedWarnings?:boolean;remainingOnly?:boolean}={}):Promise<SavedWorkout>{this.check(p);
  const expected=this.expectedDraftLinks?.find(v=>v.draftId===draft.id);if(expected&&(!this.snapshots.some(w=>w.id===expected.workoutId)||this.snapshots.find(w=>w.id===expected.workoutId)?.edit_revision!==expected.revision))throw Error('Тренировка изменилась или удалена после подготовки программы. Проверьте актуальные данные перед сохранением.');
  const review=this.journal.reviews?.[draft.id];if(review?.revision===draft.revision)options={...options,remainingOnly:review.remainingOnly,...(options.time===undefined&&review.time!==undefined?{time:review.time}:{})};
  const reviewedSlot=review?.revision===draft.revision?review.scheduledWorkoutId:undefined;
  let prior=this.state.workouts.find(w=>reviewedSlot?w.snapshot.id===reviewedSlot:w.draftId===draft.id);
  if(this.lockEntities)await this.lockEntities(['client:'+draft.clientId,...(prior?['workout:'+prior.snapshot.id]:[])]);
  if(this.skipCatalog&&prior){const fresh=await this.snapshot(prior.snapshot.id);if(fresh.edit_revision!==prior.snapshot.edit_revision)throw Error('Тренировка изменилась после подготовки программы. Проверьте актуальные данные.');prior={...prior,snapshot:fresh};}
  if(reviewedSlot&&(!prior||prior.snapshot.client_id!==draft.clientId||prior.snapshot.scheduled_date!==draft.date||prior.snapshot.edit_revision!==review?.scheduledRevision||prior.snapshot.workout_exercises.length))throw Error('Запись в расписании изменилась после подготовки программы. Уточните занятие; программа не перезаписывалась.');
  const preview=options.confirmedWarnings?toCoachFlowReviewedPreview(draft,{draftId:draft.id,revision:draft.revision}):toCoachFlowPreview(draft);preview.plan.scheduledTime=options.time??prior?.snapshot.scheduled_time??null;
  if(prior?.snapshot.status==='completed')throw Error('Требуется явная команда исправления результатов завершённой тренировки.');
  if(prior?.snapshot.workout_exercises.some(e=>e.workout_exercise_sets.some(s=>s.completed))&&!options.remainingOnly)throw Error('Требуется изменение только оставшейся части тренировки; выполненные подходы защищены.');
  if(prior&&new Set(prior.snapshot.workout_exercises.map(e=>e.exercise_id)).size!==prior.snapshot.workout_exercises.length)throw Error('Уточните позицию повторяющегося упражнения.');
  // RIR maps to the existing prescribed_rpe (RPE=10-RIR); never an actual set result.
  preview.plan.entries.forEach((e,i)=>{const ex=draft.exercises[i];e.rpe=ex.targetRir==null?null:10-ex.targetRir;
   e.groupId=ex.trainingFormat.groupId?(prior?.snapshot.workout_exercises.some(row=>row.group_slot?.group_id===ex.trainingFormat.groupId)?ex.trainingFormat.groupId:domainId(this.owner,draft.id+':group:'+ex.trainingFormat.groupId)):null;e.groupOrder=e.groupId?i:null;
   const previous=prior?.snapshot.workout_exercises.find(e=>e.exercise_id===ex.exerciseId);if(previous)e.workoutExerciseId=previous.id;
  });
  // Bridge carries canonical kg. Convert only at the existing M44 display-unit boundary.
  for(const e of preview.plan.entries)if(e.weightUnit==='lb'){e.weight=e.weight==null?null:e.weight/0.45359237;e.initialSets=e.initialSets?.map(s=>({...s,weight:s.weight==null?null:s.weight/0.45359237}));}
  if(options.remainingOnly&&prior){
   const fixed:typeof preview.plan.entries=[];
   for(const e of prior.snapshot.workout_exercises){const completed=e.workout_exercise_sets.filter(s=>s.completed);if(!completed.length)continue;const proposed=draft.exercises.find(p=>p.exerciseId===e.exercise_id),entry=preview.plan.entries.find(p=>p.exercise.id===e.exercise_id);
    if(proposed&&entry){if(proposed.measurement!==(e.measurement_type??'reps')||proposed.weightUnit!==(e.weight_unit??'kg'))throw Error('Выполненные подходы защищены: тип измерений не изменён.');for(const s of completed){const plan=proposed.sets[s.set_number-1],kg=s.weight==null?null:Number(s.weight)*(e.weight_unit==='lb'?0.45359237:1);if(!plan||plan.weightKg!==kg||(proposed.measurement==='time'?plan.seconds!==(s.duration_seconds??null):plan.reps!==s.reps))throw Error('Выполненные подходы защищены. Модель предложила изменить уже записанный результат; ответ не применён.');}}
    else{const count=Math.max(...completed.map(s=>s.set_number));fixed.push({exercise:{id:e.exercise_id},workoutExerciseId:e.id,sets:count,reps:e.prescribed_reps,rpe:e.prescribed_rpe,rest:e.rest_seconds,weight:e.prescribed_weight??null,weightUnit:e.weight_unit??'kg',measurementType:e.measurement_type??'reps',durationSeconds:e.prescribed_duration_seconds,groupId:e.group_slot?.group_id,groupSlotId:e.group_slot_id,groupOrder:e.group_slot?.position,initialSets:e.workout_exercise_sets.slice(0,count).map(s=>({weight:s.weight==null?null:Number(s.weight),reps:s.reps,duration_seconds:s.duration_seconds??null,rpe:s.rpe==null?null:Number(s.rpe),variation_value:s.variation_value}))});}
   }
   preview.plan.entries=[...fixed,...preview.plan.entries];
  }
  const payload=workoutPlanPayload(preview.plan);
  const groups=new Map<string,number[]>();preview.plan.entries.forEach((e,i)=>{if(e.groupId)groups.set(e.groupId,[...(groups.get(e.groupId)??[]),i]);});
  for(const indexes of groups.values()){const rests=indexes.slice(0,-1).map(i=>preview.plan.entries[i].rest);if(new Set(rests).size>1)throw Error('Сохранение группы требует одинакового отдыха между упражнениями. Назначение не изменено; уточните структуру.');for(const [position,i]of indexes.entries()){payload.entries[i].group_order=position;payload.entries[i].group_rest_between_exercises_seconds=rests[0]??0;payload.entries[i].group_rest_between_rounds_seconds=preview.plan.entries[indexes[indexes.length-1]].rest;}}
  let receipt=await this.mutate(key,prior?.snapshot.id??null,prior?.snapshot.edit_revision??null,'plan',payload);
  // The main plan command deliberately preserves existing set values. Apply changed,
  // unchecked prescriptions explicitly; never turn them into completed observations.
  if(prior){const w=receipt.snapshot as WorkoutDetail;const sets=w.workout_exercises.flatMap((e,i)=>e.workout_exercise_sets.map((s,j)=>{const proposed=preview.plan.entries[i].initialSets?.[j];if(!proposed)throw Error('Incomplete saved prescription');return{id:s.id,weight:s.completed?(s.weight==null?null:Number(s.weight)):proposed.weight,reps:s.completed?s.reps:proposed.reps,duration_seconds:s.completed?s.duration_seconds??null:proposed.duration_seconds??null,rpe:s.rpe==null?null:Number(s.rpe),variation_value:s.completed?s.variation_value:proposed.variation_value??s.variation_value,completed:s.completed};}));
   receipt=await this.mutate(key+':prescriptions',w.id,w.edit_revision??null,'snapshot',{sets,notes:w.workout_exercises.map(e=>({id:e.id,notes:e.notes??''})),finish:false});
  }
  const saved={key,draftId:draft.id,draftRevision:draft.revision,snapshot:receipt.snapshot as WorkoutDetail,aiMetadata:structuredClone(draft)};this.state.workouts=this.state.workouts.filter(w=>w.snapshot.id!==saved.snapshot.id).concat(saved);return saved;
 }
}
