-- Atomic replacement, preserving the existing all/remaining set semantics.
-- No table, entitlement, or historical data changes.
CREATE FUNCTION public.replace_workout_exercise_atomic(
  p_workout_exercise_id uuid,
  p_replacement_exercise_id uuid,
  p_expected_exercise_id uuid,
  p_remaining_only boolean,
  p_ordered_workout_exercise_ids uuid[],
  p_expected_set_ids uuid[],
  p_expected_completed_set_ids uuid[]
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog
AS $replace_exercise$
DECLARE
  trainer uuid := auth.uid();
  workout_id_value uuid;
  source public.workout_exercises%ROWTYPE;
  replacement_id uuid;
  source_type text;
  replacement_type text;
  actual_sets uuid[];
  actual_completed uuid[];
BEGIN
  IF trainer IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;
  SELECT x.workout_id INTO workout_id_value
  FROM public.workout_exercises x WHERE x.id = p_workout_exercise_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Workout exercise was not found or is unavailable' USING ERRCODE = 'P0001';
  END IF;
  -- Same lock order as the existing grouped remaining-sets RPC.
  PERFORM 1 FROM public.workouts w WHERE w.id = workout_id_value AND w.trainer_id = trainer FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Workout access expired or unavailable' USING ERRCODE = '42501';
  END IF;
  PERFORM 1 FROM public.workout_exercises x WHERE x.workout_id = workout_id_value ORDER BY x.id FOR UPDATE;
  PERFORM 1 FROM public.workout_exercise_sets s JOIN public.workout_exercises x ON x.id = s.workout_exercise_id
    WHERE x.workout_id = workout_id_value ORDER BY s.id FOR UPDATE OF s;
  SELECT * INTO source FROM public.workout_exercises WHERE id = p_workout_exercise_id;
  IF NOT FOUND OR source.exercise_id IS DISTINCT FROM p_expected_exercise_id THEN
    RAISE EXCEPTION 'Workout exercise changed while replacing sets' USING ERRCODE = '40001';
  END IF;
  SELECT coalesce(array_agg(s.id ORDER BY s.id), ARRAY[]::uuid[]),
    coalesce(array_agg(s.id ORDER BY s.id) FILTER (WHERE s.completed), ARRAY[]::uuid[])
  INTO actual_sets, actual_completed
  FROM public.workout_exercise_sets s WHERE s.workout_exercise_id = source.id;
  IF p_expected_set_ids IS NULL OR p_expected_completed_set_ids IS NULL OR
    actual_sets IS DISTINCT FROM ARRAY(SELECT unnest(p_expected_set_ids) ORDER BY 1) OR
    actual_completed IS DISTINCT FROM ARRAY(SELECT unnest(p_expected_completed_set_ids) ORDER BY 1) THEN
    RAISE EXCEPTION 'Workout sets changed while replacing exercise' USING ERRCODE = '40001';
  END IF;
  SELECT CASE WHEN e.equipment = 'Гантели' AND e.muscle_group NOT IN
    ('Ноги','Ягодичные','Приводящие','Икры','Бицепс бедра','Квадрицепс') AND e.variation_type = 'grip_width'
    THEN 'none' ELSE coalesce(e.variation_type, 'none') END INTO source_type
  FROM public.exercise_library e WHERE e.id = source.exercise_id;
  SELECT CASE WHEN e.equipment = 'Гантели' AND e.muscle_group NOT IN
    ('Ноги','Ягодичные','Приводящие','Икры','Бицепс бедра','Квадрицепс') AND e.variation_type = 'grip_width'
    THEN 'none' ELSE coalesce(e.variation_type, 'none') END INTO replacement_type
  FROM public.exercise_library e WHERE e.id = p_replacement_exercise_id AND
    ((e.trainer_id = trainer AND e.is_custom) OR (e.trainer_id IS NULL AND NOT e.is_custom));
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Replacement exercise is unavailable' USING ERRCODE = '23514';
  END IF;
  IF p_remaining_only IS TRUE THEN
    replacement_id := public.replace_remaining_workout_sets_atomic(
      source.id, p_replacement_exercise_id, p_ordered_workout_exercise_ids);
  ELSIF p_remaining_only IS FALSE THEN
    UPDATE public.workout_exercises SET exercise_id = p_replacement_exercise_id,
      is_substitution = true, original_exercise_id = coalesce(source.original_exercise_id, source.exercise_id)
    WHERE id = source.id;
    replacement_id := source.id;
  ELSE
    RAISE EXCEPTION 'Replacement mode is required' USING ERRCODE = '22023';
  END IF;
  IF source_type IS DISTINCT FROM replacement_type THEN
    UPDATE public.workout_exercise_sets SET variation_value = NULL WHERE workout_exercise_id = replacement_id;
  END IF;
  RETURN replacement_id;
END
$replace_exercise$;
REVOKE ALL ON FUNCTION public.replace_workout_exercise_atomic(uuid,uuid,uuid,boolean,uuid[],uuid[],uuid[])
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.replace_workout_exercise_atomic(uuid,uuid,uuid,boolean,uuid[],uuid[],uuid[])
  TO authenticated;
COMMENT ON FUNCTION public.replace_workout_exercise_atomic(uuid,uuid,uuid,boolean,uuid[],uuid[],uuid[])
  IS 'RLS/entitlement guarded replacement; preserves set IDs and values; incompatible variations clear atomically.';
