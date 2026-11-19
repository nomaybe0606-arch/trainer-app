// Pending M44, derived from the frozen M42 CAS boundary; no hosted execution.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
const path = 'supabase/proposals/exercise-measurements-20261119/M44.sql';
const canonicalPath = 'supabase/migrations/20261119120000_exercise_measurements.sql';
const source = readFileSync('supabase/migrations/20261029200000_versioned_atomic_workout_writes.sql','utf8');
let mutation = source.slice(source.indexOf('CREATE FUNCTION public.mutate_workout_atomic('), source.indexOf('REVOKE ALL ON FUNCTION public.mutate_workout_atomic'))
  .replace('CREATE FUNCTION public.', 'CREATE OR REPLACE FUNCTION public.');
function replace(before, after) {
  if (!mutation.includes(before)) throw Error('Frozen M42 anchor missing: ' + before.slice(0,80));
  mutation = mutation.replace(before, after);
}
replace("'replace','snapshot')", "'replace','snapshot','measurement')");
replace('patched public.workout_exercise_sets; r record;', 'patched public.workout_exercise_sets; entry jsonb; old_sets uuid[]; r record;');
replace(' CASE p_command', ` IF p_command='measurement' AND p_payload->>'measurement_version' IS DISTINCT FROM '1' THEN
  RAISE EXCEPTION 'Measurement protocol required' USING ERRCODE='23514'; END IF;
 IF p_payload->>'measurement_version' IS DISTINCT FROM '1' AND EXISTS(
  SELECT 1 FROM public.workout_exercises x WHERE x.workout_id IN(w.id,target.id) AND
   (x.weight_unit<>'kg' OR x.measurement_type<>'reps' OR EXISTS(
    SELECT 1 FROM public.workout_exercise_sets s0 WHERE s0.workout_exercise_id=x.id AND s0.weight IS NULL))) THEN
  RAISE EXCEPTION 'Measurement-aware client required (M44)' USING ERRCODE='23514'; END IF;
 IF p_command='snapshot' AND EXISTS(SELECT 1 FROM jsonb_array_elements(p_payload->'sets') v JOIN public.workout_exercise_sets s0 ON s0.id=(v->>'id')::uuid
  JOIN public.workout_exercises x ON x.id=s0.workout_exercise_id WHERE x.workout_id=w.id AND x.measurement_type='time' AND NOT(v?'duration_seconds')) THEN
  RAISE EXCEPTION 'Complete seconds values required' USING ERRCODE='23514'; END IF;
 CASE p_command`);
replace(" WHEN 'plan' THEN\n  destination:=", ` WHEN 'measurement' THEN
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
  destination:=`);
replace(" WHEN 'reschedule' THEN", `  FOR r IN SELECT value,ordinality-1 pos FROM jsonb_array_elements(p_payload->'entries') WITH ORDINALITY LOOP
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
 WHEN 'reschedule' THEN`);
replace("'weight','reps','rpe','variation_value','completed')", "'weight','reps','duration_seconds','rpe','variation_value','completed')");
replace('variation_value=patched.variation_value,completed=patched.completed WHERE id=s.id;', 'variation_value=patched.variation_value,completed=patched.completed,duration_seconds=patched.duration_seconds WHERE id=s.id;');
replace("SELECT new_id,ex.id,COALESCE(max(set_number),0)+1,0,0,NULL,NULL,false", "SELECT new_id,ex.id,COALESCE(max(set_number),0)+1,0,0,NULL,NULL,false");
replace("  result:=jsonb_build_object('exercise_id',ex.id);", `  PERFORM coachflow_private.set_exercise_measurement(w.id,ex.id,p_payload->>'weight_unit',p_payload->>'measurement_type',p_payload->>'measurement_type'='time');
  IF p_payload?'weight' THEN
   UPDATE public.workout_exercises SET prescribed_weight=(p_payload->>'weight')::numeric WHERE id=ex.id;
   UPDATE public.workout_exercise_sets SET weight=CASE WHEN p_payload->>'measurement_version'='1' THEN (p_payload->>'weight')::numeric ELSE COALESCE((p_payload->>'weight')::numeric,0) END WHERE workout_exercise_id=ex.id;
  END IF;
  IF p_payload->>'measurement_type'='time' THEN
   UPDATE public.workout_exercises SET prescribed_reps=0,prescribed_duration_seconds=(p_payload->>'duration_seconds')::numeric WHERE id=ex.id;
   UPDATE public.workout_exercise_sets SET reps=0,duration_seconds=(p_payload->>'duration_seconds')::numeric WHERE workout_exercise_id=ex.id;
  END IF;
  result:=jsonb_build_object('exercise_id',ex.id);`);
replace("  result:=jsonb_build_object('exercise_id',destination);destination:=w.id;", `  UPDATE public.workout_exercises SET weight_unit=ex.weight_unit,measurement_type=ex.measurement_type,
    prescribed_duration_seconds=ex.prescribed_duration_seconds,prescribed_weight=ex.prescribed_weight WHERE id=destination;
  result:=jsonb_build_object('exercise_id',destination);destination:=w.id;`);
replace('weight numeric,reps integer,rpe numeric,variation_value text,completed boolean)', 'weight numeric,reps integer,duration_seconds numeric,rpe numeric,variation_value text,completed boolean)');
replace('SET weight=r.weight,reps=r.reps,rpe=r.rpe,variation_value=r.variation_value,completed=r.completed', 'SET weight=r.weight,reps=r.reps,duration_seconds=r.duration_seconds,rpe=r.rpe,variation_value=r.variation_value,completed=r.completed');
replace(" IF COALESCE((result->>'deleted')::boolean,false) THEN", ` IF p_payload->>'measurement_version' IS DISTINCT FROM '1' AND EXISTS(
  SELECT 1 FROM public.workout_exercises x JOIN public.workout_exercise_sets s0 ON s0.workout_exercise_id=x.id
  WHERE x.workout_id=destination AND s0.weight IS NULL) THEN
  RAISE EXCEPTION 'Measurement-aware client required for absent weight (M44)' USING ERRCODE='23514'; END IF;
 IF EXISTS(SELECT 1 FROM public.workout_exercises x JOIN public.workout_exercise_sets v ON v.workout_exercise_id=x.id
   WHERE x.workout_id=destination AND ((x.measurement_type='time' AND v.reps<>0) OR (x.measurement_type='reps' AND v.duration_seconds IS NOT NULL)
    OR (v.weight IS NOT NULL AND NOT(v.weight>'-Infinity'::numeric AND v.weight<'Infinity'::numeric))
    OR (x.measurement_type='reps' AND x.prescribed_duration_seconds IS NOT NULL))) THEN
   RAISE EXCEPTION 'Repetitions and seconds are not interchangeable' USING ERRCODE='23514'; END IF;
 IF COALESCE((result->>'deleted')::boolean,false) THEN`);
const ddl = `-- PENDING M44. Local rehearsal only. Do not run in production without separate release approval.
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
`;
const sql = ddl + mutation + `
-- CREATE OR REPLACE retains M42 ACL. No raw DML/legacy RPC grants are added.
NOTIFY pgrst,'reload schema';
COMMIT;
`;
// The canonical migration has no inner COMMIT: the apply tool commits its ledger
// row in the same transaction. The proposal remains a standalone local rehearsal.
const canonicalSql=sql.replace(/^BEGIN;\r?\n/m,'').replace(/COMMIT;\s*$/,'');
if (process.argv.includes('--check')) {
 if (readFileSync(path,'utf8').replace(/\r\n/g,'\n') !== sql.replace(/\r\n/g,'\n')) throw Error('Pending M44 is not canonical');
 if (readFileSync(canonicalPath,'utf8').replace(/\r\n/g,'\n') !== canonicalSql.replace(/\r\n/g,'\n')) throw Error('M44 history entry differs from the reviewed proposal');
} else { mkdirSync('supabase/proposals/exercise-measurements-20261119',{recursive:true}); writeFileSync(path,sql); writeFileSync(canonicalPath,canonicalSql); }
console.log('Pending M44 ' + (process.argv.includes('--check') ? 'verified' : 'prepared') + '; no database connection.');
