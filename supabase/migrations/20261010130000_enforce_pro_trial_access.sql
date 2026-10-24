
-- An explicit account deletion must still remove the trainer's own data,
-- including locked history. This transaction-bound capability is not client-writable.
CREATE TABLE coachflow_private.account_deletion_requests(trainer_id uuid PRIMARY KEY, transaction_id xid8 NOT NULL);
REVOKE ALL ON coachflow_private.account_deletion_requests FROM PUBLIC,anon,authenticated;
CREATE FUNCTION coachflow_private.deleting_own_account() RETURNS boolean
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT EXISTS(SELECT 1 FROM coachflow_private.account_deletion_requests
   WHERE trainer_id=auth.uid() AND transaction_id=pg_current_xact_id());
$$;
REVOKE ALL ON FUNCTION coachflow_private.deleting_own_account() FROM PUBLIC,anon,authenticated;
ALTER FUNCTION public.delete_trainer_account() RENAME TO delete_trainer_account_m37_base;
REVOKE ALL ON FUNCTION public.delete_trainer_account_m37_base() FROM PUBLIC,anon,authenticated;
CREATE FUNCTION public.delete_trainer_account() RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE trainer uuid:=auth.uid();
BEGIN
 IF trainer IS NULL THEN RAISE EXCEPTION 'Not authenticated' USING ERRCODE='42501'; END IF;
 INSERT INTO coachflow_private.account_deletion_requests VALUES(trainer,pg_current_xact_id());
 PERFORM public.delete_trainer_account_m37_base();
 DELETE FROM coachflow_private.account_deletion_requests WHERE trainer_id=trainer;
END $$;
REVOKE ALL ON FUNCTION public.delete_trainer_account() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.delete_trainer_account() TO authenticated;

-- M37. Apply entitlement checks in addition to the historical ownership policies.
-- M32/M33 functions remain intact behind guarded wrappers.
CREATE FUNCTION coachflow_private.can_client(p_client uuid) RETURNS boolean
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path=pg_catalog AS $$
  SELECT EXISTS(SELECT 1 FROM public.clients c JOIN public.trainer_entitlements e ON e.trainer_id=c.trainer_id
    WHERE c.id=p_client AND c.trainer_id=auth.uid() AND c.is_active AND
      (coachflow_private.has_pro(c.trainer_id) OR e.policy_version='legacy'
       OR EXISTS(SELECT 1 FROM public.trainer_client_access a WHERE a.trainer_id=c.trainer_id
         AND a.client_id=c.id AND a.slot IS NOT NULL AND a.retired_at IS NULL)));
$$;
CREATE FUNCTION coachflow_private.can_workout(p_workout uuid) RETURNS boolean
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path=pg_catalog AS $$
  SELECT EXISTS(SELECT 1 FROM public.workouts w WHERE w.id=p_workout AND w.trainer_id=auth.uid()
    AND (coachflow_private.can_client(w.client_id)
      OR EXISTS(SELECT 1 FROM public.workout_start_receipts r WHERE r.workout_id=w.id
        AND r.trainer_id=w.trainer_id AND r.client_id=w.client_id AND r.started_at<r.trial_ends_at
        AND clock_timestamp()<r.completion_deadline)));
$$;
CREATE FUNCTION coachflow_private.can_exercise(p_exercise uuid) RETURNS boolean
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path=pg_catalog AS $$
  SELECT EXISTS(SELECT 1 FROM public.workout_exercises x WHERE x.id=p_exercise AND coachflow_private.can_workout(x.workout_id));
$$;
CREATE FUNCTION coachflow_private.can_template(p_template uuid) RETURNS boolean
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path=pg_catalog AS $$
  SELECT EXISTS(SELECT 1 FROM public.workout_templates t WHERE t.id=p_template AND
    ((t.trainer_id IS NULL AND t.is_global) OR
      (t.trainer_id=auth.uid() AND (t.client_id IS NULL OR coachflow_private.can_client(t.client_id)))));
$$;
CREATE FUNCTION coachflow_private.my_pro() RETURNS boolean
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path=pg_catalog AS $$
  SELECT auth.uid() IS NOT NULL AND coachflow_private.has_pro(auth.uid());
$$;
REVOKE ALL ON FUNCTION coachflow_private.can_client(uuid),coachflow_private.can_workout(uuid),
 coachflow_private.can_exercise(uuid),coachflow_private.can_template(uuid),coachflow_private.my_pro() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION coachflow_private.can_client(uuid),coachflow_private.can_workout(uuid),
 coachflow_private.can_exercise(uuid),coachflow_private.can_template(uuid),coachflow_private.my_pro() TO authenticated;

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

CREATE POLICY "Entitlement client reads" ON public.clients AS RESTRICTIVE FOR SELECT TO authenticated
 USING (coachflow_private.can_client_row(trainer_id,id,is_active));
CREATE POLICY "Entitlement client updates" ON public.clients AS RESTRICTIVE FOR UPDATE TO authenticated
 USING (coachflow_private.can_client(id)) WITH CHECK (trainer_id=auth.uid());
CREATE POLICY "Entitlement client deletes" ON public.clients AS RESTRICTIVE FOR DELETE TO authenticated USING(false);
-- Hard deletion of a client is never the downgrade/slot-release operation.
REVOKE DELETE ON public.clients FROM authenticated;
-- Raw stored Pro colors must not be readable through the public table.
REVOKE SELECT ON public.clients FROM authenticated;
DO $$
DECLARE cols text;
BEGIN
 SELECT string_agg(quote_ident(attname),',' ORDER BY attnum) INTO cols FROM pg_attribute
 WHERE attrelid='public.clients'::regclass AND attnum>0 AND NOT attisdropped AND attname<>'color_label';
 EXECUTE 'GRANT SELECT (' || cols || ') ON public.clients TO authenticated';
END $$;

CREATE POLICY "Entitlement workout reads" ON public.workouts AS RESTRICTIVE FOR SELECT TO authenticated
 USING(coachflow_private.can_workout_row(trainer_id,id,client_id));
CREATE POLICY "Entitlement workout inserts" ON public.workouts AS RESTRICTIVE FOR INSERT TO authenticated
 WITH CHECK(coachflow_private.can_client(client_id));
CREATE POLICY "Entitlement workout updates" ON public.workouts AS RESTRICTIVE FOR UPDATE TO authenticated
 USING(coachflow_private.can_workout(id)) WITH CHECK(trainer_id=auth.uid());
CREATE POLICY "Entitlement workout deletes" ON public.workouts AS RESTRICTIVE FOR DELETE TO authenticated
 USING(coachflow_private.can_client(client_id));

CREATE POLICY "Entitlement workout exercises" ON public.workout_exercises AS RESTRICTIVE FOR ALL TO authenticated
 USING(coachflow_private.can_workout(workout_id)) WITH CHECK(coachflow_private.can_workout(workout_id));
CREATE POLICY "Entitlement workout sets" ON public.workout_exercise_sets AS RESTRICTIVE FOR ALL TO authenticated
 USING(coachflow_private.can_exercise(workout_exercise_id)) WITH CHECK(coachflow_private.can_exercise(workout_exercise_id));
CREATE POLICY "Entitlement workout groups" ON public.workout_exercise_groups AS RESTRICTIVE FOR ALL TO authenticated
 USING(coachflow_private.can_workout(workout_id)) WITH CHECK(coachflow_private.can_workout(workout_id));
CREATE POLICY "Entitlement workout slots" ON public.workout_exercise_group_slots AS RESTRICTIVE FOR ALL TO authenticated
 USING(coachflow_private.can_workout(workout_id)) WITH CHECK(coachflow_private.can_workout(workout_id));
CREATE POLICY "Entitlement measurements" ON public.client_measurements AS RESTRICTIVE FOR ALL TO authenticated
 USING(coachflow_private.can_client(client_id)) WITH CHECK(coachflow_private.can_client(client_id));
CREATE POLICY "Entitlement templates" ON public.workout_templates AS RESTRICTIVE FOR ALL TO authenticated
 USING(client_id IS NULL OR coachflow_private.can_client(client_id))
 WITH CHECK(client_id IS NULL OR coachflow_private.can_client(client_id));
CREATE POLICY "Entitlement template exercises" ON public.workout_template_exercises AS RESTRICTIVE FOR ALL TO authenticated
 USING(coachflow_private.can_template(template_id)) WITH CHECK(coachflow_private.can_template(template_id));
CREATE POLICY "Entitlement template groups" ON public.workout_template_exercise_groups AS RESTRICTIVE FOR ALL TO authenticated
 USING(coachflow_private.can_template(template_id)) WITH CHECK(coachflow_private.can_template(template_id));
CREATE POLICY "Entitlement favorites" ON public.trainer_favorite_exercises AS RESTRICTIVE FOR ALL TO authenticated
 USING(coachflow_private.my_pro()) WITH CHECK(coachflow_private.my_pro());

CREATE FUNCTION coachflow_private.guard_client() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE trainer uuid := auth.uid(); free_slot smallint; e public.trainer_entitlements;
BEGIN
  IF coachflow_private.deleting_own_account() THEN RETURN NEW; END IF;
  IF trainer IS NULL THEN RETURN NEW; END IF; -- trusted maintenance; browser still subject to ownership RLS
  IF NEW.trainer_id<>trainer OR (TG_OP='UPDATE' AND OLD.trainer_id<>trainer) THEN
    RAISE EXCEPTION 'Client ownership mismatch' USING ERRCODE='42501';
  END IF;
  PERFORM coachflow_private.ensure_free_access(trainer);
  SELECT * INTO STRICT e FROM public.trainer_entitlements WHERE trainer_id=trainer;
  IF TG_OP='UPDATE' AND (NEW.id<>OLD.id OR NEW.created_at<>OLD.created_at) THEN
    RAISE EXCEPTION 'Client identity/order is immutable' USING ERRCODE='42501';
  END IF;
  IF NOT coachflow_private.has_pro(trainer) AND
    ((TG_OP='INSERT' AND NEW.color_label IS NOT NULL) OR
     (TG_OP='UPDATE' AND NEW.color_label IS DISTINCT FROM OLD.color_label)) THEN
    RAISE EXCEPTION 'Pro color labels are unavailable' USING ERRCODE='42501';
  END IF;
  IF TG_OP='INSERT' THEN
    NEW.created_at:=clock_timestamp();
    IF NOT coachflow_private.has_pro(trainer) AND NEW.is_active THEN
      IF e.policy_version='legacy' THEN
        IF (SELECT count(*) FROM public.clients WHERE trainer_id=trainer AND is_active)>=3 THEN
          RAISE EXCEPTION 'Free client limit reached' USING ERRCODE='42501';
        END IF;
      ELSE
        SELECT s::smallint INTO free_slot FROM generate_series(1,3) s WHERE NOT EXISTS(
          SELECT 1 FROM public.trainer_client_access a WHERE a.trainer_id=trainer AND a.slot=s) ORDER BY s LIMIT 1;
        IF free_slot IS NULL THEN RAISE EXCEPTION 'Free client limit reached' USING ERRCODE='42501'; END IF;
        INSERT INTO public.trainer_client_access(trainer_id,client_id,slot) VALUES(trainer,NEW.id,free_slot);
      END IF;
    END IF;
  ELSIF NOT coachflow_private.has_pro(trainer) THEN
    IF OLD.is_active=false AND NEW.is_active=true THEN
      RAISE EXCEPTION 'Only new clients may fill a released Free slot' USING ERRCODE='42501';
    END IF;
    IF OLD.is_active AND NOT coachflow_private.can_client(OLD.id) THEN
      RAISE EXCEPTION 'Client is locked' USING ERRCODE='42501';
    END IF;

  END IF;
  IF TG_OP='UPDATE' AND OLD.is_active AND NOT NEW.is_active THEN
    UPDATE public.trainer_client_access SET slot=NULL,retired_at=clock_timestamp() WHERE trainer_id=trainer AND client_id=OLD.id;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER aa_entitlement_client_guard BEFORE INSERT OR UPDATE ON public.clients
 FOR EACH ROW EXECUTE FUNCTION coachflow_private.guard_client();

CREATE FUNCTION coachflow_private.assert_workout_write(p_workout uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE w public.workouts;
BEGIN
  PERFORM coachflow_private.ensure_free_access(auth.uid());
  SELECT * INTO w FROM public.workouts WHERE id=p_workout AND trainer_id=auth.uid();
  IF NOT FOUND THEN RAISE EXCEPTION 'Workout was not found or is unavailable' USING ERRCODE='P0001'; END IF;
  IF NOT coachflow_private.can_workout(p_workout) THEN
    RAISE EXCEPTION 'Workout access expired or unavailable' USING ERRCODE='42501';
  END IF;
  IF NOT coachflow_private.can_client(w.client_id) AND
    (w.status='completed' OR EXISTS(SELECT 1 FROM public.workout_start_receipts WHERE workout_id=w.id AND finished_at IS NOT NULL)) THEN
    RAISE EXCEPTION 'Grace workout is already completed' USING ERRCODE='42501';
  END IF;
END $$;
CREATE FUNCTION coachflow_private.guard_workout() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE trainer uuid:=auth.uid();
BEGIN
  IF coachflow_private.deleting_own_account() THEN IF TG_OP='DELETE' THEN RETURN OLD; ELSE RETURN NEW; END IF; END IF;
  IF trainer IS NULL THEN IF TG_OP='DELETE' THEN RETURN OLD; ELSE RETURN NEW; END IF; END IF;
  PERFORM coachflow_private.ensure_free_access(trainer);
  IF TG_OP='INSERT' THEN
    IF NEW.trainer_id<>trainer OR NOT coachflow_private.can_client(NEW.client_id) THEN
      RAISE EXCEPTION 'Workout client is unavailable' USING ERRCODE='42501';
    END IF;
  ELSE
    PERFORM coachflow_private.assert_workout_write(OLD.id);
    IF TG_OP='DELETE' THEN
      IF NOT coachflow_private.can_client(OLD.client_id) THEN RAISE EXCEPTION 'Grace cannot delete workouts' USING ERRCODE='42501'; END IF;
      RETURN OLD;
    END IF;
    IF NEW.id<>OLD.id OR NEW.trainer_id<>OLD.trainer_id OR NEW.created_at<>OLD.created_at THEN
      RAISE EXCEPTION 'Workout identity is immutable' USING ERRCODE='42501';
    END IF;
    IF NOT coachflow_private.can_client(OLD.client_id) THEN
      IF NEW.client_id<>OLD.client_id OR NEW.template_id IS DISTINCT FROM OLD.template_id
        OR NEW.scheduled_date IS DISTINCT FROM OLD.scheduled_date OR NEW.scheduled_time IS DISTINCT FROM OLD.scheduled_time THEN
        RAISE EXCEPTION 'Grace only permits saving this workout' USING ERRCODE='42501';
      END IF;
    ELSIF NOT coachflow_private.can_client(NEW.client_id) THEN
      RAISE EXCEPTION 'Target client is locked' USING ERRCODE='42501';
    END IF;
    IF NEW.client_id<>OLD.client_id THEN DELETE FROM public.workout_start_receipts WHERE workout_id=OLD.id; END IF;
    IF NEW.status='completed' AND OLD.status<>'completed' THEN
      NEW.completed_at:=clock_timestamp();
      UPDATE public.workout_start_receipts SET finished_at=clock_timestamp() WHERE workout_id=OLD.id;
    END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER aa_entitlement_workout_guard BEFORE INSERT OR UPDATE OR DELETE ON public.workouts
 FOR EACH ROW EXECUTE FUNCTION coachflow_private.guard_workout();

CREATE FUNCTION coachflow_private.guard_workout_child() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE previous_id uuid; next_id uuid;
BEGIN
 IF coachflow_private.deleting_own_account() THEN IF TG_OP='DELETE' THEN RETURN OLD; ELSE RETURN NEW; END IF; END IF;
 IF auth.uid() IS NULL THEN IF TG_OP='DELETE' THEN RETURN OLD; ELSE RETURN NEW; END IF; END IF;
 IF TG_TABLE_NAME='workout_exercise_sets' THEN
   IF TG_OP<>'INSERT' THEN SELECT workout_id INTO previous_id FROM public.workout_exercises WHERE id=OLD.workout_exercise_id; END IF;
   IF TG_OP<>'DELETE' THEN SELECT workout_id INTO next_id FROM public.workout_exercises WHERE id=NEW.workout_exercise_id; END IF;
 ELSE
   IF TG_OP<>'INSERT' THEN previous_id:=OLD.workout_id; END IF;
   IF TG_OP<>'DELETE' THEN next_id:=NEW.workout_id; END IF;
 END IF;
 IF TG_OP='DELETE' AND pg_trigger_depth()>1 AND (previous_id IS NULL OR NOT EXISTS(SELECT 1 FROM public.workouts WHERE id=previous_id)) THEN RETURN OLD; END IF;
 IF previous_id IS NOT NULL THEN PERFORM coachflow_private.assert_workout_write(previous_id); END IF;
 IF next_id IS NOT NULL THEN PERFORM coachflow_private.assert_workout_write(next_id); END IF;
 IF TG_OP='UPDATE' AND previous_id IS DISTINCT FROM next_id AND NOT (
   EXISTS(SELECT 1 FROM public.workouts WHERE id=previous_id AND coachflow_private.can_client(client_id))
   AND EXISTS(SELECT 1 FROM public.workouts WHERE id=next_id AND coachflow_private.can_client(client_id))) THEN
   RAISE EXCEPTION 'Workout child identity is immutable' USING ERRCODE='42501';
 END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; ELSE RETURN NEW; END IF;
END $$;
DO $$
DECLARE t text;
BEGIN
 FOREACH t IN ARRAY ARRAY['workout_exercises','workout_exercise_sets','workout_exercise_groups','workout_exercise_group_slots'] LOOP
   EXECUTE format('CREATE TRIGGER aa_entitlement_child_guard BEFORE INSERT OR UPDATE OR DELETE ON public.%I FOR EACH ROW EXECUTE FUNCTION coachflow_private.guard_workout_child()',t);
 END LOOP;
END $$;

CREATE FUNCTION public.list_my_clients() RETURNS SETOF jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE trainer uuid:=auth.uid();
BEGIN
 IF trainer IS NULL THEN RAISE EXCEPTION 'Authentication required' USING ERRCODE='42501'; END IF;
 PERFORM coachflow_private.ensure_free_access(trainer);
 RETURN QUERY SELECT
   CASE WHEN coachflow_private.can_client(c.id) THEN
     (to_jsonb(c) || jsonb_build_object('color_label',CASE WHEN coachflow_private.has_pro(trainer) THEN c.color_label ELSE NULL END,'access_locked',false))
   ELSE jsonb_build_object('id',c.id,'trainer_id',trainer,'first_name',c.first_name,'last_name',c.last_name,
     'is_active',c.is_active,'created_at',c.created_at,'access_locked',true,'color_label',NULL,
     'goal','','notes','','limitations','','weight',NULL,'measurement_notes','','photo_url',NULL)
   END
 FROM public.clients c WHERE c.trainer_id=trainer AND c.is_active ORDER BY c.created_at,c.id;
END $$;
CREATE FUNCTION public.get_my_client(p_client_id uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE result jsonb;
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authentication required' USING ERRCODE='42501'; END IF;
 PERFORM coachflow_private.ensure_free_access(auth.uid());
 IF NOT coachflow_private.can_client(p_client_id) THEN RETURN NULL; END IF;
 SELECT to_jsonb(c) || jsonb_build_object('color_label',CASE WHEN coachflow_private.my_pro() THEN c.color_label ELSE NULL END,'access_locked',false)
 INTO result FROM public.clients c WHERE c.id=p_client_id AND c.trainer_id=auth.uid();
 RETURN result;
END $$;
CREATE FUNCTION public.begin_workouts(p_workout_ids uuid[]) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE trainer uuid:=auth.uid(); wid uuid; w public.workouts; receipt public.workout_start_receipts; e public.trainer_entitlements; n timestamptz;
BEGIN
 IF trainer IS NULL THEN RAISE EXCEPTION 'Authentication required' USING ERRCODE='42501'; END IF;
 IF p_workout_ids IS NULL OR cardinality(p_workout_ids) NOT BETWEEN 1 AND 32 OR array_position(p_workout_ids,NULL) IS NOT NULL THEN RAISE EXCEPTION 'Invalid workout list' USING ERRCODE='23514'; END IF;
 PERFORM coachflow_private.ensure_free_access(trainer);
 SELECT * INTO STRICT e FROM public.trainer_entitlements WHERE trainer_id=trainer;
 FOR wid IN SELECT DISTINCT unnest(p_workout_ids) ORDER BY 1 LOOP
   SELECT * INTO w FROM public.workouts WHERE id=wid AND trainer_id=trainer FOR UPDATE;
   IF NOT FOUND THEN RAISE EXCEPTION 'Workout not found' USING ERRCODE='42501'; END IF;
   IF w.status='completed' THEN
     IF NOT coachflow_private.can_workout(wid) THEN RAISE EXCEPTION 'Workout unavailable' USING ERRCODE='42501'; END IF;
     CONTINUE;
   END IF;
   SELECT * INTO receipt FROM public.workout_start_receipts WHERE workout_id=wid;
   IF FOUND THEN
     IF NOT coachflow_private.can_workout(wid) THEN RAISE EXCEPTION 'Workout completion window expired' USING ERRCODE='42501'; END IF;
     CONTINUE;
   END IF;
   IF NOT coachflow_private.can_client(w.client_id) THEN RAISE EXCEPTION 'Cannot start workout for locked client' USING ERRCODE='42501'; END IF;
   n:=clock_timestamp();
   INSERT INTO public.workout_start_receipts(workout_id,trainer_id,client_id,started_at,trial_ends_at,completion_deadline)
   VALUES(wid,trainer,w.client_id,n,
     CASE WHEN n<e.trial_ends_at THEN e.trial_ends_at END,
     CASE WHEN n<e.trial_ends_at THEN e.trial_ends_at+interval '3 hours' END);
 END LOOP;
 RETURN jsonb_build_object('server_now',clock_timestamp(),'trial_ends_at',e.trial_ends_at,
   'completion_deadlines',(SELECT jsonb_object_agg(workout_id::text,completion_deadline)
    FROM public.workout_start_receipts WHERE trainer_id=trainer AND workout_id=ANY(p_workout_ids)));
END $$;

-- Preserve all historical atomic implementations and default parameters.
ALTER FUNCTION public.save_workout_plan_atomic(uuid,uuid,uuid,text,date,time without time zone,jsonb,timestamptz)
 RENAME TO save_workout_plan_atomic_m37_base;
ALTER FUNCTION public.reschedule_workout_atomic(uuid,date,time without time zone,boolean,text)
 RENAME TO reschedule_workout_atomic_m37_base;
ALTER FUNCTION public.replace_remaining_workout_sets_atomic(uuid,uuid,uuid[])
 RENAME TO replace_remaining_workout_sets_atomic_m37_base;
CREATE FUNCTION public.save_workout_plan_atomic(
 p_workout_id uuid,p_template_id uuid,p_client_id uuid,p_name text,p_scheduled_date date,
 p_scheduled_time time without time zone,p_entries jsonb,p_expected_updated_at timestamptz DEFAULT NULL)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authentication required' USING ERRCODE='42501'; END IF;
 PERFORM coachflow_private.ensure_free_access(auth.uid());
 IF p_workout_id IS NULL THEN
   IF NOT coachflow_private.can_client(p_client_id) THEN RAISE EXCEPTION 'Workout client is unavailable' USING ERRCODE='23514'; END IF;
 ELSE PERFORM coachflow_private.assert_workout_write(p_workout_id); END IF;
 IF p_template_id IS NOT NULL AND NOT coachflow_private.can_template(p_template_id) AND NOT (
   p_workout_id IS NOT NULL AND EXISTS(SELECT 1 FROM public.workouts WHERE id=p_workout_id AND trainer_id=auth.uid()
    AND template_id=p_template_id AND client_id=p_client_id AND coachflow_private.can_workout(id))) THEN
   RAISE EXCEPTION 'Workout template is unavailable' USING ERRCODE='23514';
 END IF;
 RETURN public.save_workout_plan_atomic_m37_base(p_workout_id,p_template_id,p_client_id,p_name,p_scheduled_date,p_scheduled_time,p_entries,p_expected_updated_at);
END $$;
CREATE FUNCTION public.reschedule_workout_atomic(
 p_workout_id uuid,p_scheduled_date date,p_scheduled_time time without time zone,
 p_update_time boolean DEFAULT true,p_name text DEFAULT NULL)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authentication required' USING ERRCODE='42501'; END IF;
 PERFORM coachflow_private.assert_workout_write(p_workout_id);
 IF NOT EXISTS(SELECT 1 FROM public.workouts WHERE id=p_workout_id AND coachflow_private.can_client(client_id)) THEN
   RAISE EXCEPTION 'Grace cannot reschedule workouts' USING ERRCODE='42501';
 END IF;
 RETURN public.reschedule_workout_atomic_m37_base(p_workout_id,p_scheduled_date,p_scheduled_time,p_update_time,p_name);
END $$;
CREATE FUNCTION public.replace_remaining_workout_sets_atomic(
 p_workout_exercise_id uuid,p_replacement_exercise_id uuid,p_ordered_workout_exercise_ids uuid[])
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE wid uuid;
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authentication required' USING ERRCODE='42501'; END IF;
 SELECT x.workout_id INTO wid FROM public.workout_exercises x JOIN public.workouts w ON w.id=x.workout_id
  WHERE x.id=p_workout_exercise_id AND w.trainer_id=auth.uid();
 IF NOT FOUND THEN RAISE EXCEPTION 'Workout exercise was not found or is unavailable' USING ERRCODE='P0001'; END IF;
 PERFORM coachflow_private.assert_workout_write(wid);
 RETURN public.replace_remaining_workout_sets_atomic_m37_base(p_workout_exercise_id,p_replacement_exercise_id,p_ordered_workout_exercise_ids);
END $$;
REVOKE ALL ON FUNCTION public.save_workout_plan_atomic_m37_base(uuid,uuid,uuid,text,date,time without time zone,jsonb,timestamptz),
 public.reschedule_workout_atomic_m37_base(uuid,date,time without time zone,boolean,text),
 public.replace_remaining_workout_sets_atomic_m37_base(uuid,uuid,uuid[]) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION coachflow_private.guard_client(),coachflow_private.guard_workout(),
 coachflow_private.guard_workout_child(),coachflow_private.assert_workout_write(uuid) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.list_my_clients(),public.get_my_client(uuid),public.begin_workouts(uuid[]),
 public.save_workout_plan_atomic(uuid,uuid,uuid,text,date,time without time zone,jsonb,timestamptz),
 public.reschedule_workout_atomic(uuid,date,time without time zone,boolean,text),
 public.replace_remaining_workout_sets_atomic(uuid,uuid,uuid[]) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.list_my_clients(),public.get_my_client(uuid),public.begin_workouts(uuid[]),
 public.save_workout_plan_atomic(uuid,uuid,uuid,text,date,time without time zone,jsonb,timestamptz),
 public.reschedule_workout_atomic(uuid,date,time without time zone,boolean,text),
 public.replace_remaining_workout_sets_atomic(uuid,uuid,uuid[]) TO authenticated;

CREATE FUNCTION public.archive_my_client(p_client_id uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authentication required' USING ERRCODE='42501'; END IF;
 PERFORM coachflow_private.ensure_free_access(auth.uid());
 IF NOT coachflow_private.can_client(p_client_id) THEN RAISE EXCEPTION 'Client locked' USING ERRCODE='42501'; END IF;
 UPDATE public.clients SET is_active=false WHERE id=p_client_id AND trainer_id=auth.uid();
END $$;
REVOKE ALL ON FUNCTION public.archive_my_client(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.archive_my_client(uuid) TO authenticated;

-- The old UPDATE policy resolves client ownership through visible client rows.
-- A workout-scoped grace receipt must not expose that client's profile.
-- Keep its canonical reference checks in a narrow definer helper instead.
CREATE FUNCTION coachflow_private.valid_workout_targets(p_workout uuid,p_client uuid,p_template uuid)
RETURNS boolean LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT EXISTS(SELECT 1 FROM public.clients WHERE id=p_client AND trainer_id=auth.uid())
 AND (p_template IS NULL OR EXISTS(
   SELECT 1 FROM public.workout_templates t WHERE t.id=p_template
   AND ((t.trainer_id=auth.uid() AND NOT t.is_global AND lower(btrim(t.category))<>'global')
     OR (t.trainer_id IS NULL AND t.is_global))
   AND (coachflow_private.can_template(t.id) OR EXISTS(
     SELECT 1 FROM public.workouts w WHERE w.id=p_workout AND w.trainer_id=auth.uid()
       AND w.client_id=p_client AND w.template_id=p_template AND coachflow_private.can_workout(w.id)
       AND NOT coachflow_private.can_client(w.client_id)))
 ));
$$;
REVOKE ALL ON FUNCTION coachflow_private.valid_workout_targets(uuid,uuid,uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION coachflow_private.valid_workout_targets(uuid,uuid,uuid) TO authenticated;
DROP POLICY "Trainers update own workouts" ON public.workouts;
CREATE POLICY "Trainers update own workouts" ON public.workouts FOR UPDATE TO authenticated
 USING(trainer_id=(SELECT auth.uid()))
 WITH CHECK(trainer_id=(SELECT auth.uid()) AND coachflow_private.valid_workout_targets(id,client_id,template_id));

