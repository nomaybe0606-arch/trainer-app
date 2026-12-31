-- Local candidate: preserve completed source commentary; new remaining-sets replacement starts with no exercise note.
-- Existing ownership, entitlement checks, transaction and set identities are preserved.
-- Do not apply to production until separately approved.
CREATE OR REPLACE FUNCTION public.replace_remaining_workout_sets_atomic(
 p_workout_exercise_id uuid,p_replacement_exercise_id uuid,p_ordered_workout_exercise_ids uuid[])
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE wid uuid; replacement uuid;
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authentication required' USING ERRCODE='42501'; END IF;
 SELECT x.workout_id INTO wid FROM public.workout_exercises x JOIN public.workouts w ON w.id=x.workout_id
 WHERE x.id=p_workout_exercise_id AND w.trainer_id=auth.uid();
 IF NOT FOUND THEN RAISE EXCEPTION 'Workout exercise was not found or is unavailable' USING ERRCODE='P0001'; END IF;
 PERFORM coachflow_private.assert_workout_write(wid);
 replacement := public.replace_remaining_workout_sets_atomic_m37_base(p_workout_exercise_id,p_replacement_exercise_id,p_ordered_workout_exercise_ids);
 IF replacement IS DISTINCT FROM p_workout_exercise_id THEN
  UPDATE public.workout_exercises SET notes='' WHERE id=replacement AND workout_id=wid;
 END IF;
 RETURN replacement;
END $$;
