/* Exact qualification cleanup. Preserves only baseline table for step 09. */
BEGIN;

INSERT INTO phase1c_m31_concurrency.baseline(key,value)
SELECT 'concurrency_all_passed',
  (bool_and(phase1c_m31_concurrency.scenario_pass(scenario)))::text
FROM unnest(ARRAY['C1','C2','C3','C4']) AS scenarios(scenario)
ON CONFLICT (key) DO UPDATE SET value=excluded.value;

INSERT INTO phase1c_m31_concurrency.baseline(key,value)
SELECT 'evidence_fingerprint',pg_catalog.md5(coalesce(string_agg(
  pg_catalog.md5(jsonb_build_array(scenario,worker,step,backend_pid,recorded_at,
    sqlstate,error_message,expected_result,actual_result,passed,details)::text),
  '' ORDER BY id),''))
FROM phase1c_m31_concurrency.evidence
ON CONFLICT (key) DO UPDATE SET value=excluded.value;

DO $unschedule$
DECLARE j record;
BEGIN
  FOR j IN SELECT q.jobid FROM phase1c_m31_concurrency.jobs q
    WHERE EXISTS(SELECT 1 FROM cron.job c WHERE c.jobid=q.jobid)
  LOOP
    PERFORM cron.unschedule(j.jobid);
  END LOOP;
END $unschedule$;
COMMIT;

DO $quiesce$
DECLARE v_until timestamptz:=clock_timestamp()+interval '25 seconds';
DECLARE v_running bigint;
DECLARE v_active bigint;
BEGIN
  LOOP
    SELECT count(*) INTO v_running
    FROM cron.job_run_details r
    JOIN phase1c_m31_concurrency.jobs j ON j.jobid=r.jobid
    WHERE r.status IN ('running','starting','connecting','sending');
    SELECT count(*) INTO v_active
    FROM pg_catalog.pg_stat_activity
    WHERE pid<>pg_backend_pid()
      AND query ~ 'CALL[[:space:]]+phase1c_m31_concurrency\.';
    EXIT WHEN v_running=0 AND v_active=0;
    IF clock_timestamp()>=v_until THEN
      RAISE EXCEPTION 'STOP: qualification workers remain: runs %, backends %',
        v_running,v_active;
    END IF;
    PERFORM pg_sleep(0.2);
  END LOOP;
END $quiesce$;

BEGIN;
DELETE FROM cron.job_run_details r
USING phase1c_m31_concurrency.jobs j WHERE r.jobid=j.jobid;

DELETE FROM public.exercise_library WHERE id IN (
  'c1310000-3101-4000-8000-000000000001','c1310000-3111-4000-8000-000000000001',
  'c1310000-3201-4000-8000-000000000001','c1310000-3211-4000-8000-000000000001',
  'c1310000-3301-4000-8000-000000000001','c1310000-3311-4000-8000-000000000001',
  'c1310000-3401-4000-8000-000000000001','c1310000-3411-4000-8000-000000000001'
);
DELETE FROM auth.users WHERE id='c1310000-0000-4000-8000-000000000031';

DROP PROCEDURE phase1c_m31_concurrency.run_holder(text);
DROP PROCEDURE phase1c_m31_concurrency.run_waiter(text);
DROP FUNCTION phase1c_m31_concurrency.scenario_pass(text);
DROP FUNCTION phase1c_m31_concurrency.final_invariant(text);
DROP FUNCTION phase1c_m31_concurrency.observe_blocking(text,text,integer,interval);
DROP FUNCTION phase1c_m31_concurrency.wait_signal_free(bigint,interval);
DROP FUNCTION phase1c_m31_concurrency.wait_signal_held(bigint,interval);
DROP FUNCTION phase1c_m31_concurrency.log_event(text,text,text,text,text,text,text,boolean,jsonb);
DROP FUNCTION phase1c_m31_concurrency.source_id(text);
DROP FUNCTION phase1c_m31_concurrency.target_id(text);
DROP FUNCTION phase1c_m31_concurrency.signal_key(text,text);
DROP TABLE phase1c_m31_concurrency.jobs;
DROP TABLE phase1c_m31_concurrency.claims;
DROP TABLE phase1c_m31_concurrency.evidence;
COMMIT;

SELECT
  (SELECT count(*) FROM cron.job WHERE jobname LIKE 'phase1c_m31_%') AS qualification_jobs,
  (SELECT count(*) FROM public.exercise_library WHERE id::text LIKE 'c1310000-%') AS exercise_residue,
  (SELECT count(*) FROM auth.users WHERE id::text LIKE 'c1310000-%') AS auth_residue,
  ((SELECT count(*) FROM public.trainer_profiles WHERE id::text LIKE 'c1310000-%')
    + (SELECT count(*) FROM public.user_roles WHERE user_id::text LIKE 'c1310000-%'))
    AS derived_auth_residue,
  (SELECT count(*) FROM pg_catalog.pg_stat_activity
    WHERE pid<>pg_backend_pid()
      AND query ~ 'CALL[[:space:]]+phase1c_m31_concurrency\.') AS active_workers,
  (SELECT count(*) FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n
    ON n.oid=c.relnamespace WHERE n.nspname='phase1c_m31_concurrency'
      AND c.relname NOT IN ('baseline','baseline_pkey'))
    AS helper_relations_except_baseline,
  (SELECT value::boolean FROM phase1c_m31_concurrency.baseline
    WHERE key='concurrency_all_passed') AS concurrency_all_passed,
  'STOP: require 0/0/0/0/0/0/true; then run 09'::text AS next_action;
