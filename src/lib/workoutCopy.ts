import { measurementTypeOf, weightUnitOf } from './exerciseMeasurements';
import type { PreviousWorkoutPlanExercise } from './previousWorkoutCopy';

/** Repeat the structure and units; previous results belong only in history. */
export const copiedWorkoutExercisePlan = (item: Pick<PreviousWorkoutPlanExercise, 'sets' | 'rest' | 'weightUnit' | 'measurementType'>) => ({
  sets: item.sets,
  rest: item.rest,
  weightUnit: weightUnitOf(item.weightUnit),
  measurementType: measurementTypeOf(item.measurementType),
  weight: null,
  reps: 0,
  rpe: null,
  durationSeconds: null,
});
