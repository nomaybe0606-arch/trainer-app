import { measurementTypeOf, weightUnitOf, type ExerciseMeasurement } from './exerciseMeasurements';
import type { PreviousWorkoutPlanExercise } from './previousWorkoutCopy';
export type WorkoutCopyMode = 'repeat' | 'structure';
export type PlanSet = NonNullable<ExerciseMeasurement['initialSets']>[number];
export function copiedWorkoutExercisePlan(item: PreviousWorkoutPlanExercise, mode: WorkoutCopyMode = 'repeat') {
  const time = measurementTypeOf(item.measurementType) === 'time';
  const count = Math.max(item.sets, item.prescribedSets??0);
  const sources: string[] = [];
  const ordered = [...(item.performedSets??[])].sort((a,b)=>a.set_number-b.set_number);
  const initialSets: PlanSet[] = Array.from({length:count},(_,i)=>{
    const set = ordered.find(s=>s.set_number===i+1);
    const actual = mode==='repeat' && set?.completed===true;
    const hasPlan=item.plannedWeight!=null||(item.plannedReps??0)>0||item.plannedDurationSeconds!=null;
    sources.push(mode==='structure'?'structure':actual?'actual':hasPlan?'plan':'unknown');
    return {weight:mode==='structure'?null:actual?set!.weight:item.plannedWeight??null,
      reps:time||mode==='structure'?0:actual?set!.reps:item.plannedReps??0,
      duration_seconds:!time||mode==='structure'?null:actual?set!.duration_seconds??null:item.plannedDurationSeconds??null,
      rpe:item.rpe,variation_value:actual?set!.variation_value??null:null};
  });
  return {sets:count, rest:item.rest,weightUnit:weightUnitOf(item.weightUnit),measurementType:measurementTypeOf(item.measurementType),
    weight:initialSets[0]?.weight??null,reps:initialSets[0]?.reps??0,rpe:item.rpe,durationSeconds:initialSets[0]?.duration_seconds??null,
    initialSets,copySources:sources};
}

// Keep individually edited rows when changing unrelated fields. Adding rows
// produces empty targets instead of extrapolating the last performed set.
export function updatePlannedSets(entry: ExerciseMeasurement & {sets:number;rpe:number|null}, field:string,value:unknown) {
  if(!entry.initialSets)return undefined;
  if(field==='sets')return Array.from({length:Math.max(0,Math.trunc(Number(value)||0))},(_,i)=>entry.initialSets![i]??{weight:null,reps:0,duration_seconds:null,rpe:entry.rpe,variation_value:null});
  const key=field==='durationSeconds'?'duration_seconds':field;
  if(!['weight','reps','rpe','duration_seconds'].includes(key))return entry.initialSets;
  return entry.initialSets.map(set=>({...set,[key]:value}));
}
