/*
  CoachFlow hosted disposable migration 29 candidate checkpoints (read-only).

  Run the complete file after hosted_apply_24_29_candidate.sql commits and
  before the 75-assertion runtime qualification. Export every result set.

  This file performs SELECT statements only. It does not write migration
  metadata, application data, policies, schema, roles, grants or settings.
*/

/* 01. Ledger must remain physically absent/empty; candidate SQL is not repair. */
WITH ledger_rows AS (
  SELECT migration.version::text AS version
  FROM XMLTABLE(
    '/table/row'
    PASSING query_to_xml(
      CASE
        WHEN to_regclass('supabase_migrations.schema_migrations') IS NULL THEN
          'SELECT NULL::text AS version WHERE false'
        ELSE
          'SELECT version::text AS version FROM supabase_migrations.schema_migrations ORDER BY version::text'
      END,
      true,
      false,
      ''
    )
    COLUMNS version text PATH 'version/text()'
  ) AS migration
)
SELECT
  '01_ledger_state'::text AS checkpoint,
  count(*)::bigint AS object_count,
  pg_catalog.md5(coalesce(string_agg(version, '' ORDER BY version), '')) AS fingerprint,
  count(*) = 0
    AND NOT coalesce(bool_or(version = '20260813120000'), false) AS passed,
  jsonb_build_object(
    'relation', to_regclass('supabase_migrations.schema_migrations')::text,
    'versions', coalesce(jsonb_agg(version ORDER BY version), '[]'::jsonb),
    'expected_version_count', 0,
    'candidate_must_not_be_recorded', '20260813120000'
  ) AS details
FROM ledger_rows;

/*
  02. Non-policy catalog state must match the accepted post-28 baseline.

  One row is returned per component so a mismatch can be diagnosed directly
  in the Supabase SQL Editor without extracting the nested details JSON.
*/
WITH catalog_items AS (
  SELECT
    'table_column'::text AS component,
    'table_column:' || relation.relname::text || ':'
      || lpad(attribute.attnum::text, 5, '0') AS item_key,
    ARRAY[relation.relname::text, lpad(attribute.attnum::text, 5, '0')] AS item_order,
    jsonb_build_array(
      relation.relname::text,
      relation.relkind::text,
      pg_catalog.pg_get_userbyid(relation.relowner)::text,
      relation.relrowsecurity,
      relation.relforcerowsecurity,
      relation.relreplident::text,
      coalesce(relation.relacl::text, '<default ACL>'),
      attribute.attnum,
      attribute.attname::text,
      pg_catalog.format_type(attribute.atttypid, attribute.atttypmod),
      attribute.attnotnull,
      pg_catalog.pg_get_expr(column_default.adbin, column_default.adrelid),
      attribute.attidentity::text,
      attribute.attgenerated::text,
      attribute.attcollation,
      coalesce(attribute.attacl::text, '<no column ACL>'),
      pg_catalog.col_description(relation.oid, attribute.attnum)
    ) AS details
  FROM pg_catalog.pg_class AS relation
  JOIN pg_catalog.pg_namespace AS namespace
    ON namespace.oid = relation.relnamespace
  JOIN pg_catalog.pg_attribute AS attribute
    ON attribute.attrelid = relation.oid
  LEFT JOIN pg_catalog.pg_attrdef AS column_default
    ON column_default.adrelid = attribute.attrelid
   AND column_default.adnum = attribute.attnum
  WHERE namespace.nspname = 'public'
    AND relation.relkind IN ('r', 'p')
    AND relation.relname IN (
      'trainer_profiles',
      'clients',
      'exercise_library',
      'workout_templates',
      'workout_template_exercises',
      'workouts',
      'workout_exercises',
      'workout_exercise_sets',
      'client_measurements',
      'trainer_hidden_exercises',
      'user_roles',
      'feedback'
    )
    AND attribute.attnum > 0
    AND NOT attribute.attisdropped

  UNION ALL

  SELECT
    'index',
    'index:' || table_relation.relname::text || ':' || index_relation.relname::text,
    ARRAY[table_relation.relname::text, index_relation.relname::text],
    jsonb_build_array(
      table_relation.relname::text,
      index_relation.relname::text,
      pg_catalog.pg_get_userbyid(index_relation.relowner)::text,
      access_method.amname::text,
      index_row.indisunique,
      index_row.indisprimary,
      index_row.indisexclusion,
      index_row.indisvalid,
      index_row.indisready,
      index_row.indislive,
      index_row.indisclustered,
      index_row.indisreplident,
      index_row.indnkeyatts,
      index_row.indnatts,
      pg_catalog.pg_get_expr(index_row.indpred, index_row.indrelid),
      pg_catalog.pg_get_expr(index_row.indexprs, index_row.indrelid),
      pg_catalog.pg_get_indexdef(index_row.indexrelid)
    )
  FROM pg_catalog.pg_index AS index_row
  JOIN pg_catalog.pg_class AS table_relation
    ON table_relation.oid = index_row.indrelid
  JOIN pg_catalog.pg_namespace AS namespace
    ON namespace.oid = table_relation.relnamespace
  JOIN pg_catalog.pg_class AS index_relation
    ON index_relation.oid = index_row.indexrelid
  JOIN pg_catalog.pg_am AS access_method
    ON access_method.oid = index_relation.relam
  WHERE namespace.nspname = 'public'
    AND table_relation.relkind IN ('r', 'p')
    AND table_relation.relname IN (
      'trainer_profiles',
      'clients',
      'exercise_library',
      'workout_templates',
      'workout_template_exercises',
      'workouts',
      'workout_exercises',
      'workout_exercise_sets',
      'client_measurements',
      'trainer_hidden_exercises',
      'user_roles',
      'feedback'
    )

  UNION ALL

  SELECT
    'function',
    'function:' || function_row.proname::text || ':'
      || pg_catalog.pg_get_function_identity_arguments(function_row.oid),
    ARRAY[
      function_row.proname::text,
      pg_catalog.pg_get_function_identity_arguments(function_row.oid)
    ],
    jsonb_build_array(
      function_row.proname::text,
      pg_catalog.pg_get_function_identity_arguments(function_row.oid),
      pg_catalog.pg_get_function_result(function_row.oid),
      pg_catalog.pg_get_userbyid(function_row.proowner)::text,
      function_row.prosecdef,
      function_row.provolatile::text,
      to_jsonb(coalesce(function_row.proconfig, ARRAY[]::text[])),
      coalesce(function_row.proacl::text, '<default ACL>'),
      pg_catalog.pg_get_functiondef(function_row.oid)
    )
  FROM pg_catalog.pg_proc AS function_row
  JOIN pg_catalog.pg_namespace AS namespace
    ON namespace.oid = function_row.pronamespace
  WHERE namespace.nspname = 'public'
    AND function_row.prokind = 'f'
    AND NOT EXISTS (
      SELECT 1
      FROM pg_catalog.pg_depend AS dependency
      WHERE dependency.classid = 'pg_catalog.pg_proc'::regclass
        AND dependency.objid = function_row.oid
        AND dependency.deptype = 'e'
    )

  UNION ALL

  SELECT
    'trigger',
    'trigger:' || table_namespace.nspname::text || ':' || relation.relname::text
      || ':' || trigger_row.tgname::text,
    ARRAY[
      table_namespace.nspname::text,
      relation.relname::text,
      trigger_row.tgname::text
    ],
    jsonb_build_array(
      table_namespace.nspname::text,
      relation.relname::text,
      trigger_row.tgname::text,
      trigger_row.tgenabled::text,
      function_namespace.nspname::text,
      function_row.proname::text,
      pg_catalog.pg_get_triggerdef(trigger_row.oid, true)
    )
  FROM pg_catalog.pg_trigger AS trigger_row
  JOIN pg_catalog.pg_class AS relation
    ON relation.oid = trigger_row.tgrelid
  JOIN pg_catalog.pg_namespace AS table_namespace
    ON table_namespace.oid = relation.relnamespace
  JOIN pg_catalog.pg_proc AS function_row
    ON function_row.oid = trigger_row.tgfoid
  JOIN pg_catalog.pg_namespace AS function_namespace
    ON function_namespace.oid = function_row.pronamespace
  WHERE NOT trigger_row.tgisinternal
    AND (
      table_namespace.nspname = 'public'
      OR function_namespace.nspname = 'public'
    )

  UNION ALL

  SELECT
    'constraint',
    'constraint:' || relation.relname::text || ':' || constraint_row.conname::text,
    ARRAY[relation.relname::text, constraint_row.conname::text],
    jsonb_build_array(
      relation.relname::text,
      constraint_row.conname::text,
      constraint_row.contype::text,
      constraint_row.convalidated,
      constraint_row.condeferrable,
      constraint_row.condeferred,
      pg_catalog.pg_get_constraintdef(constraint_row.oid, true)
    )
  FROM pg_catalog.pg_constraint AS constraint_row
  JOIN pg_catalog.pg_class AS relation
    ON relation.oid = constraint_row.conrelid
  JOIN pg_catalog.pg_namespace AS namespace
    ON namespace.oid = relation.relnamespace
  WHERE namespace.nspname = 'public'
    AND relation.relname IN (
      'trainer_profiles',
      'clients',
      'exercise_library',
      'workout_templates',
      'workout_template_exercises',
      'workouts',
      'workout_exercises',
      'workout_exercise_sets',
      'client_measurements',
      'trainer_hidden_exercises',
      'user_roles',
      'feedback'
    )

  UNION ALL

  SELECT
    'extension',
    'extension:' || extension.extname::text,
    ARRAY[extension.extname::text],
    jsonb_build_array(
      extension.extname::text,
      extension.extversion,
      namespace.nspname::text
    )
  FROM pg_catalog.pg_extension AS extension
  JOIN pg_catalog.pg_namespace AS namespace
    ON namespace.oid = extension.extnamespace
), component_summary AS (
  SELECT
    component,
    count(*)::integer AS object_count,
    pg_catalog.md5(string_agg(
      pg_catalog.md5(details::text),
      '' ORDER BY item_order
    )) AS fingerprint
  FROM catalog_items
  GROUP BY component
), expected_summary(component, object_count, fingerprint) AS (
  VALUES
    ('table_column'::text, 128, '2ca877870fcd665e0b6b17e72483595e'::text),
    ('index', 36, 'ac1bee7169390a875ee45a8e40cb747f'),
    ('function', 5, 'f1ed3dd7a0e0ae286f40a1aa5e5cdf2c'),
    ('trigger', 12, '13e148fb7f43d1640835c5ca8a3e909e'),
    ('constraint', 39, '5670ee34b2dfbf00b9756ad1002c565b'),
    ('extension', 5, '47954791b1907750c76c510fb66aec0b')
)
SELECT
  '02_catalog_invariance'::text AS checkpoint,
  coalesce(actual.component, expected.component) AS component,
  actual.object_count AS actual_count,
  expected.object_count AS expected_count,
  actual.fingerprint AS actual_fingerprint,
  expected.fingerprint AS expected_fingerprint,
  actual.object_count = expected.object_count
    AND actual.fingerprint = expected.fingerprint AS passed
FROM component_summary AS actual
FULL JOIN expected_summary AS expected
  USING (component)
ORDER BY component;

/*
  02b. Diagnostic only: localize a table/column fingerprint mismatch.

  Run this statement unchanged in both production and the qualified disposable
  project. Matching table rows prove identical relation and column metadata;
  a differing row identifies the table that requires item-level inspection.
*/
WITH table_column_items AS (
  SELECT
    relation.relname::text AS table_name,
    attribute.attnum,
    jsonb_build_array(
      relation.relname::text,
      relation.relkind::text,
      pg_catalog.pg_get_userbyid(relation.relowner)::text,
      relation.relrowsecurity,
      relation.relforcerowsecurity,
      relation.relreplident::text,
      coalesce(relation.relacl::text, '<default ACL>'),
      attribute.attnum,
      attribute.attname::text,
      pg_catalog.format_type(attribute.atttypid, attribute.atttypmod),
      attribute.attnotnull,
      pg_catalog.pg_get_expr(column_default.adbin, column_default.adrelid),
      attribute.attidentity::text,
      attribute.attgenerated::text,
      attribute.attcollation,
      coalesce(attribute.attacl::text, '<no column ACL>'),
      pg_catalog.col_description(relation.oid, attribute.attnum)
    ) AS details
  FROM pg_catalog.pg_class AS relation
  JOIN pg_catalog.pg_namespace AS namespace
    ON namespace.oid = relation.relnamespace
  JOIN pg_catalog.pg_attribute AS attribute
    ON attribute.attrelid = relation.oid
  LEFT JOIN pg_catalog.pg_attrdef AS column_default
    ON column_default.adrelid = attribute.attrelid
   AND column_default.adnum = attribute.attnum
  WHERE namespace.nspname = 'public'
    AND relation.relkind IN ('r', 'p')
    AND relation.relname IN (
      'trainer_profiles',
      'clients',
      'exercise_library',
      'workout_templates',
      'workout_template_exercises',
      'workouts',
      'workout_exercises',
      'workout_exercise_sets',
      'client_measurements',
      'trainer_hidden_exercises',
      'user_roles',
      'feedback'
    )
    AND attribute.attnum > 0
    AND NOT attribute.attisdropped
)
SELECT
  '02b_table_column_diagnostic'::text AS checkpoint,
  table_name,
  count(*)::integer AS column_count,
  pg_catalog.md5(string_agg(
    pg_catalog.md5(details::text),
    '' ORDER BY attnum
  )) AS fingerprint
FROM table_column_items
GROUP BY table_name
ORDER BY table_name;

/*
  02c. Diagnostic only: inspect the localized trainer_profiles mismatch.

  Run unchanged in production and the qualified disposable project. Relation
  metadata and column metadata are hashed separately, so matching rows need no
  further review and differing rows expose the exact catalog field values.
*/
WITH relation_state AS (
  SELECT
    relation.oid,
    relation.relname::text AS table_name,
    relation.relkind::text AS relation_kind,
    pg_catalog.pg_get_userbyid(relation.relowner)::text AS owner_name,
    relation.relrowsecurity AS rls_enabled,
    relation.relforcerowsecurity AS rls_forced,
    relation.relreplident::text AS replica_identity,
    coalesce(relation.relacl::text, '<default ACL>') AS relation_acl
  FROM pg_catalog.pg_class AS relation
  JOIN pg_catalog.pg_namespace AS namespace
    ON namespace.oid = relation.relnamespace
  WHERE namespace.nspname = 'public'
    AND relation.relname = 'trainer_profiles'
    AND relation.relkind IN ('r', 'p')
), diagnostic_items AS (
  SELECT
    0 AS item_order,
    'relation'::text AS item_kind,
    relation_state.table_name AS item_name,
    jsonb_build_object(
      'relation_kind', relation_state.relation_kind,
      'owner', relation_state.owner_name,
      'rls_enabled', relation_state.rls_enabled,
      'rls_forced', relation_state.rls_forced,
      'replica_identity', relation_state.replica_identity,
      'acl', relation_state.relation_acl
    ) AS details
  FROM relation_state

  UNION ALL

  SELECT
    attribute.attnum,
    'column',
    attribute.attnum::text || ':' || attribute.attname::text,
    jsonb_build_object(
      'name', attribute.attname::text,
      'type', pg_catalog.format_type(attribute.atttypid, attribute.atttypmod),
      'not_null', attribute.attnotnull,
      'default', pg_catalog.pg_get_expr(column_default.adbin, column_default.adrelid),
      'identity', attribute.attidentity::text,
      'generated', attribute.attgenerated::text,
      'collation_oid', attribute.attcollation,
      'acl', coalesce(attribute.attacl::text, '<no column ACL>'),
      'description', pg_catalog.col_description(relation_state.oid, attribute.attnum)
    )
  FROM relation_state
  JOIN pg_catalog.pg_attribute AS attribute
    ON attribute.attrelid = relation_state.oid
  LEFT JOIN pg_catalog.pg_attrdef AS column_default
    ON column_default.adrelid = attribute.attrelid
   AND column_default.adnum = attribute.attnum
  WHERE attribute.attnum > 0
    AND NOT attribute.attisdropped
)
SELECT
  '02c_trainer_profiles_diagnostic'::text AS checkpoint,
  item_kind,
  item_name,
  pg_catalog.md5(details::text) AS fingerprint,
  details
FROM diagnostic_items
ORDER BY item_order;

/* 03. Exact policy matrix plus deterministic policy-definition fingerprint. */
WITH expected_policy(tablename, policyname, cmd) AS (
  VALUES
    ('exercise_library'::text, 'Authenticated users read own custom and system exercises'::text, 'SELECT'::text),
    ('exercise_library', 'Trainers create own custom exercises', 'INSERT'),
    ('exercise_library', 'Trainers update own custom exercises', 'UPDATE'),
    ('exercise_library', 'Trainers delete own custom exercises', 'DELETE'),
    ('workout_templates', 'Authenticated users read own and system templates', 'SELECT'),
    ('workout_templates', 'Trainers create own private templates', 'INSERT'),
    ('workout_templates', 'Trainers update own private templates', 'UPDATE'),
    ('workout_templates', 'Trainers delete own private templates', 'DELETE'),
    ('workout_template_exercises', 'Template exercises follow canonical template visibility', 'SELECT'),
    ('workout_template_exercises', 'Trainers create exercises in own private templates', 'INSERT'),
    ('workout_template_exercises', 'Trainers update exercises in own private templates', 'UPDATE'),
    ('workout_template_exercises', 'Trainers delete exercises from own private templates', 'DELETE')
), actual_policy AS (
  SELECT
    policy.tablename::text,
    policy.policyname::text,
    policy.cmd::text,
    policy.permissive,
    policy.roles,
    policy.qual,
    policy.with_check
  FROM pg_catalog.pg_policies AS policy
  WHERE policy.schemaname = 'public'
    AND policy.tablename IN (
      'exercise_library',
      'workout_templates',
      'workout_template_exercises'
    )
), policy_diff AS (
  SELECT unexpected.tablename, unexpected.policyname, unexpected.cmd
  FROM (
    SELECT tablename, policyname, cmd FROM actual_policy
    EXCEPT
    SELECT tablename, policyname, cmd FROM expected_policy
  ) AS unexpected
  UNION ALL
  SELECT missing.tablename, missing.policyname, missing.cmd
  FROM (
    SELECT tablename, policyname, cmd FROM expected_policy
    EXCEPT
    SELECT tablename, policyname, cmd FROM actual_policy
  ) AS missing
)
SELECT
  '03_rls_policy_fingerprint'::text AS checkpoint,
  count(*)::bigint AS object_count,
  pg_catalog.md5(coalesce(string_agg(
    pg_catalog.md5(jsonb_build_array(
      actual_policy.tablename,
      actual_policy.policyname,
      actual_policy.permissive,
      to_jsonb(actual_policy.roles),
      actual_policy.cmd,
      actual_policy.qual,
      actual_policy.with_check
    )::text),
    '' ORDER BY actual_policy.tablename, actual_policy.policyname
  ), '')) AS fingerprint,
  count(*) = 12
    AND NOT EXISTS (SELECT 1 FROM policy_diff)
    AND bool_and(
      actual_policy.permissive = 'PERMISSIVE'
      AND cardinality(actual_policy.roles) = 1
      AND 'authenticated'::name = ANY(actual_policy.roles)
    )
    AND (
      SELECT count(*) = 3
      FROM pg_catalog.pg_class AS relation
      JOIN pg_catalog.pg_namespace AS namespace
        ON namespace.oid = relation.relnamespace
      WHERE namespace.nspname = 'public'
        AND relation.relname IN (
          'exercise_library',
          'workout_templates',
          'workout_template_exercises'
        )
        AND relation.relrowsecurity
    ) AS passed,
  jsonb_build_object(
    'expected_target_policy_count', 12,
    'matrix_difference_count', (SELECT count(*) FROM policy_diff),
    'expected_role', 'authenticated',
    'expected_mode', 'PERMISSIVE'
  ) AS details
FROM actual_policy;

/* 04. Every WTE edge must respect parent ownership and exercise visibility. */
WITH reference_state AS (
  SELECT
    template_exercise.id,
    template_exercise.template_id,
    template_exercise.exercise_id,
    template.trainer_id AS template_trainer_id,
    template.is_global AS template_is_global,
    template.category AS template_category,
    exercise.trainer_id AS exercise_trainer_id,
    exercise.is_custom AS exercise_is_custom,
    (
      (
        template.trainer_id IS NULL
        AND template.is_global = true
        AND exercise.trainer_id IS NULL
        AND exercise.is_custom = false
      )
      OR (
        template.trainer_id IS NOT NULL
        AND template.is_global = false
        AND lower(btrim(template.category)) <> 'global'
        AND (
          (
            exercise.trainer_id = template.trainer_id
            AND exercise.is_custom = true
          )
          OR (
            exercise.trainer_id IS NULL
            AND exercise.is_custom = false
          )
        )
      )
    ) AS reference_is_valid
  FROM public.workout_template_exercises AS template_exercise
  JOIN public.workout_templates AS template
    ON template.id = template_exercise.template_id
  JOIN public.exercise_library AS exercise
    ON exercise.id = template_exercise.exercise_id
)
SELECT
  '04_wte_cross_reference_validation'::text AS checkpoint,
  count(*)::bigint AS object_count,
  pg_catalog.md5(coalesce(string_agg(
    pg_catalog.md5(jsonb_build_array(
      id,
      template_id,
      exercise_id,
      template_trainer_id,
      template_is_global,
      template_category,
      exercise_trainer_id,
      exercise_is_custom,
      reference_is_valid
    )::text),
    '' ORDER BY id
  ), '')) AS fingerprint,
  count(*) FILTER (WHERE NOT reference_is_valid) = 0 AS passed,
  jsonb_build_object(
    'invalid_reference_count', count(*) FILTER (WHERE NOT reference_is_valid),
    'expected_invalid_reference_count', 0,
    'valid_reference_count', count(*) FILTER (WHERE reference_is_valid),
    'invalid_sample_ids', coalesce(
      jsonb_agg(id ORDER BY id) FILTER (WHERE NOT reference_is_valid),
      '[]'::jsonb
    )
  ) AS details
FROM reference_state;
