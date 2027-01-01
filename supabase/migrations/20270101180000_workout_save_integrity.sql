-- Stage 11B. Local candidate only; production requires separate owner approval.
-- One revisioned, idempotent workout transaction; no existing data rewrite.
-- Older PWA clients cannot start a new mutation (including the old preparatory
-- blank snapshot). Already-recorded exact requests remain replayable.
CREATE FUNCTION public.workout_save_integrity_contract() RETURNS integer
LANGUAGE plpgsql STABLE SET search_path=pg_catalog AS $contract$
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authentication required' USING ERRCODE='42501'; END IF;
 RETURN 1;
END $contract$;
REVOKE ALL ON FUNCTION public.workout_save_integrity_contract() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.workout_save_integrity_contract() TO authenticated;

-- Domain facts, not service timestamps or group layout. Protect executed rows
-- against aggregate plan omission/truncation/relabel, including schedule merge.
CREATE FUNCTION coachflow_private.workout_performed_facts(p_workouts uuid[]) RETURNS jsonb
LANGUAGE sql VOLATILE SET search_path=pg_catalog AS $facts$
 SELECT COALESCE(jsonb_agg(jsonb_build_object(
   'id',s.id,'exercise_row_id',x.id,'exercise_id',x.exercise_id,
   'set_number',s.set_number,'weight',s.weight,'reps',s.reps,'rpe',s.rpe,
   'duration_seconds',s.duration_seconds,'variation_value',s.variation_value,
   'measurement_type',x.measurement_type,'completed',s.completed
 ) ORDER BY s.id),'[]'::jsonb)
 FROM public.workout_exercise_sets s
 JOIN public.workout_exercises x ON x.id=s.workout_exercise_id
 WHERE x.workout_id=ANY(p_workouts) AND s.completed;
$facts$;

-- Parent workout lock and current edit revision are held by mutate_workout_atomic.
-- Validate exact move membership and destination values BEFORE replacement.
CREATE FUNCTION coachflow_private.validate_workout_replacement_values(
 p_workout_id uuid,p_exercise_id uuid,p_payload jsonb
) RETURNS uuid[] LANGUAGE plpgsql SET search_path=pg_catalog AS $validate$
DECLARE ex public.workout_exercises; all_ids uuid[]; done_ids uuid[]; moving_ids uuid[];
 supplied uuid[]; remaining_only boolean; item jsonb; reps_num numeric; target_variation text;
BEGIN
 SELECT * INTO ex FROM public.workout_exercises WHERE id=p_exercise_id AND workout_id=p_workout_id;
 IF NOT FOUND THEN RAISE EXCEPTION 'Workout exercise unavailable' USING ERRCODE='42501'; END IF;
 IF ex.exercise_id IS DISTINCT FROM (p_payload->>'expected_exercise_id')::uuid THEN
  RAISE EXCEPTION 'Workout exercise changed while replacing sets' USING ERRCODE='PT409'; END IF;
 IF jsonb_typeof(p_payload->'remaining_only') IS DISTINCT FROM 'boolean'
    OR jsonb_typeof(p_payload->'set_ids') IS DISTINCT FROM 'array'
    OR jsonb_typeof(p_payload->'completed_ids') IS DISTINCT FROM 'array'
    OR jsonb_typeof(p_payload->'replacement_values') IS DISTINCT FROM 'array' THEN
  RAISE EXCEPTION 'Explicit replacement mode and complete destination set values required' USING ERRCODE='23514'; END IF;
 remaining_only:=(p_payload->>'remaining_only')::boolean;
 SELECT COALESCE(array_agg(id ORDER BY id),ARRAY[]::uuid[]),
        COALESCE(array_agg(id ORDER BY id) FILTER (WHERE completed),ARRAY[]::uuid[]),
        COALESCE(array_agg(id ORDER BY id) FILTER (WHERE NOT completed),ARRAY[]::uuid[])
 INTO all_ids,done_ids,moving_ids FROM public.workout_exercise_sets WHERE workout_exercise_id=ex.id;
 supplied:=ARRAY(SELECT value::uuid FROM jsonb_array_elements_text(p_payload->'set_ids') ORDER BY value::uuid);
 IF all_ids IS DISTINCT FROM supplied THEN RAISE EXCEPTION 'Workout sets changed while replacing exercise' USING ERRCODE='PT409'; END IF;
 supplied:=ARRAY(SELECT value::uuid FROM jsonb_array_elements_text(p_payload->'completed_ids') ORDER BY value::uuid);
 IF done_ids IS DISTINCT FROM supplied THEN RAISE EXCEPTION 'Workout completed sets changed while replacing exercise' USING ERRCODE='PT409'; END IF;
 IF NOT remaining_only AND cardinality(done_ids)>0 THEN
  RAISE EXCEPTION 'Full replacement cannot relabel completed workout results' USING ERRCODE='23514'; END IF;
 IF remaining_only AND (cardinality(done_ids)=0 OR cardinality(moving_ids)=0 OR EXISTS(
  SELECT 1 FROM (SELECT set_number,row_number() OVER (ORDER BY set_number,id) AS position
    FROM public.workout_exercise_sets WHERE workout_exercise_id=ex.id AND completed) contiguous
  WHERE contiguous.set_number<>contiguous.position
 )) THEN RAISE EXCEPTION 'Remaining replacement requires a contiguous completed prefix and remaining sets' USING ERRCODE='23514'; END IF;
 -- A replacement of an exercise by itself is not a useful mutation.
 IF ex.exercise_id IS NOT DISTINCT FROM (p_payload->>'replacement_id')::uuid THEN
  RAISE EXCEPTION 'Replacement exercise must be different' USING ERRCODE='23514'; END IF;
 SELECT CASE WHEN e.equipment = 'Гантели' AND e.muscle_group NOT IN
   ('Ноги','Ягодичные','Приводящие','Икры','Бицепс бедра','Квадрицепс') AND e.variation_type='grip_width'
   THEN 'none' ELSE COALESCE(e.variation_type,'none') END
 INTO target_variation FROM public.exercise_library e WHERE e.id=(p_payload->>'replacement_id')::uuid
   AND ((e.trainer_id=auth.uid() AND e.is_custom) OR (e.trainer_id IS NULL AND NOT e.is_custom));
 IF NOT FOUND THEN RAISE EXCEPTION 'Replacement exercise is unavailable' USING ERRCODE='23514'; END IF;
 FOR item IN SELECT value FROM jsonb_array_elements(p_payload->'replacement_values') LOOP
  IF jsonb_typeof(item) IS DISTINCT FROM 'object'
    OR NOT (item ?& ARRAY['id','weight','reps','duration_seconds','rpe','variation_value'])
    OR EXISTS(SELECT 1 FROM jsonb_object_keys(item) k WHERE k NOT IN ('id','weight','reps','duration_seconds','rpe','variation_value'))
    OR jsonb_typeof(item->'id') IS DISTINCT FROM 'string'
    OR jsonb_typeof(item->'weight') NOT IN ('number','null')
    OR jsonb_typeof(item->'reps') IS DISTINCT FROM 'number'
    OR jsonb_typeof(item->'duration_seconds') NOT IN ('number','null')
    OR jsonb_typeof(item->'rpe') NOT IN ('number','null')
    OR jsonb_typeof(item->'variation_value') NOT IN ('string','null')
  THEN RAISE EXCEPTION 'Invalid replacement set values' USING ERRCODE='23514'; END IF;
  reps_num:=(item->>'reps')::numeric;
  IF reps_num<0 OR reps_num>2147483647 OR reps_num<>trunc(reps_num)
     OR (item->>'duration_seconds')::numeric<0
     OR (item->>'variation_value' IS NOT NULL AND
       (target_variation='none' OR item->>'variation_value' NOT IN ('wide','medium','narrow')))
     OR (ex.measurement_type='time' AND reps_num<>0)
     OR (ex.measurement_type='reps' AND item->>'duration_seconds' IS NOT NULL)
   THEN RAISE EXCEPTION 'Invalid replacement measurement values' USING ERRCODE='23514'; END IF;
 END LOOP;
 supplied:=ARRAY(SELECT (value->>'id')::uuid FROM jsonb_array_elements(p_payload->'replacement_values') ORDER BY (value->>'id')::uuid);
 IF supplied IS DISTINCT FROM moving_ids THEN
  RAISE EXCEPTION 'Replacement values do not match uncompleted set membership' USING ERRCODE='PT409'; END IF;
 RETURN moving_ids;
END $validate$;

-- Apply values only to the same uncompleted rows now under the destination.
-- The old source is untouched by this update; any error aborts the whole RPC.
CREATE FUNCTION coachflow_private.apply_workout_replacement_values(
 p_destination uuid,p_moving_ids uuid[],p_values jsonb
) RETURNS void LANGUAGE plpgsql SET search_path=pg_catalog AS $apply$
DECLARE changed integer;
BEGIN
 UPDATE public.workout_exercise_sets v
 SET weight=seed.weight,reps=seed.reps,duration_seconds=seed.duration_seconds,
     rpe=seed.rpe,variation_value=seed.variation_value
 FROM jsonb_to_recordset(p_values) AS seed(id uuid,weight numeric,reps integer,duration_seconds numeric,rpe numeric,variation_value text)
 WHERE v.id=seed.id AND v.id=ANY(p_moving_ids)
   AND v.workout_exercise_id=p_destination AND NOT v.completed;
 GET DIAGNOSTICS changed=ROW_COUNT;
 IF changed<>cardinality(p_moving_ids) THEN
  RAISE EXCEPTION 'Replacement set destination changed' USING ERRCODE='PT409'; END IF;
END $apply$;

-- Keep the final order and group bookkeeping consistent before the receipt.
-- Deliberately scope all changes to the current workout; do not normalize other workouts.
CREATE FUNCTION coachflow_private.reindex_workout_structure_after_delete(p_workout_id uuid)
RETURNS void LANGUAGE plpgsql SET search_path=pg_catalog AS $reindex$
DECLARE n integer; r record;
BEGIN
 DELETE FROM public.workout_exercise_group_slots slot
 WHERE slot.workout_id=p_workout_id AND NOT EXISTS(
  SELECT 1 FROM public.workout_exercises x WHERE x.group_slot_id=slot.id AND x.workout_id=p_workout_id);
 UPDATE public.workout_exercise_group_slots slot SET group_id=NULL,position=NULL
 WHERE slot.workout_id=p_workout_id AND slot.group_id IN (
  SELECT x.group_id FROM public.workout_exercise_group_slots x WHERE x.workout_id=p_workout_id AND x.group_id IS NOT NULL
  GROUP BY x.group_id HAVING count(*)=1);
 DELETE FROM public.workout_exercise_groups g WHERE g.workout_id=p_workout_id AND NOT EXISTS(
  SELECT 1 FROM public.workout_exercise_group_slots slot WHERE slot.group_id=g.id AND slot.workout_id=p_workout_id);
 SELECT LEAST(COALESCE(min(order_index),0),0)-count(*)::integer-1 INTO n
  FROM public.workout_exercises WHERE workout_id=p_workout_id;
 FOR r IN SELECT id,row_number() OVER (ORDER BY order_index,id)::integer AS ord
   FROM public.workout_exercises WHERE workout_id=p_workout_id LOOP
  UPDATE public.workout_exercises SET order_index=n-r.ord WHERE id=r.id;
 END LOOP;
 FOR r IN SELECT id,row_number() OVER (ORDER BY order_index DESC,id)::integer-1 AS ord
   FROM public.workout_exercises WHERE workout_id=p_workout_id LOOP
  UPDATE public.workout_exercises SET order_index=r.ord WHERE id=r.id;
 END LOOP;
 SELECT COALESCE(max(position),0)+count(*)::integer+1 INTO n
  FROM public.workout_exercise_group_slots WHERE workout_id=p_workout_id;
 FOR r IN SELECT id,row_number() OVER (ORDER BY id)::integer ord
   FROM public.workout_exercise_group_slots WHERE workout_id=p_workout_id AND group_id IS NOT NULL LOOP
  UPDATE public.workout_exercise_group_slots SET position=n+r.ord WHERE id=r.id;
 END LOOP;
 FOR r IN SELECT slot.id,(row_number() OVER(PARTITION BY slot.group_id ORDER BY min(x.order_index),slot.id)-1)::integer AS pos
   FROM public.workout_exercise_group_slots slot JOIN public.workout_exercises x ON x.group_slot_id=slot.id
   WHERE slot.workout_id=p_workout_id AND slot.group_id IS NOT NULL GROUP BY slot.id,slot.group_id LOOP
  UPDATE public.workout_exercise_group_slots SET position=r.pos WHERE id=r.id;
 END LOOP;
END $reindex$;

CREATE FUNCTION coachflow_private.refresh_workout_continuation_offsets(p_slot_id uuid,p_workout_id uuid)
RETURNS void LANGUAGE sql VOLATILE SET search_path=pg_catalog AS $offsets$
 UPDATE public.workout_exercises x SET round_offset=expected.offset_n
 FROM (
  SELECT q.id,COALESCE(sum(q.prescribed_sets) OVER (ORDER BY q.continuation_index
    ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING),0)::integer AS offset_n
  FROM public.workout_exercises q
  WHERE p_slot_id IS NOT NULL AND q.group_slot_id=p_slot_id AND q.workout_id=p_workout_id
 ) expected
 WHERE x.id=expected.id AND x.workout_id=p_workout_id AND x.round_offset IS DISTINCT FROM expected.offset_n;
$offsets$;

-- Explicit history delete calls carry exact user-confirmed membership and
-- performed-result identities. Generic delete only removes unperformed data.
-- Grouped exercise deletion removes the whole logical slot, not one segment.
CREATE FUNCTION coachflow_private.delete_workout_exercise_confirmed(
 p_workout_id uuid,p_status text,p_payload jsonb,p_explicit boolean
) RETURNS jsonb LANGUAGE plpgsql SET search_path=pg_catalog AS $delete_exercise$
DECLARE ex public.workout_exercises; logical_ids uuid[]; promised uuid[]; all_ids uuid[]; done_ids uuid[];
BEGIN
 SELECT * INTO ex FROM public.workout_exercises WHERE id=(p_payload->>'exercise_id')::uuid AND workout_id=p_workout_id;
 IF NOT FOUND THEN RAISE EXCEPTION 'Workout exercise unavailable' USING ERRCODE='42501'; END IF;
 SELECT ARRAY(SELECT x.id FROM public.workout_exercises x WHERE x.workout_id=p_workout_id
  AND (x.id=ex.id OR (ex.group_slot_id IS NOT NULL AND x.group_slot_id=ex.group_slot_id)) ORDER BY x.id)
 INTO logical_ids;
 IF p_payload?'exercise_ids' THEN
  IF jsonb_typeof(p_payload->'exercise_ids') IS DISTINCT FROM 'array' THEN
   RAISE EXCEPTION 'Logical exercise membership required' USING ERRCODE='23514'; END IF;
  promised:=ARRAY(SELECT value::uuid FROM jsonb_array_elements_text(p_payload->'exercise_ids') ORDER BY value::uuid);
 ELSE
  promised:=ARRAY[ex.id];
 END IF;
 IF logical_ids IS DISTINCT FROM promised THEN
  RAISE EXCEPTION 'Workout logical exercise membership changed' USING ERRCODE='PT409'; END IF;
 SELECT COALESCE(array_agg(id ORDER BY id),ARRAY[]::uuid[]),
        COALESCE(array_agg(id ORDER BY id) FILTER (WHERE completed),ARRAY[]::uuid[])
 INTO all_ids,done_ids FROM public.workout_exercise_sets WHERE workout_exercise_id=ANY(logical_ids);
 IF p_explicit THEN
  IF p_payload->'confirm_history' IS DISTINCT FROM 'true'::jsonb
    OR jsonb_typeof(p_payload->'exercise_ids') IS DISTINCT FROM 'array'
    OR jsonb_typeof(p_payload->'expected_set_ids') IS DISTINCT FROM 'array'
    OR jsonb_typeof(p_payload->'expected_completed_ids') IS DISTINCT FROM 'array'
    OR (p_status<>'completed' AND cardinality(done_ids)=0) THEN
   RAISE EXCEPTION 'Explicit confirmation of history deletion required' USING ERRCODE='23514'; END IF;
  promised:=ARRAY(SELECT value::uuid FROM jsonb_array_elements_text(p_payload->'expected_set_ids') ORDER BY value::uuid);
  IF all_ids IS DISTINCT FROM promised THEN RAISE EXCEPTION 'Workout set membership changed' USING ERRCODE='PT409'; END IF;
  promised:=ARRAY(SELECT value::uuid FROM jsonb_array_elements_text(p_payload->'expected_completed_ids') ORDER BY value::uuid);
  IF done_ids IS DISTINCT FROM promised THEN RAISE EXCEPTION 'Workout completed sets changed' USING ERRCODE='PT409'; END IF;
 ELSIF cardinality(done_ids)>0 THEN
  RAISE EXCEPTION 'Use explicit history deletion for performed results' USING ERRCODE='23514';
 END IF;
 DELETE FROM public.workout_exercises WHERE workout_id=p_workout_id AND id=ANY(logical_ids);
 PERFORM coachflow_private.reindex_workout_structure_after_delete(p_workout_id);
 RETURN jsonb_build_object('deleted_exercise_ids',to_jsonb(logical_ids),'deleted_set_ids',to_jsonb(all_ids),'deleted_completed_set_ids',to_jsonb(done_ids));
END $delete_exercise$;

CREATE FUNCTION coachflow_private.delete_workout_set_confirmed(
 p_workout_id uuid,p_status text,p_payload jsonb,p_explicit boolean
) RETURNS jsonb LANGUAGE plpgsql SET search_path=pg_catalog AS $delete_set$
DECLARE ex public.workout_exercises; s public.workout_exercise_sets; all_ids uuid[]; done_ids uuid[]; promised uuid[]; r record; i integer:=0;
BEGIN
 SELECT * INTO ex FROM public.workout_exercises WHERE id=(p_payload->>'exercise_id')::uuid AND workout_id=p_workout_id;
 IF NOT FOUND THEN RAISE EXCEPTION 'Workout exercise unavailable' USING ERRCODE='42501'; END IF;
 SELECT * INTO s FROM public.workout_exercise_sets WHERE id=(p_payload->>'set_id')::uuid AND workout_exercise_id=ex.id;
 IF NOT FOUND THEN RAISE EXCEPTION 'Workout set unavailable' USING ERRCODE='42501'; END IF;
 IF p_explicit THEN
  IF p_payload->'confirm_history' IS DISTINCT FROM 'true'::jsonb
    OR jsonb_typeof(p_payload->'expected_set_ids') IS DISTINCT FROM 'array'
    OR jsonb_typeof(p_payload->'expected_completed_ids') IS DISTINCT FROM 'array'
    OR (p_status<>'completed' AND NOT s.completed) THEN
   RAISE EXCEPTION 'Explicit confirmation of history deletion required' USING ERRCODE='23514'; END IF;
  SELECT COALESCE(array_agg(id ORDER BY id),ARRAY[]::uuid[]),
         COALESCE(array_agg(id ORDER BY id) FILTER(WHERE completed),ARRAY[]::uuid[])
  INTO all_ids,done_ids FROM public.workout_exercise_sets WHERE workout_exercise_id=ex.id;
  promised:=ARRAY(SELECT value::uuid FROM jsonb_array_elements_text(p_payload->'expected_set_ids') ORDER BY value::uuid);
  IF all_ids IS DISTINCT FROM promised THEN RAISE EXCEPTION 'Workout set membership changed' USING ERRCODE='PT409'; END IF;
  promised:=ARRAY(SELECT value::uuid FROM jsonb_array_elements_text(p_payload->'expected_completed_ids') ORDER BY value::uuid);
  IF done_ids IS DISTINCT FROM promised THEN RAISE EXCEPTION 'Workout completed sets changed' USING ERRCODE='PT409'; END IF;
 ELSIF s.completed THEN
  RAISE EXCEPTION 'Use explicit history deletion for performed results' USING ERRCODE='23514';
 END IF;
 DELETE FROM public.workout_exercise_sets WHERE workout_exercise_id=ex.id AND id=s.id;
 FOR r IN SELECT id FROM public.workout_exercise_sets WHERE workout_exercise_id=ex.id ORDER BY set_number,id LOOP
  i:=i+1;UPDATE public.workout_exercise_sets SET set_number=i WHERE id=r.id AND set_number<>i;
 END LOOP;
 UPDATE public.workout_exercises SET prescribed_sets=i WHERE id=ex.id;
 PERFORM coachflow_private.refresh_workout_continuation_offsets(ex.group_slot_id,p_workout_id);
 RETURN jsonb_build_object('deleted_set_ids',jsonb_build_array(s.id),'deleted_completed_set_ids',
  CASE WHEN s.completed THEN jsonb_build_array(s.id) ELSE '[]'::jsonb END);
END $delete_set$;
REVOKE ALL ON FUNCTION coachflow_private.workout_performed_facts(uuid[]),
 coachflow_private.validate_workout_replacement_values(uuid,uuid,jsonb),
 coachflow_private.apply_workout_replacement_values(uuid,uuid[],jsonb),
 coachflow_private.reindex_workout_structure_after_delete(uuid),
 coachflow_private.refresh_workout_continuation_offsets(uuid,uuid),
 coachflow_private.delete_workout_exercise_confirmed(uuid,text,jsonb,boolean),
 coachflow_private.delete_workout_set_confirmed(uuid,text,jsonb,boolean)
 FROM PUBLIC,anon,authenticated,service_role;

-- Modify only explicitly anchored fragments of the current installed M44+M48
-- definition. Exact-one matching rejects unknown baselines; preserve OID,
-- owner, ACL, SECURITY DEFINER and other pg_proc metadata.
DO $migration$
DECLARE f_oid oid:='public.mutate_workout_atomic(uuid,uuid,uuid,text,jsonb)'::regprocedure;
 definition text; before_meta jsonb; after_meta jsonb; patch jsonb; old_fragment text; new_fragment text;
 patches jsonb:=jsonb_build_array(
  jsonb_build_object('old',$old$patched public.workout_exercise_sets; entry jsonb; old_sets uuid[]; r record; new_id uuid;n integer;i integer;field text;$old$,
   'new',$new$patched public.workout_exercise_sets; entry jsonb; old_sets uuid[]; r record; new_id uuid;n integer;i integer;field text;
 performed_facts jsonb; moving_ids uuid[];$new$),
  jsonb_build_object('old',$old$'delete_set','append_exercise','delete_exercise','reorder','replace','snapshot','measurement'$old$,
   'new',$new$'delete_set','delete_history_set','append_exercise','delete_exercise','delete_history_exercise','reorder','replace','snapshot','measurement'$new$),
  jsonb_build_object('old',$old$  RETURN receipt||jsonb_build_object('replayed',true,'snapshot',coachflow_private.workout_snapshot(destination,trainer));
 END IF;
 IF p_workout_id IS NULL THEN$old$,
   'new',$new$  RETURN receipt||jsonb_build_object('replayed',true,'snapshot',coachflow_private.workout_snapshot(destination,trainer));
 END IF;
 IF p_payload->>'save_integrity_version' IS DISTINCT FROM '1' THEN
  RAISE EXCEPTION 'Workout save integrity protocol required; update CoachMode before saving' USING ERRCODE='PT426'; END IF;
 IF p_workout_id IS NULL THEN$new$),
  jsonb_build_object('old',$old$ WHEN 'plan' THEN
  SELECT array_agg(s0.id) INTO old_sets$old$,
   'new',$new$ WHEN 'plan' THEN
  IF w.status='completed' THEN RAISE EXCEPTION 'Completed workout cannot be rewritten as a plan' USING ERRCODE='23514'; END IF;
  performed_facts:=coachflow_private.workout_performed_facts(ARRAY[w.id,target.id]);
  SELECT array_agg(s0.id) INTO old_sets$new$),
  jsonb_build_object('old',$old$   END IF;
  END LOOP;
 WHEN 'reschedule' THEN$old$,
   'new',$new$   END IF;
  END LOOP;
  IF coachflow_private.workout_performed_facts(ARRAY[destination]) IS DISTINCT FROM performed_facts THEN
   RAISE EXCEPTION 'Workout plan would modify performed results' USING ERRCODE='23514'; END IF;
 WHEN 'reschedule' THEN$new$),
  jsonb_build_object('old',$old$  result:=jsonb_build_object('set',to_jsonb(s));
 WHEN 'delete_set' THEN
  SELECT * INTO ex FROM public.workout_exercises WHERE id=(p_payload->>'exercise_id')::uuid AND workout_id=w.id;
  IF ex.id IS NULL THEN RAISE EXCEPTION 'Workout exercise unavailable' USING ERRCODE='42501';END IF;
  DELETE FROM public.workout_exercise_sets WHERE id=(p_payload->>'set_id')::uuid AND workout_exercise_id=ex.id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Workout set unavailable' USING ERRCODE='42501';END IF;
  i:=0;FOR r IN SELECT id FROM public.workout_exercise_sets WHERE workout_exercise_id=ex.id ORDER BY set_number,id LOOP
   i:=i+1;UPDATE public.workout_exercise_sets SET set_number=i WHERE id=r.id;
  END LOOP;
  UPDATE public.workout_exercises SET prescribed_sets=i WHERE id=ex.id;$old$,
   'new',$new$  PERFORM coachflow_private.refresh_workout_continuation_offsets(ex.group_slot_id,w.id);
  result:=jsonb_build_object('set',to_jsonb(s));
 WHEN 'delete_set','delete_history_set' THEN
  result:=coachflow_private.delete_workout_set_confirmed(w.id,w.status,p_payload,p_command='delete_history_set');$new$),
  jsonb_build_object('old',$old$ WHEN 'delete_exercise' THEN
  DELETE FROM public.workout_exercises WHERE id=(p_payload->>'exercise_id')::uuid AND workout_id=w.id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Workout exercise unavailable' USING ERRCODE='42501';END IF;$old$,
   'new',$new$ WHEN 'delete_exercise','delete_history_exercise' THEN
  result:=coachflow_private.delete_workout_exercise_confirmed(w.id,w.status,p_payload,p_command='delete_history_exercise');$new$),
  jsonb_build_object('old',$old$  IF ex.id IS NULL THEN RAISE EXCEPTION 'Workout exercise unavailable' USING ERRCODE='42501';END IF;
  destination:=public.replace_workout_exercise_atomic$old$,
   'new',$new$  IF ex.id IS NULL THEN RAISE EXCEPTION 'Workout exercise unavailable' USING ERRCODE='42501';END IF;
  IF p_payload->>'measurement_version' IS DISTINCT FROM '1' THEN
   RAISE EXCEPTION 'Measurement-aware replacement required' USING ERRCODE='23514'; END IF;
  moving_ids:=coachflow_private.validate_workout_replacement_values(w.id,ex.id,p_payload);
  destination:=public.replace_workout_exercise_atomic$new$),
  jsonb_build_object('old',$old$  result:=jsonb_build_object('exercise_id',destination);destination:=w.id;
 WHEN 'snapshot' THEN$old$,
   'new',$new$  PERFORM coachflow_private.apply_workout_replacement_values(destination,moving_ids,p_payload->'replacement_values');
  result:=jsonb_build_object('exercise_id',destination);destination:=w.id;
 WHEN 'snapshot' THEN$new$)
 );
BEGIN
 SELECT replace(pg_get_functiondef(f_oid),E'\r\n',E'\n'),to_jsonb(p)-'prosrc' INTO definition,before_meta FROM pg_proc p WHERE p.oid=f_oid;
 IF position('OR v.completed=false)' IN definition)=0 THEN
  RAISE EXCEPTION 'Expected M48 completed-set guard is missing'; END IF;
 FOR patch IN SELECT value FROM jsonb_array_elements(patches) LOOP
  old_fragment:=patch->>'old';new_fragment:=patch->>'new';
  IF (length(definition)-length(replace(definition,old_fragment,'')))/length(old_fragment)<>1 THEN
   RAISE EXCEPTION 'Unexpected workout command baseline; stage11b anchored patch mismatch: %',left(old_fragment,90); END IF;
  definition:=replace(definition,old_fragment,new_fragment);
 END LOOP;
 EXECUTE definition;
 SELECT to_jsonb(p)-'prosrc' INTO after_meta FROM pg_proc p WHERE p.oid=f_oid;
 IF before_meta IS DISTINCT FROM after_meta THEN
  RAISE EXCEPTION 'Workout command metadata changed; stage11b migration refused'; END IF;
END $migration$;
NOTIFY pgrst,'reload schema';
