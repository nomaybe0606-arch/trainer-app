import type { Exercise } from './types';

export const replaceExercisePreservingPlan = <T extends { exercise: Exercise }>(entry: T, exercise: Exercise): T => ({
  ...entry,
  exercise,
});

export const partitionCompletedExerciseSets = <T extends { completed: boolean }>(sets: T[]) => ({
  completed: sets.filter(set => set.completed),
  remaining: sets.filter(set => !set.completed),
});
