import { workoutPlanPayload } from './workoutPlanPayload';
import { withWorkoutRequestTimeout } from './workoutRequestTimeout';
import { recordSafeError } from './diagnostics';
import { loadEntitlement } from './entitlementAccess';
import { supabase, ensureTrainerProfile, getTrainerId, captureTrainerIdentity, isTrainerIdentityCurrent } from './supabase';
import { WorkoutEditSession, WorkoutWriteError, type WorkoutWriteOperation, type WorkoutWriteReceipt } from './workoutEditSession';
import type { WorkoutDetail } from './workoutDetail';
import type { Exercise, ExerciseVariationValue } from './types';
import { measurementTypeOf, weightUnitOf, type ExerciseMeasurement, type WeightUnit, type MeasurementType } from './exerciseMeasurements';
export interface WorkoutPlanEntryInput extends ExerciseMeasurement { workoutExerciseId?:string;exercise:Pick<Exercise,'id'>;sets:number;reps:number;rpe:number|null;rest:number;weight?:number|null;measurementClearConfirmed?:boolean;groupId?:string|null;groupSlotId?:string|null;groupOrder?:number|null;continuationIndex?:number;roundOffset?:number }
export interface WorkoutPlanInput {workoutId?:string;expectedUpdatedAt?:string|null;expectedRevision?:string|null;editSession:WorkoutEditSession;templateId?:string|null;clientId:string;name:string;scheduledDate:string|null;scheduledTime:string|null;entries:WorkoutPlanEntryInput[]}
export interface WorkoutSetInput {id:string;weight:number|null;reps:number;duration_seconds?:number|null;rpe:number|null;variation_value:ExerciseVariationValue|null;completed:boolean}
export interface WorkoutSetRecord extends WorkoutSetInput {set_number:number}
export type WorkoutSetMutableField='weight'|'reps'|'duration_seconds'|'rpe'|'variation_value'|'completed';
/** Current persistence contract. A failed/missing handshake never permits a legacy write. */
export async function requireWorkoutSaveIntegrityContract(){
 const identity=captureTrainerIdentity();
 const {data,error,status}=await withWorkoutRequestTimeout(signal=>supabase.rpc('workout_save_integrity_contract').abortSignal(signal));
 if(!isTrainerIdentityCurrent(identity))throw new WorkoutWriteError('Trainer session changed','CF_IDENTITY',401);
 if(error&&error.code!=='PGRST202')throw new WorkoutWriteError(error.message,error.code||'CF_NETWORK',status);
 if(error||data!==1)throw new WorkoutWriteError('Требуется обновление сервера для безопасного сохранения тренировок. Черновик сохранён, изменение не отправлено.','CF_INTEGRITY_REQUIRED',426);
}
export async function requireMeasurementContract(){
 const identity=captureTrainerIdentity();
 const{data,error}=await withWorkoutRequestTimeout(signal=>supabase.rpc('workout_measurement_contract').abortSignal(signal));
 if(!isTrainerIdentityCurrent(identity))throw Error('Trainer session changed');
 if(error||data!==44)throw new WorkoutWriteError('Для единиц веса и времени требуется серверное расширение M44. Изменение не отправлено.','CF_M44_REQUIRED');
}
export async function changeWorkoutMeasurement(exerciseId:string,weightUnit:WeightUnit,measurementType:MeasurementType,clearSecond:boolean,session:WorkoutEditSession){
 await requireMeasurementContract();await session.drain();
 return write(session,'measurement',{exercise_id:exerciseId,weight_unit:weightUnit,measurement_type:measurementType,clear_second:clearSecond,measurement_version:1});
}
export interface WorkoutStartResult {server_now:string|null;trial_ends_at:string|null;completion_deadlines:Record<string,string|null>}
export async function beginWorkouts(workoutIds:string[]):Promise<WorkoutStartResult>{
 if(import.meta.env?.VITE_ENABLE_M35_BRIDGE==='true'&&!(await loadEntitlement())){
  const trainerId=getTrainerId(),unique=[...new Set(workoutIds)];if(!unique.length||unique.length!==workoutIds.length)throw Error('Invalid workout roster');
  const{data,error}=await supabase.from('workouts').select('id').eq('trainer_id',trainerId).in('id',unique);if(error)throw error;
  if(trainerId!==getTrainerId()||data?.length!==unique.length)throw Error('Workout unavailable');return{server_now:null,trial_ends_at:null,completion_deadlines:{}};
 }
 await requireWorkoutSaveIntegrityContract();
 const{data,error}=await withWorkoutRequestTimeout(signal=>supabase.rpc('begin_workouts',{p_workout_ids:workoutIds}).abortSignal(signal));if(error)throw error;return data as WorkoutStartResult;
}
function transportFor(session:WorkoutEditSession){
 const identity=captureTrainerIdentity();if(identity.trainerId!==session.trainerId)throw new WorkoutWriteError('Trainer session changed','CF_IDENTITY',401);
 return async(operation:WorkoutWriteOperation):Promise<WorkoutWriteReceipt>=>{
  if(!isTrainerIdentityCurrent(identity))throw new WorkoutWriteError('Trainer session changed','CF_IDENTITY',401);
  // Check inside the serialized transport, including exact retries: no old-server fallback.
  await requireWorkoutSaveIntegrityContract();
  if(!isTrainerIdentityCurrent(identity))throw new WorkoutWriteError('Trainer session changed','CF_IDENTITY',401);
  const{data,error,status}=await withWorkoutRequestTimeout(signal=>supabase.rpc('mutate_workout_atomic',{p_workout_id:operation.workoutId,p_expected_revision:operation.expectedRevision,p_operation_id:operation.operationId,p_command:operation.command,p_payload:operation.payload}).abortSignal(signal));
   if(!isTrainerIdentityCurrent(identity))throw new WorkoutWriteError('Session changed after request; confirm original operation','CF_OUTCOME_UNKNOWN');
   if(error)throw new WorkoutWriteError(error.code==='PGRST202'?'Серверу требуется M42; запись не выполнялась.':error.message,error.code==='PGRST202'?'CF_M42_REQUIRED':error.code||'CF_NETWORK',status);
   return data as WorkoutWriteReceipt;
 };
}
function required(session?:WorkoutEditSession){if(!session)throw new WorkoutWriteError('An editor baseline is required; unversioned save is forbidden','CF_BASELINE');return session;}
export async function readWorkoutEditSnapshot(workoutId:string):Promise<WorkoutDetail>{
 const identity=captureTrainerIdentity();const{data,error}=await withWorkoutRequestTimeout(signal=>supabase.rpc('get_workout_edit_snapshot',{p_workout_id:workoutId}).abortSignal(signal));
 if(!isTrainerIdentityCurrent(identity))throw new WorkoutWriteError('Trainer session changed','CF_IDENTITY',401);
 if(error)throw new WorkoutWriteError(error.message,error.code||'CF_NETWORK');return data as WorkoutDetail;
}
async function actionSession(id:string,session?:WorkoutEditSession){
 if(session)return session;const context=retainedAction('workout:'+id,id);
 if(!context.pending&&!context.conflict)context.acceptServer(await readWorkoutEditSnapshot(id));return context;
}
function retainedAction(action:string,id:string|null){
 const trainer=getTrainerId(),key='coachflowWorkoutAction:'+trainer+':'+action;
 let restored=null;try{restored=JSON.parse(localStorage.getItem(key)??'null');}catch{/* storage failure is handled before write */}
 const context=new WorkoutEditSession(trainer,id,restored);
 context.retain=state=>{try{if(state.pending||state.conflict)localStorage.setItem(key,JSON.stringify(state));else localStorage.removeItem(key);return true;}catch{return false;}};
 return context;
}
function write(session:WorkoutEditSession,command:string,payload:Record<string,unknown>){return session.execute(command,{measurement_version:1,...payload,save_integrity_version:'1'},transportFor(session)).catch(error=>{recordSafeError('WorkoutEditor',error);throw error;});}
export function resolveWorkoutPending(session:WorkoutEditSession){return session.retryPending(transportFor(session)).catch(error=>{recordSafeError('WorkoutEditor',error);throw error;});}
async function scheduleTarget(session:WorkoutEditSession,clientId:string,date:string|null,time:string|null){
 if(!date||!time)return{};const identity=captureTrainerIdentity();
 const{data,error}=await supabase.from('workouts').select('id,edit_revision').eq('trainer_id',identity.trainerId).eq('client_id',clientId).eq('scheduled_date',date).eq('scheduled_time',time).neq('status','completed').neq('id',session.workoutId??'00000000-0000-0000-0000-000000000000').limit(1).maybeSingle();
 if(error)throw error;if(!isTrainerIdentityCurrent(identity))throw Error('Trainer session changed');return data?{target_id:data.id,target_revision:data.edit_revision}:{};
}
export async function saveWorkoutPlan(input:WorkoutPlanInput){
 if(input.entries.some(e=>e.workoutExerciseId&&e.initialSets?.length)){
  const identity=captureTrainerIdentity();
  const {data,error}=await withWorkoutRequestTimeout(signal=>supabase.rpc('workout_repeat_contract').abortSignal(signal));
  if(!isTrainerIdentityCurrent(identity))throw new WorkoutWriteError('Trainer session changed','CF_IDENTITY');
  if(error||data!==1)throw new WorkoutWriteError('Для сохранения индивидуального плана требуется обновление сервера M48. Черновик сохранён.','CF_M48_REQUIRED');
 }
 if(input.entries.some(e=>e.weightUnit==='lb'||e.measurementType==='time'||!!e.initialSets?.length))await requireMeasurementContract();
 const session=required(input.editSession);await requireWorkoutSaveIntegrityContract();await ensureTrainerProfile();await session.drain().catch(()=>undefined);
 const time=input.scheduledTime?input.scheduledTime.substring(0,5)+':00':null;
 const r=await write(session,'plan',{...workoutPlanPayload(input),...(session.workoutId?await scheduleTarget(session,input.clientId,input.scheduledDate,time):{})});return r.workout_id;
}
export async function saveWorkoutSnapshot(sets:WorkoutSetInput[],notes:{id:string;notes:string}[],finish:boolean,session:WorkoutEditSession){return write(session,'snapshot',{measurement_version:1,sets:sets.map(({id,weight,reps,duration_seconds,rpe,variation_value,completed})=>({id,weight,reps,duration_seconds:duration_seconds??null,rpe,variation_value,completed})),notes,finish});}
export async function saveWorkoutSets(sets:WorkoutSetInput[],session?:WorkoutEditSession){const s=required(session);await s.drain().catch(()=>undefined);return saveWorkoutSnapshot(sets,(s.baseline?.workout_exercises??[]).map(e=>({id:e.id,notes:e.notes??''})),false,s);}
export async function updateWorkoutSetValue(setId:string,field:WorkoutSetMutableField,value:number|boolean|ExerciseVariationValue|null,session?:WorkoutEditSession){
 const s=required(session),ex=s.baseline?.workout_exercises.find(e=>e.workout_exercise_sets.some(set=>set.id===setId));if(!ex)throw new WorkoutWriteError('Set baseline missing','CF_BASELINE');
 await write(s,'patch_set',{exercise_id:ex.id,set_id:setId,field,value,measurement_version:1});
}
export async function updateWorkoutExerciseNote(exerciseId:string,notes:string,session:WorkoutEditSession){return write(session,'patch_note',{exercise_id:exerciseId,notes,measurement_version:1});}
export async function addWorkoutSet(workoutExerciseId:string,_setNumber:number,_nextSetCount?:number,session?:WorkoutEditSession){const r=await write(required(session),'append_set',{exercise_id:workoutExerciseId});return r.result.set as unknown as WorkoutSetRecord;}
export interface HistoryRemovalConfirmation { expectedSetIds:string[];expectedCompletedIds:string[] }
export async function deleteWorkoutSet(setId:string,workoutExerciseId:string,_remainingSetIds:string[],session?:WorkoutEditSession,confirmation?:HistoryRemovalConfirmation){
 return confirmation?write(required(session),'delete_history_set',{exercise_id:workoutExerciseId,set_id:setId,expected_set_ids:confirmation.expectedSetIds,expected_completed_ids:confirmation.expectedCompletedIds,confirm_history:true})
 :write(required(session),'delete_set',{exercise_id:workoutExerciseId,set_id:setId});
}
export async function reorderWorkoutExercises(workoutExerciseIds:string[],session?:WorkoutEditSession){await write(required(session),'reorder',{ids:workoutExerciseIds});}
export type ReplacementValue=Omit<WorkoutSetInput,'completed'>;
interface ReplacementSnapshot {exerciseId:string;setIds:string[];completedSetIds:string[];replacementValues:ReplacementValue[]}
async function replaceExerciseAtomic(exerciseId:string,replacementId:string,snapshot:ReplacementSnapshot,remainingOnly:boolean,order:string[],session?:WorkoutEditSession){
 const s=required(session),completed=new Set(snapshot.completedSetIds),moved=snapshot.setIds.filter(id=>!completed.has(id)),values=snapshot.replacementValues;
 if((remainingOnly?completed.size===0||moved.length===0:completed.size>0)||!values||values.length!==moved.length||new Set(values.map(v=>v.id)).size!==moved.length||values.some(v=>!moved.includes(v.id)))throw new WorkoutWriteError('Нужно подтвердить точный список невыполненных подходов для замены.','CF_REPLACEMENT_SCOPE',412);
 const r=await write(s,'replace',{exercise_id:exerciseId,replacement_id:replacementId,expected_exercise_id:snapshot.exerciseId,remaining_only:remainingOnly,order,set_ids:snapshot.setIds,completed_ids:snapshot.completedSetIds,replacement_values:values.map(v=>({...v,duration_seconds:v.duration_seconds??null}))});return r.result.exercise_id as string;
}
export function replaceWorkoutExercise(id:string,replacement:string,snapshot:ReplacementSnapshot,session?:WorkoutEditSession){return replaceExerciseAtomic(id,replacement,snapshot,false,[],session);}
export function replaceRemainingWorkoutExerciseSets(id:string,replacement:string,order:string[],snapshot:ReplacementSnapshot,session?:WorkoutEditSession){return replaceExerciseAtomic(id,replacement,snapshot,true,order,session);}
export async function addWorkoutExerciseToPlan(workoutId:string,exerciseId:string,_orderIndex:number,defaults:ExerciseMeasurement&{sets:number;reps:number;rpe:number|null;rest:number;weight?:number|null}={sets:3,reps:10,rpe:null,rest:90},session?:WorkoutEditSession){
 if(defaults.measurementType==='time'||defaults.weightUnit==='lb')await requireMeasurementContract();
 const s=required(session);if(s.workoutId!==workoutId)throw Error('Workout identity changed');const r=await write(s,'append_exercise',{exercise_id:exerciseId,...defaults,weight_unit:weightUnitOf(defaults.weightUnit),measurement_type:measurementTypeOf(defaults.measurementType),duration_seconds:defaults.durationSeconds??null});const ex=r.snapshot!.workout_exercises.find(e=>e.id===r.result.exercise_id)!;return{...ex,sets:ex.workout_exercise_sets.map(set=>({...set,weight:set.weight==null?null:Number(set.weight),rpe:set.rpe==null?null:Number(set.rpe),variation_value:set.variation_value as ExerciseVariationValue|null}))};
}
export async function deleteWorkoutExercise(id:string,logicalRowIds:string[],session?:WorkoutEditSession,confirmation?:HistoryRemovalConfirmation){
 return confirmation?write(required(session),'delete_history_exercise',{exercise_id:id,exercise_ids:logicalRowIds,expected_set_ids:confirmation.expectedSetIds,expected_completed_ids:confirmation.expectedCompletedIds,confirm_history:true})
 :write(required(session),'delete_exercise',{exercise_id:id,exercise_ids:logicalRowIds});
}
export async function finishWorkout(workoutId:string,session?:WorkoutEditSession){const s=required(session);await s.drain().catch(()=>undefined);if(s.workoutId!==workoutId||!s.baseline)throw Error('Workout baseline missing');return saveWorkoutSnapshot(s.baseline.workout_exercises.flatMap(e=>e.workout_exercise_sets).map(set=>({...set,weight:set.weight==null?null:Number(set.weight),rpe:set.rpe==null?null:Number(set.rpe)})) as WorkoutSetInput[],s.baseline.workout_exercises.map(e=>({id:e.id,notes:e.notes??''})),true,s);}
export async function rescheduleWorkout(workoutId:string,date:string,time?:string|null,metadata?:{name?:string},session?:WorkoutEditSession){
 const s=await actionSession(workoutId,session);await s.drain().catch(()=>undefined);const normalized=time===undefined?s.baseline?.scheduled_time??null:time?time.substring(0,5)+':00':null;
 const r=await write(s,'reschedule',{scheduled_date:date||null,scheduled_time:normalized,update_time:time!==undefined,name:metadata?.name??null,...await scheduleTarget(s,s.baseline!.client_id,date||null,normalized)});return r.workout_id;
}
export async function scheduleEmptyWorkout(clientId:string,date:string,time:string|null){
 // A quick create may be retried after midnight or a lost response. Confirm
 // that original operation before creating another workout for today's date.
 const session=retainedAction('schedule:'+clientId+(time===null?':quick':':'+date+':'+time),null);
 if(time===null&&session.pending&&session.pending.outcome!=='rejected'){const receipt=await resolveWorkoutPending(session);return receipt!.workout_id;}
 return saveWorkoutPlan({clientId,name:'Тренировка',scheduledDate:date,scheduledTime:time,entries:[],editSession:session});
}
export async function unscheduleWorkout(workoutId:string){const s=await actionSession(workoutId);await write(s,'unschedule',{});}
export async function deleteWorkoutCompletely(workoutId:string){const s=await actionSession(workoutId);await write(s,'delete_workout',{});}
