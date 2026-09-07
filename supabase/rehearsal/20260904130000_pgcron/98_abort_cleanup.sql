/*
  Failure-only teardown preparation. Run after any post-install FAIL/SQL error.
  It removes only phase1c_m31 qualification jobs, fixtures and known helpers.
  It deliberately preserves baseline and pg_cron for atomic step 09.
*/
BEGIN;
DO $gate$
DECLARE j record;
BEGIN
  IF current_database()<>'postgres' OR current_user<>'postgres'
     OR NOT EXISTS(SELECT 1 FROM pg_catalog.pg_extension WHERE extname='pg_cron')
     OR to_regclass('phase1c_m31_concurrency.baseline') IS NULL THEN
    RAISE EXCEPTION 'STOP: abort cleanup cannot prove installed baseline state';
  END IF;
  FOR j IN SELECT jobid FROM cron.job WHERE jobname LIKE 'phase1c_m31_%' LOOP
    PERFORM cron.unschedule(j.jobid);
  END LOOP;
END $gate$;
COMMIT;

DO $quiesce$
DECLARE until_at timestamptz:=clock_timestamp()+interval '60 seconds';
DECLARE active_count bigint;
BEGIN
  LOOP
    SELECT count(*) INTO active_count
    FROM pg_catalog.pg_stat_activity
    WHERE pid<>pg_backend_pid()
      AND query ~ 'CALL[[:space:]]+phase1c_m31_concurrency\.';
    EXIT WHEN active_count=0;
    IF clock_timestamp()>=until_at THEN
      RAISE EXCEPTION 'STOP: % qualification workers remain active',active_count;
    END IF;
    PERFORM pg_sleep(0.2);
  END LOOP;
END $quiesce$;

BEGIN;
DELETE FROM cron.job_run_details
WHERE command ~ 'CALL[[:space:]]+phase1c_m31_concurrency\.';

DELETE FROM public.exercise_library WHERE id IN (
  'c1310000-3101-4000-8000-000000000001','c1310000-3111-4000-8000-000000000001',
  'c1310000-3201-4000-8000-000000000001','c1310000-3211-4000-8000-000000000001',
  'c1310000-3301-4000-8000-000000000001','c1310000-3311-4000-8000-000000000001',
  'c1310000-3401-4000-8000-000000000001','c1310000-3411-4000-8000-000000000001'
);
DELETE FROM auth.users
WHERE id='c1310000-0000-4000-8000-000000000031';

DROP PROCEDURE IF EXISTS phase1c_m31_concurrency.run_transaction_probe();
DROP PROCEDURE IF EXISTS phase1c_m31_concurrency.run_holder(text);
DROP PROCEDURE IF EXISTS phase1c_m31_concurrency.run_waiter(text);
DROP FUNCTION IF EXISTS phase1c_m31_concurrency.scenario_pass(text);
DROP FUNCTION IF EXISTS phase1c_m31_concurrency.final_invariant(text);
DROP FUNCTION IF EXISTS phase1c_m31_concurrency.observe_blocking(text,text,integer,interval);
DROP FUNCTION IF EXISTS phase1c_m31_concurrency.wait_signal_free(bigint,interval);
DROP FUNCTION IF EXISTS phase1c_m31_concurrency.wait_signal_held(bigint,interval);
DROP FUNCTION IF EXISTS phase1c_m31_concurrency.log_event(text,text,text,text,text,text,text,boolean,jsonb);
DROP FUNCTION IF EXISTS phase1c_m31_concurrency.source_id(text);
DROP FUNCTION IF EXISTS phase1c_m31_concurrency.target_id(text);
DROP FUNCTION IF EXISTS phase1c_m31_concurrency.signal_key(text,text);
DROP TABLE IF EXISTS phase1c_m31_concurrency.transaction_probe;
DROP TABLE IF EXISTS phase1c_m31_concurrency.jobs;
DROP TABLE IF EXISTS phase1c_m31_concurrency.claims;
DROP TABLE IF EXISTS phase1c_m31_concurrency.evidence;

INSERT INTO phase1c_m31_concurrency.baseline(key,value)
VALUES('abort_cleanup_complete','true')
ON CONFLICT(key) DO UPDATE SET value=excluded.value;
COMMIT;

SELECT
  (SELECT count(*) FROM cron.job WHERE jobname LIKE 'phase1c_m31_%') AS jobs,
  (SELECT count(*) FROM public.exercise_library WHERE id::text LIKE 'c1310000-%') AS exercises,
  (SELECT count(*) FROM auth.users WHERE id::text LIKE 'c1310000-%') AS users,
  ((SELECT count(*) FROM public.trainer_profiles WHERE id::text LIKE 'c1310000-%')
    + (SELECT count(*) FROM public.user_roles WHERE user_id::text LIKE 'c1310000-%'))
    AS derived_auth_rows,
  (SELECT count(*) FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n
    ON n.oid=c.relnamespace WHERE n.nspname='phase1c_m31_concurrency'
      AND c.relname NOT IN ('baseline','baseline_pkey'))
    AS helper_relations_except_baseline,
  'STOP: require 0/0/0/0/0, then run 09 exactly once'::text AS next_action;
