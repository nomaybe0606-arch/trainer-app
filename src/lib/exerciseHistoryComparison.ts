import type { ClientExerciseHistoryItem } from './exerciseHistoryModel.ts';
import { measurementTypeOf, weightUnitOf, type ExerciseMeasurement } from './exerciseMeasurements.ts';
import type { ExerciseVariationValue } from './types.ts';

export function comparableHistorySet(current: ExerciseMeasurement & {
  set_number: number; reps: number; duration_seconds?: number | null;
  variation_value?: ExerciseVariationValue | null;
}, history: ClientExerciseHistoryItem | undefined) {
  if (!history) return null;
  for (const item of [history, ...(history.comparisonHistory ?? [])]) {
    if (measurementTypeOf(current.measurementType) !== measurementTypeOf(item.measurementType)
      || weightUnitOf(current.weightUnit) !== weightUnitOf(item.weightUnit)) continue;
    // Repeated rows/continuations with duplicate set numbers are ambiguous.
    if (new Set(item.performedSets.map(set => set.sourceExerciseId)).size > 1) continue;
    const matches = item.performedSets.filter(set => set.setNumber === current.set_number);
    if (matches.length !== 1) continue;
    const set = matches[0];
    if ((set.variation ?? null) !== (current.variation_value ?? null)) continue;
    if (measurementTypeOf(current.measurementType) === 'time'
      ? !(current.duration_seconds && current.duration_seconds === set.durationSeconds)
      : !(current.reps > 0 && current.reps === set.reps)) continue;
    return { ...set, workoutId: item.workoutId, date: item.date };
  }
  return null;
}

export function previousAtPosition(current: ExerciseMeasurement & {
  set_number: number; variation_value?: ExerciseVariationValue | null;
}, history?: ClientExerciseHistoryItem) {
  if (!history || !Number.isInteger(current.set_number) || current.set_number < 1
    || measurementTypeOf(current.measurementType) !== measurementTypeOf(history.measurementType)
    || weightUnitOf(current.weightUnit) !== weightUnitOf(history.weightUnit)
    || new Set(history.performedSets.map(row => row.sourceExerciseId)).size > 1) return null;
  const matches = history.performedSets.filter(row => row.setNumber === current.set_number);
  if (matches.length !== 1) return null;
  return matches[0];
}
