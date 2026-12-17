import { captureTrainerIdentity, isTrainerIdentityCurrent, supabase } from './supabase';
import type { Exercise } from './types';
import { weightUnitOf, measurementTypeOf, type ExerciseMeasurement } from './exerciseMeasurements';

export interface PreviousWorkoutPlanExercise extends ExerciseMeasurement {
  notes: string | null;
  plannedWeight?: number | null;
  plannedReps?: number;
  plannedDurationSeconds?: number | null;
  weight?: number | null;
  workoutExerciseId: string;
  exercise: Exercise;
  prescribedSets: number;
  sets: number;
  reps: number;
  rpe: number | null;
  rest: number;
  groupId: string | null;
  groupSlotId: string | null;
  groupOrder: number | null;
  continuationIndex: number;
  roundOffset: number;
  performedSets: PreviousWorkoutPerformedSet[];
}

export interface PreviousWorkoutPerformedSet {
  set_number: number;
  weight: number | null;
  duration_seconds?: number | null;
  reps: number;
  rpe: number | null;
  completed?: boolean | null;
  variation_value?: string | null;
}

export interface PreviousWorkoutPlan {
  clientId: string;
  id: string;
  name: string;
  notes: string | null;
  exercises: PreviousWorkoutPlanExercise[];
}

interface WorkoutExerciseRow {
  notes: string | null;
  weight_unit?: import('./exerciseMeasurements').WeightUnit;
  measurement_type?: import('./exerciseMeasurements').MeasurementType;
  prescribed_weight?: number | null;
  prescribed_duration_seconds?: number | null;
  id: string;
  order_index: number;
  prescribed_sets: number;
  prescribed_reps: number;
  prescribed_rpe: number | null;
  rest_seconds: number;
  group_slot_id: string | null;
  continuation_index: number;
  round_offset: number;
  group_slot: { group_id: string | null; position: number | null } | null;
  exercise: Exercise | null;
  workout_exercise_sets: PreviousWorkoutPerformedSet[];
}

interface PreviousWorkoutAggregateRow {
  client_id: string;
  id: string;
  name: string;
  notes: string | null;
  workout_exercises: WorkoutExerciseRow[];
}

const AGGREGATE_CACHE_MS = 30_000;
const aggregateCache = new Map<string, { loadedAt: number; request: Promise<PreviousWorkoutPlan> }>();

let aggregateScope = '';
export async function loadPreviousWorkoutPlan(workoutId: string): Promise<PreviousWorkoutPlan> {
  const identity = captureTrainerIdentity();
  const scope = identity.trainerId + ':' + identity.generation;
  if (aggregateScope !== scope) { aggregateCache.clear(); aggregateScope = scope; }
  for (const [key, item] of aggregateCache) if (Date.now() - item.loadedAt >= AGGREGATE_CACHE_MS) aggregateCache.delete(key);
  const key = scope + ':' + workoutId;
  const cached = aggregateCache.get(key);
  const assertCurrent = () => { if (!isTrainerIdentityCurrent(identity)) throw new Error('Trainer session changed'); };
  if (cached) { const data = await cached.request; assertCurrent(); return data; }
  const request = loadPreviousWorkoutPlanUncached(workoutId, identity.trainerId).then(data => { assertCurrent(); return data; }).catch(error => {
    if (aggregateCache.get(key)?.request === request) aggregateCache.delete(key);
    throw error;
  });
  aggregateCache.set(key, { loadedAt: Date.now(), request });
  return request;
}

async function loadPreviousWorkoutPlanUncached(workoutId: string, trainerId: string): Promise<PreviousWorkoutPlan> {
  const { data, error } = await supabase
    .from('workouts')
    .select(`
      id, client_id, name, notes,
      workout_exercises(
        *,
        group_slot:workout_exercise_group_slots!workout_exercises_group_slot_fk(group_id, position),
        exercise:exercise_library!workout_exercises_exercise_id_fkey(*),
        workout_exercise_sets(*)
      )
    `)
    .eq('id', workoutId)
    .eq('trainer_id', trainerId)
    .eq('status', 'completed')
    .maybeSingle();
  if (error) throw error;
  if (!data) throw new Error('Previous workout was not found');

  const workout = data as unknown as PreviousWorkoutAggregateRow;
  const rows = [...(workout.workout_exercises ?? [])]
    .sort((left, right) => left.order_index - right.order_index)
    .map(row=>({...row,workout_exercise_sets:[...(row.workout_exercise_sets??[])].sort((a,b)=>a.set_number-b.set_number)}));

  return {
    id: workout.id,
    clientId: workout.client_id,
    name: workout.name || 'Тренировка',
    notes: workout.notes,
    exercises: rows
      .filter((row): row is WorkoutExerciseRow & { exercise: Exercise } => Boolean(row.exercise))
      .map(row => ({
        workoutExerciseId: row.id,
        notes: row.notes,
        plannedWeight: row.prescribed_weight ?? null,
        plannedReps: row.prescribed_reps,
        plannedDurationSeconds: row.prescribed_duration_seconds ?? null,
        exercise: row.exercise,
        prescribedSets: Math.max(0, Number(row.prescribed_sets) || 0),
        sets: row.workout_exercise_sets?.length ?? Math.max(0, Number(row.prescribed_sets) || 0),
        reps: Math.max(0, Number(row.workout_exercise_sets?.[0]?.reps ?? row.prescribed_reps) || 0),
        weight: row.workout_exercise_sets?.length ? row.workout_exercise_sets[0].weight : row.prescribed_weight ?? null,
        weightUnit: weightUnitOf(row.weight_unit), measurementType: measurementTypeOf(row.measurement_type),
        durationSeconds: row.workout_exercise_sets?.length ? row.workout_exercise_sets[0].duration_seconds ?? null : row.prescribed_duration_seconds ?? null,
        rpe: row.prescribed_rpe == null ? null : Number(row.prescribed_rpe),
        rest: Math.max(0, Number(row.rest_seconds) || 0),
        groupId: row.group_slot?.group_id ?? null,
        groupSlotId: row.group_slot_id ?? null,
        groupOrder: row.group_slot?.position ?? null,
        continuationIndex: row.continuation_index ?? 0,
        roundOffset: row.round_offset ?? 0,
        performedSets: [...(row.workout_exercise_sets ?? [])]
          .sort((left, right) => left.set_number - right.set_number)
          .map(set => ({
            ...set,
            weight: set.weight==null?null:Number(set.weight), duration_seconds:set.duration_seconds??null,
            reps: Number(set.reps) || 0,
            rpe: set.rpe == null ? null : Number(set.rpe),
          })),
      })),
  };
}
