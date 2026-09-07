/*
  Read-only diagnosis for post-install checkpoint 05 only.

  Run only on disposable DELETE-ME-CoachFlow-Rehearsal
  (wawvjwniavdmnzyozlbj). Production hcmkxgdavtxeeekvucis is forbidden.

  Catalog reads only: no DDL, DML, cron scheduling, helper invocation or ACL
  changes. This does not authorize 02_concurrency_setup.sql.
*/
WITH cron_default_acl AS (
  SELECT
    default_acl.oid,
    owner_role.rolname::text AS owner_role,
    default_acl.defaclobjtype,
    default_acl.defaclacl
  FROM pg_catalog.pg_default_acl AS default_acl
  JOIN pg_catalog.pg_roles AS owner_role
    ON owner_role.oid = default_acl.defaclrole
  WHERE default_acl.defaclnamespace = to_regnamespace('cron')
), actual_grant AS (
  SELECT
    acl.owner_role,
    acl.defaclobjtype,
    coalesce(grantee_role.rolname, 'PUBLIC')::text AS grantee,
    coalesce(grantor_role.rolname, 'PUBLIC')::text AS grantor,
    privilege.privilege_type,
    privilege.is_grantable
  FROM cron_default_acl AS acl
  CROSS JOIN LATERAL pg_catalog.aclexplode(acl.defaclacl) AS privilege
  LEFT JOIN pg_catalog.pg_roles AS grantee_role
    ON grantee_role.oid = privilege.grantee
  LEFT JOIN pg_catalog.pg_roles AS grantor_role
    ON grantor_role.oid = privilege.grantor
), expected_privilege(defaclobjtype, privilege_type) AS (
  VALUES
    ('r'::"char", 'SELECT'::text),
    ('r'::"char", 'INSERT'::text),
    ('r'::"char", 'UPDATE'::text),
    ('r'::"char", 'DELETE'::text),
    ('r'::"char", 'TRUNCATE'::text),
    ('r'::"char", 'REFERENCES'::text),
    ('r'::"char", 'TRIGGER'::text),
    ('S'::"char", 'USAGE'::text),
    ('S'::"char", 'SELECT'::text),
    ('S'::"char", 'UPDATE'::text),
    ('f'::"char", 'EXECUTE'::text)

  UNION ALL

  SELECT 'r'::"char", 'MAINTAIN'::text
  WHERE current_setting('server_version_num')::integer >= 170000
), grant_difference AS (
  SELECT difference.defaclobjtype, difference.privilege_type
  FROM (
    (
      SELECT defaclobjtype, privilege_type
      FROM expected_privilege
      EXCEPT
      SELECT defaclobjtype, privilege_type
      FROM actual_grant
      WHERE owner_role = 'supabase_admin'
        AND grantee = 'postgres'
        AND grantor = 'supabase_admin'
        AND is_grantable
    )
    UNION ALL
    (
      SELECT defaclobjtype, privilege_type
      FROM actual_grant
      WHERE owner_role = 'supabase_admin'
        AND grantee = 'postgres'
        AND grantor = 'supabase_admin'
        AND is_grantable
      EXCEPT
      SELECT defaclobjtype, privilege_type
      FROM expected_privilege
    )
  ) AS difference
), handler_state AS (
  SELECT
    procedure_row.oid::regprocedure::text AS function_signature,
    owner_role.rolname::text AS function_owner,
    pg_catalog.md5(pg_catalog.pg_get_functiondef(procedure_row.oid))
      AS definition_fingerprint,
    pg_catalog.pg_get_functiondef(procedure_row.oid)
      AS function_definition
  FROM pg_catalog.pg_proc AS procedure_row
  JOIN pg_catalog.pg_roles AS owner_role
    ON owner_role.oid = procedure_row.proowner
  WHERE procedure_row.oid =
    to_regprocedure('extensions.grant_pg_cron_access()')
), diagnostic AS (
  SELECT
    (SELECT count(*) FROM cron_default_acl) = 3
      AND (SELECT count(DISTINCT owner_role) FROM cron_default_acl) = 1
      AND NOT EXISTS (
        SELECT 1 FROM cron_default_acl
        WHERE owner_role <> 'supabase_admin'
           OR defaclobjtype NOT IN ('r'::"char", 'S'::"char", 'f'::"char")
      )
      AND (SELECT count(DISTINCT defaclobjtype) FROM cron_default_acl) = 3
      AS inventory_is_expected_three,
    NOT EXISTS (
      SELECT 1 FROM actual_grant
      WHERE owner_role <> 'supabase_admin'
         OR grantee <> 'postgres'
         OR grantor <> 'supabase_admin'
         OR NOT is_grantable
    )
      AND NOT EXISTS (SELECT 1 FROM grant_difference)
      AS supabase_admin_grants_are_exact,
    NOT EXISTS (
      SELECT 1 FROM cron_default_acl WHERE owner_role = 'postgres'
    ) AS postgres_self_grant_created_no_delta,
    (SELECT count(*) FROM handler_state) = 1
      AND (SELECT function_owner FROM handler_state) = 'supabase_admin'
      AND (SELECT definition_fingerprint FROM handler_state) =
        '53a44336da0ac1dd62d89dbd988e6d1d'
      AS audited_handler_unchanged
), checkpoint AS (
  SELECT
    1 AS checkpoint_order,
    '01_observed_cron_default_acl_inventory'::text AS checkpoint,
    (SELECT count(*) FROM cron_default_acl)::bigint AS object_count,
    CASE WHEN diagnostic.inventory_is_expected_three THEN 0 ELSE 1 END::bigint
      AS invalid_count,
    diagnostic.inventory_is_expected_three AS passed,
    jsonb_build_object(
      'rows', coalesce((SELECT jsonb_agg(jsonb_build_object(
        'owner_role', owner_role,
        'object_type', defaclobjtype,
        'acl', to_jsonb(defaclacl)
      ) ORDER BY owner_role, defaclobjtype) FROM cron_default_acl), '[]'::jsonb)
    ) AS details
  FROM diagnostic

  UNION ALL

  SELECT
    2,
    '02_supabase_admin_to_postgres_grants_exact',
    (SELECT count(*) FROM actual_grant)::bigint,
    (SELECT count(*) FROM grant_difference)::bigint
      + CASE WHEN diagnostic.supabase_admin_grants_are_exact THEN 0 ELSE 1 END,
    diagnostic.supabase_admin_grants_are_exact,
    jsonb_build_object(
      'expanded_grants', coalesce((SELECT jsonb_agg(to_jsonb(grant_row)
        ORDER BY owner_role, defaclobjtype, privilege_type)
        FROM actual_grant AS grant_row), '[]'::jsonb),
      'set_difference', coalesce((SELECT jsonb_agg(to_jsonb(diff)
        ORDER BY defaclobjtype, privilege_type)
        FROM grant_difference AS diff), '[]'::jsonb)
    )
  FROM diagnostic

  UNION ALL

  SELECT
    3,
    '03_postgres_owner_self_grants_are_catalog_noop',
    (SELECT count(*) FROM cron_default_acl
      WHERE owner_role = 'postgres')::bigint,
    CASE WHEN diagnostic.postgres_self_grant_created_no_delta
      THEN 0 ELSE 1 END::bigint,
    diagnostic.postgres_self_grant_created_no_delta,
    jsonb_build_object(
      'postgres_default_acl_rows_in_cron', (SELECT count(*)
        FROM cron_default_acl WHERE owner_role = 'postgres'),
      'hardwired_owner_defaults', jsonb_build_object(
        'tables', to_jsonb(pg_catalog.acldefault(
          'r'::"char", (SELECT oid FROM pg_catalog.pg_roles
            WHERE rolname='postgres'))),
        'sequences', to_jsonb(pg_catalog.acldefault(
          'S'::"char", (SELECT oid FROM pg_catalog.pg_roles
            WHERE rolname='postgres'))),
        'functions', to_jsonb(pg_catalog.acldefault(
          'f'::"char", (SELECT oid FROM pg_catalog.pg_roles
            WHERE rolname='postgres')))
      ),
      'interpretation',
        'GRANT ALL TO the future object owner adds no per-schema default-ACL delta'
    )
  FROM diagnostic

  UNION ALL

  SELECT
    4,
    '04_audited_supabase_handler_unchanged',
    (SELECT count(*) FROM handler_state)::bigint,
    CASE WHEN diagnostic.audited_handler_unchanged THEN 0 ELSE 1 END::bigint,
    diagnostic.audited_handler_unchanged,
    coalesce((SELECT jsonb_build_object(
      'function', function_signature,
      'owner', function_owner,
      'definition_fingerprint', definition_fingerprint
    ) FROM handler_state), '{}'::jsonb)
  FROM diagnostic

  UNION ALL

  SELECT
    5,
    '05_checkpoint_05_expectation_defect_conclusion',
    4::bigint,
    ((NOT diagnostic.inventory_is_expected_three)::integer
      + (NOT diagnostic.supabase_admin_grants_are_exact)::integer
      + (NOT diagnostic.postgres_self_grant_created_no_delta)::integer
      + (NOT diagnostic.audited_handler_unchanged)::integer)::bigint,
    diagnostic.inventory_is_expected_three
      AND diagnostic.supabase_admin_grants_are_exact
      AND diagnostic.postgres_self_grant_created_no_delta
      AND diagnostic.audited_handler_unchanged,
    jsonb_build_object(
      'old_verifier_expected_rows', 6,
      'catalog_semantic_expected_rows', 3,
      'classification_if_passed', 'verifier expectation defect',
      'authorization', 'diagnostic only; 02 remains prohibited'
    )
  FROM diagnostic
)
SELECT
  checkpoint,
  object_count,
  invalid_count,
  passed,
  details,
  bool_and(passed) OVER () AS diagnostic_go
FROM checkpoint
ORDER BY checkpoint_order;
