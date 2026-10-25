import { loadEntitlement } from './entitlementAccess';
import { supabase, ensureTrainerProfile, getTrainerId } from './supabase';
import type { Exercise, ExerciseVariationValue } from './types';

export interface WorkoutPlanEntryInput {
  workoutExerciseId?: string;
  exercise: Pick<Exercise, 'id'>;
  sets: number;
  reps: number;
  rpe: number | null;
  rest: number;
  weight?: number | null;
  groupId?: string | null;
  groupSlotId?: string | null;
  groupOrder?: number | null;
  continuationIndex?: number;
  roundOffset?: number;
}

export interface WorkoutPlanInput {
  workoutId?: string;
  expectedUpdatedAt?: string | null;
  templateId?: string | null;
  clientId: string;
  name: string;
  scheduledDate: string | null;
  scheduledTime: string | null;
  entries: WorkoutPlanEntryInput[];
}

export interface WorkoutSetInput {
  id: string;
  weight: number;
  reps: number;
  rpe: number | null;
  variation_value: ExerciseVariationValue | null;
  completed: boolean;
}

export interface WorkoutSetRecord extends WorkoutSetInput {
  set_number: number;
}

export type WorkoutSetMutableField = 'weight' | 'reps' | 'rpe' | 'variation_value' | 'completed';

export interface WorkoutStartResult {
  server_now: string | null;
  trial_ends_at: string | null;
  completion_deadlines: Record<string, string | null>;
}
export async function beginWorkouts(workoutIds: string[]): Promise<WorkoutStartResult> {
  if (import.meta.env?.VITE_ENABLE_M35_BRIDGE === 'true' && !(await loadEntitlement())) {
    const trainerId = getTrainerId();
    const unique = [...new Set(workoutIds)];
    if (!unique.length || unique.length !== workoutIds.length) throw new Error('Invalid workout roster');
    const { data, error } = await supabase.from('workouts').select('id').eq('trainer_id', trainerId).in('id', unique);
    if (error) throw error;
    if (trainerId !== getTrainerId()) throw new Error('Trainer session changed');
    if (data?.length !== unique.length) throw new Error('Workout unavailable');
    return { server_now: null, trial_ends_at: null, completion_deadlines: {} };
  }
  const { data, error } = await supabase.rpc('begin_workouts', { p_workout_ids: workoutIds });
  if (error) throw error;
  return data as WorkoutStartResult;
}
const fallbackWorkoutName = 'Новая тренировка';

export async function saveWorkoutPlan(input: WorkoutPlanInput) {
  await ensureTrainerProfile();

  const { data, error } = await supabase.rpc('save_workout_plan_atomic', {
    p_workout_id: input.workoutId ?? null,
    p_template_id: input.templateId ?? null,
    p_client_id: input.clientId,
    p_name: input.name || fallbackWorkoutName,
    p_scheduled_date: input.scheduledDate,
    p_scheduled_time: input.scheduledTime
      ? `${input.scheduledTime.substring(0, 5)}:00`
      : null,
    p_entries: input.entries.map(entry => ({
      workout_exercise_id: entry.workoutExerciseId ?? null,
      exercise_id: entry.exercise.id,
      sets: entry.sets,
      reps: entry.reps,
      rpe: entry.rpe,
      rest_seconds: entry.rest,
      weight: entry.weight ?? null,
      group_id: entry.groupId ?? null,
      group_slot_id: entry.groupSlotId ?? null,
      group_order: entry.groupOrder ?? null,
      continuation_index: entry.continuationIndex ?? 0,
      round_offset: entry.roundOffset ?? 0,
      group_rest_between_exercises_seconds: entry.groupId ? 0 : null,
      group_rest_between_rounds_seconds: entry.groupId ? 90 : null,
    })),
    p_expected_updated_at: input.expectedUpdatedAt ?? null,
  });

  if (error) throw error;
  if (typeof data !== 'string') throw new Error('Workout was not saved');
  return data;
}

export async function saveWorkoutSets(sets: WorkoutSetInput[]) {
  for (const set of sets) {
    const { data, error } = await supabase.from('workout_exercise_sets').update({
      weight: set.weight,
      reps: set.reps,
      rpe: set.rpe,
      variation_value: set.variation_value,
      completed: set.completed,
    }).eq('id', set.id).select('id').maybeSingle();
    if (error) throw error;
    if (!data) throw new Error('Workout access expired or unavailable');
  }
}

export async function updateWorkoutSetValue(
  setId: string,
  field: WorkoutSetMutableField,
  value: number | boolean | ExerciseVariationValue | null
) {
  let lastError: unknown;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const { data, error } = await supabase
      .from('workout_exercise_sets')
      .update({ [field]: value })
      .eq('id', setId).select('id').maybeSingle();
    if (!error && data) return;
    if (!error) throw new Error('Workout access expired or unavailable');

    lastError = error;
    if (attempt < 2) {
      await new Promise(resolve => window.setTimeout(resolve, 250 * (attempt + 1)));
    }
  }
  throw lastError;
}

export async function addWorkoutSet(workoutExerciseId: string, setNumber: number, nextSetCount = setNumber) {
  const { data, error } = await supabase.from('workout_exercise_sets').insert({
    workout_exercise_id: workoutExerciseId,
    set_number: setNumber,
    weight: 0,
    reps: 0,
    rpe: null,
    variation_value: null,
    completed: false,
  }).select().maybeSingle();

  if (error) throw error;
  if (!data) return null;

  await updateWorkoutExerciseSetCount(workoutExerciseId, nextSetCount);

  return data as WorkoutSetRecord;
}

export async function updateWorkoutExerciseSetCount(workoutExerciseId: string, setCount: number) {
  const { data, error } = await supabase
    .from('workout_exercises')
    .update({ prescribed_sets: setCount })
    .eq('id', workoutExerciseId).select('id').maybeSingle();
  if (error) throw error;
  if (!data) throw new Error('Workout access unavailable');
}

export async function deleteWorkoutSet(setId: string, workoutExerciseId: string, remainingSetIds: string[]) {
  const { data, error } = await supabase
    .from('workout_exercise_sets')
    .delete()
    .eq('id', setId).select('id').maybeSingle();
  if (error) throw error;
  if (!data) throw new Error('Workout access unavailable');

  // Renumber the surviving rows by their immutable IDs. Never assign deleted
  // set values to a new position or rely on a positional match after removal.
  for (const [index, id] of remainingSetIds.entries()) {
    const { data: renumbered, error: renumberError } = await supabase
      .from('workout_exercise_sets')
      .update({ set_number: index + 1 })
      .eq('id', id)
      .eq('workout_exercise_id', workoutExerciseId).select('id').maybeSingle();
    if (renumberError) throw renumberError;
    if (!renumbered) throw new Error('Workout access unavailable');
  }
  await updateWorkoutExerciseSetCount(workoutExerciseId, remainingSetIds.length);
}

export async function reorderWorkoutExercises(workoutExerciseIds: string[]) {
  for (const [index, id] of workoutExerciseIds.entries()) {
    const { data, error } = await supabase
      .from('workout_exercises')
      .update({ order_index: -(index + 1) })
      .eq('id', id).select('id').maybeSingle();
    if (error) throw error;
    if (!data) throw new Error('Workout access unavailable');
  }

  for (const [index, id] of workoutExerciseIds.entries()) {
    const { data, error } = await supabase
      .from('workout_exercises')
      .update({ order_index: index })
      .eq('id', id).select('id').maybeSingle();
    if (error) throw error;
    if (!data) throw new Error('Workout access unavailable');
  }
}

interface ReplacementSnapshot { exerciseId: string; setIds: string[]; completedSetIds: string[] }

async function replaceExerciseAtomic(workoutExerciseId: string, replacementExerciseId: string,
  snapshot: ReplacementSnapshot, remainingOnly: boolean, orderedIds: string[] = []) {
  const { data, error } = await supabase.rpc('replace_workout_exercise_atomic', {
    p_workout_exercise_id: workoutExerciseId,
    p_replacement_exercise_id: replacementExerciseId,
    p_expected_exercise_id: snapshot.exerciseId,
    p_remaining_only: remainingOnly,
    p_ordered_workout_exercise_ids: orderedIds,
    p_expected_set_ids: snapshot.setIds,
    p_expected_completed_set_ids: snapshot.completedSetIds,
  });
  if (error) throw error;
  if (typeof data !== 'string') throw new Error('Workout exercise was not replaced');
  return data;
}

export function replaceWorkoutExercise(workoutExerciseId: string, replacementExerciseId: string,
  snapshot: ReplacementSnapshot) {
  return replaceExerciseAtomic(workoutExerciseId, replacementExerciseId, snapshot, false);
}

export function replaceRemainingWorkoutExerciseSets(workoutExerciseId: string, replacementExerciseId: string,
  orderedIds: string[], snapshot: ReplacementSnapshot) {
  return replaceExerciseAtomic(workoutExerciseId, replacementExerciseId, snapshot, true, orderedIds);
}

export async function addWorkoutExerciseToPlan(
  workoutId: string,
  exerciseId: string,
  orderIndex: number,
  defaults = { sets: 3, reps: 10, rpe: null as number | null, rest: 90 }
) {
  const { data: lastExercise, error: lastExerciseError } = await supabase
    .from('workout_exercises')
    .select('order_index')
    .eq('workout_id', workoutId)
    .order('order_index', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (lastExerciseError) throw lastExerciseError;

  const nextOrderIndex = Math.max(
    orderIndex,
    typeof lastExercise?.order_index === 'number' ? lastExercise.order_index + 1 : 0
  );

  const { data: workoutExercise, error: exerciseError } = await supabase.from('workout_exercises').insert({
    workout_id: workoutId,
    exercise_id: exerciseId,
    order_index: nextOrderIndex,
    prescribed_sets: defaults.sets,
    prescribed_reps: defaults.reps,
    prescribed_rpe: defaults.rpe,
    rest_seconds: defaults.rest,
  }).select().maybeSingle();

  if (exerciseError) throw exerciseError;
  if (!workoutExercise) return null;

  if (defaults.sets <= 0) {
    return {
      id: workoutExercise.id as string,
      sets: [],
    };
  }

  const { data: sets, error: setsError } = await supabase.from('workout_exercise_sets').insert(
    Array.from({ length: defaults.sets }, (_, index) => ({
      workout_exercise_id: workoutExercise.id,
      set_number: index + 1,
      weight: 0,
      reps: defaults.reps,
      rpe: defaults.rpe,
      completed: false,
    }))
  ).select();

  if (setsError) {
    await supabase.from('workout_exercises').delete().eq('id', workoutExercise.id);
    throw setsError;
  }

  return {
    id: workoutExercise.id as string,
    sets: (sets as WorkoutSetRecord[]) ?? [],
  };
}

export async function deleteWorkoutExercise(workoutExerciseId: string, remainingWorkoutExerciseIds: string[]) {
  const { error: setsError } = await supabase
    .from('workout_exercise_sets')
    .delete()
    .eq('workout_exercise_id', workoutExerciseId);
  if (setsError) throw setsError;

  const { data: deletedExercise, error: exerciseError } = await supabase
    .from('workout_exercises')
    .delete()
    .eq('id', workoutExerciseId).select('id').maybeSingle();
  if (exerciseError) throw exerciseError;
  if (!deletedExercise) throw new Error('Workout access unavailable');

  await reorderWorkoutExercises(remainingWorkoutExerciseIds);
}

export async function finishWorkout(workoutId: string) {
  const { data, error } = await supabase
    .from('workouts')
    .update({ status: 'completed', completed_at: new Date().toISOString() })
    .eq('id', workoutId)
    .eq('trainer_id', getTrainerId())
    .select('id, status')
    .maybeSingle();
  if (error) throw error;
  if (!data || data.status !== 'completed') throw new Error('Workout completion was not saved');
}

export async function rescheduleWorkout(
  workoutId: string,
  scheduledDate: string,
  scheduledTime?: string | null,
  metadata?: { name?: string }
) {
  const normalizedTime = scheduledTime === undefined
    ? undefined
    : scheduledTime ? `${scheduledTime.substring(0, 5)}:00` : null;

  const { data, error } = await supabase.rpc('reschedule_workout_atomic', {
    p_workout_id: workoutId,
    p_scheduled_date: scheduledDate || null,
    p_scheduled_time: normalizedTime ?? null,
    p_update_time: normalizedTime !== undefined,
    p_name: metadata?.name ?? null,
  });

  if (error) throw error;
  if (typeof data !== 'string') throw new Error('Workout was not rescheduled');
  return data;
}

export async function scheduleEmptyWorkout(clientId: string, scheduledDate: string, scheduledTime: string) {
  await ensureTrainerProfile();
  const trainerId = getTrainerId();
  const { data: workout, error } = await supabase.from('workouts').insert({
    client_id: clientId,
    trainer_id: trainerId,
    name: 'Тренировка',
    status: 'draft',
    scheduled_date: null,
    scheduled_time: null,
  }).select('id').maybeSingle();
  if (error) throw error;
  if (!workout) throw new Error('Workout was not created');

  try {
    return await rescheduleWorkout(workout.id, scheduledDate, scheduledTime);
  } catch (rescheduleError) {
    await supabase.from('workouts').delete().eq('id', workout.id).eq('trainer_id', trainerId);
    throw rescheduleError;
  }
}

export async function unscheduleWorkout(workoutId: string) {
  const { data, error } = await supabase.from('workouts').update({ scheduled_date: null, scheduled_time: null }).eq('id', workoutId).select('id').maybeSingle();
  if (error) throw error;
  if (!data) throw new Error('Workout access unavailable');
}

export async function deleteWorkoutCompletely(workoutId: string) {
  const { data, error } = await supabase
    .from('workouts')
    .delete()
    .eq('id', workoutId)
    .eq('trainer_id', getTrainerId())
    .select('id')
    .maybeSingle();

  if (error) throw error;
  if (!data) throw new Error('Workout was not found or cannot be deleted');
}
