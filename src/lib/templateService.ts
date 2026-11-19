import { supabase, ensureTrainerProfile, getTrainerId } from './supabase';
import type { Exercise } from './types';
import { measurementTypeOf, weightUnitOf, type ExerciseMeasurement } from './exerciseMeasurements';
import { requireMeasurementContract } from './workoutService';

export type TemplateCategory = 'trainer' | 'client';

export interface TemplateEntryInput extends ExerciseMeasurement {
  weight?: number|null;
  exercise: Pick<Exercise, 'id'>;
  sets: number;
  reps: number;
  rpe: number | null;
  rest: number;
  groupId?: string | null;
  groupOrder?: number | null;
}

export async function clientTemplateNameExists(clientId: string, name: string) {
  const { data, error } = await supabase
    .from('workout_templates')
    .select('id')
    .eq('trainer_id', getTrainerId())
    .eq('category', 'client')
    .eq('client_id', clientId)
    .ilike('name', name.trim())
    .limit(1);

  if (error) throw error;

  return Boolean(data?.length);
}

async function trainerTemplateNameExists(name: string) {
  const { data, error } = await supabase
    .from('workout_templates')
    .select('id')
    .eq('trainer_id', getTrainerId())
    .eq('category', 'trainer')
    .is('client_id', null)
    .ilike('name', name.trim())
    .limit(1);

  if (error) throw error;

  return Boolean(data?.length);
}

export async function createWorkoutTemplate(
  name: string,
  category: TemplateCategory,
  entries: TemplateEntryInput[],
  clientId?: string
) {
  await ensureTrainerProfile();
  const extended = entries.some(entry=>entry.measurementType==='time'||entry.weightUnit==='lb'||entry.weight!=null);
  if (extended) await requireMeasurementContract();

  if (category === 'client' && clientId && await clientTemplateNameExists(clientId, name)) {
    return { ok: false as const, reason: 'duplicate-name' as const };
  }

  if (category === 'trainer' && await trainerTemplateNameExists(name)) {
    return { ok: false as const, reason: 'duplicate-name' as const };
  }

  const { data: template, error } = await supabase.from('workout_templates').insert({
    trainer_id: getTrainerId(),
    name: name.trim(),
    description: category === 'client' ? 'Шаблон клиента' : 'Мой шаблон',
    category,
    client_id: clientId || null,
  }).select().maybeSingle();

  if (error || !template) {
    return { ok: false as const, reason: 'save-failed' as const, error };
  }

  if (entries.length > 0) {
    const groupedEntries = new Map<string, TemplateEntryInput[]>();
    entries.forEach(entry => {
      if (!entry.groupId) return;
      const group = groupedEntries.get(entry.groupId) ?? [];
      group.push(entry);
      groupedEntries.set(entry.groupId, group);
    });
    const templateGroupIds = new Map<string, string>();
    const groups = [...groupedEntries].filter(([, members]) => members.length >= 2);
    if (groups.length > 0) {
      groups.forEach(([groupId]) => templateGroupIds.set(groupId, crypto.randomUUID()));
      const { error: groupsError } = await supabase.from('workout_template_exercise_groups').insert(
        groups.map(([groupId]) => ({
          id: templateGroupIds.get(groupId),
          template_id: template.id,
          rest_between_exercises_seconds: 0,
          rest_between_rounds_seconds: 90,
        })),
      );
      if (groupsError) {
        await deleteWorkoutTemplate(template.id);
        return { ok: false as const, reason: 'save-failed' as const, error: groupsError };
      }
    }
    const { error: exercisesError } = await supabase.from('workout_template_exercises').insert(
      entries.map((entry, index) => ({
        template_id: template.id,
        exercise_id: entry.exercise.id,
        order_index: index,
        target_sets: entry.sets,
        target_reps: entry.reps,
        ...(extended ? {weight_unit:weightUnitOf(entry.weightUnit),measurement_type:measurementTypeOf(entry.measurementType),target_weight:entry.weight??null,target_duration_seconds:entry.durationSeconds??null} : {}),
        target_rpe: entry.rpe,
        rest_seconds: entry.rest,
        group_id: entry.groupId ? templateGroupIds.get(entry.groupId) ?? null : null,
        group_order: entry.groupId ? entry.groupOrder ?? null : null,
      }))
    );

    if (exercisesError) {
      await deleteWorkoutTemplate(template.id);
      return { ok: false as const, reason: 'save-failed' as const, error: exercisesError };
    }
  }

  return { ok: true as const, template };
}

export async function deleteWorkoutTemplate(templateId: string, clientId?: string) {
  let query = supabase
    .from('workout_templates')
    .delete()
    .eq('id', templateId)
    .eq('trainer_id', getTrainerId());

  if (clientId) {
    query = query.eq('category', 'client').eq('client_id', clientId);
  }

  const { data, error } = await query.select('id').maybeSingle();
  if (error) throw error;
  if (!data) throw new Error('Template was not found or cannot be deleted');
}
