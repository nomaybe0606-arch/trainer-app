/* Atomic DROP EXTENSION (RESTRICT) plus exact baseline restoration gate. */
BEGIN;
DO $capture$
DECLARE k record;
BEGIN
  IF EXISTS(SELECT 1 FROM cron.job)
     OR EXISTS(SELECT 1 FROM public.exercise_library WHERE id::text LIKE 'c1310000-%')
     OR EXISTS(SELECT 1 FROM auth.users WHERE id::text LIKE 'c1310000-%')
     OR EXISTS(SELECT 1 FROM public.trainer_profiles WHERE id::text LIKE 'c1310000-%')
     OR EXISTS(SELECT 1 FROM public.user_roles WHERE user_id::text LIKE 'c1310000-%')
     OR NOT (
       coalesce((SELECT value::boolean FROM phase1c_m31_concurrency.baseline
         WHERE key='concurrency_all_passed'),false)
       OR coalesce((SELECT value::boolean FROM phase1c_m31_concurrency.baseline
         WHERE key='abort_cleanup_complete'),false)
     ) THEN
    RAISE EXCEPTION 'STOP: cleanup/qualification gate failed';
  END IF;
  IF (SELECT value FROM phase1c_m31_concurrency.baseline WHERE key='extension_fp')
       IS DISTINCT FROM 'aaa06909f41d96b40739d1c7ad7d1c29'
     OR (SELECT value FROM phase1c_m31_concurrency.baseline WHERE key='namespace_fp')
       IS DISTINCT FROM 'dc43113b6b7dc78a6df3877624b73ba9'
     OR (SELECT value FROM phase1c_m31_concurrency.baseline WHERE key='default_acl_fp')
       IS DISTINCT FROM 'd56ba70f5d063a3626ee920e201e415a'
     OR (SELECT value FROM phase1c_m31_concurrency.baseline WHERE key='role_fp')
       IS DISTINCT FROM '7886942c14acc283be43a38aebb998e5'
     OR (SELECT value FROM phase1c_m31_concurrency.baseline WHERE key='membership_fp')
       IS DISTINCT FROM '7265a478de689f4ad51b474a6761085e'
     OR (SELECT value FROM phase1c_m31_concurrency.baseline WHERE key='event_trigger_fp')
       IS DISTINCT FROM '4b75ee3ede140034258e5d4e0a440333'
     OR (SELECT value FROM phase1c_m31_concurrency.baseline WHERE key='ledger_fp')
       IS DISTINCT FROM 'b247136f6ec60ff9c06b96c6f09179f7'
     OR (SELECT value FROM phase1c_m31_concurrency.baseline WHERE key='candidate_sha256')
       IS DISTINCT FROM 'ae8632460f21ffc510083e4c95ac775c8814214bc311283dc083e49558ca899e'
  THEN
    RAISE EXCEPTION 'STOP: saved baseline identity is not the approved baseline';
  END IF;
  FOR k IN SELECT key,value FROM phase1c_m31_concurrency.baseline LOOP
    PERFORM set_config('phase1c_m31.restore_'||k.key,k.value,true);
  END LOOP;
END $capture$;

DROP TABLE phase1c_m31_concurrency.baseline;
DROP SCHEMA phase1c_m31_concurrency;
DROP EXTENSION pg_cron;

DO $verify$
DECLARE v text; v_count bigint;
BEGIN
  IF EXISTS(SELECT 1 FROM pg_catalog.pg_extension WHERE extname='pg_cron')
     OR to_regnamespace('cron') IS NOT NULL
     OR to_regnamespace('phase1c_m31_concurrency') IS NOT NULL THEN
    RAISE EXCEPTION 'STOP: extension/schema residue';
  END IF;
  SELECT pg_catalog.md5(coalesce(string_agg(pg_catalog.md5(jsonb_build_array(
    e.extname,e.extversion,n.nspname,r.rolname)::text),'' ORDER BY e.extname),''))
  INTO v FROM pg_catalog.pg_extension e JOIN pg_catalog.pg_namespace n ON n.oid=e.extnamespace
  JOIN pg_catalog.pg_roles r ON r.oid=e.extowner;
  IF v<>current_setting('phase1c_m31.restore_extension_fp') THEN RAISE EXCEPTION 'STOP: extension fp %',v; END IF;

  SELECT pg_catalog.md5(coalesce(string_agg(pg_catalog.md5(jsonb_build_array(
    n.nspname,r.rolname,n.nspacl)::text),'' ORDER BY n.nspname),'')) INTO v
  FROM pg_catalog.pg_namespace n JOIN pg_catalog.pg_roles r ON r.oid=n.nspowner;
  IF v<>current_setting('phase1c_m31.restore_namespace_fp') THEN RAISE EXCEPTION 'STOP: namespace fp %',v; END IF;

  SELECT pg_catalog.md5(coalesce(string_agg(pg_catalog.md5(jsonb_build_array(
    r.rolname,coalesce(n.nspname,''),d.defaclobjtype,d.defaclacl)::text),''
    ORDER BY r.rolname,coalesce(n.nspname,''),d.defaclobjtype),'')) INTO v
  FROM pg_catalog.pg_default_acl d JOIN pg_catalog.pg_roles r ON r.oid=d.defaclrole
  LEFT JOIN pg_catalog.pg_namespace n ON n.oid=d.defaclnamespace;
  IF v<>current_setting('phase1c_m31.restore_default_acl_fp') THEN RAISE EXCEPTION 'STOP: default ACL fp %',v; END IF;

  SELECT pg_catalog.md5(coalesce(string_agg(pg_catalog.md5(jsonb_build_array(
    r.rolname,r.rolsuper,r.rolinherit,r.rolcreaterole,r.rolcreatedb,
    r.rolcanlogin,r.rolreplication,r.rolbypassrls,r.rolconfig)::text),'' ORDER BY r.rolname),''))
  INTO v FROM pg_catalog.pg_roles r;
  IF v<>current_setting('phase1c_m31.restore_role_fp') THEN RAISE EXCEPTION 'STOP: role fp %',v; END IF;

  SELECT pg_catalog.md5(coalesce(string_agg(pg_catalog.md5(jsonb_build_array(
    gr.rolname,mr.rolname,xr.rolname,m.admin_option)::text),''
    ORDER BY gr.rolname,mr.rolname,xr.rolname),'')) INTO v
  FROM pg_catalog.pg_auth_members m JOIN pg_catalog.pg_roles gr ON gr.oid=m.roleid
  JOIN pg_catalog.pg_roles mr ON mr.oid=m.member JOIN pg_catalog.pg_roles xr ON xr.oid=m.grantor;
  IF v<>current_setting('phase1c_m31.restore_membership_fp') THEN RAISE EXCEPTION 'STOP: membership fp %',v; END IF;

  SELECT pg_catalog.md5(coalesce(string_agg(pg_catalog.md5(jsonb_build_array(
    et.evtname,et.evtevent,et.evtenabled,et.evttags,r.rolname,
    p.oid::regprocedure::text,pg_catalog.md5(pg_catalog.pg_get_functiondef(p.oid)))::text),
    '' ORDER BY et.evtname),'')) INTO v FROM pg_catalog.pg_event_trigger et
  JOIN pg_catalog.pg_roles r ON r.oid=et.evtowner JOIN pg_catalog.pg_proc p ON p.oid=et.evtfoid;
  IF v<>current_setting('phase1c_m31.restore_event_trigger_fp') THEN RAISE EXCEPTION 'STOP: event trigger fp %',v; END IF;

  SELECT pg_catalog.md5(coalesce(string_agg(version::text,'' ORDER BY version),'')) INTO v
  FROM supabase_migrations.schema_migrations;
  IF v<>current_setting('phase1c_m31.restore_ledger_fp') THEN RAISE EXCEPTION 'STOP: ledger fp %',v; END IF;

  WITH state AS (SELECT s.id,s.trainer_id,s.is_custom,s.is_archived,s.similar_exercise_id,
    t.trainer_id target_trainer_id,t.is_custom target_is_custom,t.is_archived target_is_archived,
    s.similar_exercise_id IS NOT NULL AND NOT(s.trainer_id IS NOT NULL AND s.is_custom
      AND s.similar_exercise_id IS DISTINCT FROM s.id AND t.trainer_id IS NULL AND NOT t.is_custom) invalid
    FROM public.exercise_library s LEFT JOIN public.exercise_library t ON t.id=s.similar_exercise_id)
  SELECT pg_catalog.md5(coalesce(string_agg(pg_catalog.md5(jsonb_build_array(id,trainer_id,
    is_custom,is_archived,similar_exercise_id,target_trainer_id,target_is_custom,target_is_archived)::text),
    '' ORDER BY id),'')),count(*) FILTER(WHERE invalid) INTO v,v_count FROM state;
  IF v<>current_setting('phase1c_m31.restore_similarity_fp') OR v_count<>0 THEN
    RAISE EXCEPTION 'STOP: similarity baseline drift % invalid %',v,v_count;
  END IF;
END $verify$;
COMMIT;

SELECT true AS baseline_restored,
  NOT EXISTS(SELECT 1 FROM pg_catalog.pg_extension WHERE extname='pg_cron') AS pg_cron_absent,
  to_regnamespace('cron') IS NULL AS cron_schema_absent,
  to_regnamespace('phase1c_m31_concurrency') IS NULL AS helper_schema_absent,
  'STOP: require all true; then run existing factual verifier'::text AS next_action;
