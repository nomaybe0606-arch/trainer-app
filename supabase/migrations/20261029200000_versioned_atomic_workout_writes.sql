-- M42: one versioned, idempotent write boundary for the workout aggregate.
-- Apply once, in one transaction, only after M41. Separate production approval.
DO $guard$ BEGIN
 IF to_regprocedure('public.replace_workout_exercise_atomic(uuid,uuid,uuid,boolean,uuid[],uuid[],uuid[])') IS NULL THEN
  RAISE EXCEPTION 'M42 requires M40/M41';
 END IF;
END $guard$;
ALTER TABLE public.workouts ADD COLUMN edit_revision uuid NOT NULL DEFAULT gen_random_uuid();
CREATE TABLE coachflow_private.workout_write_operations(
 trainer_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
 operation_id uuid NOT NULL,request jsonb NOT NULL,response jsonb NOT NULL,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),PRIMARY KEY(trainer_id,operation_id)
);
REVOKE ALL ON coachflow_private.workout_write_operations FROM PUBLIC,anon,authenticated;
CREATE INDEX workout_write_operations_created ON coachflow_private.workout_write_operations(created_at);
CREATE FUNCTION coachflow_private.revise_workout() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog AS $fn$
BEGIN NEW.edit_revision:=gen_random_uuid();RETURN NEW;END $fn$;
CREATE TRIGGER zz_workout_edit_revision BEFORE UPDATE ON public.workouts
FOR EACH ROW EXECUTE FUNCTION coachflow_private.revise_workout();
CREATE FUNCTION coachflow_private.touch_workout_revision() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $fn$
DECLARE a uuid;b uuid;
BEGIN
 IF TG_TABLE_NAME='workout_exercise_sets' THEN
  IF TG_OP<>'INSERT' THEN SELECT workout_id INTO a FROM public.workout_exercises WHERE id=OLD.workout_exercise_id;END IF;
  IF TG_OP<>'DELETE' THEN SELECT workout_id INTO b FROM public.workout_exercises WHERE id=NEW.workout_exercise_id;END IF;
 ELSE
  IF TG_OP<>'INSERT' THEN a:=OLD.workout_id;END IF;
  IF TG_OP<>'DELETE' THEN b:=NEW.workout_id;END IF;
 END IF;
 UPDATE public.workouts SET updated_at=clock_timestamp() WHERE id IN(a,b);
 IF TG_OP='DELETE' THEN RETURN OLD;END IF;RETURN NEW;
END $fn$;
DO $triggers$ DECLARE t text;BEGIN
 FOREACH t IN ARRAY ARRAY['workout_exercises','workout_exercise_sets','workout_exercise_groups','workout_exercise_group_slots'] LOOP
  EXECUTE format('CREATE TRIGGER zz_workout_revision AFTER INSERT OR UPDATE OR DELETE ON public.%I FOR EACH ROW EXECUTE FUNCTION coachflow_private.touch_workout_revision()',t);
 END LOOP;
END $triggers$;
REVOKE ALL ON FUNCTION coachflow_private.revise_workout(),coachflow_private.touch_workout_revision() FROM PUBLIC,anon,authenticated;

CREATE FUNCTION coachflow_private.workout_snapshot(p_workout uuid,p_trainer uuid) RETURNS jsonb
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path=pg_catalog AS $fn$
 SELECT to_jsonb(w)||jsonb_build_object('workout_exercises',COALESCE((
  SELECT jsonb_agg(to_jsonb(x)||jsonb_build_object(
   'exercise',(SELECT to_jsonb(l) FROM public.exercise_library l WHERE l.id=x.exercise_id AND
     (l.trainer_id=p_trainer OR (l.trainer_id IS NULL AND NOT l.is_custom))),
   'group_slot',(SELECT jsonb_build_object('id',s.id,'group_id',s.group_id,'position',s.position)
      FROM public.workout_exercise_group_slots s WHERE s.id=x.group_slot_id AND s.workout_id=w.id),
   'workout_exercise_sets',COALESCE((SELECT jsonb_agg(to_jsonb(s) ORDER BY s.set_number,s.id)
     FROM public.workout_exercise_sets s WHERE s.workout_exercise_id=x.id),'[]'::jsonb)) ORDER BY x.order_index,x.id)
  FROM public.workout_exercises x WHERE x.workout_id=w.id),'[]'::jsonb))
 FROM public.workouts w WHERE w.id=p_workout AND w.trainer_id=p_trainer;
$fn$;
REVOKE ALL ON FUNCTION coachflow_private.workout_snapshot(uuid,uuid) FROM PUBLIC,anon,authenticated;
CREATE FUNCTION public.get_workout_edit_snapshot(p_workout_id uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $fn$
DECLARE trainer uuid:=auth.uid();BEGIN
 IF trainer IS NULL OR NOT EXISTS(SELECT 1 FROM auth.users WHERE id=trainer) THEN RAISE EXCEPTION 'Authentication required' USING ERRCODE='42501';END IF;
 PERFORM coachflow_private.ensure_free_access(trainer);
 IF NOT coachflow_private.can_workout(p_workout_id) THEN RAISE EXCEPTION 'Workout access unavailable' USING ERRCODE='42501';END IF;
 RETURN coachflow_private.workout_snapshot(p_workout_id,trainer);
END $fn$;
REVOKE ALL ON FUNCTION public.get_workout_edit_snapshot(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.get_workout_edit_snapshot(uuid) TO authenticated;

CREATE FUNCTION public.mutate_workout_atomic(
 p_workout_id uuid,p_expected_revision uuid,p_operation_id uuid,p_command text,p_payload jsonb
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $fn$
DECLARE
 trainer uuid:=auth.uid(); w public.workouts; target public.workouts; existing record;
 req jsonb;receipt jsonb;result jsonb:='{}';snapshot jsonb;actual uuid[];wanted uuid[];
 destination uuid:=p_workout_id; ex public.workout_exercises; s public.workout_exercise_sets;
 patched public.workout_exercise_sets; r record; new_id uuid;n integer;i integer;field text;
BEGIN
 IF trainer IS NULL OR NOT EXISTS(SELECT 1 FROM auth.users WHERE id=trainer) THEN
  RAISE EXCEPTION 'Authentication required' USING ERRCODE='42501';END IF;
 IF p_operation_id IS NULL OR p_payload IS NULL OR jsonb_typeof(p_payload)<>'object'
  OR p_command IS NULL OR p_command NOT IN('plan','reschedule','unschedule','delete_workout','patch_set','patch_note','append_set','delete_set','append_exercise','delete_exercise','reorder','replace','snapshot') THEN
  RAISE EXCEPTION 'Invalid workout operation' USING ERRCODE='23514';END IF;
 -- Same lock as M36–M39: entitlement/account first, then parents, then children.
 -- Legacy client DML/RPC grants are revoked below, so no unversioned writer remains.
 PERFORM coachflow_private.ensure_free_access(trainer);
 req:=jsonb_build_object('workout_id',p_workout_id,'revision',p_expected_revision,'command',p_command,'payload',p_payload);
 SELECT * INTO existing FROM coachflow_private.workout_write_operations
  WHERE trainer_id=trainer AND operation_id=p_operation_id;
 IF FOUND THEN
  IF existing.request IS DISTINCT FROM req THEN RAISE EXCEPTION 'Operation identifier was reused with different content' USING ERRCODE='PT409';END IF;
  receipt:=existing.response;destination:=(receipt->>'workout_id')::uuid;
  IF COALESCE((receipt->>'deleted')::boolean,false) THEN RETURN receipt||jsonb_build_object('replayed',true);END IF;
  IF NOT coachflow_private.can_workout(destination) THEN RAISE EXCEPTION 'Workout access unavailable' USING ERRCODE='42501';END IF;
  RETURN receipt||jsonb_build_object('replayed',true,'snapshot',coachflow_private.workout_snapshot(destination,trainer));
 END IF;
 IF p_workout_id IS NULL THEN
  IF p_command<>'plan' OR p_expected_revision IS NOT NULL THEN RAISE EXCEPTION 'Workout identity required' USING ERRCODE='23514';END IF;
 ELSE
  IF NOT EXISTS(SELECT 1 FROM public.workouts WHERE id=p_workout_id AND trainer_id=trainer) THEN RAISE EXCEPTION 'Workout unavailable' USING ERRCODE='42501';END IF;
  PERFORM coachflow_private.assert_workout_write(p_workout_id);
  SELECT * INTO w FROM public.workouts WHERE id=p_workout_id AND trainer_id=trainer FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Workout unavailable' USING ERRCODE='42501';END IF;
  IF p_expected_revision IS NULL OR w.edit_revision<>p_expected_revision THEN
   RAISE EXCEPTION 'Workout changed since this editor confirmed its data' USING ERRCODE='PT409';END IF;
 END IF;
 IF p_command IN('plan','reschedule') AND p_payload->>'scheduled_date' IS NOT NULL THEN
  SELECT * INTO target FROM public.workouts q WHERE q.trainer_id=trainer
   AND q.client_id=COALESCE((p_payload->>'client_id')::uuid,w.client_id)
   AND q.scheduled_date=(p_payload->>'scheduled_date')::date
   AND q.scheduled_time=CASE WHEN p_command='reschedule' AND NOT COALESCE((p_payload->>'update_time')::boolean,true) THEN w.scheduled_time ELSE (p_payload->>'scheduled_time')::time END
   AND q.status<>'completed' AND q.id IS DISTINCT FROM p_workout_id ORDER BY q.id LIMIT 1 FOR UPDATE;
  IF FOUND AND p_workout_id IS NOT NULL AND (target.id IS DISTINCT FROM (p_payload->>'target_id')::uuid
    OR target.edit_revision IS DISTINCT FROM (p_payload->>'target_revision')::uuid) THEN
   RAISE EXCEPTION 'Target schedule changed; review before merging workouts' USING ERRCODE='PT409';END IF;
 END IF;
 CASE p_command
 WHEN 'plan' THEN
  destination:=public.save_workout_plan_atomic(p_workout_id,(p_payload->>'template_id')::uuid,
   (p_payload->>'client_id')::uuid,p_payload->>'name',(p_payload->>'scheduled_date')::date,
   (p_payload->>'scheduled_time')::time,p_payload->'entries',CASE WHEN p_workout_id IS NULL THEN NULL ELSE w.updated_at END);
 WHEN 'reschedule' THEN
  destination:=public.reschedule_workout_atomic(p_workout_id,(p_payload->>'scheduled_date')::date,
   (p_payload->>'scheduled_time')::time,COALESCE((p_payload->>'update_time')::boolean,true),p_payload->>'name');
 WHEN 'unschedule' THEN UPDATE public.workouts SET scheduled_date=NULL,scheduled_time=NULL WHERE id=w.id;
 WHEN 'delete_workout' THEN DELETE FROM public.workouts WHERE id=w.id;result:=jsonb_build_object('deleted',true);
 WHEN 'patch_set' THEN
  SELECT x.* INTO ex FROM public.workout_exercises x WHERE x.id=(p_payload->>'exercise_id')::uuid AND x.workout_id=w.id;
  SELECT * INTO s FROM public.workout_exercise_sets WHERE id=(p_payload->>'set_id')::uuid AND workout_exercise_id=ex.id;
  IF s.id IS NULL THEN RAISE EXCEPTION 'Workout set unavailable' USING ERRCODE='42501';END IF;
  field:=p_payload->>'field';
  IF field IS NULL OR field NOT IN('weight','reps','rpe','variation_value','completed') OR NOT p_payload?'value' THEN
   RAISE EXCEPTION 'Invalid set field' USING ERRCODE='23514';END IF;
  patched:=jsonb_populate_record(s,jsonb_build_object(field,p_payload->'value'));
  UPDATE public.workout_exercise_sets SET weight=patched.weight,reps=patched.reps,rpe=patched.rpe,
   variation_value=patched.variation_value,completed=patched.completed WHERE id=s.id;
 WHEN 'patch_note' THEN
  UPDATE public.workout_exercises SET notes=COALESCE(p_payload->>'notes','')
   WHERE id=(p_payload->>'exercise_id')::uuid AND workout_id=w.id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Workout exercise unavailable' USING ERRCODE='42501';END IF;
 WHEN 'append_set' THEN
  SELECT * INTO ex FROM public.workout_exercises WHERE id=(p_payload->>'exercise_id')::uuid AND workout_id=w.id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Workout exercise unavailable' USING ERRCODE='42501';END IF;
  new_id:=COALESCE((p_payload->>'set_id')::uuid,gen_random_uuid());
  INSERT INTO public.workout_exercise_sets(id,workout_exercise_id,set_number,weight,reps,rpe,variation_value,completed)
   SELECT new_id,ex.id,COALESCE(max(set_number),0)+1,0,0,NULL,NULL,false FROM public.workout_exercise_sets WHERE workout_exercise_id=ex.id
   RETURNING * INTO s;
  UPDATE public.workout_exercises SET prescribed_sets=(SELECT count(*) FROM public.workout_exercise_sets WHERE workout_exercise_id=ex.id) WHERE id=ex.id;
  result:=jsonb_build_object('set',to_jsonb(s));
 WHEN 'delete_set' THEN
  SELECT * INTO ex FROM public.workout_exercises WHERE id=(p_payload->>'exercise_id')::uuid AND workout_id=w.id;
  IF ex.id IS NULL THEN RAISE EXCEPTION 'Workout exercise unavailable' USING ERRCODE='42501';END IF;
  DELETE FROM public.workout_exercise_sets WHERE id=(p_payload->>'set_id')::uuid AND workout_exercise_id=ex.id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Workout set unavailable' USING ERRCODE='42501';END IF;
  i:=0;FOR r IN SELECT id FROM public.workout_exercise_sets WHERE workout_exercise_id=ex.id ORDER BY set_number,id LOOP
   i:=i+1;UPDATE public.workout_exercise_sets SET set_number=i WHERE id=r.id;
  END LOOP;
  UPDATE public.workout_exercises SET prescribed_sets=i WHERE id=ex.id;

 WHEN 'append_exercise' THEN
  PERFORM 1 FROM public.exercise_library WHERE id=(p_payload->>'exercise_id')::uuid
   AND ((trainer_id=trainer AND is_custom) OR (trainer_id IS NULL AND NOT is_custom));
  IF NOT FOUND THEN RAISE EXCEPTION 'Exercise unavailable' USING ERRCODE='42501';END IF;
  n:=COALESCE((p_payload->>'sets')::integer,3);
  IF n<0 THEN RAISE EXCEPTION 'Invalid set count' USING ERRCODE='23514';END IF;
  INSERT INTO public.workout_exercises(workout_id,exercise_id,order_index,prescribed_sets,prescribed_reps,prescribed_rpe,rest_seconds)
   SELECT w.id,(p_payload->>'exercise_id')::uuid,COALESCE(max(order_index),-1)+1,n,
    COALESCE((p_payload->>'reps')::integer,10),(p_payload->>'rpe')::numeric,COALESCE((p_payload->>'rest')::integer,90)
   FROM public.workout_exercises WHERE workout_id=w.id RETURNING * INTO ex;
  INSERT INTO public.workout_exercise_sets(workout_exercise_id,set_number,weight,reps,rpe,completed)
   SELECT ex.id,k,0,ex.prescribed_reps,ex.prescribed_rpe,false FROM generate_series(1,n) k;
  result:=jsonb_build_object('exercise_id',ex.id);
 WHEN 'delete_exercise' THEN
  DELETE FROM public.workout_exercises WHERE id=(p_payload->>'exercise_id')::uuid AND workout_id=w.id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Workout exercise unavailable' USING ERRCODE='42501';END IF;
 WHEN 'reorder' THEN
  IF jsonb_typeof(p_payload->'ids') IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'Invalid workout order' USING ERRCODE='23514';END IF;
  SELECT array_agg(id ORDER BY id) INTO actual FROM public.workout_exercises WHERE workout_id=w.id;
  SELECT array_agg(v::uuid ORDER BY v::uuid) INTO wanted FROM jsonb_array_elements_text(p_payload->'ids') v;
  IF COALESCE(actual,ARRAY[]::uuid[]) IS DISTINCT FROM COALESCE(wanted,ARRAY[]::uuid[]) THEN
   RAISE EXCEPTION 'Workout order changed' USING ERRCODE='PT409';END IF;
  SELECT LEAST(COALESCE(min(order_index),0),0)-count(*)::integer-1 INTO n FROM public.workout_exercises WHERE workout_id=w.id;
  FOR r IN SELECT value::uuid id,ordinality::integer ord FROM jsonb_array_elements_text(p_payload->'ids') WITH ORDINALITY LOOP
   UPDATE public.workout_exercises SET order_index=n-r.ord WHERE id=r.id;
  END LOOP;
  FOR r IN SELECT value::uuid id,ordinality::integer ord FROM jsonb_array_elements_text(p_payload->'ids') WITH ORDINALITY LOOP
   UPDATE public.workout_exercises SET order_index=r.ord-1 WHERE id=r.id;
  END LOOP;
  -- Reindex group slots through a collision-free positive temporary range.
  SELECT COALESCE(max(position),0)+count(*)::integer+1 INTO n FROM public.workout_exercise_group_slots WHERE workout_id=w.id;
  FOR r IN SELECT id,row_number() OVER(ORDER BY id)::integer ord FROM public.workout_exercise_group_slots WHERE workout_id=w.id AND group_id IS NOT NULL LOOP
   UPDATE public.workout_exercise_group_slots SET position=n+r.ord WHERE id=r.id;
  END LOOP;
  FOR r IN SELECT slot.id,(row_number() OVER(PARTITION BY slot.group_id ORDER BY min(x.order_index),slot.id)-1)::integer pos
   FROM public.workout_exercise_group_slots slot JOIN public.workout_exercises x ON x.group_slot_id=slot.id
   WHERE slot.workout_id=w.id AND slot.group_id IS NOT NULL GROUP BY slot.id,slot.group_id LOOP
   UPDATE public.workout_exercise_group_slots SET position=r.pos WHERE id=r.id;
  END LOOP;
 WHEN 'replace' THEN
  SELECT * INTO ex FROM public.workout_exercises WHERE id=(p_payload->>'exercise_id')::uuid AND workout_id=w.id;
  IF ex.id IS NULL THEN RAISE EXCEPTION 'Workout exercise unavailable' USING ERRCODE='42501';END IF;
  destination:=public.replace_workout_exercise_atomic(ex.id,(p_payload->>'replacement_id')::uuid,
   (p_payload->>'expected_exercise_id')::uuid,COALESCE((p_payload->>'remaining_only')::boolean,false),
   ARRAY(SELECT value::uuid FROM jsonb_array_elements_text(COALESCE(p_payload->'order','[]'::jsonb))),
   ARRAY(SELECT value::uuid FROM jsonb_array_elements_text(p_payload->'set_ids')),
   ARRAY(SELECT value::uuid FROM jsonb_array_elements_text(p_payload->'completed_ids')));
  result:=jsonb_build_object('exercise_id',destination);destination:=w.id;
 WHEN 'snapshot' THEN
  IF jsonb_typeof(p_payload->'sets') IS DISTINCT FROM 'array' OR jsonb_typeof(p_payload->'notes') IS DISTINCT FROM 'array' THEN
   RAISE EXCEPTION 'Complete workout snapshot required' USING ERRCODE='23514';END IF;
  SELECT array_agg(s0.id ORDER BY s0.id) INTO actual FROM public.workout_exercise_sets s0
   JOIN public.workout_exercises x ON x.id=s0.workout_exercise_id WHERE x.workout_id=w.id;
  SELECT array_agg((v->>'id')::uuid ORDER BY (v->>'id')::uuid) INTO wanted FROM jsonb_array_elements(p_payload->'sets') v;
  IF COALESCE(actual,ARRAY[]::uuid[]) IS DISTINCT FROM COALESCE(wanted,ARRAY[]::uuid[]) THEN
   RAISE EXCEPTION 'Workout set membership changed' USING ERRCODE='PT409';END IF;
  SELECT array_agg(id ORDER BY id) INTO actual FROM public.workout_exercises WHERE workout_id=w.id;
  SELECT array_agg((v->>'id')::uuid ORDER BY (v->>'id')::uuid) INTO wanted FROM jsonb_array_elements(p_payload->'notes') v;
  IF COALESCE(actual,ARRAY[]::uuid[]) IS DISTINCT FROM COALESCE(wanted,ARRAY[]::uuid[]) THEN
   RAISE EXCEPTION 'Workout exercise membership changed' USING ERRCODE='PT409';END IF;
  FOR r IN SELECT * FROM jsonb_to_recordset(p_payload->'sets') AS q(id uuid,weight numeric,reps integer,rpe numeric,variation_value text,completed boolean) ORDER BY id LOOP
   UPDATE public.workout_exercise_sets SET weight=r.weight,reps=r.reps,rpe=r.rpe,variation_value=r.variation_value,completed=r.completed WHERE id=r.id;
  END LOOP;
  FOR r IN SELECT * FROM jsonb_to_recordset(p_payload->'notes') AS q(id uuid,notes text) ORDER BY id LOOP
   UPDATE public.workout_exercises SET notes=COALESCE(r.notes,'') WHERE id=r.id;
  END LOOP;
  IF COALESCE((p_payload->>'finish')::boolean,false) AND w.status<>'completed' THEN
   UPDATE public.workouts SET status='completed',completed_at=clock_timestamp() WHERE id=w.id;
  END IF;
 ELSE RAISE EXCEPTION 'Unknown workout command' USING ERRCODE='23514';
 END CASE;
 IF COALESCE((result->>'deleted')::boolean,false) THEN
  receipt:=jsonb_build_object('workout_id',w.id,'operation_id',p_operation_id,'deleted',true,'result',result);
 ELSE
  snapshot:=coachflow_private.workout_snapshot(destination,trainer);
  IF snapshot IS NULL THEN RAISE EXCEPTION 'Workout result missing' USING ERRCODE='23514';END IF;
  receipt:=jsonb_build_object('workout_id',destination,'operation_id',p_operation_id,
    'applied_revision',snapshot->>'edit_revision','result',result);
 END IF;
 INSERT INTO coachflow_private.workout_write_operations(trainer_id,operation_id,request,response) VALUES(trainer,p_operation_id,req,receipt);
 RETURN receipt||jsonb_build_object('replayed',false,'snapshot',snapshot);
END $fn$;
REVOKE ALL ON FUNCTION public.mutate_workout_atomic(uuid,uuid,uuid,text,jsonb) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.mutate_workout_atomic(uuid,uuid,uuid,text,jsonb) TO authenticated;
-- No old build can bypass the CAS/idempotency boundary through table DML or old RPCs.
DO $acl$ DECLARE t text;f record;BEGIN
 FOREACH t IN ARRAY ARRAY['workouts','workout_exercises','workout_exercise_sets','workout_exercise_groups','workout_exercise_group_slots'] LOOP
  EXECUTE format('REVOKE INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER ON TABLE public.%I FROM PUBLIC,anon,authenticated',t);
 END LOOP;
 FOR f IN SELECT p.oid::regprocedure signature FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
  WHERE n.nspname='public' AND (p.proname LIKE 'save_workout_plan_atomic%' OR p.proname LIKE 'reschedule_workout_atomic%'
   OR p.proname LIKE 'replace_remaining_workout_sets_atomic%' OR p.proname='replace_workout_exercise_atomic') LOOP
  EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC,anon,authenticated',f.signature);
 END LOOP;
END $acl$;
NOTIFY pgrst,'reload schema';
