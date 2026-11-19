import type { ExerciseVariationValue } from './types';

export interface ExerciseHistoryTarget {
  id: string;
  name: string;
  isCustom?: boolean;
}

export interface HistoricalExerciseRow {
  id: string;
  workout_id: string;
  order_index: number;
  exercise_id: string;
  original_exercise_id: string | null;
  notes: string | null;
}

export interface HistoricalSetRow {
  workout_exercise_id: string;
  set_number: number;
  weight: number | null;
  reps: number;
  duration_seconds?: number | null;
  variation_value: ExerciseVariationValue | null;
  completed: boolean;
}

export const matchHistoricalExerciseRows = (
  target: ExerciseHistoryTarget,
  rows: HistoricalExerciseRow[],
) => rows.filter(row => row.exercise_id === target.id);

export const selectPerformedHistorySets = (sets: HistoricalSetRow[]) => {
  const completedSets = sets.filter(set => set.completed);
  return completedSets.length > 0
    ? completedSets
    : sets.filter(set => Number(set.weight) > 0 || Number(set.reps) > 0 || Number(set.duration_seconds) > 0);
};
