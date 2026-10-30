-- M43: grace reads apply only to workouts still unfinished when Pro expired.
-- Historical migrations remain unchanged. Production requires separate approval.
CREATE OR REPLACE FUNCTION coachflow_private.can_workout(p_workout uuid) RETURNS boolean
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path=pg_catalog AS $$
  SELECT EXISTS(SELECT 1 FROM public.workouts w WHERE w.id=p_workout AND w.trainer_id=auth.uid()
    AND (coachflow_private.can_client(w.client_id)
      OR EXISTS(SELECT 1 FROM public.workout_start_receipts r WHERE r.workout_id=w.id
        AND r.trainer_id=w.trainer_id AND r.client_id=w.client_id AND r.started_at<r.trial_ends_at
        AND clock_timestamp()<r.completion_deadline AND (r.finished_at IS NULL OR r.finished_at>=r.trial_ends_at))));
$$;
CREATE OR REPLACE FUNCTION coachflow_private.can_workout_row(p_trainer uuid,p_workout uuid,p_client uuid)
RETURNS boolean LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT p_trainer=auth.uid() AND (coachflow_private.can_client(p_client) OR EXISTS(
  SELECT 1 FROM public.workout_start_receipts r WHERE r.workout_id=p_workout AND r.trainer_id=p_trainer
   AND r.client_id=p_client AND r.started_at<r.trial_ends_at AND clock_timestamp()<r.completion_deadline AND (r.finished_at IS NULL OR r.finished_at>=r.trial_ends_at)));
$$;
NOTIFY pgrst,'reload schema';
