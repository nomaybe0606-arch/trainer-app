import { normalizeExerciseSearchText } from './exerciseSearch.ts';
import { repairMojibakeText } from './textEncoding.ts';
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
  exercise: { name: string; is_custom: boolean } | null;
  original_exercise: { name: string; is_custom: boolean } | null;
}

export interface HistoricalSetRow {
  workout_exercise_id: string;
  set_number: number;
  weight: number;
  reps: number;
  variation_value: ExerciseVariationValue | null;
  completed: boolean;
}

const normalizedName = (value: string) => normalizeExerciseSearchText(repairMojibakeText(value));

const matchesLegacyStandardExercise = (target: ExerciseHistoryTarget, row: HistoricalExerciseRow) => {
  if (target.isCustom) return false;
  const targetName = normalizedName(target.name);
  return Boolean(targetName) && [row.exercise, row.original_exercise].some(exercise =>
    exercise && !exercise.is_custom && normalizedName(exercise.name) === targetName
  );
};

export const matchHistoricalExerciseRows = (
  target: ExerciseHistoryTarget,
  rows: HistoricalExerciseRow[],
) => rows.filter(row =>
  row.exercise_id === target.id ||
  row.original_exercise_id === target.id ||
  matchesLegacyStandardExercise(target, row)
);

export const selectPerformedHistorySets = (sets: HistoricalSetRow[]) => {
  const completedSets = sets.filter(set => set.completed);
  return completedSets.length > 0
    ? completedSets
    : sets.filter(set => Number(set.weight) > 0 || Number(set.reps) > 0);
};
