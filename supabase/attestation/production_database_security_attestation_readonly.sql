/*
  CoachFlow production database-security catalog attestation.

  READ ONLY: this script contains one WITH ... SELECT statement and performs no
  CREATE, ALTER, DROP, INSERT, UPDATE, DELETE, GRANT, REVOKE, or configuration
  changes. Run it in the Supabase SQL Editor for project hcmkxgdavtxeeekvucis
  and return the single `database_security_attestation` JSON result.
*/

WITH
expected_tables(table_name) AS (
  VALUES
    ('trainer_profiles'),
    ('clients'),
    ('exercise_library'),
    ('workout_templates'),
    ('workout_template_exercises'),
    ('workouts'),
    ('workout_exercises'),
    ('workout_exercise_sets'),
    ('client_measurements'),
    ('trainer_hidden_exercises'),
    ('user_roles'),
    ('feedback'),
    ('workout_exercise_groups'),
    ('workout_exercise_group_slots'),
    ('workout_template_exercise_groups')
),
expected_policies(table_name, policy_name) AS (
  VALUES
    ('trainer_profiles', 'Trainer manages own profile'),
    ('trainer_profiles', 'Admins can read trainer profiles'),
    ('clients', 'Clients are owned by trainer'),
    ('exercise_library', 'Authenticated users read own custom and system exercises'),
    ('exercise_library', 'Trainers create own custom exercises'),
    ('exercise_library', 'Trainers update own custom exercises'),
    ('exercise_library', 'Trainers delete own custom exercises'),
    ('workout_templates', 'Authenticated users read own and system templates'),
    ('workout_templates', 'Trainers create own private templates'),
    ('workout_templates', 'Trainers update own private templates'),
    ('workout_templates', 'Trainers delete own private templates'),
    ('workout_template_exercises', 'Template exercises follow canonical template visibility'),
    ('workout_template_exercises', 'Trainers create exercises in own private templates'),
    ('workout_template_exercises', 'Trainers update exercises in own private templates'),
    ('workout_template_exercises', 'Trainers delete exercises from own private templates'),
    ('workouts', 'Trainers read own workouts'),
    ('workouts', 'Trainers create own workouts'),
    ('workouts', 'Trainers update own workouts'),
    ('workouts', 'Trainers delete own workouts'),
    ('workout_exercises', 'Trainers read exercises in own workouts'),
    ('workout_exercises', 'Trainers create exercises in own workouts'),
    ('workout_exercises', 'Trainers update exercises in own workouts'),
    ('workout_exercises', 'Trainers delete exercises from own workouts'),
    ('workout_exercise_sets', 'Workout sets follow workout ownership'),
    ('client_measurements', 'Client measurements follow client ownership'),
    ('trainer_hidden_exercises', 'Trainers read own hidden exercises'),
    ('trainer_hidden_exercises', 'Trainers hide permitted exercises'),
    ('trainer_hidden_exercises', 'Trainers update own hidden exercises'),
    ('trainer_hidden_exercises', 'Trainers unhide own exercises'),
    ('user_roles', 'Users can read own role'),
    ('feedback', 'Users can create own feedback'),
    ('feedback', 'Users can read own feedback'),
    ('feedback', 'Admins can update feedback'),
    ('workout_exercise_groups', 'Trainers read groups in own workouts'),
    ('workout_exercise_group_slots', 'Trainers read slots in own workouts'),
    ('workout_template_exercise_groups', 'Authenticated users read groups in visible templates'),
    ('workout_template_exercise_groups', 'Trainers create groups in own private templates'),
    ('workout_template_exercise_groups', 'Trainers update groups in own private templates'),
    ('workout_template_exercise_groups', 'Trainers delete groups from own private templates')
),
expected_functions(signature, exposure_class) AS (
  VALUES
    ('public.set_updated_at()', 'trigger_only'),
    ('public.create_trainer_profile_for_auth_user()', 'trigger_only'),
    ('public.create_default_user_role()', 'trigger_only'),
    ('public.delete_trainer_account()', 'authenticated_rpc'),
    ('public.is_admin()', 'authenticated_rpc'),
    ('public.validate_exercise_similarity_target()', 'internal'),
    ('public.save_workout_plan_atomic(uuid,uuid,uuid,text,date,time without time zone,jsonb,timestamp with time zone)', 'atomic_rpc'),
    ('public.reschedule_workout_atomic(uuid,date,time without time zone,boolean,text)', 'atomic_rpc'),
    ('public.replace_remaining_workout_sets_atomic(uuid,uuid,uuid[])', 'atomic_rpc'),
    ('public.save_workout_plan_atomic_m32_base(uuid,uuid,uuid,text,date,time without time zone,jsonb,timestamp with time zone)', 'internal'),
    ('public.reschedule_workout_atomic_m32_base(uuid,date,time without time zone,boolean,text)', 'internal'),
    ('public.replace_remaining_workout_sets_atomic_m32_base(uuid,uuid,uuid[])', 'internal'),
    ('public.normalize_exercise_group_singletons()', 'internal'),
    ('public.assert_exercise_group_integrity()', 'internal'),
    ('public.enforce_exercise_group_integrity()', 'internal'),
    ('public.apply_workout_exercise_group_payload(uuid,uuid,jsonb)', 'internal')
),
role_catalog AS (
  SELECT role_row.rolname,
    role_row.rolsuper,
    role_row.rolinherit,
    role_row.rolcreaterole,
    role_row.rolcreatedb,
    role_row.rolcanlogin,
    role_row.rolbypassrls,
    role_row.rolconfig
  FROM pg_catalog.pg_roles AS role_row
  WHERE role_row.rolname IN (
    'anon', 'authenticated', 'service_role', 'authenticator',
    'postgres', 'supabase_admin', 'supabase_read_only_user'
  )
),
public_relations AS (
  SELECT relation.oid,
    relation.relname AS table_name,
    relation.relkind,
    relation.relrowsecurity,
    relation.relforcerowsecurity,
    pg_catalog.pg_get_userbyid(relation.relowner) AS owner_name,
    relation.relacl,
    relation.relowner
  FROM pg_catalog.pg_class AS relation
  JOIN pg_catalog.pg_namespace AS namespace_row
    ON namespace_row.oid = relation.relnamespace
  WHERE namespace_row.nspname = 'public'
    AND relation.relkind IN ('r', 'p', 'v', 'm', 'f')
),
table_catalog AS (
  SELECT expected.table_name,
    relation.relkind,
    relation.relrowsecurity AS rls_enabled,
    relation.relforcerowsecurity AS force_rls,
    relation.owner_name,
    COALESCE((
      SELECT pg_catalog.jsonb_agg(privilege_name ORDER BY privilege_name)
      FROM pg_catalog.unnest(ARRAY[
        'SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE',
        'REFERENCES', 'TRIGGER'
      ]::text[]) AS privilege(privilege_name)
      WHERE pg_catalog.has_table_privilege(
        'anon', relation.oid, privilege.privilege_name
      )
    ), '[]'::jsonb) AS anon_effective_privileges,
    COALESCE((
      SELECT pg_catalog.jsonb_agg(privilege_name ORDER BY privilege_name)
      FROM pg_catalog.unnest(ARRAY[
        'SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE',
        'REFERENCES', 'TRIGGER'
      ]::text[]) AS privilege(privilege_name)
      WHERE pg_catalog.has_table_privilege(
        'authenticated', relation.oid, privilege.privilege_name
      )
    ), '[]'::jsonb) AS authenticated_effective_privileges,
    COALESCE((
      SELECT pg_catalog.jsonb_agg(
        DISTINCT acl_entry.privilege_type ORDER BY acl_entry.privilege_type
      )
      FROM pg_catalog.aclexplode(COALESCE(
        relation.relacl,
        pg_catalog.acldefault('r', relation.relowner)
      )) AS acl_entry
      WHERE acl_entry.grantee = 0
    ), '[]'::jsonb) AS public_direct_privileges
  FROM expected_tables AS expected
  LEFT JOIN public_relations AS relation
    ON relation.table_name = expected.table_name
),
policy_catalog AS (
  SELECT policy.schemaname,
    policy.tablename,
    policy.policyname,
    policy.permissive,
    policy.roles,
    policy.cmd,
    policy.qual,
    policy.with_check
  FROM pg_catalog.pg_policies AS policy
  WHERE policy.schemaname = 'public'
    AND policy.tablename IN (SELECT table_name FROM expected_tables)
),
policy_discrepancies AS (
  SELECT 'missing_expected'::text AS discrepancy,
    expected.table_name,
    expected.policy_name
  FROM expected_policies AS expected
  WHERE NOT EXISTS (
    SELECT 1 FROM policy_catalog AS actual
    WHERE actual.tablename = expected.table_name
      AND actual.policyname = expected.policy_name
  )
  UNION ALL
  SELECT 'unexpected_live'::text,
    actual.tablename,
    actual.policyname
  FROM policy_catalog AS actual
  WHERE NOT EXISTS (
    SELECT 1 FROM expected_policies AS expected
    WHERE expected.table_name = actual.tablename
      AND expected.policy_name = actual.policyname
  )
),
function_catalog AS (
  SELECT procedure_row.oid,
    namespace_row.nspname AS schema_name,
    procedure_row.proname AS function_name,
    pg_catalog.format(
      '%I.%I(%s)',
      namespace_row.nspname,
      procedure_row.proname,
      pg_catalog.pg_get_function_identity_arguments(procedure_row.oid)
    ) AS signature,
    procedure_row.prokind,
    procedure_row.prosecdef AS security_definer,
    pg_catalog.pg_get_userbyid(procedure_row.proowner) AS owner_name,
    procedure_row.proconfig AS function_config,
    procedure_row.proacl,
    procedure_row.proowner,
    pg_catalog.has_function_privilege(
      'anon', procedure_row.oid, 'EXECUTE'
    ) AS anon_can_execute,
    pg_catalog.has_function_privilege(
      'authenticated', procedure_row.oid, 'EXECUTE'
    ) AS authenticated_can_execute,
    EXISTS (
      SELECT 1
      FROM pg_catalog.aclexplode(COALESCE(
        procedure_row.proacl,
        pg_catalog.acldefault('f', procedure_row.proowner)
      )) AS acl_entry
      WHERE acl_entry.grantee = 0
        AND acl_entry.privilege_type = 'EXECUTE'
    ) AS public_can_execute
  FROM pg_catalog.pg_proc AS procedure_row
  JOIN pg_catalog.pg_namespace AS namespace_row
    ON namespace_row.oid = procedure_row.pronamespace
  WHERE namespace_row.nspname = 'public'
),
classified_functions AS (
  SELECT function_row.*,
    expected.exposure_class
  FROM function_catalog AS function_row
  LEFT JOIN expected_functions AS expected
    ON pg_catalog.to_regprocedure(expected.signature) = function_row.oid
),
function_discrepancies AS (
  SELECT 'missing_expected'::text AS discrepancy,
    expected.signature,
    expected.exposure_class
  FROM expected_functions AS expected
  WHERE pg_catalog.to_regprocedure(expected.signature) IS NULL
  UNION ALL
  SELECT 'unexpected_public_function'::text,
    actual.signature,
    COALESCE(actual.exposure_class, 'unclassified')
  FROM classified_functions AS actual
  WHERE actual.exposure_class IS NULL
),
function_security_violations AS (
  SELECT function_row.signature,
    function_row.exposure_class,
    function_row.security_definer,
    function_row.function_config,
    function_row.anon_can_execute,
    function_row.authenticated_can_execute,
    function_row.public_can_execute
  FROM classified_functions AS function_row
  WHERE
    (function_row.exposure_class = 'atomic_rpc' AND (
      NOT function_row.security_definer
      OR function_row.function_config IS DISTINCT FROM
        ARRAY['search_path=pg_catalog']::text[]
      OR NOT function_row.authenticated_can_execute
      OR function_row.anon_can_execute
      OR function_row.public_can_execute
    ))
    OR (function_row.exposure_class = 'authenticated_rpc' AND (
      NOT function_row.security_definer
      OR NOT function_row.authenticated_can_execute
      OR function_row.anon_can_execute
      OR function_row.public_can_execute
    ))
    OR (function_row.exposure_class = 'internal' AND (
      function_row.anon_can_execute
      OR function_row.authenticated_can_execute
      OR function_row.public_can_execute
    ))
),
legacy_or_demo_policies AS (
  SELECT *
  FROM policy_catalog AS policy
  WHERE policy.policyname ~* '(anon|demo|allow all)'
     OR 'anon' = ANY(policy.roles)
),
unexpected_public_relations AS (
  SELECT relation.table_name,
    relation.relkind,
    relation.relrowsecurity AS rls_enabled,
    relation.owner_name
  FROM public_relations AS relation
  WHERE NOT EXISTS (
    SELECT 1 FROM expected_tables AS expected
    WHERE expected.table_name = relation.table_name
  )
)
SELECT pg_catalog.jsonb_build_object(
  'meta', pg_catalog.jsonb_build_object(
    'database', pg_catalog.current_database(),
    'current_user', current_user,
    'session_user', session_user,
    'transaction_read_only', pg_catalog.current_setting('transaction_read_only'),
    'server_version', pg_catalog.current_setting('server_version'),
    'pgrst_db_schemas_guc_non_authoritative',
      pg_catalog.current_setting('pgrst.db_schemas', true)
  ),
  'roles', COALESCE((
    SELECT pg_catalog.jsonb_agg(pg_catalog.to_jsonb(role_row) ORDER BY role_row.rolname)
    FROM role_catalog AS role_row
  ), '[]'::jsonb),
  'tables', COALESCE((
    SELECT pg_catalog.jsonb_agg(pg_catalog.to_jsonb(table_row) ORDER BY table_row.table_name)
    FROM table_catalog AS table_row
  ), '[]'::jsonb),
  'missing_tables', COALESCE((
    SELECT pg_catalog.jsonb_agg(table_row.table_name ORDER BY table_row.table_name)
    FROM table_catalog AS table_row
    WHERE table_row.relkind IS NULL
  ), '[]'::jsonb),
  'unexpected_public_relations', COALESCE((
    SELECT pg_catalog.jsonb_agg(pg_catalog.to_jsonb(relation_row) ORDER BY relation_row.table_name)
    FROM unexpected_public_relations AS relation_row
  ), '[]'::jsonb),
  'policies', COALESCE((
    SELECT pg_catalog.jsonb_agg(
      pg_catalog.to_jsonb(policy_row)
      ORDER BY policy_row.tablename, policy_row.policyname
    )
    FROM policy_catalog AS policy_row
  ), '[]'::jsonb),
  'policy_discrepancies', COALESCE((
    SELECT pg_catalog.jsonb_agg(
      pg_catalog.to_jsonb(discrepancy_row)
      ORDER BY discrepancy_row.table_name, discrepancy_row.policy_name
    )
    FROM policy_discrepancies AS discrepancy_row
  ), '[]'::jsonb),
  'legacy_or_demo_policies', COALESCE((
    SELECT pg_catalog.jsonb_agg(
      pg_catalog.to_jsonb(policy_row)
      ORDER BY policy_row.tablename, policy_row.policyname
    )
    FROM legacy_or_demo_policies AS policy_row
  ), '[]'::jsonb),
  'functions', COALESCE((
    SELECT pg_catalog.jsonb_agg(
      pg_catalog.jsonb_build_object(
        'signature', function_row.signature,
        'class', function_row.exposure_class,
        'kind', function_row.prokind,
        'security_definer', function_row.security_definer,
        'owner', function_row.owner_name,
        'config', function_row.function_config,
        'anon_execute', function_row.anon_can_execute,
        'authenticated_execute', function_row.authenticated_can_execute,
        'public_execute', function_row.public_can_execute
      ) ORDER BY function_row.signature
    )
    FROM classified_functions AS function_row
  ), '[]'::jsonb),
  'function_discrepancies', COALESCE((
    SELECT pg_catalog.jsonb_agg(
      pg_catalog.to_jsonb(discrepancy_row) ORDER BY discrepancy_row.signature
    )
    FROM function_discrepancies AS discrepancy_row
  ), '[]'::jsonb),
  'function_security_violations', COALESCE((
    SELECT pg_catalog.jsonb_agg(
      pg_catalog.to_jsonb(violation_row) ORDER BY violation_row.signature
    )
    FROM function_security_violations AS violation_row
  ), '[]'::jsonb)
) AS database_security_attestation;
