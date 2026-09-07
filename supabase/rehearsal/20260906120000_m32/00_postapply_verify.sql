/* Migration 32 disposable-only, read-only factual verification. */
WITH expected(signature) AS (
  VALUES
    ('public.save_workout_plan_atomic(uuid,uuid,uuid,text,date,time without time zone,jsonb,timestamp with time zone)'::text),
    ('public.reschedule_workout_atomic(uuid,date,time without time zone,boolean,text)'),
    ('public.replace_remaining_workout_sets_atomic(uuid,uuid,uuid[])')
), actual AS (
  SELECT
    expected.signature,
    procedure_row.oid,
    procedure_row.prosecdef,
    procedure_row.proconfig,
    owner_role.rolname AS owner_name,
    owner_role.rolsuper OR owner_role.rolbypassrls AS owner_bypasses_rls,
    pg_catalog.has_function_privilege('authenticated', procedure_row.oid, 'EXECUTE')
      AS authenticated_execute,
    pg_catalog.has_function_privilege('anon', procedure_row.oid, 'EXECUTE')
      AS anon_execute,
    EXISTS (
      SELECT 1
      FROM pg_catalog.aclexplode(coalesce(
        procedure_row.proacl,
        pg_catalog.acldefault('f', procedure_row.proowner)
      )) AS privilege_row
      WHERE privilege_row.grantee = 0
        AND privilege_row.privilege_type = 'EXECUTE'
    ) AS public_execute,
    pg_catalog.md5(pg_catalog.pg_get_functiondef(procedure_row.oid)) AS fingerprint
  FROM expected
  LEFT JOIN pg_catalog.pg_proc AS procedure_row
    ON procedure_row.oid = to_regprocedure(expected.signature)
  LEFT JOIN pg_catalog.pg_roles AS owner_role
    ON owner_role.oid = procedure_row.proowner
), checkpoint AS (
  SELECT
    signature AS checkpoint,
    ((oid IS NULL)::integer
      + (NOT coalesce(prosecdef, false))::integer
      + (proconfig IS DISTINCT FROM ARRAY['search_path=pg_catalog']::text[])::integer
      + (NOT coalesce(owner_bypasses_rls, false))::integer
      + (NOT coalesce(authenticated_execute, false))::integer
      + coalesce(anon_execute, false)::integer
      + coalesce(public_execute, false)::integer)::bigint AS invalid_count,
    oid IS NOT NULL
      AND prosecdef
      AND proconfig = ARRAY['search_path=pg_catalog']::text[]
      AND owner_bypasses_rls
      AND authenticated_execute
      AND NOT anon_execute
      AND NOT public_execute AS passed,
    jsonb_build_object(
      'owner', owner_name,
      'security_definer', prosecdef,
      'proconfig', proconfig,
      'authenticated_execute', authenticated_execute,
      'anon_execute', anon_execute,
      'public_execute', public_execute,
      'function_fingerprint', fingerprint
    ) AS details
  FROM actual
)
SELECT checkpoint, invalid_count, passed, details,
  bool_and(passed) OVER () AS postapply_go
FROM checkpoint
ORDER BY checkpoint;
