-- TEST ONLY njoazsdgeehxvaieyodw; patch the already applied draft M37.
BEGIN;
-- M37 integration fix: SELECT/RETURNING checks run before the new tuple is query-visible.
-- Verify the row fields rather than looking up the same row by ID.
CREATE FUNCTION coachflow_private.can_client_row(p_trainer uuid,p_client uuid,p_active boolean)
RETURNS boolean LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT p_trainer=auth.uid() AND p_active AND EXISTS(
  SELECT 1 FROM public.trainer_entitlements e WHERE e.trainer_id=p_trainer
  AND (coachflow_private.has_pro(p_trainer) OR e.policy_version='legacy' OR EXISTS(
   SELECT 1 FROM public.trainer_client_access a WHERE a.trainer_id=p_trainer AND a.client_id=p_client
   AND a.slot IS NOT NULL AND a.retired_at IS NULL)));
$$;
CREATE FUNCTION coachflow_private.can_workout_row(p_trainer uuid,p_workout uuid,p_client uuid)
RETURNS boolean LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT p_trainer=auth.uid() AND (coachflow_private.can_client(p_client) OR EXISTS(
  SELECT 1 FROM public.workout_start_receipts r WHERE r.workout_id=p_workout AND r.trainer_id=p_trainer
   AND r.client_id=p_client AND r.started_at<r.trial_ends_at AND clock_timestamp()<r.completion_deadline));
$$;
REVOKE ALL ON FUNCTION coachflow_private.can_client_row(uuid,uuid,boolean),coachflow_private.can_workout_row(uuid,uuid,uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION coachflow_private.can_client_row(uuid,uuid,boolean),coachflow_private.can_workout_row(uuid,uuid,uuid) TO authenticated;
ALTER POLICY "Entitlement client reads" ON public.clients USING(coachflow_private.can_client_row(trainer_id,id,is_active));
ALTER POLICY "Entitlement workout reads" ON public.workouts USING(coachflow_private.can_workout_row(trainer_id,id,client_id));

NOTIFY pgrst, 'reload schema';
COMMIT;
