import { listAccessibleClients, getAccessibleClient } from './clientAccess';
import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { supabase, getTrainerId, getTrainerProfile } from './supabase';
import type { Exercise, WorkoutExercise, WorkoutSet, WorkoutTemplate, ProgressionSuggestion } from './types';
import { isInverseWeightEquipment } from './progression';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { repairMojibakeRecord } from './textEncoding';
import { hasProPersonalization } from './subscriptionConfig';
import { catalogLoadState, retryCatalogRead } from './catalogLoadState';

export const trainerProfileQueryKey = (trainerId: string) => ['trainer-profile', trainerId] as const;
export const activeClientsQueryKey = (trainerId: string) => ['clients', trainerId, 'active'] as const;
export const clientDetailQueryKey = (trainerId: string, clientId: string) =>
  ['clients', trainerId, 'detail', clientId] as const;
export const clientWorkoutsQueryKey = (trainerId: string, clientId: string) =>
  ['workouts', trainerId, 'client', clientId] as const;
export const dashboardDayWorkoutsQueryKey = (trainerId: string, date: string) =>
  ['workouts', trainerId, 'day', date, 'draft-scheduled-completed'] as const;
export const dashboardMonthWorkoutsQueryKey = (trainerId: string, yearMonth: string) =>
  ['workouts', trainerId, 'month', yearMonth, 'draft-scheduled-completed'] as const;
export const scheduleSlotsQueryKey = (trainerId: string, clientId: string) =>
  ['workouts', trainerId, 'schedule-slots', clientId] as const;
export const exerciseCatalogQueryKey = (trainerId: string) => ['exercises', trainerId, 'catalog'] as const;
export const hiddenExerciseIdsQueryKey = (trainerId: string) => ['exercises', trainerId, 'hidden-ids'] as const;
export const favoriteExerciseIdsQueryKey = (trainerId: string) => ['exercises', trainerId, 'favorite-ids'] as const;
export const templateCatalogQueryKey = (trainerId: string) => ['templates', trainerId, 'catalog'] as const;

export function useTrainerProfile() {
  const trainerId = getTrainerId();
  const { data = null, isLoading, error } = useQuery({
    queryKey: trainerProfileQueryKey(trainerId),
    queryFn: async () => {
      const profile = await getTrainerProfile();
      return profile?.id === trainerId ? profile : null;
    },
    enabled: Boolean(trainerId),
    staleTime: 15 * 60_000,
    retry: false,
  });

  return { profile: data, loading: isLoading, error };
}

export function useClients(includeLocked = false) {
  const trainerId = getTrainerId();
  const { data = [], isLoading, refetch, error } = useQuery({
    queryKey: activeClientsQueryKey(trainerId),
    staleTime: 2.5 * 60_000,
    refetchInterval: 30_000,
    queryFn: async () => {
      return listAccessibleClients();
    },
  });

  return {
    clients: includeLocked ? data : data.filter(client => !client.access_locked),
    error,
    loading: isLoading,
    reload: refetch,
  };
}

export function useClient(clientId: string | null) {
  const trainerId = getTrainerId();
  const { data = null, isLoading, refetch } = useQuery({
    queryKey: clientDetailQueryKey(trainerId, clientId ?? ''),
    enabled: Boolean(clientId),
    staleTime: 3 * 60_000,
    retry: false,
    queryFn: async () => {
      return getAccessibleClient(clientId!);
    },
  });

  return { client: data, loading: isLoading, reload: refetch };
}

export function useClientWorkouts(clientId: string | null) {
  const trainerId = getTrainerId();
  const { data = [], isLoading, error, refetch } = useQuery({
    queryKey: clientWorkoutsQueryKey(trainerId, clientId ?? ''),
    enabled: !!clientId,
    staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('workouts')
        .select('*')
        .eq('client_id', clientId!)
        .eq('trainer_id', trainerId)
        .order('scheduled_date', { ascending: false });

      if (error) throw error;
      return data ?? [];
    },
  });

  return {
    workouts: data,
    loading: isLoading,
    error,
    reload: refetch,
  };
}

export function useRecentWorkouts() {
  const trainerId = getTrainerId();
  return useQuery({
    queryKey: ['workouts', trainerId],
    queryFn: async () => {
      const { data } = await supabase
        .from('workouts')
        .select('*, client:clients(first_name, last_name)')
        .eq('trainer_id', trainerId)
        .order('created_at', { ascending: false })
        .limit(8);

      return data ?? [];
    },
  });
}

export function useExercises() {
  const trainerId = getTrainerId();
  const queryClient = useQueryClient();
  const catalogQuery = useQuery({
    queryKey: exerciseCatalogQueryKey(trainerId),
    enabled: Boolean(trainerId),
    staleTime: 30 * 60_000,
    retry: retryCatalogRead,
    refetchOnReconnect: true,
    queryFn: async () => {
      const exerciseRows: Exercise[] = [];
      let offset = 0;
      let total: number | null = null;
      const pageSize = 100;

      do {
        const { data, error, count } = await supabase
          .from('exercise_library')
          .select('*', { count: 'exact' })
          .or(`trainer_id.eq.${trainerId},is_custom.eq.false`)
          .eq('is_archived', false)
          .order('name')
          .order('id')
          .range(offset, offset + pageSize - 1);

        if (error) throw error;

        const page = (data as Exercise[] | null) ?? [];
        exerciseRows.push(...page);
        total = count;
        offset += page.length;

        if (page.length === 0) break;
      } while (total == null || exerciseRows.length < total);

      const repairedExercises = exerciseRows.map(exercise => {
        const repaired = repairMojibakeRecord(exercise, ['name', 'muscle_group', 'category', 'equipment', 'pattern', 'goal', 'notes']);
        return {
          ...repaired,
          muscle_group: repaired.muscle_group === 'Rear Delts' ? 'Плечи' : repaired.muscle_group,
        };
      });
      return repairedExercises;
    },
  });
  const hiddenQuery = useQuery({
    queryKey: hiddenExerciseIdsQueryKey(trainerId),
    enabled: Boolean(trainerId),
    staleTime: 5 * 60_000,
    retry: retryCatalogRead,
    refetchOnReconnect: true,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('trainer_hidden_exercises')
        .select('exercise_id')
        .eq('trainer_id', trainerId);
      if (error) throw error;
      return (data ?? []).map(row => row.exercise_id);
    },
  });
  const { exercises, hiddenExercises, legacyExercises } = useMemo(() => {
    const catalog = (catalogQuery.data ?? []).filter(exercise => exercise.is_custom || !exercise.catalog_meta?.hidden);
    const hiddenIds = new Set(hiddenQuery.data ?? []);
    return {
      exercises: catalog.filter(exercise => !hiddenIds.has(exercise.id)),
      hiddenExercises: catalog.filter(exercise => hiddenIds.has(exercise.id)),
      legacyExercises: (catalogQuery.data ?? []).filter(exercise => !exercise.is_custom && exercise.catalog_meta?.hidden),
    };
  }, [catalogQuery.data, hiddenQuery.data]);

  const hideExercise = useCallback(async (exerciseId: string) => {
    const { error } = await supabase.from('trainer_hidden_exercises').upsert({ trainer_id: getTrainerId(), exercise_id: exerciseId });
    if (error) throw error;
    queryClient.setQueryData<string[]>(hiddenExerciseIdsQueryKey(trainerId), current =>
      current?.includes(exerciseId) ? current : [...(current ?? []), exerciseId],
    );
  }, [queryClient, trainerId]);
  const showExercise = useCallback(async (exerciseId: string) => {
    const { error } = await supabase.from('trainer_hidden_exercises').delete()
      .eq('trainer_id', getTrainerId()).eq('exercise_id', exerciseId);
    if (error) throw error;
    queryClient.setQueryData<string[]>(hiddenExerciseIdsQueryKey(trainerId), current =>
      (current ?? []).filter(id => id !== exerciseId),
    );
  }, [queryClient, trainerId]);
  return {
    exercises,
    hiddenExercises,
    legacyExercises,
    loading: catalogQuery.isLoading || hiddenQuery.isLoading,
    catalogState: catalogLoadState(catalogQuery, hiddenQuery, Boolean(trainerId)),
    retryCatalog: () => { void Promise.all([catalogQuery.refetch(), hiddenQuery.refetch()]); },
    reload: catalogQuery.refetch,
    hideExercise,
    showExercise,
  };
}

export function useFavoriteExercises() {
  const trainerId = getTrainerId();
  const pro = hasProPersonalization(trainerId);
  const queryClient = useQueryClient();
  const pendingIds = useRef(new Set<string>());
  const query = useQuery({
    queryKey: favoriteExerciseIdsQueryKey(trainerId),
    enabled: Boolean(trainerId) && hasProPersonalization(trainerId),
    retry: false,
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.from('trainer_favorite_exercises')
        .select('exercise_id').eq('trainer_id', trainerId);
      if (error) throw error;
      return (data ?? []).map(row => row.exercise_id);
    },
  });
  const favoriteIds = useMemo(() => new Set(pro ? query.data ?? [] : []), [query.data, pro]);
  const toggleFavorite = useCallback(async (exerciseId: string) => {
    if (!trainerId || !hasProPersonalization(trainerId) || pendingIds.current.has(exerciseId)) return;
    pendingIds.current.add(exerciseId);
    try {
      const isFavorite = (queryClient.getQueryData<string[]>(favoriteExerciseIdsQueryKey(trainerId)) ?? []).includes(exerciseId);
      const result = isFavorite
        ? await supabase.from('trainer_favorite_exercises').delete().eq('trainer_id', trainerId).eq('exercise_id', exerciseId)
        : await supabase.from('trainer_favorite_exercises').insert({ trainer_id: trainerId, exercise_id: exerciseId });
      if (result.error) throw result.error;
      queryClient.setQueryData<string[]>(favoriteExerciseIdsQueryKey(trainerId), current =>
        isFavorite ? (current ?? []).filter(id => id !== exerciseId) : [...new Set([...(current ?? []), exerciseId])]
      );
    } finally {
      pendingIds.current.delete(exerciseId);
    }
  }, [queryClient, trainerId]);
  return { favoriteIds, toggleFavorite, loading: query.isLoading, error: query.error };
}

export function useTemplates() {
  const trainerId = getTrainerId();
  const { data = [], isLoading, refetch } = useQuery({
    queryKey: templateCatalogQueryKey(trainerId),
    enabled: Boolean(trainerId),
    staleTime: 7 * 60_000,
    retry: false,
    queryFn: async () => {
      const { data: trainerTpls } = await supabase.from('workout_templates').select('*')
        .eq('trainer_id', trainerId).order('name');
      const { data: globalTpls } = await supabase.from('workout_templates').select('*')
        .or('is_global.eq.true,category.eq.global').order('name');

      const all = [...(trainerTpls ?? []), ...(globalTpls ?? [])]
        .map(template => repairMojibakeRecord(template as WorkoutTemplate, ['name', 'description', 'category']));
      const seen = new Set<string>();
      return all.filter(t => { if (seen.has(t.id)) return false; seen.add(t.id); return true; });
    },
  });
  return { templates: data, loading: isLoading, reload: refetch };
}

export function useWorkoutExercises(workoutId: string | null) {
  const [exercises, setExercises] = useState<WorkoutExercise[]>([]);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    if (!workoutId) { setExercises([]); setLoading(false); return; }
    supabase.from('workout_exercises').select('*, exercise:exercise_library!workout_exercises_exercise_id_fkey(*)')
      .eq('workout_id', workoutId).order('order_index')
      .then(({ data }) => { setExercises((data as any) ?? []); setLoading(false); });
  }, [workoutId]);
  return { exercises, loading };
}

export function useWorkoutSets(workoutExerciseId: string | null) {
  const [sets, setSets] = useState<WorkoutSet[]>([]);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    if (!workoutExerciseId) { setSets([]); setLoading(false); return; }
    supabase.from('workout_exercise_sets').select('*')
      .eq('workout_exercise_id', workoutExerciseId).order('set_number')
      .then(({ data }) => { setSets(data ?? []); setLoading(false); });
  }, [workoutExerciseId]);
  return { sets, loading };
}

// PROGRESSION ENGINE: "AI that learns your coaching style, but never replaces your decisions"
// Uses: RAG (past data retrieval) + trainer model (statistics) + rules guardrails

const TRAINER_MODEL = {
  typical_weight_jump: 2.5,
  preferred_rep_ranges: { Compound: [5, 12], Isolation: [8, 15] } as Record<string, [number, number]>,
  rpe_style: true,
};

export async function getProgressionSuggestions(
  clientId: string,
  exerciseIds: string[]
): Promise<ProgressionSuggestion[]> {
  const model = TRAINER_MODEL;
  const suggestions: ProgressionSuggestion[] = [];

  const { data: completedWorkouts } = await supabase.from('workouts').select('id')
    .eq('client_id', clientId).eq('trainer_id', getTrainerId()).eq('status', 'completed');
  if (!completedWorkouts?.length) return suggestions;

  const workoutIds = completedWorkouts.map(w => w.id);

  for (const exerciseId of exerciseIds) {
    const { data: lastExercises } = await supabase.from('workout_exercises').select('*')
      .eq('exercise_id', exerciseId).in('workout_id', workoutIds)
      .limit(1);
    if (!lastExercises?.length) continue;
    // The existing recommendation algorithm is repetition-based. Time records
    // remain in history but must not enter that algorithm as zero repetitions.
    if (lastExercises[0].measurement_type === 'time') continue;

    const { data: lastSets } = await supabase.from('workout_exercise_sets').select('weight, reps, rpe, variation_value')
      .eq('workout_exercise_id', lastExercises[0]!.id).order('set_number');
    if (!lastSets?.length) continue;

    const avgWeight = lastSets.reduce((s, v) => s + Number(v.weight), 0) / lastSets.length;
    const avgReps = lastSets.reduce((s, v) => s + v.reps, 0) / lastSets.length;
    const rpes = lastSets.filter(s => s.rpe);
    const avgRpe = rpes.length ? rpes.reduce((s, v) => s + Number(v.rpe), 0) / rpes.length : 0;

    const { data: exData } = await supabase.from('exercise_library').select('name, category, equipment')
      .eq('id', exerciseId).maybeSingle();
    if (!exData) continue;

    const category = exData.category as string;
    const repRange = model.preferred_rep_ranges[category] ?? [6, 12];
    const maxJump = model.typical_weight_jump;
    const inverseWeight = isInverseWeightEquipment(exData.equipment);

    let suggestedWeight = avgWeight;
    let suggestedReps = Math.round(avgReps);
    let reasoning = '';
    let confidence: 'high' | 'medium' | 'low' = 'medium';

    if (avgRpe <= 7) {
      suggestedWeight = inverseWeight ? Math.max(0, avgWeight - maxJump) : avgWeight + maxJump;
      reasoning = inverseWeight
        ? `Manageable session (avg RPE ${avgRpe.toFixed(1)}). Reduce assistance by ${maxJump}kg.`
        : `Manageable session (avg RPE ${avgRpe.toFixed(1)}). Typical step: +${maxJump}kg.`;
      confidence = 'high';
    } else if (avgRpe <= 8.5) {
      if (avgReps >= repRange[1]!) {
        suggestedWeight = inverseWeight ? Math.max(0, avgWeight - maxJump) : avgWeight + maxJump;
        suggestedReps = repRange[0]!;
        reasoning = inverseWeight
          ? `Hit top of rep range at RPE ${avgRpe.toFixed(1)}. Reduce assistance, reset reps.`
          : `Hit top of rep range at RPE ${avgRpe.toFixed(1)}. Add weight, drop reps.`;
        confidence = 'high';
      } else {
        suggestedReps = Math.min(Math.round(avgReps) + 1, repRange[1]!);
        reasoning = `RPE ${avgRpe.toFixed(1)} in range. Same weight, push for more reps.`;
      }
    } else {
      reasoning = `High effort (RPE ${avgRpe.toFixed(1)}). Hold weight, prioritize quality.`;
      confidence = 'low';
    }

    // Guardrail: cap jumps
    if (!inverseWeight && suggestedWeight > avgWeight + maxJump * 2) {
      suggestedWeight = avgWeight + maxJump;
      reasoning += ' [Safety cap applied]';
    }
    if (inverseWeight && suggestedWeight < Math.max(0, avgWeight - maxJump * 2)) {
      suggestedWeight = Math.max(0, avgWeight - maxJump);
      reasoning += ' [Assistance reduction cap applied]';
    }

    suggestions.push({
      exerciseId, exerciseName: exData.name,
      lastWeight: Math.round(avgWeight * 10) / 10, lastReps: Math.round(avgReps),
      lastVariationValue: ([...lastSets].reverse().find(set => set.variation_value)?.variation_value ?? null) as ProgressionSuggestion['lastVariationValue'],
      suggestedWeight: Math.round(suggestedWeight * 10) / 10, suggestedReps,
      reasoning, confidence,
    });
  }
  return suggestions;
}
