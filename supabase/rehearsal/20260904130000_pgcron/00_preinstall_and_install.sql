/* Disposable wawvjwniavdmnzyozlbj only. Persistent pg_cron install. */
BEGIN;

DO $gate$
DECLARE
  v_text text;
  v_count bigint;
BEGIN
  IF current_database() <> 'postgres' OR current_user <> 'postgres' THEN
    RAISE EXCEPTION 'STOP: unexpected database/user %/%',
      current_database(), current_user;
  END IF;

  IF EXISTS (SELECT 1 FROM pg_catalog.pg_extension WHERE extname = 'pg_cron')
     OR to_regnamespace('cron') IS NOT NULL
     OR to_regnamespace('phase1c_m31_concurrency') IS NOT NULL THEN
    RAISE EXCEPTION 'STOP: pg_cron/cron/helper state is not clean';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_available_extensions
    WHERE name = 'pg_cron'
  ) THEN
    RAISE EXCEPTION 'STOP: pg_cron is unavailable';
  END IF;

  SELECT pg_catalog.md5(coalesce(string_agg(
    pg_catalog.md5(jsonb_build_array(
      e.extname, e.extversion, n.nspname, r.rolname
    )::text), '' ORDER BY e.extname), ''))
  INTO v_text
  FROM pg_catalog.pg_extension e
  JOIN pg_catalog.pg_namespace n ON n.oid = e.extnamespace
  JOIN pg_catalog.pg_roles r ON r.oid = e.extowner;
  IF v_text <> 'aaa06909f41d96b40739d1c7ad7d1c29' THEN
    RAISE EXCEPTION 'STOP: extension baseline drift %', v_text;
  END IF;
  PERFORM set_config('phase1c_m31.extension_fp', v_text, true);

  SELECT pg_catalog.md5(coalesce(string_agg(
    pg_catalog.md5(jsonb_build_array(n.nspname, r.rolname, n.nspacl)::text),
    '' ORDER BY n.nspname), ''))
  INTO v_text
  FROM pg_catalog.pg_namespace n
  JOIN pg_catalog.pg_roles r ON r.oid = n.nspowner;
  IF v_text <> 'dc43113b6b7dc78a6df3877624b73ba9' THEN
    RAISE EXCEPTION 'STOP: namespace/ACL baseline drift %', v_text;
  END IF;
  PERFORM set_config('phase1c_m31.namespace_fp', v_text, true);

  SELECT pg_catalog.md5(coalesce(string_agg(
    pg_catalog.md5(jsonb_build_array(
      r.rolname, coalesce(n.nspname, ''), d.defaclobjtype, d.defaclacl
    )::text), '' ORDER BY r.rolname, coalesce(n.nspname, ''), d.defaclobjtype
  ), ''))
  INTO v_text
  FROM pg_catalog.pg_default_acl d
  JOIN pg_catalog.pg_roles r ON r.oid = d.defaclrole
  LEFT JOIN pg_catalog.pg_namespace n ON n.oid = d.defaclnamespace;
  IF v_text <> 'd56ba70f5d063a3626ee920e201e415a' THEN
    RAISE EXCEPTION 'STOP: default ACL baseline drift %', v_text;
  END IF;
  PERFORM set_config('phase1c_m31.default_acl_fp', v_text, true);

  SELECT pg_catalog.md5(coalesce(string_agg(
    pg_catalog.md5(jsonb_build_array(
      r.rolname, r.rolsuper, r.rolinherit, r.rolcreaterole,
      r.rolcreatedb, r.rolcanlogin, r.rolreplication,
      r.rolbypassrls, r.rolconfig
    )::text), '' ORDER BY r.rolname), ''))
  INTO v_text FROM pg_catalog.pg_roles r;
  IF v_text <> '7886942c14acc283be43a38aebb998e5' THEN
    RAISE EXCEPTION 'STOP: role baseline drift %', v_text;
  END IF;
  PERFORM set_config('phase1c_m31.role_fp', v_text, true);

  SELECT pg_catalog.md5(coalesce(string_agg(
    pg_catalog.md5(jsonb_build_array(
      granted.rolname, member.rolname, grantor.rolname, m.admin_option
    )::text), '' ORDER BY granted.rolname, member.rolname, grantor.rolname
  ), ''))
  INTO v_text
  FROM pg_catalog.pg_auth_members m
  JOIN pg_catalog.pg_roles granted ON granted.oid = m.roleid
  JOIN pg_catalog.pg_roles member ON member.oid = m.member
  JOIN pg_catalog.pg_roles grantor ON grantor.oid = m.grantor;
  IF v_text <> '7265a478de689f4ad51b474a6761085e' THEN
    RAISE EXCEPTION 'STOP: membership baseline drift %', v_text;
  END IF;
  PERFORM set_config('phase1c_m31.membership_fp', v_text, true);

  SELECT pg_catalog.md5(coalesce(string_agg(
    pg_catalog.md5(jsonb_build_array(
      et.evtname, et.evtevent, et.evtenabled, et.evttags,
      r.rolname, p.oid::regprocedure::text,
      pg_catalog.md5(pg_catalog.pg_get_functiondef(p.oid))
    )::text), '' ORDER BY et.evtname), ''))
  INTO v_text
  FROM pg_catalog.pg_event_trigger et
  JOIN pg_catalog.pg_roles r ON r.oid = et.evtowner
  JOIN pg_catalog.pg_proc p ON p.oid = et.evtfoid;
  IF v_text <> '4b75ee3ede140034258e5d4e0a440333' THEN
    RAISE EXCEPTION 'STOP: event-trigger baseline drift %', v_text;
  END IF;
  PERFORM set_config('phase1c_m31.event_trigger_fp', v_text, true);

  SELECT pg_catalog.md5(coalesce(string_agg(version::text, '' ORDER BY version), ''))
  INTO v_text FROM supabase_migrations.schema_migrations;
  IF v_text <> 'b247136f6ec60ff9c06b96c6f09179f7'
     OR (SELECT count(*) FROM supabase_migrations.schema_migrations) <> 28 THEN
    RAISE EXCEPTION 'STOP: migration ledger drift %', v_text;
  END IF;
  PERFORM set_config('phase1c_m31.ledger_fp', v_text, true);

  SELECT count(*) INTO v_count
  FROM public.exercise_library
  WHERE id::text LIKE 'c1310000-%';
  IF v_count <> 0 OR EXISTS (
    SELECT 1 FROM auth.users WHERE id::text LIKE 'c1310000-%'
  ) OR EXISTS (
    SELECT 1 FROM public.trainer_profiles WHERE id::text LIKE 'c1310000-%'
  ) OR EXISTS (
    SELECT 1 FROM public.user_roles WHERE user_id::text LIKE 'c1310000-%'
  ) THEN
    RAISE EXCEPTION 'STOP: c1310000 fixture collision/residue';
  END IF;

  WITH state AS (
    SELECT s.id, s.trainer_id, s.is_custom, s.is_archived,
      s.similar_exercise_id, t.trainer_id AS target_trainer_id,
      t.is_custom AS target_is_custom, t.is_archived AS target_is_archived,
      s.similar_exercise_id IS NOT NULL AND NOT (
        s.trainer_id IS NOT NULL AND s.is_custom
        AND s.similar_exercise_id IS DISTINCT FROM s.id
        AND t.trainer_id IS NULL AND NOT t.is_custom
      ) AS invalid
    FROM public.exercise_library s
    LEFT JOIN public.exercise_library t ON t.id = s.similar_exercise_id
  )
  SELECT pg_catalog.md5(coalesce(string_agg(
    pg_catalog.md5(jsonb_build_array(
      id, trainer_id, is_custom, is_archived, similar_exercise_id,
      target_trainer_id, target_is_custom, target_is_archived
    )::text), '' ORDER BY id), '')),
    count(*) FILTER (WHERE invalid)
  INTO v_text, v_count FROM state;
  IF v_count <> 0 THEN
    RAISE EXCEPTION 'STOP: invalid similarity references %', v_count;
  END IF;
  PERFORM set_config('phase1c_m31.similarity_fp', v_text, true);

  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_proc p
    WHERE p.oid = to_regprocedure('public.validate_exercise_similarity_target()')
      AND p.prosecdef
      AND p.proconfig = ARRAY['search_path=pg_catalog']::text[]
  ) OR (
    SELECT count(*) FROM pg_catalog.pg_trigger t
    WHERE t.tgrelid = 'public.exercise_library'::regclass
      AND NOT t.tgisinternal
  ) <> 2 THEN
    RAISE EXCEPTION 'STOP: migration 31 factual state drift';
  END IF;
END
$gate$;

CREATE EXTENSION pg_cron;

CREATE SCHEMA phase1c_m31_concurrency;
REVOKE ALL ON SCHEMA phase1c_m31_concurrency FROM PUBLIC;

CREATE TABLE phase1c_m31_concurrency.baseline (
  key text PRIMARY KEY,
  value text NOT NULL
);
REVOKE ALL ON TABLE phase1c_m31_concurrency.baseline FROM PUBLIC;

INSERT INTO phase1c_m31_concurrency.baseline(key, value) VALUES
  ('extension_fp', current_setting('phase1c_m31.extension_fp')),
  ('namespace_fp', current_setting('phase1c_m31.namespace_fp')),
  ('default_acl_fp', current_setting('phase1c_m31.default_acl_fp')),
  ('role_fp', current_setting('phase1c_m31.role_fp')),
  ('membership_fp', current_setting('phase1c_m31.membership_fp')),
  ('event_trigger_fp', current_setting('phase1c_m31.event_trigger_fp')),
  ('ledger_fp', current_setting('phase1c_m31.ledger_fp')),
  ('similarity_fp', current_setting('phase1c_m31.similarity_fp')),
  ('candidate_sha256',
   'ae8632460f21ffc510083e4c95ac775c8814214bc311283dc083e49558ca899e');

COMMIT;

SELECT
  'wawvjwniavdmnzyozlbj'::text AS required_disposable_ref,
  'hcmkxgdavtxeeekvucis'::text AS forbidden_production_ref,
  EXISTS (SELECT 1 FROM pg_catalog.pg_extension WHERE extname = 'pg_cron')
    AS pg_cron_installed,
  to_regnamespace('cron') IS NOT NULL AS cron_schema_present,
  to_regclass('phase1c_m31_concurrency.baseline') IS NOT NULL
    AS baseline_saved,
  'STOP: run 01_postinstall_verify.sql only'::text AS next_action;
