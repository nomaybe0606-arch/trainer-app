import type { ClientExerciseHistoryItem } from './exerciseHistoryModel';
import { displayWeight, formatWeight, measurementTypeOf, weightUnitLabel, weightUnitOf, type ExerciseMeasurement } from './exerciseMeasurements';

type PlanSet = NonNullable<ExerciseMeasurement['initialSets']>[number];
export type PlanningMode = 'shared' | 'individual';
export interface PlanningValues extends ExerciseMeasurement {
  sets: number; reps: number; weight: number | null; rpe: number | null;
}
const signature = (set: PlanSet) => JSON.stringify([set.weight,set.reps,set.duration_seconds??null,set.rpe??null,set.variation_value??null]);
export const differentPlannedSets = (sets?: PlanSet[]) => Boolean(sets?.length && sets.some(set=>signature(set)!==signature(sets[0])));
export const plannedSets = (entry: PlanningValues): PlanSet[] => entry.initialSets ?? Array.from({length:entry.sets},()=>({
  weight:entry.weight,reps:entry.reps,duration_seconds:entry.durationSeconds??null,rpe:entry.rpe,variation_value:null,
}));

export function compactPlan(entry: PlanningValues) {
  const sets=plannedSets(entry),time=measurementTypeOf(entry.measurementType)==='time';
  if(!sets.length)return 'Подходы не заданы';
  const first=sets[0];
  if(!differentPlannedSets(sets))return `${sets.length} × ${time?`${first.duration_seconds??'—'} сек`:first.reps||'—'}${first.weight!=null&&first.weight!==0?` · ${formatWeight(first.weight,entry.weightUnit)}`:''}`;
  const range=(values:number[])=>{const low=Math.min(...values),high=Math.max(...values);return low===high?`${low}`:`${low}–${high}`;};
  const weights=sets.filter(s=>s.weight!=null).map(s=>displayWeight(s.weight,entry.weightUnit)!);
  const amounts=sets.map(s=>time?s.duration_seconds:s.reps).filter((n):n is number=>n!=null);
  return `${sets.length} подх.${weights.length===sets.length&&weights.some(n=>n!==0)?` · ${range(weights)} ${weightUnitLabel(entry.weightUnit)}`:''}${amounts.length===sets.length?` · ${range(amounts)} ${time?'сек':'повт.'}`:''} · индивидуально`;
}

export function readableWorkoutDate(day?:string|null) {
  if(!day)return 'Без даты';
  const [year,month,date]=day.slice(0,10).split('-').map(Number);
  const value=new Date(year,month-1,date);
  return Number.isNaN(value.getTime())?day:value.toLocaleDateString('ru-RU',{day:'numeric',month:'long'});
}

export function planningHistory(history:ClientExerciseHistoryItem|undefined,entry:ExerciseMeasurement) {
  return history&&[history,...(history.comparisonHistory??[])].find(item=>weightUnitOf(item.weightUnit)===weightUnitOf(entry.weightUnit)&&measurementTypeOf(item.measurementType)===measurementTypeOf(entry.measurementType)&&new Set(item.performedSets.map(set=>set.sourceExerciseId)).size<=1);
}

export function compactHistory(item:ClientExerciseHistoryItem) {
 return compactPlan({...item,sets:item.setCount,weight:item.lastWeight,reps:item.lastReps,rpe:null,initialSets:item.performedSets.map(set=>({weight:set.weight,reps:set.reps,duration_seconds:set.durationSeconds,variation_value:set.variation??null}))});
}
