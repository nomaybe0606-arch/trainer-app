import { supabase, ensureTrainerProfile, getTrainerId } from './supabase';
import type { Exercise } from './types';

export type TemplateCategory = 'trainer' | 'client';

export interface TemplateEntryInput {
  exercise: Pick<Exercise, 'id'>;
  sets: number;
  reps: number;
  rpe: number | null;
  rest: number;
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
    const { error: exercisesError } = await supabase.from('workout_template_exercises').insert(
      entries.map((entry, index) => ({
        template_id: template.id,
        exercise_id: entry.exercise.id,
        order_index: index,
        target_sets: entry.sets,
        target_reps: entry.reps,
        target_rpe: entry.rpe,
        rest_seconds: entry.rest,
      }))
    );

    if (exercisesError) {
      await deleteWorkoutTemplate(template.id);
      return { ok: false as const, reason: 'save-failed' as const, error: exercisesError };
    }
  }

  return { ok: true as const, template };
}

export async function deleteWorkoutTemplate(templateId: string) {
  const { error: exercisesError } = await supabase.from('workout_template_exercises').delete().eq('template_id', templateId);
  if (exercisesError) throw exercisesError;

  const { error: templateError } = await supabase.from('workout_templates').delete().eq('id', templateId);
  if (templateError) throw templateError;
}
