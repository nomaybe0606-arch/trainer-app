import { serverWorkoutSnapshot, type WorkoutSaveSnapshot } from './workoutSaveConfirmation';
import type { WorkoutDetail } from './workoutDetail';
import { measurementTypeOf, weightUnitOf } from './exerciseMeasurements';
const fields = ['weight','reps','duration_seconds','rpe','variation_value','completed'] as const;
export function mergeAcknowledgedWorkout(base:WorkoutDetail|null,local:WorkoutSaveSnapshot,server:WorkoutDetail):WorkoutSaveSnapshot {
 const result=serverWorkoutSnapshot(server);if(!base)return result;
 const old=serverWorkoutSnapshot(base);
 result.exercises=result.exercises.map(remote=>{
  const prior=old.exercises.find(e=>e.id===remote.id),draft=local.exercises.find(e=>e.id===remote.id);if(!prior||!draft||prior.exerciseId!==remote.exerciseId||draft.exerciseId!==remote.exerciseId)return remote;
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
 const remote=serverWorkoutSnapshot(server),shape=(s:WorkoutSaveSnapshot)=>JSON.stringify([
  s.clientId,s.name,s.status,s.scheduledDate,s.scheduledTime?.substring(0,5)||null,
  s.exercises.map(e=>[e.id,e.exerciseId,measurementTypeOf(e.measurementType),weightUnitOf(e.weightUnit),e.groupId??null,e.groupSlotId??null,e.groupOrder??null,e.continuationIndex??0,e.roundOffset??0,e.restSeconds??90,e.sets.map(x=>[x.id,x.set_number])])
 ]);
 return shape(local)===shape(remote);
}
export function workoutConflictDifferences(local:WorkoutSaveSnapshot,server:WorkoutDetail){
 const remote=serverWorkoutSnapshot(server),out:{label:string;local:string;server:string}[]=[];
 const label={weight:'Вес, кг (канонический)',reps:'Повторения',duration_seconds:'Время, сек',rpe:'RPE',variation_value:'Хват / постановка',completed:'Отметка подхода'};
 const text=(value:unknown)=>value==null||value===''?'—':String(value);
 const diff=(label:string,a:unknown,b:unknown)=>{if((a??null)!==(b??null))out.push({label,local:text(a),server:text(b)});};
 diff('Название тренировки',local.name,remote.name);diff('Статус',local.status,remote.status);
 diff('Дата',local.scheduledDate,remote.scheduledDate);diff('Время',local.scheduledTime?.substring(0,5)||null,remote.scheduledTime?.substring(0,5)||null);
 if(local.clientId!==remote.clientId)out.push({label:'Клиент тренировки',local:'Клиент черновика',server:'Другой клиент'});
 const exerciseIds=new Set([...local.exercises.map(e=>e.id),...remote.exercises.map(e=>e.id)]);
 for(const id of exerciseIds){
  const exercise=local.exercises.find(e=>e.id===id),saved=remote.exercises.find(e=>e.id===id);
  const remoteName=server.workout_exercises.find(e=>e.id===id)?.exercise?.name||saved?.exerciseId||'Упражнение';
  const localName=exercise?.exerciseName||(exercise?.exerciseId===saved?.exerciseId?remoteName:exercise?.exerciseId)||'Упражнение';
  const name=exercise?localName:remoteName;
  if(!exercise||!saved){out.push({label:name,local:exercise?'Есть в черновике':'Отсутствует',server:saved?'Есть в сохранённой версии':'Отсутствует'});continue;}
  if(exercise.exerciseId!==saved.exerciseId)out.push({label:'Упражнение изменено',local:localName,server:remoteName});
  diff(name+' · порядок',local.exercises.indexOf(exercise)+1,remote.exercises.indexOf(saved)+1);
  diff(name+' · группа',exercise.groupId??null,saved.groupId??null);
  diff(name+' · позиция в группе',exercise.groupOrder??null,saved.groupOrder??null);
  diff(name+' · слот группы',exercise.groupSlotId??null,saved.groupSlotId??null);
  diff(name+' · продолжение',exercise.continuationIndex??0,saved.continuationIndex??0);
  diff(name+' · смещение подходов',exercise.roundOffset??0,saved.roundOffset??0);
  diff(name+' · отдых, сек',exercise.restSeconds??90,saved.restSeconds??90);
  diff(name+' · единица веса',weightUnitOf(exercise.weightUnit),weightUnitOf(saved.weightUnit));
  diff(name+' · измерение',measurementTypeOf(exercise.measurementType),measurementTypeOf(saved.measurementType));
  diff(name+' · комментарий',exercise.notes??'',saved.notes??'');
  const setIds=new Set([...exercise.sets.map(x=>x.id),...saved.sets.map(x=>x.id)]);
  for(const setId of setIds){
   const set=exercise.sets.find(x=>x.id===setId),s=saved.sets.find(x=>x.id===setId),number=set?.set_number??s?.set_number??'—';
   if(!set||!s){out.push({label:name+' · подход '+number,local:set?'Есть в черновике':'Отсутствует',server:s?'Есть в сохранённой версии':'Отсутствует'});continue;}
   diff(name+' · номер подхода',set.set_number,s.set_number);
   for(const field of fields)if((set[field]??null)!==(s[field]??null))out.push({label:name+' · подход '+set.set_number+' · '+label[field],local:formatConflictValue(field,set[field]),server:formatConflictValue(field,s[field])});
  }
 }
 return out;
}

function formatConflictValue(field: typeof fields[number], value: unknown) {
  if (field === 'completed') return value ? 'Выполнен' : 'Не выполнен';
  if (field === 'variation_value') return ({ narrow:'Узкий', medium:'Средний', wide:'Широкий' } as Record<string,string>)[String(value)] ?? 'Не выбран';
  return value == null ? '—' : String(value);
}
