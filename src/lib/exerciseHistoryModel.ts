import { compareWorkoutHistory, workoutHistoryDate } from './workoutHistoryOrder.ts';
import { selectPerformedHistorySets, type HistoricalSetRow } from './exerciseHistoryMatching.ts';
import type { ExerciseVariationValue } from './types.ts';
import { measurementTypeOf, weightUnitOf, type ExerciseMeasurement } from './exerciseMeasurements.ts';

export interface ClientExerciseHistoryItem extends ExerciseMeasurement {
  lastDurationSeconds?: number | null;
  lastVariation?: ExerciseVariationValue | null;
  workoutId: string; workoutName: string; date: string | null;
  setCount: number; avgWeight: number; repsRange: string;
  lastWeight: number; lastReps: number; notes: string | null;
  performedSets: Array<{ setNumber: number; weight: number | null; reps: number; durationSeconds: number | null; variation?: ExerciseVariationValue | null; sourceExerciseId?: string }>;
  variations: ExerciseVariationValue[];
  comparisonHistory?: ClientExerciseHistoryItem[];
}

export interface HistoryWorkoutRow {
  id: string; name: string; scheduled_date: string | null; completed_at: string | null;
  workout_exercises: Array<{
    id: string; exercise_id?: string; order_index: number; notes: string | null;
    weight_unit?: import('./exerciseMeasurements').WeightUnit;
    measurement_type?: import('./exerciseMeasurements').MeasurementType;
    workout_exercise_sets: HistoricalSetRow[];
  }>;
}

const historyItem = (workout: HistoryWorkoutRow): ClientExerciseHistoryItem | null => {
  const rows = [...workout.workout_exercises].sort((left, right) => left.order_index - right.order_index);
  const performedSets = selectPerformedHistorySets(rows.flatMap(row => [...row.workout_exercise_sets].sort((left, right) => left.set_number - right.set_number)));
  if (performedSets.length === 0) return null;
  const weights = performedSets.map(set => Number(set.weight) || 0).filter(weight => weight > 0);
  const reps = performedSets.map(set => Number(set.reps) || 0).filter(value => value > 0);
  const lastSet = performedSets[performedSets.length - 1]!;
  return {
    workoutId: workout.id, workoutName: workout.name || 'Тренировка',
    date: workoutHistoryDate(workout),
    setCount: performedSets.length,
    avgWeight: weights.length ? weights.reduce((sum, weight) => sum + weight, 0) / weights.length : 0,
    repsRange: reps.length ? `${Math.min(...reps)}-${Math.max(...reps)}` : '-',
    lastWeight: Number(lastSet.weight) || 0, lastReps: Number(lastSet.reps) || 0,
    performedSets: performedSets.map(set => ({ setNumber: set.set_number, weight: set.weight == null ? null : Number(set.weight), reps: Number(set.reps) || 0, durationSeconds: set.duration_seconds ?? null, variation: set.variation_value, sourceExerciseId: set.workout_exercise_id })),
    lastDurationSeconds: lastSet.duration_seconds ?? null, lastVariation: lastSet.variation_value ?? null,
    weightUnit: weightUnitOf(rows[0]?.weight_unit), measurementType: measurementTypeOf(rows[0]?.measurement_type),
    notes: rows.map(row => row.notes?.trim()).filter(Boolean).join(' · ') || null,
    variations: [...new Set(performedSets.map(set => set.variation_value).filter((value): value is ExerciseVariationValue => Boolean(value)))],
  };
};

export const buildExerciseHistoryItems = (workouts: HistoryWorkoutRow[]) =>
  [...workouts].sort(compareWorkoutHistory).flatMap(workout => {
    const groups = new Map<string, HistoryWorkoutRow['workout_exercises']>();
    for (const row of workout.workout_exercises) {
      const key = `${row.exercise_id ?? ''}:${measurementTypeOf(row.measurement_type)}:${weightUnitOf(row.weight_unit)}`;
      groups.set(key, [...(groups.get(key) ?? []), row]);
    }
    return [...groups.values()].map(rows=>historyItem({...workout,workout_exercises:rows}));
  }).filter((item): item is ClientExerciseHistoryItem => Boolean(item));
