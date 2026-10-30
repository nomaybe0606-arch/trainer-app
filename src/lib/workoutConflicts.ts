import { serverWorkoutSnapshot, type WorkoutSaveSnapshot } from './workoutSaveConfirmation';
import type { WorkoutDetail } from './workoutDetail';
const fields = ['weight','reps','rpe','variation_value','completed'] as const;
export function mergeAcknowledgedWorkout(base:WorkoutDetail|null,local:WorkoutSaveSnapshot,server:WorkoutDetail):WorkoutSaveSnapshot {
 const result=serverWorkoutSnapshot(server);if(!base)return result;
 const old=serverWorkoutSnapshot(base);
 result.exercises=result.exercises.map(remote=>{
  const prior=old.exercises.find(e=>e.id===remote.id),draft=local.exercises.find(e=>e.id===remote.id);if(!prior||!draft)return remote;
  return{...remote,notes:draft.notes!==prior.notes?draft.notes:remote.notes,sets:remote.sets.map(saved=>{
   const before=prior.sets.find(s=>s.id===saved.id),edited=draft.sets.find(s=>s.id===saved.id);if(!before||!edited)return saved;
   const next={...saved};for(const field of fields){
    if(field==='variation_value'&&prior.exerciseId!==remote.exerciseId)continue;
    if(JSON.stringify(edited[field])!==JSON.stringify(before[field]))Object.assign(next,{[field]:edited[field]});
   }return next;
  })};
 });return result;
}
export function sameWorkoutStructure(local:WorkoutSaveSnapshot,server:WorkoutDetail){
 const remote=serverWorkoutSnapshot(server),shape=(s:WorkoutSaveSnapshot)=>JSON.stringify(s.exercises.map(e=>[e.id,e.exerciseId,e.groupId??null,e.groupSlotId??null,e.sets.map(x=>x.id).sort()]).sort((a,b)=>String(a[0]).localeCompare(String(b[0]))));
 return local.clientId===remote.clientId&&shape(local)===shape(remote);
}
export function workoutConflictDifferences(local:WorkoutSaveSnapshot,server:WorkoutDetail){
 const remote=serverWorkoutSnapshot(server),out:{label:string;local:string;server:string}[]=[];const label={weight:'Вес',reps:'Повторы',rpe:'RPE',variation_value:'Хват / постановка',completed:'Выполнен'};
 for(const exercise of local.exercises){const saved=remote.exercises.find(e=>e.id===exercise.id),name=server.workout_exercises.find(e=>e.id===exercise.id)?.exercise?.name??'Упражнение';
  if(!saved){out.push({label:name,local:'Есть в черновике',server:'Отсутствует'});continue;}
  if(exercise.notes!==saved.notes)out.push({label:name+' · комментарий',local:exercise.notes,server:saved.notes});
  for(const set of exercise.sets){const s=saved.sets.find(x=>x.id===set.id);if(!s){out.push({label:name+' · подход '+set.set_number,local:'Есть в черновике',server:'Отсутствует'});continue;}
   for(const field of fields)if(JSON.stringify(set[field])!==JSON.stringify(s[field]))out.push({label:name+' · '+set.set_number+' · '+label[field],local:String(set[field]??'—'),server:String(s[field]??'—')});
  }
 }return out;
}
