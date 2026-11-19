-- PENDING M44. Local rehearsal only. Do not run in production without separate release approval.
-- Canonical weight stays kg; no historical results or catalog rows are rewritten.
BEGIN;
DO $guard$ BEGIN
 IF to_regprocedure('public.mutate_workout_atomic(uuid,uuid,uuid,text,jsonb)') IS NULL OR
    to_regprocedure('coachflow_private.can_workout(uuid)') IS NULL OR
    to_regprocedure('coachflow_private.can_workout_row(uuid,uuid,uuid)') IS NULL THEN RAISE EXCEPTION 'M43 baseline required'; END IF;
 IF position('r.finished_at>=r.trial_ends_at' IN pg_get_functiondef('coachflow_private.can_workout(uuid)'::regprocedure))=0 OR
    position('r.finished_at>=r.trial_ends_at' IN pg_get_functiondef('coachflow_private.can_workout_row(uuid,uuid,uuid)'::regprocedure))=0 THEN
   RAISE EXCEPTION 'M43 restricted grace baseline required'; END IF;
END $guard$;
ALTER TABLE public.workout_exercises
 ADD COLUMN weight_unit text NOT NULL DEFAULT 'kg' CHECK(weight_unit IN('kg','lb')),
 ADD COLUMN measurement_type text NOT NULL DEFAULT 'reps' CHECK(measurement_type IN('reps','time')),
 ADD COLUMN prescribed_weight numeric,
 ADD COLUMN prescribed_duration_seconds numeric CHECK(prescribed_duration_seconds IS NULL OR (prescribed_duration_seconds>=0 AND prescribed_duration_seconds<'Infinity'::numeric));
ALTER TABLE public.workout_exercise_sets ALTER COLUMN weight DROP NOT NULL;
ALTER TABLE public.workout_exercise_sets ADD COLUMN duration_seconds numeric
 CHECK(duration_seconds IS NULL OR (duration_seconds>=0 AND duration_seconds<'Infinity'::numeric));
ALTER TABLE public.workout_template_exercises
 ADD COLUMN weight_unit text NOT NULL DEFAULT 'kg' CHECK(weight_unit IN('kg','lb')),
 ADD COLUMN measurement_type text NOT NULL DEFAULT 'reps' CHECK(measurement_type IN('reps','time')),
 ADD COLUMN target_weight numeric,
 ADD COLUMN target_duration_seconds numeric CHECK(target_duration_seconds IS NULL OR (target_duration_seconds>=0 AND target_duration_seconds<'Infinity'::numeric)),
 ADD CONSTRAINT template_measurement_values CHECK((measurement_type='reps' AND target_duration_seconds IS NULL) OR (measurement_type='time' AND target_reps=0));
CREATE FUNCTION public.workout_measurement_contract() RETURNS integer LANGUAGE plpgsql STABLE SET search_path=pg_catalog AS $f$
 BEGIN IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authentication required' USING ERRCODE='42501'; END IF; RETURN 44; END $f$;
REVOKE ALL ON FUNCTION public.workout_measurement_contract() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.workout_measurement_contract() TO authenticated;
CREATE FUNCTION coachflow_private.set_exercise_measurement(p_workout uuid,p_exercise uuid,p_unit text,p_type text,p_clear boolean)
 RETURNS void LANGUAGE plpgsql SET search_path=pg_catalog AS $f$
 DECLARE row public.workout_exercises; BEGIN
 SELECT * INTO row FROM public.workout_exercises WHERE id=p_exercise AND workout_id=p_workout;
 IF NOT FOUND THEN RAISE EXCEPTION 'Workout exercise unavailable' USING ERRCODE='42501'; END IF;
 IF p_unit IS NOT NULL AND p_unit NOT IN('kg','lb') OR p_type IS NOT NULL AND p_type NOT IN('reps','time') THEN
  RAISE EXCEPTION 'Invalid exercise measurement' USING ERRCODE='23514'; END IF;
 IF p_type IS NOT NULL AND (p_type<>row.measurement_type OR p_clear) THEN
  IF NOT p_clear AND EXISTS(SELECT 1 FROM public.workout_exercise_sets WHERE workout_exercise_id=row.id AND (reps<>0 OR duration_seconds IS NOT NULL)) THEN
   RAISE EXCEPTION 'Confirm clearing incompatible second values' USING ERRCODE='23514'; END IF;
  UPDATE public.workout_exercise_sets SET reps=0,duration_seconds=NULL WHERE workout_exercise_id=row.id;
  UPDATE public.workout_exercises SET prescribed_reps=0,prescribed_duration_seconds=NULL WHERE id=row.id;
 END IF;
 UPDATE public.workout_exercises SET weight_unit=COALESCE(p_unit,weight_unit),measurement_type=COALESCE(p_type,measurement_type)
  WHERE id=row.id AND (weight_unit IS DISTINCT FROM COALESCE(p_unit,weight_unit) OR measurement_type IS DISTINCT FROM COALESCE(p_type,measurement_type));
 END $f$;
REVOKE ALL ON FUNCTION coachflow_private.set_exercise_measurement(uuid,uuid,text,text,boolean) FROM PUBLIC,anon,authenticated;
CREATE OR REPLACE FUNCTION public.mutate_workout_atomic(
 p_workout_id uuid,p_expected_revision uuid,p_operation_id uuid,p_command text,p_payload jsonb
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $fn$
DECLARE
 trainer uuid:=auth.uid(); w public.workouts; target public.workouts; existing record;
 req jsonb;receipt jsonb;result jsonb:='{}';snapshot jsonb;actual uuid[];wanted uuid[];
 destination uuid:=p_workout_id; ex public.workout_exercises; s public.workout_exercise_sets;
 patched public.workout_exercise_sets; entry jsonb; old_sets uuid[]; r record; new_id uuid;n integer;i integer;field text;
BEGIN
 IF trainer IS NULL OR NOT EXISTS(SELECT 1 FROM auth.users WHERE id=trainer) THEN
  RAISE EXCEPTION 'Authentication required' USING ERRCODE='42501';END IF;
 IF p_operation_id IS NULL OR p_payload IS NULL OR jsonb_typeof(p_payload)<>'object'
  OR p_command IS NULL OR p_command NOT IN('plan','reschedule','unschedule','delete_workout','patch_set','patch_note','append_set','delete_set','append_exercise','delete_exercise','reorder','replace','snapshot','measurement') THEN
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
 IF p_command='measurement' AND p_payload->>'measurement_version' IS DISTINCT FROM '1' THEN
  RAISE EXCEPTION 'Measurement protocol required' USING ERRCODE='23514'; END IF;
 IF p_payload->>'measurement_version' IS DISTINCT FROM '1' AND EXISTS(
  SELECT 1 FROM public.workout_exercises x WHERE x.workout_id IN(w.id,target.id) AND
   (x.weight_unit<>'kg' OR x.measurement_type<>'reps' OR EXISTS(
    SELECT 1 FROM public.workout_exercise_sets s0 WHERE s0.workout_exercise_id=x.id AND s0.weight IS NULL))) THEN
  RAISE EXCEPTION 'Measurement-aware client required (M44)' USING ERRCODE='23514'; END IF;
 IF p_command='snapshot' AND EXISTS(SELECT 1 FROM jsonb_array_elements(p_payload->'sets') v JOIN public.workout_exercise_sets s0 ON s0.id=(v->>'id')::uuid
  JOIN public.workout_exercises x ON x.id=s0.workout_exercise_id WHERE x.workout_id=w.id AND x.measurement_type='time' AND NOT(v?'duration_seconds')) THEN
  RAISE EXCEPTION 'Complete seconds values required' USING ERRCODE='23514'; END IF;
 CASE p_command
 WHEN 'measurement' THEN
  PERFORM coachflow_private.set_exercise_measurement(w.id,(p_payload->>'exercise_id')::uuid,
    p_payload->>'weight_unit',p_payload->>'measurement_type',COALESCE((p_payload->>'clear_second')::boolean,false));
 WHEN 'plan' THEN
  SELECT array_agg(s0.id) INTO old_sets FROM public.workout_exercise_sets s0 JOIN public.workout_exercises x ON x.id=s0.workout_exercise_id WHERE x.workout_id=w.id;
  FOR entry IN SELECT value FROM jsonb_array_elements(p_payload->'entries') LOOP
   IF entry->'initial_sets' IS NOT NULL AND entry->'initial_sets'<>'null'::jsonb AND
     (jsonb_typeof(entry->'initial_sets')<>'array' OR jsonb_array_length(entry->'initial_sets')<>(entry->>'sets')::integer) THEN
    RAISE EXCEPTION 'Complete copied set values required' USING ERRCODE='23514'; END IF;
   IF jsonb_typeof(entry->'initial_sets')='array' AND EXISTS(
     SELECT 1 FROM jsonb_array_elements(entry->'initial_sets') seed WHERE
      (COALESCE(entry->>'measurement_type','reps')='time' AND COALESCE((seed->>'reps')::integer,0)<>0) OR
      (COALESCE(entry->>'measurement_type','reps')='reps' AND seed->>'duration_seconds' IS NOT NULL)) THEN
    RAISE EXCEPTION 'Copied repetitions and seconds are not interchangeable' USING ERRCODE='23514'; END IF;
   IF entry->>'workout_exercise_id' IS NOT NULL THEN
    PERFORM coachflow_private.set_exercise_measurement(w.id,(entry->>'workout_exercise_id')::uuid,
      entry->>'weight_unit',entry->>'measurement_type',COALESCE((entry->>'clear_second')::boolean,false));
   END IF;
  END LOOP;
  -- Our own metadata/clear writes touch updated_at. CAS was already checked
  -- while holding the parent lock; pass the refreshed timestamp to legacy plan.
  IF p_workout_id IS NOT NULL THEN SELECT updated_at INTO w.updated_at FROM public.workouts WHERE id=w.id; END IF;
  destination:=public.save_workout_plan_atomic(p_workout_id,(p_payload->>'template_id')::uuid,
   (p_payload->>'client_id')::uuid,p_payload->>'name',(p_payload->>'scheduled_date')::date,
   (p_payload->>'scheduled_time')::time,p_payload->'entries',CASE WHEN p_workout_id IS NULL THEN NULL ELSE w.updated_at END);
  FOR r IN SELECT value,ordinality-1 pos FROM jsonb_array_elements(p_payload->'entries') WITH ORDINALITY LOOP
   SELECT * INTO ex FROM public.workout_exercises WHERE workout_id=destination AND order_index=r.pos;
   PERFORM coachflow_private.set_exercise_measurement(destination,ex.id,r.value->>'weight_unit',r.value->>'measurement_type',false);
   UPDATE public.workout_exercises SET prescribed_weight=(r.value->>'weight')::numeric,
     prescribed_duration_seconds=(r.value->>'duration_seconds')::numeric WHERE id=ex.id;
   UPDATE public.workout_exercise_sets SET duration_seconds=CASE WHEN ex.measurement_type='time' OR r.value->>'measurement_type'='time' THEN (r.value->>'duration_seconds')::numeric ELSE NULL END,
     weight=CASE WHEN p_payload->>'measurement_version'='1' THEN (r.value->>'weight')::numeric ELSE COALESCE((r.value->>'weight')::numeric,0) END
    WHERE workout_exercise_id=ex.id AND NOT(id=ANY(COALESCE(old_sets,ARRAY[]::uuid[])));
   IF jsonb_typeof(r.value->'initial_sets')='array' THEN
    UPDATE public.workout_exercise_sets v SET weight=(seed.value->>'weight')::numeric,
      reps=CASE WHEN COALESCE(r.value->>'measurement_type','reps')='time' THEN 0 ELSE (seed.value->>'reps')::integer END,
      duration_seconds=CASE WHEN r.value->>'measurement_type'='time' THEN (seed.value->>'duration_seconds')::numeric ELSE NULL END,
      rpe=(seed.value->>'rpe')::numeric,variation_value=seed.value->>'variation_value'
     FROM jsonb_array_elements(r.value->'initial_sets') WITH ORDINALITY seed(value,ord)
     WHERE v.workout_exercise_id=ex.id AND v.set_number=seed.ord AND NOT(v.id=ANY(COALESCE(old_sets,ARRAY[]::uuid[])));
   END IF;
  END LOOP;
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
  IF field IS NULL OR field NOT IN('weight','reps','duration_seconds','rpe','variation_value','completed') OR NOT p_payload?'value' THEN
   RAISE EXCEPTION 'Invalid set field' USING ERRCODE='23514';END IF;
  patched:=jsonb_populate_record(s,jsonb_build_object(field,p_payload->'value'));
  UPDATE public.workout_exercise_sets SET weight=patched.weight,reps=patched.reps,rpe=patched.rpe,
   variation_value=patched.variation_value,completed=patched.completed,duration_seconds=patched.duration_seconds WHERE id=s.id;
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
  PERFORM coachflow_private.set_exercise_measurement(w.id,ex.id,p_payload->>'weight_unit',p_payload->>'measurement_type',p_payload->>'measurement_type'='time');
  IF p_payload?'weight' THEN
   UPDATE public.workout_exercises SET prescribed_weight=(p_payload->>'weight')::numeric WHERE id=ex.id;
   UPDATE public.workout_exercise_sets SET weight=CASE WHEN p_payload->>'measurement_version'='1' THEN (p_payload->>'weight')::numeric ELSE COALESCE((p_payload->>'weight')::numeric,0) END WHERE workout_exercise_id=ex.id;
  END IF;
  IF p_payload->>'measurement_type'='time' THEN
   UPDATE public.workout_exercises SET prescribed_reps=0,prescribed_duration_seconds=(p_payload->>'duration_seconds')::numeric WHERE id=ex.id;
   UPDATE public.workout_exercise_sets SET reps=0,duration_seconds=(p_payload->>'duration_seconds')::numeric WHERE workout_exercise_id=ex.id;
  END IF;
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
  UPDATE public.workout_exercises SET weight_unit=ex.weight_unit,measurement_type=ex.measurement_type,
    prescribed_duration_seconds=ex.prescribed_duration_seconds,prescribed_weight=ex.prescribed_weight WHERE id=destination;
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
  FOR r IN SELECT * FROM jsonb_to_recordset(p_payload->'sets') AS q(id uuid,weight numeric,reps integer,duration_seconds numeric,rpe numeric,variation_value text,completed boolean) ORDER BY id LOOP
   UPDATE public.workout_exercise_sets SET weight=r.weight,reps=r.reps,duration_seconds=r.duration_seconds,rpe=r.rpe,variation_value=r.variation_value,completed=r.completed WHERE id=r.id;
  END LOOP;
  FOR r IN SELECT * FROM jsonb_to_recordset(p_payload->'notes') AS q(id uuid,notes text) ORDER BY id LOOP
   UPDATE public.workout_exercises SET notes=COALESCE(r.notes,'') WHERE id=r.id;
  END LOOP;
  IF COALESCE((p_payload->>'finish')::boolean,false) AND w.status<>'completed' THEN
   UPDATE public.workouts SET status='completed',completed_at=clock_timestamp() WHERE id=w.id;
  END IF;
 ELSE RAISE EXCEPTION 'Unknown workout command' USING ERRCODE='23514';
 END CASE;
 IF p_payload->>'measurement_version' IS DISTINCT FROM '1' AND EXISTS(
  SELECT 1 FROM public.workout_exercises x JOIN public.workout_exercise_sets s0 ON s0.workout_exercise_id=x.id
  WHERE x.workout_id=destination AND s0.weight IS NULL) THEN
  RAISE EXCEPTION 'Measurement-aware client required for absent weight (M44)' USING ERRCODE='23514'; END IF;
 IF EXISTS(SELECT 1 FROM public.workout_exercises x JOIN public.workout_exercise_sets v ON v.workout_exercise_id=x.id
   WHERE x.workout_id=destination AND ((x.measurement_type='time' AND v.reps<>0) OR (x.measurement_type='reps' AND v.duration_seconds IS NOT NULL)
    OR (v.weight IS NOT NULL AND NOT(v.weight>'-Infinity'::numeric AND v.weight<'Infinity'::numeric))
    OR (x.measurement_type='reps' AND x.prescribed_duration_seconds IS NOT NULL))) THEN
   RAISE EXCEPTION 'Repetitions and seconds are not interchangeable' USING ERRCODE='23514'; END IF;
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

-- CREATE OR REPLACE retains M42 ACL. No raw DML/legacy RPC grants are added.
NOTIFY pgrst,'reload schema';
COMMIT;
