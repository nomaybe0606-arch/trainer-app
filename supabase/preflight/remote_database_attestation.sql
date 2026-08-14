/*
  CoachFlow remote database attestation (strictly read-only).

  Run the whole file in the Supabase SQL Editor, then export or copy the single
  result table back to Codex. The result has four audit columns:

    section      - stable section identifier;
    row_count    - number of detail rows found;
    section_info - purpose and expected result;
    rows         - complete JSON array of details (prevents UI row truncation).

  This file contains one SELECT statement. It does not change data, schema,
  policies, migration history, roles or configuration and requests no explicit
  table locks.
*/

SELECT
  audit.section,
  count(*) FILTER (WHERE audit.row_order = 1) AS row_count,
  (
    jsonb_agg(audit.details ORDER BY audit.item_key)
      FILTER (WHERE audit.row_order = 0)
  )->0 AS section_info,
  coalesce(
    jsonb_agg(
      jsonb_build_object(
        'item_key', audit.item_key,
        'details', audit.details
      )
      ORDER BY audit.item_key
    ) FILTER (WHERE audit.row_order = 1),
    '[]'::jsonb
  ) AS rows
FROM (
  /* 01. Applied migration versions. */
  SELECT
    1 AS section_order,
    0 AS row_order,
    '01_applied_migration_versions'::text AS section,
    '__section__'::text AS item_key,
    jsonb_build_object(
      'description', 'Rows recorded by supabase_migrations.schema_migrations',
      'expected', 'Compare independently from live schema; manual SQL Editor runs may not record versions'
    ) AS details

  UNION ALL

  SELECT
    1,
    1,
    '01_applied_migration_versions',
    migration.version::text,
    jsonb_build_object('version', migration.version)
  FROM supabase_migrations.schema_migrations AS migration

  /* 02. Public tables and effective RLS flags. */
  UNION ALL

  SELECT
    2,
    0,
    '02_public_tables',
    '__section__',
    jsonb_build_object(
      'description', 'Ordinary and partitioned tables in public with current RLS flags'
    )

  UNION ALL

  SELECT
    2,
    1,
    '02_public_tables',
    relation.relname,
    jsonb_build_object(
      'table', relation.relname,
      'relation_kind', relation.relkind,
      'rls_enabled', relation.relrowsecurity,
      'rls_forced', relation.relforcerowsecurity
    )
  FROM pg_catalog.pg_class AS relation
  JOIN pg_catalog.pg_namespace AS namespace
    ON namespace.oid = relation.relnamespace
  WHERE namespace.nspname = 'public'
    AND relation.relkind IN ('r', 'p')

  /* 03. Public columns. */
  UNION ALL

  SELECT
    3,
    0,
    '03_public_columns',
    '__section__',
    jsonb_build_object(
      'description', 'Column order, type, nullability, default, identity and generated state'
    )

  UNION ALL

  SELECT
    3,
    1,
    '03_public_columns',
    relation.relname || '.' || attribute.attname,
    jsonb_build_object(
      'table', relation.relname,
      'column', attribute.attname,
      'ordinal', attribute.attnum,
      'data_type', pg_catalog.format_type(attribute.atttypid, attribute.atttypmod),
      'not_null', attribute.attnotnull,
      'default', pg_catalog.pg_get_expr(column_default.adbin, column_default.adrelid),
      'identity', nullif(attribute.attidentity, ''),
      'generated', nullif(attribute.attgenerated, '')
    )
  FROM pg_catalog.pg_attribute AS attribute
  JOIN pg_catalog.pg_class AS relation
    ON relation.oid = attribute.attrelid
  JOIN pg_catalog.pg_namespace AS namespace
    ON namespace.oid = relation.relnamespace
  LEFT JOIN pg_catalog.pg_attrdef AS column_default
    ON column_default.adrelid = attribute.attrelid
   AND column_default.adnum = attribute.attnum
  WHERE namespace.nspname = 'public'
    AND relation.relkind IN ('r', 'p')
    AND attribute.attnum > 0
    AND NOT attribute.attisdropped

  /* 04. Every live RLS policy. */
  UNION ALL

  SELECT
    4,
    0,
    '04_rls_policies',
    '__section__',
    jsonb_build_object(
      'description', 'All policies visible in pg_policies; review roles, command, USING and WITH CHECK'
    )

  UNION ALL

  SELECT
    4,
    1,
    '04_rls_policies',
    policy.schemaname || '.' || policy.tablename || '.' || policy.policyname,
    jsonb_build_object(
      'schema', policy.schemaname,
      'table', policy.tablename,
      'policy', policy.policyname,
      'permissive', policy.permissive,
      'roles', to_jsonb(policy.roles),
      'command', policy.cmd,
      'using', policy.qual,
      'with_check', policy.with_check
    )
  FROM pg_catalog.pg_policies AS policy
  WHERE policy.schemaname = 'public'

  /* 05. Public table and routine grants. */
  UNION ALL

  SELECT
    5,
    0,
    '05_grants',
    '__section__',
    jsonb_build_object(
      'description', 'Table and routine grants reported by information_schema for public objects'
    )

  UNION ALL

  SELECT
    5,
    1,
    '05_grants',
    grant_row.item_key,
    grant_row.details
  FROM (
    SELECT
      'table:' || table_grant.table_name || ':' || table_grant.grantor || ':' || table_grant.grantee || ':' || table_grant.privilege_type AS item_key,
      jsonb_build_object(
        'kind', 'table',
        'schema', table_grant.table_schema,
        'object', table_grant.table_name,
        'grantor', table_grant.grantor,
        'grantee', table_grant.grantee,
        'privilege', table_grant.privilege_type,
        'grantable', table_grant.is_grantable
      ) AS details
    FROM information_schema.table_privileges AS table_grant
    WHERE table_grant.table_schema = 'public'

    UNION ALL

    SELECT
      'routine:' || routine_grant.specific_name || ':' || routine_grant.grantor || ':' || routine_grant.grantee || ':' || routine_grant.privilege_type,
      jsonb_build_object(
        'kind', 'routine',
        'schema', routine_grant.routine_schema,
        'object', routine_grant.routine_name,
        'specific_name', routine_grant.specific_name,
        'grantor', routine_grant.grantor,
        'grantee', routine_grant.grantee,
        'privilege', routine_grant.privilege_type,
        'grantable', routine_grant.is_grantable
      )
    FROM information_schema.routine_privileges AS routine_grant
    WHERE routine_grant.routine_schema = 'public'
  ) AS grant_row

  /* 06. Public constraints, including validation state. */
  UNION ALL

  SELECT
    6,
    0,
    '06_constraints',
    '__section__',
    jsonb_build_object(
      'description', 'All public-table constraints; convalidated must be reviewed for the five auth FKs'
    )

  UNION ALL

  SELECT
    6,
    1,
    '06_constraints',
    relation.relname || '.' || constraint_row.conname,
    jsonb_build_object(
      'table', relation.relname,
      'constraint', constraint_row.conname,
      'type', CASE constraint_row.contype
        WHEN 'c' THEN 'check'
        WHEN 'f' THEN 'foreign_key'
        WHEN 'p' THEN 'primary_key'
        WHEN 'u' THEN 'unique'
        WHEN 'x' THEN 'exclusion'
        ELSE constraint_row.contype::text
      END,
      'validated', constraint_row.convalidated,
      'deferrable', constraint_row.condeferrable,
      'initially_deferred', constraint_row.condeferred,
      'definition', pg_catalog.pg_get_constraintdef(constraint_row.oid, true)
    )
  FROM pg_catalog.pg_constraint AS constraint_row
  JOIN pg_catalog.pg_class AS relation
    ON relation.oid = constraint_row.conrelid
  JOIN pg_catalog.pg_namespace AS namespace
    ON namespace.oid = relation.relnamespace
  WHERE namespace.nspname = 'public'

  /* 07. Application triggers, including public functions attached to auth.users. */
  UNION ALL

  SELECT
    7,
    0,
    '07_triggers',
    '__section__',
    jsonb_build_object(
      'description', 'Non-internal triggers on public tables or backed by public functions'
    )

  UNION ALL

  SELECT
    7,
    1,
    '07_triggers',
    table_namespace.nspname || '.' || relation.relname || '.' || trigger_row.tgname,
    jsonb_build_object(
      'table_schema', table_namespace.nspname,
      'table', relation.relname,
      'trigger', trigger_row.tgname,
      'enabled_state', trigger_row.tgenabled,
      'function_schema', function_namespace.nspname,
      'function', function_row.proname,
      'definition', pg_catalog.pg_get_triggerdef(trigger_row.oid, true)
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

  /* 08. Public functions. */
  UNION ALL

  SELECT
    8,
    0,
    '08_functions',
    '__section__',
    jsonb_build_object(
      'description', 'Public functions with signature, security settings and definition hash'
    )

  UNION ALL

  SELECT
    8,
    1,
    '08_functions',
    function_row.proname || '(' || pg_catalog.pg_get_function_identity_arguments(function_row.oid) || ')',
    jsonb_build_object(
      'schema', namespace.nspname,
      'name', function_row.proname,
      'identity_arguments', pg_catalog.pg_get_function_identity_arguments(function_row.oid),
      'result', pg_catalog.pg_get_function_result(function_row.oid),
      'language', language.lanname,
      'security_definer', function_row.prosecdef,
      'volatility', function_row.provolatile,
      'configuration', to_jsonb(coalesce(function_row.proconfig, ARRAY[]::text[])),
      'definition_md5', pg_catalog.md5(pg_catalog.pg_get_functiondef(function_row.oid)),
      'definition', pg_catalog.pg_get_functiondef(function_row.oid)
    )
  FROM pg_catalog.pg_proc AS function_row
  JOIN pg_catalog.pg_namespace AS namespace
    ON namespace.oid = function_row.pronamespace
  JOIN pg_catalog.pg_language AS language
    ON language.oid = function_row.prolang
  WHERE namespace.nspname = 'public'
    AND function_row.prokind = 'f'
    AND NOT EXISTS (
      SELECT 1
      FROM pg_catalog.pg_depend AS dependency
      JOIN pg_catalog.pg_extension AS owning_extension
        ON owning_extension.oid = dependency.refobjid
      WHERE dependency.classid = 'pg_catalog.pg_proc'::regclass
        AND dependency.objid = function_row.oid
        AND dependency.deptype = 'e'
    )

  /* 09. Installed extensions. */
  UNION ALL

  SELECT
    9,
    0,
    '09_extensions',
    '__section__',
    jsonb_build_object(
      'description', 'All installed extensions; Supabase platform extensions may exceed app requirements'
    )

  UNION ALL

  SELECT
    9,
    1,
    '09_extensions',
    extension.extname,
    jsonb_build_object(
      'name', extension.extname,
      'version', extension.extversion,
      'schema', namespace.nspname
    )
  FROM pg_catalog.pg_extension AS extension
  JOIN pg_catalog.pg_namespace AS namespace
    ON namespace.oid = extension.extnamespace

  /* 10. Canonical global-content state violations. */
  UNION ALL

  SELECT
    10,
    0,
    '10_global_content_state_violations',
    '__section__',
    jsonb_build_object(
      'description', 'Must contain no detail rows before global-content RLS hardening'
    )

  UNION ALL

  SELECT
    10,
    1,
    '10_global_content_state_violations',
    violation.item_key,
    violation.details
  FROM (
    SELECT
      'exercise_library:' || exercise.id AS item_key,
      jsonb_build_object(
        'table', 'exercise_library',
        'id', exercise.id,
        'name', exercise.name,
        'trainer_id', exercise.trainer_id,
        'is_custom', exercise.is_custom,
        'created_at', exercise.created_at
      ) AS details
    FROM public.exercise_library AS exercise
    WHERE NOT (
      (exercise.trainer_id IS NULL AND exercise.is_custom = false)
      OR (exercise.trainer_id IS NOT NULL AND exercise.is_custom = true)
    )

    UNION ALL

    SELECT
      'workout_templates:' || template.id,
      jsonb_build_object(
        'table', 'workout_templates',
        'id', template.id,
        'name', template.name,
        'trainer_id', template.trainer_id,
        'client_id', template.client_id,
        'is_global', template.is_global,
        'category', template.category,
        'created_at', template.created_at
      )
    FROM public.workout_templates AS template
    WHERE NOT (
      (template.trainer_id IS NULL AND template.is_global = true)
      OR (
        template.trainer_id IS NOT NULL
        AND template.is_global = false
        AND lower(btrim(template.category)) <> 'global'
      )
    )
  ) AS violation

  /* 11. Trainer-owned rows published as standard exercises. */
  UNION ALL

  SELECT
    11,
    0,
    '11_trainer_owned_non_custom_exercises',
    '__section__',
    jsonb_build_object(
      'description', 'Must contain no detail rows: trainer_id is set while is_custom is false'
    )

  UNION ALL

  SELECT
    11,
    1,
    '11_trainer_owned_non_custom_exercises',
    exercise.id::text,
    jsonb_build_object(
      'id', exercise.id,
      'name', exercise.name,
      'trainer_id', exercise.trainer_id,
      'is_custom', exercise.is_custom,
      'is_archived', exercise.is_archived,
      'created_at', exercise.created_at
    )
  FROM public.exercise_library AS exercise
  WHERE exercise.trainer_id IS NOT NULL
    AND exercise.is_custom = false

  /* 12. Trainer-owned rows published with is_global. */
  UNION ALL

  SELECT
    12,
    0,
    '12_trainer_owned_is_global_templates',
    '__section__',
    jsonb_build_object(
      'description', 'Must contain no detail rows: trainer_id is set while is_global is true'
    )

  UNION ALL

  SELECT
    12,
    1,
    '12_trainer_owned_is_global_templates',
    template.id::text,
    jsonb_build_object(
      'id', template.id,
      'name', template.name,
      'trainer_id', template.trainer_id,
      'client_id', template.client_id,
      'is_global', template.is_global,
      'category', template.category,
      'created_at', template.created_at
    )
  FROM public.workout_templates AS template
  WHERE template.trainer_id IS NOT NULL
    AND template.is_global = true

  /* 13. Trainer-owned rows using the reserved global category. */
  UNION ALL

  SELECT
    13,
    0,
    '13_trainer_owned_global_category_templates',
    '__section__',
    jsonb_build_object(
      'description', 'Must contain no detail rows: trainer-owned templates cannot use category global'
    )

  UNION ALL

  SELECT
    13,
    1,
    '13_trainer_owned_global_category_templates',
    template.id::text,
    jsonb_build_object(
      'id', template.id,
      'name', template.name,
      'trainer_id', template.trainer_id,
      'client_id', template.client_id,
      'is_global', template.is_global,
      'category', template.category,
      'created_at', template.created_at
    )
  FROM public.workout_templates AS template
  WHERE template.trainer_id IS NOT NULL
    AND lower(btrim(template.category)) = 'global'

  /* 14. Unexpected permissive policies on protected global-content tables. */
  UNION ALL

  SELECT
    14,
    0,
    '14_unknown_permissive_policies',
    '__section__',
    jsonb_build_object(
      'description', 'Must contain no detail rows; allows canonical app policies plus legacy/pre-hardening names',
      'note', 'Name matching is not enough: compare every policy body in section 04'
    )

  UNION ALL

  SELECT
    14,
    1,
    '14_unknown_permissive_policies',
    policy.tablename || '.' || policy.policyname,
    jsonb_build_object(
      'table', policy.tablename,
      'policy', policy.policyname,
      'permissive', policy.permissive,
      'roles', to_jsonb(policy.roles),
      'command', policy.cmd,
      'using', policy.qual,
      'with_check', policy.with_check
    )
  FROM pg_catalog.pg_policies AS policy
  WHERE policy.schemaname = 'public'
    AND policy.permissive = 'PERMISSIVE'
    AND policy.cmd IN ('ALL', 'SELECT', 'INSERT', 'UPDATE', 'DELETE')
    AND NOT (
      (
        policy.tablename = 'trainer_profiles'
        AND policy.policyname IN (
          'Trainer manages own profile',
          'Admins can read trainer profiles'
        )
      )
      OR (
        policy.tablename = 'clients'
        AND policy.policyname = 'Clients are owned by trainer'
      )
      OR (
        policy.tablename = 'exercise_library'
        AND policy.policyname IN (
          'Trainer exercises are private and global exercises are readable',
          'Trainer manages own custom exercises',
          'Authenticated users read own custom and system exercises',
          'Trainers create own custom exercises',
          'Trainers update own custom exercises',
          'Trainers delete own custom exercises'
        )
      )
      OR (
        policy.tablename = 'workout_templates'
        AND policy.policyname IN (
          'Templates are own or global',
          'Trainer manages own templates',
          'Authenticated users read own and system templates',
          'Trainers create own private templates',
          'Trainers update own private templates',
          'Trainers delete own private templates'
        )
      )
      OR (
        policy.tablename = 'workout_template_exercises'
        AND policy.policyname IN (
          'Template exercises follow template ownership',
          'Trainer manages own template exercises',
          'Template exercises follow canonical template visibility',
          'Trainers create exercises in own private templates',
          'Trainers update exercises in own private templates',
          'Trainers delete exercises from own private templates'
        )
      )
      OR (
        policy.tablename = 'workouts'
        AND policy.policyname = 'Workouts are owned by trainer'
      )
      OR (
        policy.tablename = 'workout_exercises'
        AND policy.policyname = 'Workout exercises follow workout ownership'
      )
      OR (
        policy.tablename = 'workout_exercise_sets'
        AND policy.policyname = 'Workout sets follow workout ownership'
      )
      OR (
        policy.tablename = 'client_measurements'
        AND policy.policyname = 'Client measurements follow client ownership'
      )
      OR (
        policy.tablename = 'trainer_hidden_exercises'
        AND policy.policyname = 'Trainers manage own hidden exercises'
      )
      OR (
        policy.tablename = 'user_roles'
        AND policy.policyname = 'Users can read own role'
      )
      OR (
        policy.tablename = 'feedback'
        AND policy.policyname IN (
          'Users can create own feedback',
          'Users can read own feedback',
          'Admins can update feedback'
        )
      )
    )

  /* 15. Orphans for the five NOT VALID auth.users foreign keys. */
  UNION ALL

  SELECT
    15,
    0,
    '15_auth_fk_orphans',
    '__section__',
    jsonb_build_object(
      'description', 'Must contain no detail rows before validating the five auth foreign keys'
    )

  UNION ALL

  SELECT
    15,
    1,
    '15_auth_fk_orphans',
    orphan_row.item_key,
    orphan_row.details
  FROM (
    SELECT
      'trainer_profiles:' || profile.id AS item_key,
      jsonb_build_object('table', 'trainer_profiles', 'row_id', profile.id, 'auth_user_id', profile.id) AS details
    FROM public.trainer_profiles AS profile
    LEFT JOIN auth.users AS auth_user
      ON auth_user.id = profile.id
    WHERE auth_user.id IS NULL

    UNION ALL

    SELECT
      'clients:' || client.id,
      jsonb_build_object('table', 'clients', 'row_id', client.id, 'auth_user_id', client.trainer_id)
    FROM public.clients AS client
    LEFT JOIN auth.users AS auth_user
      ON auth_user.id = client.trainer_id
    WHERE auth_user.id IS NULL

    UNION ALL

    SELECT
      'exercise_library:' || exercise.id,
      jsonb_build_object('table', 'exercise_library', 'row_id', exercise.id, 'auth_user_id', exercise.trainer_id)
    FROM public.exercise_library AS exercise
    LEFT JOIN auth.users AS auth_user
      ON auth_user.id = exercise.trainer_id
    WHERE exercise.trainer_id IS NOT NULL
      AND auth_user.id IS NULL

    UNION ALL

    SELECT
      'workout_templates:' || template.id,
      jsonb_build_object('table', 'workout_templates', 'row_id', template.id, 'auth_user_id', template.trainer_id)
    FROM public.workout_templates AS template
    LEFT JOIN auth.users AS auth_user
      ON auth_user.id = template.trainer_id
    WHERE template.trainer_id IS NOT NULL
      AND auth_user.id IS NULL

    UNION ALL

    SELECT
      'workouts:' || workout.id,
      jsonb_build_object('table', 'workouts', 'row_id', workout.id, 'auth_user_id', workout.trainer_id)
    FROM public.workouts AS workout
    LEFT JOIN auth.users AS auth_user
      ON auth_user.id = workout.trainer_id
    WHERE auth_user.id IS NULL
  ) AS orphan_row

  /* 16. Duplicate set numbers within a workout exercise. */
  UNION ALL

  SELECT
    16,
    0,
    '16_duplicate_set_numbers',
    '__section__',
    jsonb_build_object(
      'description', 'Must contain no detail rows before adding a future unique constraint'
    )

  UNION ALL

  SELECT
    16,
    1,
    '16_duplicate_set_numbers',
    duplicate.workout_exercise_id || ':' || duplicate.set_number,
    jsonb_build_object(
      'workout_exercise_id', duplicate.workout_exercise_id,
      'set_number', duplicate.set_number,
      'duplicate_count', duplicate.duplicate_count,
      'set_ids', to_jsonb(duplicate.set_ids)
    )
  FROM (
    SELECT
      workout_set.workout_exercise_id,
      workout_set.set_number,
      count(*)::integer AS duplicate_count,
      array_agg(workout_set.id ORDER BY workout_set.created_at, workout_set.id) AS set_ids
    FROM public.workout_exercise_sets AS workout_set
    GROUP BY workout_set.workout_exercise_id, workout_set.set_number
    HAVING count(*) > 1
  ) AS duplicate

  /* 17. Workout statuses outside the current application domain. */
  UNION ALL

  SELECT
    17,
    0,
    '17_invalid_workout_statuses',
    '__section__',
    jsonb_build_object(
      'description', 'Must contain no detail rows for the current domain: draft, scheduled, completed, skipped'
    )

  UNION ALL

  SELECT
    17,
    1,
    '17_invalid_workout_statuses',
    workout.id::text,
    jsonb_build_object(
      'id', workout.id,
      'trainer_id', workout.trainer_id,
      'client_id', workout.client_id,
      'status', workout.status,
      'created_at', workout.created_at
    )
  FROM public.workouts AS workout
  WHERE workout.status IS NULL
     OR btrim(workout.status) NOT IN ('draft', 'scheduled', 'completed', 'skipped')

  /* 18. Numeric values that violate the proposed domain rules. */
  UNION ALL

  SELECT
    18,
    0,
    '18_invalid_numeric_values',
    '__section__',
    jsonb_build_object(
      'description', 'Must contain no detail rows: finite nonnegative values, RPE 0..10, set_number > 0'
    )

  UNION ALL

  SELECT
    18,
    1,
    '18_invalid_numeric_values',
    invalid_numeric.source_table || ':' || invalid_numeric.row_id || ':' || invalid_numeric.column_name,
    jsonb_build_object(
      'table', invalid_numeric.source_table,
      'row_id', invalid_numeric.row_id,
      'column', invalid_numeric.column_name,
      'value', invalid_numeric.numeric_value,
      'expected_rule', invalid_numeric.expected_rule
    )
  FROM (
    SELECT
      'clients'::text AS source_table,
      client.id::text AS row_id,
      value_row.column_name,
      value_row.numeric_value,
      'finite_and_nonnegative'::text AS expected_rule
    FROM public.clients AS client
    CROSS JOIN LATERAL (
      VALUES ('weight'::text, client.weight)
    ) AS value_row(column_name, numeric_value)
    WHERE value_row.numeric_value IS NOT NULL
      AND (
        value_row.numeric_value < 0
        OR value_row.numeric_value::text IN ('NaN', 'Infinity', '-Infinity')
      )

    UNION ALL

    SELECT
      'client_measurements',
      measurement.id::text,
      value_row.column_name,
      value_row.numeric_value,
      'finite_and_nonnegative'
    FROM public.client_measurements AS measurement
    CROSS JOIN LATERAL (
      VALUES
        ('weight'::text, measurement.weight),
        ('chest'::text, measurement.chest),
        ('waist'::text, measurement.waist),
        ('hips'::text, measurement.hips),
        ('biceps'::text, measurement.biceps),
        ('thigh'::text, measurement.thigh),
        ('calf'::text, measurement.calf)
    ) AS value_row(column_name, numeric_value)
    WHERE value_row.numeric_value IS NOT NULL
      AND (
        value_row.numeric_value < 0
        OR value_row.numeric_value::text IN ('NaN', 'Infinity', '-Infinity')
      )

    UNION ALL

    SELECT
      'workout_template_exercises',
      template_exercise.id::text,
      value_row.column_name,
      value_row.numeric_value,
      value_row.expected_rule
    FROM public.workout_template_exercises AS template_exercise
    CROSS JOIN LATERAL (
      VALUES
        ('target_sets'::text, template_exercise.target_sets::numeric, 'finite_and_nonnegative'::text),
        ('target_reps'::text, template_exercise.target_reps::numeric, 'finite_and_nonnegative'::text),
        ('target_rpe'::text, template_exercise.target_rpe, 'finite_between_0_and_10'::text),
        ('rest_seconds'::text, template_exercise.rest_seconds::numeric, 'finite_and_nonnegative'::text)
    ) AS value_row(column_name, numeric_value, expected_rule)
    WHERE value_row.numeric_value IS NOT NULL
      AND (
        value_row.numeric_value::text IN ('NaN', 'Infinity', '-Infinity')
        OR (
          value_row.expected_rule = 'finite_and_nonnegative'
          AND value_row.numeric_value < 0
        )
        OR (
          value_row.expected_rule = 'finite_between_0_and_10'
          AND NOT (value_row.numeric_value BETWEEN 0 AND 10)
        )
      )

    UNION ALL

    SELECT
      'workout_exercises',
      workout_exercise.id::text,
      value_row.column_name,
      value_row.numeric_value,
      value_row.expected_rule
    FROM public.workout_exercises AS workout_exercise
    CROSS JOIN LATERAL (
      VALUES
        ('prescribed_sets'::text, workout_exercise.prescribed_sets::numeric, 'finite_and_nonnegative'::text),
        ('prescribed_reps'::text, workout_exercise.prescribed_reps::numeric, 'finite_and_nonnegative'::text),
        ('prescribed_rpe'::text, workout_exercise.prescribed_rpe, 'finite_between_0_and_10'::text),
        ('rest_seconds'::text, workout_exercise.rest_seconds::numeric, 'finite_and_nonnegative'::text)
    ) AS value_row(column_name, numeric_value, expected_rule)
    WHERE value_row.numeric_value IS NOT NULL
      AND (
        value_row.numeric_value::text IN ('NaN', 'Infinity', '-Infinity')
        OR (
          value_row.expected_rule = 'finite_and_nonnegative'
          AND value_row.numeric_value < 0
        )
        OR (
          value_row.expected_rule = 'finite_between_0_and_10'
          AND NOT (value_row.numeric_value BETWEEN 0 AND 10)
        )
      )

    UNION ALL

    SELECT
      'workout_exercise_sets',
      workout_set.id::text,
      value_row.column_name,
      value_row.numeric_value,
      value_row.expected_rule
    FROM public.workout_exercise_sets AS workout_set
    CROSS JOIN LATERAL (
      VALUES
        ('set_number'::text, workout_set.set_number::numeric, 'positive_integer'::text),
        ('weight'::text, workout_set.weight, 'finite_and_nonnegative'::text),
        ('reps'::text, workout_set.reps::numeric, 'finite_and_nonnegative'::text),
        ('rpe'::text, workout_set.rpe, 'finite_between_0_and_10'::text)
    ) AS value_row(column_name, numeric_value, expected_rule)
    WHERE value_row.numeric_value IS NOT NULL
      AND (
        value_row.numeric_value::text IN ('NaN', 'Infinity', '-Infinity')
        OR (
          value_row.expected_rule = 'finite_and_nonnegative'
          AND value_row.numeric_value < 0
        )
        OR (
          value_row.expected_rule = 'finite_between_0_and_10'
          AND NOT (value_row.numeric_value BETWEEN 0 AND 10)
        )
        OR (
          value_row.expected_rule = 'positive_integer'
          AND value_row.numeric_value <= 0
        )
      )
  ) AS invalid_numeric

  /* 19. Expected first administrator and every current admin role. */
  UNION ALL

  SELECT
    19,
    0,
    '19_admin_roles',
    '__section__',
    jsonb_build_object(
      'description', 'Shows the expected first-admin account even if missing, plus every role currently set to admin'
    )

  UNION ALL

  SELECT
    19,
    1,
    '19_admin_roles',
    admin_row.item_key,
    admin_row.details
  FROM (
    SELECT
      'expected_first_admin'::text AS item_key,
      jsonb_build_object(
        'source', 'expected_first_admin',
        'expected_email', expected.email,
        'auth_user_id', auth_user.id,
        'auth_email', auth_user.email,
        'auth_created_at', auth_user.created_at,
        'profile_exists', profile.id IS NOT NULL,
        'actual_role', user_role.role,
        'role_created_at', user_role.created_at,
        'role_updated_at', user_role.updated_at
      ) AS details
    FROM (
      VALUES ('vlad06062001@mail.ru'::text)
    ) AS expected(email)
    LEFT JOIN auth.users AS auth_user
      ON lower(auth_user.email) = lower(expected.email)
    LEFT JOIN public.trainer_profiles AS profile
      ON profile.id = auth_user.id
    LEFT JOIN public.user_roles AS user_role
      ON user_role.user_id = auth_user.id

    UNION ALL

    SELECT
      'admin:' || user_role.user_id,
      jsonb_build_object(
        'source', 'current_admin_role',
        'user_id', user_role.user_id,
        'email', auth_user.email,
        'auth_created_at', auth_user.created_at,
        'role', user_role.role,
        'role_created_at', user_role.created_at,
        'role_updated_at', user_role.updated_at
      )
    FROM public.user_roles AS user_role
    LEFT JOIN auth.users AS auth_user
      ON auth_user.id = user_role.user_id
    WHERE user_role.role = 'admin'
  ) AS admin_row

  /* 20. Complete canonical system exercise pool for visual review. */
  UNION ALL

  SELECT
    20,
    0,
    '20_system_exercises',
    '__section__',
    jsonb_build_object(
      'description', 'Review every canonical system exercise; seed ID patterns are hints, not proof of legitimacy'
    )

  UNION ALL

  SELECT
    20,
    1,
    '20_system_exercises',
    exercise.id::text,
    jsonb_build_object(
      'id', exercise.id,
      'name', exercise.name,
      'muscle_group', exercise.muscle_group,
      'category', exercise.category,
      'equipment', exercise.equipment,
      'pattern', exercise.pattern,
      'goal', exercise.goal,
      'variation_type', exercise.variation_type,
      'is_archived', exercise.is_archived,
      'created_at', exercise.created_at,
      'seed_id_hint', CASE
        WHEN exercise.id::text LIKE '22222222-2222-2222-2222-%'
          OR exercise.id::text LIKE '33333333-3333-4333-8333-%'
          OR exercise.id::text LIKE '44444444-4444-4444-8444-%'
        THEN 'known_pattern_review_content'
        ELSE 'unknown_pattern_investigate'
      END
    )
  FROM public.exercise_library AS exercise
  WHERE exercise.trainer_id IS NULL
    AND exercise.is_custom = false

  /* 21. Complete canonical system template pool for visual review. */
  UNION ALL

  SELECT
    21,
    0,
    '21_system_templates',
    '__section__',
    jsonb_build_object(
      'description', 'Review every database-owned global template and its exercise count'
    )

  UNION ALL

  SELECT
    21,
    1,
    '21_system_templates',
    template.id::text,
    jsonb_build_object(
      'id', template.id,
      'name', template.name,
      'description', template.description,
      'category', template.category,
      'client_id', template.client_id,
      'is_global', template.is_global,
      'exercise_count', count(template_exercise.id)::integer,
      'created_at', template.created_at,
      'seed_id_hint', CASE
        WHEN template.id IN (
          '11111111-1111-1111-1111-111111111101'::uuid,
          '11111111-1111-1111-1111-111111111102'::uuid,
          '11111111-1111-1111-1111-111111111103'::uuid,
          '11111111-1111-1111-1111-111111111104'::uuid,
          '11111111-1111-1111-1111-111111111105'::uuid,
          '11111111-1111-1111-1111-111111111106'::uuid,
          '11111111-1111-1111-1111-111111111107'::uuid
        )
        THEN 'known_seed_review_content'
        ELSE 'unknown_seed_investigate'
      END
    )
  FROM public.workout_templates AS template
  LEFT JOIN public.workout_template_exercises AS template_exercise
    ON template_exercise.template_id = template.id
  WHERE template.trainer_id IS NULL
    AND template.is_global = true
  GROUP BY
    template.id,
    template.name,
    template.description,
    template.category,
    template.client_id,
    template.is_global,
    template.created_at
) AS audit
GROUP BY
  audit.section_order,
  audit.section
ORDER BY
  audit.section_order;
