import { selectPerformedHistorySets, type HistoricalSetRow } from './exerciseHistoryMatching.ts';
import type { ExerciseVariationValue } from './types.ts';

export interface ClientExerciseHistoryItem {
  workoutId: string; workoutName: string; date: string | null;
  setCount: number; avgWeight: number; repsRange: string;
  lastWeight: number; lastReps: number; notes: string | null;
  variations: ExerciseVariationValue[];
}

export interface HistoryWorkoutRow {
  id: string; name: string; scheduled_date: string | null; completed_at: string | null;
  workout_exercises: Array<{
    id: string; exercise_id?: string; order_index: number; notes: string | null;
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
    date: workout.scheduled_date ?? workout.completed_at?.slice(0, 10) ?? null,
    setCount: performedSets.length,
    avgWeight: weights.length ? Math.round((weights.reduce((sum, weight) => sum + weight, 0) / weights.length) * 10) / 10 : 0,
    repsRange: reps.length ? `${Math.min(...reps)}-${Math.max(...reps)}` : '-',
    lastWeight: Number(lastSet.weight) || 0, lastReps: Number(lastSet.reps) || 0,
    notes: rows.map(row => row.notes?.trim()).filter(Boolean).join(' · ') || null,
    variations: [...new Set(performedSets.map(set => set.variation_value).filter((value): value is ExerciseVariationValue => Boolean(value)))],
  };
};

export const buildExerciseHistoryItems = (workouts: HistoryWorkoutRow[]) =>
  workouts.map(historyItem).filter((item): item is ClientExerciseHistoryItem => Boolean(item));
