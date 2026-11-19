import { serverWorkoutSnapshot, type WorkoutSaveSnapshot } from './workoutSaveConfirmation';
import type { WorkoutDetail } from './workoutDetail';
import { measurementTypeOf, weightUnitOf } from './exerciseMeasurements';
const fields = ['weight','reps','duration_seconds','rpe','variation_value','completed'] as const;
export function mergeAcknowledgedWorkout(base:WorkoutDetail|null,local:WorkoutSaveSnapshot,server:WorkoutDetail):WorkoutSaveSnapshot {
 const result=serverWorkoutSnapshot(server);if(!base)return result;
 const old=serverWorkoutSnapshot(base);
 result.exercises=result.exercises.map(remote=>{
  const prior=old.exercises.find(e=>e.id===remote.id),draft=local.exercises.find(e=>e.id===remote.id);if(!prior||!draft)return remote;
  return{...remote,notes:draft.notes!==prior.notes?draft.notes:remote.notes,sets:remote.sets.map(saved=>{
   const before=prior.sets.find(s=>s.id===saved.id),edited=draft.sets.find(s=>s.id===saved.id);if(!before||!edited)return saved;
   const next={...saved};for(const field of fields){
    if((field==='reps'||field==='duration_seconds')&&measurementTypeOf(prior.measurementType)!==measurementTypeOf(remote.measurementType))continue;
    if(field==='variation_value'&&prior.exerciseId!==remote.exerciseId)continue;
    if(JSON.stringify(edited[field])!==JSON.stringify(before[field]))Object.assign(next,{[field]:edited[field]});
   }return next;
  })};
 });return result;
}
/** The receipt has passed revision/identity checks, so it contains our own write.
 * Keep inputs typed after that request, including a deliberate undo to the baseline.
 */
export function mergeOwnWorkoutReceipt(local: WorkoutSaveSnapshot, server: WorkoutDetail): WorkoutSaveSnapshot {
  const result = serverWorkoutSnapshot(server);
  result.exercises = result.exercises.map(saved => {
    const draft = local.exercises.find(exercise => exercise.id === saved.id && exercise.exerciseId === saved.exerciseId);
    if (!draft) return saved;
    return { ...saved, notes: draft.notes, sets: saved.sets.map(set => {
      const edited = draft.sets.find(candidate => candidate.id === set.id);
      const sameMode=measurementTypeOf(draft.measurementType)===measurementTypeOf(saved.measurementType);
      return edited ? { ...set, weight: edited.weight, reps: sameMode?edited.reps:set.reps,duration_seconds:sameMode?edited.duration_seconds:set.duration_seconds, rpe: edited.rpe,
        completed: edited.completed, variation_value: edited.variation_value } : set;
    }) };
  });
  if (result.exercises.length === local.exercises.length && result.exercises.every(row => local.exercises.some(draft => draft.id === row.id))) {
    const order = new Map(local.exercises.map((row, index) => [row.id, index]));
    result.exercises.sort((left, right) => order.get(left.id)! - order.get(right.id)!);
  }
  return result;
}

export function sameWorkoutStructure(local:WorkoutSaveSnapshot,server:WorkoutDetail){
 const remote=serverWorkoutSnapshot(server),shape=(s:WorkoutSaveSnapshot)=>JSON.stringify(s.exercises.map(e=>[e.id,e.exerciseId,measurementTypeOf(e.measurementType),e.groupId??null,e.groupSlotId??null,e.sets.map(x=>x.id).sort()]).sort((a,b)=>String(a[0]).localeCompare(String(b[0]))));
 return local.clientId===remote.clientId&&shape(local)===shape(remote);
}
export function workoutConflictDifferences(local:WorkoutSaveSnapshot,server:WorkoutDetail){
 const remote=serverWorkoutSnapshot(server),out:{label:string;local:string;server:string}[]=[];const label={weight:'Вес, кг (канонический)',reps:'Повторения',duration_seconds:'Время, сек',rpe:'RPE',variation_value:'Хват / постановка',completed:'Отметка подхода'};
 for(const exercise of local.exercises){const saved=remote.exercises.find(e=>e.id===exercise.id),name=server.workout_exercises.find(e=>e.id===exercise.id)?.exercise?.name??'Упражнение';
  if(!saved){out.push({label:name,local:'Есть в черновике',server:'Отсутствует'});continue;}
  if(weightUnitOf(exercise.weightUnit)!==weightUnitOf(saved.weightUnit))out.push({label:name+' · единица веса',local:weightUnitOf(exercise.weightUnit),server:weightUnitOf(saved.weightUnit)});
  if(measurementTypeOf(exercise.measurementType)!==measurementTypeOf(saved.measurementType))out.push({label:name+' · измерение',local:measurementTypeOf(exercise.measurementType),server:measurementTypeOf(saved.measurementType)});
  if(exercise.notes!==saved.notes)out.push({label:name+' · комментарий',local:exercise.notes,server:saved.notes});
  for(const set of exercise.sets){const s=saved.sets.find(x=>x.id===set.id);if(!s){out.push({label:name+' · подход '+set.set_number,local:'Есть в черновике',server:'Отсутствует'});continue;}
   for(const field of fields)if(JSON.stringify(set[field])!==JSON.stringify(s[field]))out.push({label:name+' · подход '+set.set_number+' · '+label[field],local:formatConflictValue(field,set[field]),server:formatConflictValue(field,s[field])});
  }
 }return out;
}

function formatConflictValue(field: typeof fields[number], value: unknown) {
  if (field === 'completed') return value ? 'Выполнен' : 'Не выполнен';
  if (field === 'variation_value') return ({ narrow:'Узкий', medium:'Средний', wide:'Широкий' } as Record<string,string>)[String(value)] ?? 'Не выбран';
  return value == null ? '—' : String(value);
}
