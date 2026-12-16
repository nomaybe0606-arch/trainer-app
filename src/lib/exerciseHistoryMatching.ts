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
  completed?: boolean | null;
}

export const matchHistoricalExerciseRows = (
  target: ExerciseHistoryTarget,
  rows: HistoricalExerciseRow[],
) => rows.filter(row => row.exercise_id === target.id);

export const selectPerformedHistorySets = <T extends { completed?: boolean | null }>(sets: T[]): T[] =>
  sets.filter(set => set.completed === true);

// Missing execution markers remain visible as ambiguous legacy data only.
export const selectLegacyHistorySets = <T extends { completed?: boolean | null }>(sets: T[]): T[] =>
  sets.filter(set => set.completed == null);
