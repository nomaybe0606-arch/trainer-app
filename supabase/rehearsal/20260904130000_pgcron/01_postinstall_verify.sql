/* Post-install catalog gate plus harmless transaction-control worker probe. */
BEGIN;
CREATE TABLE phase1c_m31_concurrency.transaction_probe (
  phase integer PRIMARY KEY,
  backend_pid integer NOT NULL,
  recorded_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE PROCEDURE phase1c_m31_concurrency.run_transaction_probe()
LANGUAGE plpgsql AS $$
DECLARE claimed integer;
BEGIN
  INSERT INTO phase1c_m31_concurrency.transaction_probe VALUES(1,pg_backend_pid())
    ON CONFLICT DO NOTHING;
  GET DIAGNOSTICS claimed=ROW_COUNT;
  COMMIT;
  IF claimed=0 THEN RETURN; END IF;
  INSERT INTO phase1c_m31_concurrency.transaction_probe VALUES(2,pg_backend_pid());
  COMMIT;
END $$;
REVOKE ALL ON phase1c_m31_concurrency.transaction_probe FROM PUBLIC;
REVOKE ALL ON PROCEDURE phase1c_m31_concurrency.run_transaction_probe() FROM PUBLIC;
INSERT INTO phase1c_m31_concurrency.baseline(key,value)
SELECT 'transaction_probe_jobid',cron.schedule(
  'phase1c_m31_transaction_probe','1 second',
  'CALL phase1c_m31_concurrency.run_transaction_probe()')::text;
COMMIT;

BEGIN;
DO $wait$
DECLARE v_until timestamptz:=clock_timestamp()+interval '20 seconds';
DECLARE v_jobid bigint:=(SELECT value::bigint FROM phase1c_m31_concurrency.baseline
  WHERE key='transaction_probe_jobid');
BEGIN
  LOOP
    EXIT WHEN (SELECT count(*) FROM phase1c_m31_concurrency.transaction_probe)=2;
    EXIT WHEN EXISTS(SELECT 1 FROM cron.job_run_details
      WHERE jobid=v_jobid AND status='failed');
    EXIT WHEN clock_timestamp()>=v_until;
    PERFORM pg_sleep(0.1);
  END LOOP;
  IF EXISTS(SELECT 1 FROM cron.job WHERE jobid=v_jobid) THEN
    PERFORM cron.unschedule(v_jobid);
  END IF;
END $wait$;
COMMIT;

DO $quiesce$
DECLARE v_until timestamptz:=clock_timestamp()+interval '20 seconds';
DECLARE v_jobid bigint:=(SELECT value::bigint
  FROM phase1c_m31_concurrency.baseline
  WHERE key='transaction_probe_jobid');
DECLARE v_running bigint;
BEGIN
  LOOP
    SELECT count(*) INTO v_running FROM cron.job_run_details
    WHERE jobid=v_jobid AND status='running';
    EXIT WHEN v_running=0;
    IF clock_timestamp()>=v_until THEN
      RAISE EXCEPTION 'STOP: transaction probe worker did not quiesce';
    END IF;
    PERFORM pg_sleep(0.1);
  END LOOP;
END $quiesce$;

BEGIN;
INSERT INTO phase1c_m31_concurrency.baseline(key,value)
SELECT 'transaction_probe_pass',(
  count(*)=2 AND count(DISTINCT backend_pid)=1
  AND min(backend_pid)<>pg_backend_pid()
  AND EXISTS(SELECT 1 FROM cron.job_run_details
    WHERE jobid=(SELECT value::bigint FROM phase1c_m31_concurrency.baseline
      WHERE key='transaction_probe_jobid') AND status='succeeded')
)::text FROM phase1c_m31_concurrency.transaction_probe
ON CONFLICT(key) DO UPDATE SET value=excluded.value;
INSERT INTO phase1c_m31_concurrency.baseline(key,value)
SELECT 'transaction_probe_details',jsonb_build_object(
  'rows',(SELECT coalesce(jsonb_agg(to_jsonb(p) ORDER BY phase),'[]'::jsonb)
    FROM phase1c_m31_concurrency.transaction_probe p),
  'runs',(SELECT coalesce(jsonb_agg(jsonb_build_object(
    'runid',runid,'pid',job_pid,'status',status,'message',return_message,
    'start',start_time,'end',end_time) ORDER BY runid),'[]'::jsonb)
    FROM cron.job_run_details WHERE jobid=(SELECT value::bigint
      FROM phase1c_m31_concurrency.baseline WHERE key='transaction_probe_jobid'))
)::text
ON CONFLICT(key) DO UPDATE SET value=excluded.value;
DELETE FROM cron.job_run_details WHERE jobid=(SELECT value::bigint
  FROM phase1c_m31_concurrency.baseline WHERE key='transaction_probe_jobid');
DELETE FROM phase1c_m31_concurrency.baseline WHERE key='transaction_probe_jobid';
DROP PROCEDURE phase1c_m31_concurrency.run_transaction_probe();
DROP TABLE phase1c_m31_concurrency.transaction_probe;
COMMIT;

WITH baseline AS (
  SELECT key,value FROM phase1c_m31_concurrency.baseline
), cron_default_acl AS (
  SELECT r.rolname,d.defaclobjtype,d.defaclacl
  FROM pg_catalog.pg_default_acl d JOIN pg_catalog.pg_roles r ON r.oid=d.defaclrole
  WHERE d.defaclnamespace='cron'::regnamespace
), actual_cron_default_grant AS (
  SELECT
    acl.rolname AS owner_role,
    acl.defaclobjtype,
    coalesce(grantee.rolname,'PUBLIC')::text AS grantee,
    coalesce(grantor.rolname,'PUBLIC')::text AS grantor,
    privilege.privilege_type,
    privilege.is_grantable
  FROM cron_default_acl acl
  CROSS JOIN LATERAL pg_catalog.aclexplode(acl.defaclacl) privilege
  LEFT JOIN pg_catalog.pg_roles grantee ON grantee.oid=privilege.grantee
  LEFT JOIN pg_catalog.pg_roles grantor ON grantor.oid=privilege.grantor
), expected_cron_default_privilege(defaclobjtype,privilege_type) AS (
  VALUES
    ('r'::"char",'SELECT'::text),('r'::"char",'INSERT'::text),
    ('r'::"char",'UPDATE'::text),('r'::"char",'DELETE'::text),
    ('r'::"char",'TRUNCATE'::text),('r'::"char",'REFERENCES'::text),
    ('r'::"char",'TRIGGER'::text),
    ('S'::"char",'USAGE'::text),('S'::"char",'SELECT'::text),
    ('S'::"char",'UPDATE'::text),('f'::"char",'EXECUTE'::text)
  UNION ALL
  SELECT 'r'::"char",'MAINTAIN'::text
  WHERE current_setting('server_version_num')::integer>=170000
), cron_default_grant_difference AS (
  SELECT difference.defaclobjtype,difference.privilege_type
  FROM (
    (
      SELECT defaclobjtype,privilege_type FROM expected_cron_default_privilege
      EXCEPT
      SELECT defaclobjtype,privilege_type FROM actual_cron_default_grant
      WHERE owner_role='supabase_admin' AND grantee='postgres'
        AND grantor='supabase_admin' AND is_grantable
    )
    UNION ALL
    (
      SELECT defaclobjtype,privilege_type FROM actual_cron_default_grant
      WHERE owner_role='supabase_admin' AND grantee='postgres'
        AND grantor='supabase_admin' AND is_grantable
      EXCEPT
      SELECT defaclobjtype,privilege_type FROM expected_cron_default_privilege
    )
  ) difference
), checkpoint AS (
  SELECT 1 n,'01_extension_and_schema'::text checkpoint,
    (SELECT count(*) FROM pg_catalog.pg_extension WHERE extname='pg_cron')=1
      AND to_regnamespace('cron') IS NOT NULL passed,
    jsonb_build_object('version',(SELECT extversion FROM pg_catalog.pg_extension WHERE extname='pg_cron')) details
  UNION ALL SELECT 2,'02_core_cron_objects',
    to_regclass('cron.job') IS NOT NULL AND to_regclass('cron.job_run_details') IS NOT NULL
      AND to_regprocedure('cron.schedule(text,text,text)') IS NOT NULL
      AND to_regprocedure('cron.unschedule(bigint)') IS NOT NULL
      AND to_regprocedure('cron.unschedule(text)') IS NOT NULL
      AND current_setting('cron.database_name')=current_database()
      AND current_setting('cron.max_running_jobs')::integer>=2
      AND current_setting('cron.launch_active_jobs')='on'
      AND current_setting('cron.log_run')='on',
    jsonb_build_object(
      'database_name',current_setting('cron.database_name'),
      'max_running_jobs',current_setting('cron.max_running_jobs'),
      'launch_active_jobs',current_setting('cron.launch_active_jobs'),
      'log_run',current_setting('cron.log_run'))
  UNION ALL SELECT 3,'03_transaction_control_independent_worker_probe',
    (SELECT value::boolean FROM baseline WHERE key='transaction_probe_pass'),
    (SELECT value::jsonb FROM baseline WHERE key='transaction_probe_details')
  UNION ALL SELECT 4,'04_callable_and_catalog_access',
    has_function_privilege(current_user,'cron.schedule(text,text,text)','EXECUTE')
      AND has_function_privilege(current_user,'cron.unschedule(bigint)','EXECUTE')
      AND has_table_privilege(current_user,'cron.job','SELECT')
      AND has_table_privilege(current_user,'cron.job_run_details','SELECT,DELETE'),
    jsonb_build_object('current_user',current_user)
  UNION ALL SELECT 5,'05_expected_cron_default_acl',
    (SELECT count(*) FROM cron_default_acl)=3
      AND (SELECT count(DISTINCT defaclobjtype) FROM cron_default_acl)=3
      AND NOT EXISTS(SELECT 1 FROM cron_default_acl
        WHERE rolname<>'supabase_admin'
          OR defaclobjtype NOT IN ('r'::"char",'S'::"char",'f'::"char"))
      AND NOT EXISTS(SELECT 1 FROM actual_cron_default_grant
        WHERE owner_role<>'supabase_admin' OR grantee<>'postgres'
          OR grantor<>'supabase_admin' OR NOT is_grantable)
      AND NOT EXISTS(SELECT 1 FROM cron_default_grant_difference),
    jsonb_build_object(
      'count',(SELECT count(*) FROM cron_default_acl),
      'rows',coalesce((SELECT jsonb_agg(to_jsonb(x)
        ORDER BY rolname,defaclobjtype) FROM cron_default_acl x),'[]'::jsonb),
      'expanded_grants',coalesce((SELECT jsonb_agg(to_jsonb(x)
        ORDER BY owner_role,defaclobjtype,privilege_type)
        FROM actual_cron_default_grant x),'[]'::jsonb),
      'grant_difference',coalesce((SELECT jsonb_agg(to_jsonb(x)
        ORDER BY defaclobjtype,privilege_type)
        FROM cron_default_grant_difference x),'[]'::jsonb),
      'postgres_self_grant_row_count',(SELECT count(*) FROM cron_default_acl
        WHERE rolname='postgres'))
  UNION ALL SELECT 6,'06_non_cron_extensions_unchanged',
    (SELECT pg_catalog.md5(coalesce(string_agg(pg_catalog.md5(jsonb_build_array(
      e.extname,e.extversion,n.nspname,r.rolname)::text),'' ORDER BY e.extname),''))
     FROM pg_catalog.pg_extension e JOIN pg_catalog.pg_namespace n ON n.oid=e.extnamespace
     JOIN pg_catalog.pg_roles r ON r.oid=e.extowner WHERE e.extname<>'pg_cron')
      =(SELECT value FROM baseline WHERE key='extension_fp'),'{}'::jsonb
  UNION ALL SELECT 7,'07_application_namespace_and_fixture_baseline',
    (SELECT pg_catalog.md5(coalesce(string_agg(pg_catalog.md5(jsonb_build_array(
      n.nspname,r.rolname,n.nspacl)::text),'' ORDER BY n.nspname),''))
     FROM pg_catalog.pg_namespace n JOIN pg_catalog.pg_roles r ON r.oid=n.nspowner
     WHERE n.nspname NOT IN('cron','phase1c_m31_concurrency'))
      =(SELECT value FROM baseline WHERE key='namespace_fp')
      AND NOT EXISTS(SELECT 1 FROM cron.job)
      AND NOT EXISTS(SELECT 1 FROM public.exercise_library WHERE id::text LIKE 'c1310000-%')
      AND NOT EXISTS(SELECT 1 FROM auth.users WHERE id::text LIKE 'c1310000-%')
      AND NOT EXISTS(SELECT 1 FROM public.trainer_profiles WHERE id::text LIKE 'c1310000-%')
      AND NOT EXISTS(SELECT 1 FROM public.user_roles WHERE user_id::text LIKE 'c1310000-%'),
    jsonb_build_object('remaining_job_count',(SELECT count(*) FROM cron.job))
)
SELECT checkpoint,coalesce(passed,false) AS passed,details,
  bool_and(coalesce(passed,false)) OVER() AS postinstall_go
FROM checkpoint ORDER BY n;
