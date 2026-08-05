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
}

export interface WorkoutPlanInput {
  workoutId?: string;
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

const fallbackWorkoutName = 'Новая тренировка';

async function syncWorkoutSetCount(workoutExerciseId: string, targetCount: number, entry: WorkoutPlanEntryInput) {
  const normalizedTargetCount = Math.max(0, targetCount);
  const { data: existingSets, error: loadError } = await supabase
    .from('workout_exercise_sets')
    .select('id, set_number')
    .eq('workout_exercise_id', workoutExerciseId)
    .order('set_number');

  if (loadError) throw loadError;

  const sets = existingSets ?? [];

  if (sets.length < normalizedTargetCount) {
    const firstNewSet = sets.length + 1;
    const { error } = await supabase.from('workout_exercise_sets').insert(
      Array.from({ length: normalizedTargetCount - sets.length }, (_, index) => ({
        workout_exercise_id: workoutExerciseId,
        set_number: firstNewSet + index,
        weight: entry.weight ?? 0,
        reps: entry.reps,
        rpe: entry.rpe,
        completed: false,
      }))
    );
    if (error) throw error;
  }

  if (sets.length > normalizedTargetCount) {
    const extraSetIds = sets.slice(normalizedTargetCount).map(set => set.id);
    if (extraSetIds.length > 0) {
      const { error } = await supabase.from('workout_exercise_sets').delete().in('id', extraSetIds);
      if (error) throw error;
    }
  }
}

export async function saveWorkoutPlan(input: WorkoutPlanInput) {
  await ensureTrainerProfile();

  let workoutId = input.workoutId;
  let createdWorkoutId: string | null = null;
  const scheduledTime = input.scheduledTime ? `${input.scheduledTime}:00` : null;

  try {
    if (workoutId && input.scheduledDate && input.scheduledTime) {
      workoutId = await rescheduleWorkout(workoutId, input.scheduledDate, input.scheduledTime);
    }

    if (!workoutId && input.scheduledDate && scheduledTime) {
      const { data: matchingWorkouts, error: matchingWorkoutError } = await supabase
        .from('workouts')
        .select('id, template_id, workout_exercises(id)')
        .eq('trainer_id', getTrainerId())
        .eq('client_id', input.clientId)
        .eq('scheduled_date', input.scheduledDate)
        .eq('scheduled_time', scheduledTime)
        .neq('status', 'completed')
        .order('created_at', { ascending: true });

      if (matchingWorkoutError) throw matchingWorkoutError;

      const emptyScheduledWorkout = (matchingWorkouts ?? []).find(
        workout => workout.template_id === null && (workout.workout_exercises ?? []).length === 0
      );
      workoutId = emptyScheduledWorkout?.id;
      if (!workoutId && (matchingWorkouts ?? []).length > 0) {
        throw new Error('На это время уже назначена заполненная тренировка клиента.');
      }
    }

    if (workoutId) {
      const { error } = await supabase.from('workouts').update({
        name: input.name || fallbackWorkoutName,
        status: 'scheduled',
        template_id: input.templateId ?? null,
        scheduled_date: input.scheduledDate,
        scheduled_time: scheduledTime,
      }).eq('id', workoutId);
      if (error) throw error;
    } else {
      const { data: workout, error } = await supabase.from('workouts').insert({
        client_id: input.clientId,
        trainer_id: getTrainerId(),
        name: input.name || fallbackWorkoutName,
        status: 'scheduled',
        template_id: input.templateId ?? null,
        scheduled_date: input.scheduledDate,
        scheduled_time: scheduledTime,
      }).select().maybeSingle();
      if (error) throw error;
      workoutId = workout?.id;
      createdWorkoutId = workoutId ?? null;
    }

    if (!workoutId) return null;

    const { data: previousExercises, error: previousError } = await supabase
      .from('workout_exercises')
      .select('id')
      .eq('workout_id', workoutId);

    if (previousError) throw previousError;

    const previousExerciseRows = previousExercises ?? [];
    for (const [index, exercise] of previousExerciseRows.entries()) {
      const { error } = await supabase
        .from('workout_exercises')
        .update({ order_index: -(index + 1) })
        .eq('id', exercise.id);
      if (error) throw error;
    }

    const previousIds = new Set(previousExerciseRows.map(exercise => exercise.id));
    const keptIds = new Set<string>();

    for (let index = 0; index < input.entries.length; index++) {
      const entry = input.entries[index]!;
      let workoutExerciseId = entry.workoutExerciseId;

      if (workoutExerciseId && previousIds.has(workoutExerciseId)) {
        const { error } = await supabase.from('workout_exercises').update({
          exercise_id: entry.exercise.id,
          order_index: index,
          prescribed_sets: entry.sets,
          prescribed_reps: entry.reps,
          prescribed_rpe: entry.rpe,
          rest_seconds: entry.rest,
        }).eq('id', workoutExerciseId);
        if (error) throw error;
      } else {
        const { data: workoutExercise, error } = await supabase.from('workout_exercises').insert({
          workout_id: workoutId,
          exercise_id: entry.exercise.id,
          order_index: index,
          prescribed_sets: entry.sets,
          prescribed_reps: entry.reps,
          prescribed_rpe: entry.rpe,
          rest_seconds: entry.rest,
        }).select().maybeSingle();
        if (error) throw error;
        workoutExerciseId = workoutExercise?.id;
      }

      if (workoutExerciseId) {
        keptIds.add(workoutExerciseId);
        await syncWorkoutSetCount(workoutExerciseId, entry.sets, entry);
      }
    }

    const removedIds = [...previousIds].filter(id => !keptIds.has(id));
    for (const removedId of removedIds) {
      const { error: setsError } = await supabase.from('workout_exercise_sets').delete().eq('workout_exercise_id', removedId);
      if (setsError) throw setsError;

      const { error: exerciseError } = await supabase.from('workout_exercises').delete().eq('id', removedId);
      if (exerciseError) throw exerciseError;
    }

    if (input.entries.length > 0 && keptIds.size !== input.entries.length) {
      throw new Error('Workout was saved without all exercises');
    }

    return workoutId;
  } catch (err) {
    if (createdWorkoutId) {
      try {
        await deleteWorkoutCompletely(createdWorkoutId);
      } catch (cleanupError) {
        console.error('Rollback empty workout error:', cleanupError);
      }
    }
    throw err;
  }
}

export async function saveWorkoutSets(sets: WorkoutSetInput[]) {
  for (const set of sets) {
    const { error } = await supabase.from('workout_exercise_sets').update({
      weight: set.weight,
      reps: set.reps,
      rpe: set.rpe,
      variation_value: set.variation_value,
      completed: set.completed,
    }).eq('id', set.id);
    if (error) throw error;
  }
}

export async function updateWorkoutSetValue(
  setId: string,
  field: WorkoutSetMutableField,
  value: number | boolean | ExerciseVariationValue | null
) {
  let lastError: unknown;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const { error } = await supabase
      .from('workout_exercise_sets')
      .update({ [field]: value })
      .eq('id', setId);
    if (!error) return;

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
  const { error } = await supabase
    .from('workout_exercises')
    .update({ prescribed_sets: setCount })
    .eq('id', workoutExerciseId);
  if (error) throw error;
}

export async function deleteWorkoutSet(setId: string, workoutExerciseId: string, nextSetCount: number) {
  const { error } = await supabase
    .from('workout_exercise_sets')
    .delete()
    .eq('id', setId);
  if (error) throw error;

  await updateWorkoutExerciseSetCount(workoutExerciseId, nextSetCount);
}

export async function reorderWorkoutExercises(workoutExerciseIds: string[]) {
  for (const [index, id] of workoutExerciseIds.entries()) {
    const { error } = await supabase
      .from('workout_exercises')
      .update({ order_index: -(index + 1) })
      .eq('id', id);
    if (error) throw error;
  }

  for (const [index, id] of workoutExerciseIds.entries()) {
    const { error } = await supabase
      .from('workout_exercises')
      .update({ order_index: index })
      .eq('id', id);
    if (error) throw error;
  }
}

export async function replaceWorkoutExercise(
  workoutExerciseId: string,
  replacementExerciseId: string,
  currentExerciseId: string,
) {
  const { data: current, error: loadError } = await supabase
    .from('workout_exercises')
    .select('original_exercise_id')
    .eq('id', workoutExerciseId)
    .maybeSingle();
  if (loadError) throw loadError;

  const { error } = await supabase
    .from('workout_exercises')
    .update({
      exercise_id: replacementExerciseId,
      is_substitution: true,
      original_exercise_id: current?.original_exercise_id ?? currentExerciseId,
    })
    .eq('id', workoutExerciseId);
  if (error) throw error;
}

export async function replaceRemainingWorkoutExerciseSets(
  workoutExerciseId: string,
  replacementExerciseId: string,
  orderedWorkoutExerciseIds: string[],
) {
  const { data: original, error: originalError } = await supabase
    .from('workout_exercises')
    .select('workout_id, exercise_id, prescribed_sets, prescribed_reps, prescribed_rpe, rest_seconds, notes, order_index')
    .eq('id', workoutExerciseId)
    .maybeSingle();
  if (originalError) throw originalError;
  if (!original) throw new Error('Workout exercise was not found');

  const { data: originalSets, error: setsError } = await supabase
    .from('workout_exercise_sets')
    .select('id, set_number, completed')
    .eq('workout_exercise_id', workoutExerciseId)
    .order('set_number');
  if (setsError) throw setsError;
  const remainingSets = (originalSets ?? []).filter(set => !set.completed);
  if (!remainingSets?.length) throw new Error('There are no remaining sets to replace');

  const { data: allExercises, error: orderError } = await supabase
    .from('workout_exercises')
    .select('order_index')
    .eq('workout_id', original.workout_id);
  if (orderError) throw orderError;
  const temporaryOrder = Math.min(-1000, ...(allExercises ?? []).map(item => Number(item.order_index) - 1));

  const { data: replacement, error: insertError } = await supabase
    .from('workout_exercises')
    .insert({
      workout_id: original.workout_id,
      exercise_id: replacementExerciseId,
      order_index: temporaryOrder,
      prescribed_sets: remainingSets.length,
      prescribed_reps: original.prescribed_reps,
      prescribed_rpe: original.prescribed_rpe,
      rest_seconds: original.rest_seconds,
      notes: original.notes ?? '',
      is_substitution: true,
      original_exercise_id: original.exercise_id,
    })
    .select('id')
    .single();
  if (insertError) throw insertError;

  try {
    const remainingIds = remainingSets.map(set => set.id);
    const { error: moveError } = await supabase
      .from('workout_exercise_sets')
      .update({ workout_exercise_id: replacement.id })
      .in('id', remainingIds);
    if (moveError) throw moveError;

    const { data: completedSets, error: completedError } = await supabase
      .from('workout_exercise_sets')
      .select('id')
      .eq('workout_exercise_id', workoutExerciseId)
      .order('set_number');
    if (completedError) throw completedError;

    for (const [index, set] of (completedSets ?? []).entries()) {
      const { error } = await supabase.from('workout_exercise_sets').update({ set_number: index + 1 }).eq('id', set.id);
      if (error) throw error;
    }
    for (const [index, set] of remainingSets.entries()) {
      const { error } = await supabase.from('workout_exercise_sets').update({ set_number: index + 1 }).eq('id', set.id);
      if (error) throw error;
    }

    const { error: originalCountError } = await supabase
      .from('workout_exercises')
      .update({ prescribed_sets: completedSets?.length ?? 0 })
      .eq('id', workoutExerciseId);
    if (originalCountError) throw originalCountError;

    const sourceIndex = orderedWorkoutExerciseIds.indexOf(workoutExerciseId);
    const nextOrder = [...orderedWorkoutExerciseIds];
    nextOrder.splice(sourceIndex >= 0 ? sourceIndex + 1 : nextOrder.length, 0, replacement.id);
    await reorderWorkoutExercises(nextOrder);
    return replacement.id as string;
  } catch (error) {
    await supabase.from('workout_exercise_sets').update({ workout_exercise_id: workoutExerciseId }).eq('workout_exercise_id', replacement.id);
    for (const set of originalSets ?? []) {
      await supabase.from('workout_exercise_sets').update({ set_number: set.set_number }).eq('id', set.id);
    }
    await supabase.from('workout_exercises').update({ prescribed_sets: original.prescribed_sets }).eq('id', workoutExerciseId);
    await supabase.from('workout_exercises').delete().eq('id', replacement.id);
    await reorderWorkoutExercises(orderedWorkoutExerciseIds);
    throw error;
  }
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

  const { error: exerciseError } = await supabase
    .from('workout_exercises')
    .delete()
    .eq('id', workoutExerciseId);
  if (exerciseError) throw exerciseError;

  await reorderWorkoutExercises(remainingWorkoutExerciseIds);
}

export async function finishWorkout(workoutId: string, sets: WorkoutSetInput[]) {
  await saveWorkoutSets(sets);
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
  const trainerId = getTrainerId();
  const normalizedDate = scheduledDate || null;
  const normalizedTime = scheduledTime === undefined
    ? undefined
    : scheduledTime ? `${scheduledTime.substring(0, 5)}:00` : null;

  const { data: source, error: sourceError } = await supabase
    .from('workouts')
    .select('id, client_id, name, status, template_id, scheduled_time, workout_exercises(id)')
    .eq('id', workoutId)
    .eq('trainer_id', trainerId)
    .maybeSingle();
  if (sourceError) throw sourceError;
  if (!source) throw new Error('Workout not found');

  const effectiveTime = normalizedTime === undefined ? source.scheduled_time : normalizedTime;
  if (normalizedDate && effectiveTime && source.status !== 'completed') {
    const { data: matches, error: matchesError } = await supabase
      .from('workouts')
      .select('id, name, status, template_id, workout_exercises(id)')
      .eq('trainer_id', trainerId)
      .eq('client_id', source.client_id)
      .eq('scheduled_date', normalizedDate)
      .eq('scheduled_time', effectiveTime)
      .neq('id', workoutId)
      .neq('status', 'completed')
      .order('created_at', { ascending: true });
    if (matchesError) throw matchesError;

    const sourceHasExercises = (source.workout_exercises ?? []).length > 0;
    const mergeTarget = (matches ?? []).find(match => {
      const targetHasExercises = (match.workout_exercises ?? []).length > 0;
      return !sourceHasExercises || !targetHasExercises;
    });

    if (mergeTarget) {
      const targetHasExercises = (mergeTarget.workout_exercises ?? []).length > 0;

      if (!targetHasExercises) {
        if (sourceHasExercises) {
          const { error: moveError } = await supabase
            .from('workout_exercises')
            .update({ workout_id: mergeTarget.id })
            .eq('workout_id', workoutId);
          if (moveError) throw moveError;
        }

        const { error: targetError } = await supabase
          .from('workouts')
          .update({
            name: metadata?.name ?? source.name,
            status: source.status,
            template_id: source.template_id,
          })
          .eq('id', mergeTarget.id)
          .eq('trainer_id', trainerId);
        if (targetError) throw targetError;
      } else if (metadata?.name && targetHasExercises) {
        const { error: nameError } = await supabase
          .from('workouts')
          .update({ name: metadata.name })
          .eq('id', mergeTarget.id)
          .eq('trainer_id', trainerId);
        if (nameError) throw nameError;
      }

      const { error: deleteError } = await supabase
        .from('workouts')
        .delete()
        .eq('id', workoutId)
        .eq('trainer_id', trainerId);
      if (deleteError) throw deleteError;
      return mergeTarget.id as string;
    }

    if ((matches ?? []).length > 0) {
      throw new Error('На это время уже назначена заполненная тренировка клиента.');
    }
  }

  const update: { scheduled_date: string | null; scheduled_time?: string | null; name?: string } = {
    scheduled_date: normalizedDate,
  };
  if (normalizedTime !== undefined) update.scheduled_time = normalizedTime;
  if (metadata?.name) update.name = metadata.name;
  const { error } = await supabase.from('workouts').update(update).eq('id', workoutId).eq('trainer_id', trainerId);
  if (error) throw error;
  return workoutId;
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
  const { error } = await supabase.from('workouts').update({ scheduled_date: null, scheduled_time: null }).eq('id', workoutId);
  if (error) throw error;
}

export async function deleteWorkoutCompletely(workoutId: string) {
  const { data: exercises, error: loadError } = await supabase
    .from('workout_exercises')
    .select('id')
    .eq('workout_id', workoutId);

  if (loadError) throw loadError;

  for (const exercise of exercises ?? []) {
    const { error } = await supabase.from('workout_exercise_sets').delete().eq('workout_exercise_id', exercise.id);
    if (error) throw error;
  }

  const { error: exercisesError } = await supabase.from('workout_exercises').delete().eq('workout_id', workoutId);
  if (exercisesError) throw exercisesError;

  const { error: workoutError } = await supabase.from('workouts').delete().eq('id', workoutId);
  if (workoutError) throw workoutError;
}
