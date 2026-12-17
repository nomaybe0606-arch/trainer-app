-- M48. Allow explicit per-set plan edits on uncompleted rows inside the
-- existing revisioned, idempotent workout transaction. No data rewrite.
DO $migration$
DECLARE definition text;
        old_guard text := 'WHERE v.workout_exercise_id=ex.id AND v.set_number=seed.ord AND NOT(v.id=ANY(COALESCE(old_sets,ARRAY[]::uuid[])))';
        new_guard text := 'WHERE v.workout_exercise_id=ex.id AND v.set_number=seed.ord AND (NOT(v.id=ANY(COALESCE(old_sets,ARRAY[]::uuid[]))) OR v.completed=false)';
BEGIN
  definition := pg_get_functiondef('public.mutate_workout_atomic(uuid,uuid,uuid,text,jsonb)'::regprocedure);
  IF position(old_guard IN definition)=0 THEN
    RAISE EXCEPTION 'Unexpected workout command baseline. Migration stopped.';
  END IF;
  EXECUTE replace(definition, old_guard, new_guard);
END $migration$;

CREATE FUNCTION public.workout_repeat_contract() RETURNS integer
LANGUAGE plpgsql STABLE SET search_path=pg_catalog AS $function$
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authentication required' USING ERRCODE='42501'; END IF;
  RETURN 1;
END $function$;
REVOKE ALL ON FUNCTION public.workout_repeat_contract() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.workout_repeat_contract() TO authenticated;
