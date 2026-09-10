/*
  Read-only production verification after applying migration 34.
  Returns one JSON value and performs no catalog or data mutations.
*/

WITH expected(signature) AS (
  VALUES
    ('public.delete_trainer_account()'),
    ('public.is_admin()')
),
observed AS (
  SELECT expected.signature,
    procedure_row.oid IS NOT NULL AS function_exists,
    CASE WHEN procedure_row.oid IS NULL THEN false ELSE
      pg_catalog.has_function_privilege(
        'authenticated', procedure_row.oid, 'EXECUTE'
      )
    END AS authenticated_execute,
    CASE WHEN procedure_row.oid IS NULL THEN false ELSE
      pg_catalog.has_function_privilege('anon', procedure_row.oid, 'EXECUTE')
    END AS anon_execute,
    CASE WHEN procedure_row.oid IS NULL THEN false ELSE EXISTS (
      SELECT 1
      FROM pg_catalog.aclexplode(COALESCE(
        procedure_row.proacl,
        pg_catalog.acldefault('f', procedure_row.proowner)
      )) AS acl_entry
      WHERE acl_entry.grantee = 0
        AND acl_entry.privilege_type = 'EXECUTE'
    ) END AS public_execute
  FROM expected
  LEFT JOIN pg_catalog.pg_proc AS procedure_row
    ON procedure_row.oid = pg_catalog.to_regprocedure(expected.signature)
)
SELECT pg_catalog.jsonb_build_object(
  'passed', pg_catalog.bool_and(
    function_exists
    AND authenticated_execute
    AND NOT anon_execute
    AND NOT public_execute
  ),
  'functions', pg_catalog.jsonb_agg(
    pg_catalog.to_jsonb(observed) ORDER BY signature
  )
) AS migration_34_rpc_acl_verification
FROM observed;
