/*
  Strictly read-only final verification after the separately verified
  metadata-only ledger repair for migration 20260904120000.

  The ledger must be exact migrations 1-30 and the migration-30 factual policy
  state must remain present. Reference fingerprints are pinned to the approved
  production pre-cutover evidence. This statement performs no writes.
*/

WITH expected_ledger(version) AS (
  VALUES
    ('20260526000000'::text), ('20260526143855'), ('20260526145349'),
    ('20260526200005'), ('20260527214335'), ('20260606124401'),
    ('20260630120000'), ('20260630123000'), ('20260701090000'),
    ('20260704120000'), ('20260705130000'), ('20260705143000'),
    ('20260705160000'), ('20260706120000'), ('20260706121000'),
    ('20260707190000'), ('20260710160000'), ('20260713120000'),
    ('20260716120000'), ('20260716130000'), ('20260716131000'),
    ('20260718120000'), ('20260723120000'), ('20260729120000'),
    ('20260809120000'), ('20260809150000'), ('20260809170000'),
    ('20260812120000'), ('20260813120000'), ('20260904120000')
), remote_ledger AS (
  SELECT version::text AS version
  FROM supabase_migrations.schema_migrations
), ledger_state AS (
  SELECT
    count(*)::bigint AS object_count,
    min(version) AS first_version,
    max(version) AS last_version,
    coalesce(bool_or(version = '20260904120000'), false) AS migration_30_present,
    NOT EXISTS (
      (SELECT version FROM remote_ledger EXCEPT SELECT version FROM expected_ledger)
      UNION ALL
      (SELECT version FROM expected_ledger EXCEPT SELECT version FROM remote_ledger)
    ) AS exact
  FROM remote_ledger
), required_column(table_name, column_name, data_type, not_null) AS (
  VALUES
    ('clients'::text, 'id'::text, 'uuid'::text, true),
    ('clients', 'trainer_id', 'uuid', true),
    ('exercise_library', 'id', 'uuid', true),
    ('exercise_library', 'trainer_id', 'uuid', false),
    ('exercise_library', 'is_custom', 'boolean', true),
    ('exercise_library', 'is_archived', 'boolean', true),
    ('workout_templates', 'id', 'uuid', true),
    ('workout_templates', 'trainer_id', 'uuid', false),
    ('workout_templates', 'client_id', 'uuid', false),
    ('workout_templates', 'is_global', 'boolean', true),
    ('workout_templates', 'category', 'text', true),
    ('workouts', 'id', 'uuid', true),
    ('workouts'::text, 'trainer_id'::text, 'uuid'::text, true),
    ('workouts', 'client_id', 'uuid', true),
    ('workouts', 'template_id', 'uuid', false),
    ('workouts', 'status', 'text', true),
    ('workout_exercises', 'id', 'uuid', true),
    ('workout_exercises', 'workout_id', 'uuid', true),
    ('workout_exercises', 'exercise_id', 'uuid', true),
    ('workout_exercises', 'original_exercise_id', 'uuid', false),
    ('trainer_hidden_exercises', 'trainer_id', 'uuid', true),
    ('trainer_hidden_exercises', 'exercise_id', 'uuid', true)
), expected_fk(source_table, source_column, target_table, delete_action) AS (
  VALUES
    ('workouts'::text, 'template_id'::text, 'workout_templates'::text, 'n'::"char"),
    ('workout_exercises', 'exercise_id', 'exercise_library', 'r'::"char"),
    ('workout_exercises', 'original_exercise_id', 'exercise_library', 'n'::"char"),
    ('trainer_hidden_exercises', 'exercise_id', 'exercise_library', 'c'::"char")
), expected_policy(tablename, policyname, cmd) AS (
  VALUES
    ('clients'::text, 'Clients are owned by trainer'::text, 'ALL'::text),
    ('exercise_library', 'Authenticated users read own custom and system exercises', 'SELECT'),
    ('exercise_library', 'Trainers create own custom exercises', 'INSERT'),
    ('exercise_library', 'Trainers update own custom exercises', 'UPDATE'),
    ('exercise_library', 'Trainers delete own custom exercises', 'DELETE'),
    ('workout_templates', 'Authenticated users read own and system templates', 'SELECT'),
    ('workout_templates', 'Trainers create own private templates', 'INSERT'),
    ('workout_templates', 'Trainers update own private templates', 'UPDATE'),
    ('workout_templates', 'Trainers delete own private templates', 'DELETE'),
    ('workout_template_exercises',
     'Template exercises follow canonical template visibility', 'SELECT'),
    ('workout_template_exercises',
     'Trainers create exercises in own private templates', 'INSERT'),
    ('workout_template_exercises',
     'Trainers update exercises in own private templates', 'UPDATE'),
    ('workout_template_exercises',
     'Trainers delete exercises from own private templates', 'DELETE'),
    ('workouts'::text, 'Trainers read own workouts'::text, 'SELECT'::text),
    ('workouts', 'Trainers create own workouts', 'INSERT'),
    ('workouts', 'Trainers update own workouts', 'UPDATE'),
    ('workouts', 'Trainers delete own workouts', 'DELETE'),
    ('workout_exercises', 'Trainers read exercises in own workouts', 'SELECT'),
    ('workout_exercises', 'Trainers create exercises in own workouts', 'INSERT'),
    ('workout_exercises', 'Trainers update exercises in own workouts', 'UPDATE'),
    ('workout_exercises', 'Trainers delete exercises from own workouts', 'DELETE'),
    ('trainer_hidden_exercises', 'Trainers read own hidden exercises', 'SELECT'),
    ('trainer_hidden_exercises', 'Trainers hide permitted exercises', 'INSERT'),
    ('trainer_hidden_exercises', 'Trainers update own hidden exercises', 'UPDATE'),
    ('trainer_hidden_exercises', 'Trainers unhide own exercises', 'DELETE')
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
      'clients', 'exercise_library', 'workout_templates',
      'workout_template_exercises', 'workouts', 'workout_exercises',
      'trainer_hidden_exercises'
    )
), policy_fingerprint AS (
  SELECT
    tablename,
    count(*)::bigint AS policy_count,
    pg_catalog.md5(coalesce(string_agg(
      pg_catalog.md5(jsonb_build_array(
        policyname, permissive, to_jsonb(roles), cmd, qual, with_check
      )::text),
      '' ORDER BY policyname, cmd
    ), '')) AS fingerprint
  FROM actual_policy
  GROUP BY tablename
), schema_issue(issue) AS (
  SELECT 'missing table public.' || required.table_name
  FROM (VALUES
    ('clients'::text), ('exercise_library'), ('workout_templates'),
    ('workouts'), ('workout_exercises'), ('trainer_hidden_exercises')
  ) AS required(table_name)
  WHERE to_regclass('public.' || required.table_name) IS NULL

  UNION ALL

  SELECT 'column drift public.' || required.table_name || '.' || required.column_name
  FROM required_column AS required
  WHERE NOT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_attribute AS attribute
    WHERE attribute.attrelid = to_regclass('public.' || required.table_name)
      AND attribute.attname = required.column_name
      AND pg_catalog.format_type(attribute.atttypid, attribute.atttypmod) = required.data_type
      AND attribute.attnotnull = required.not_null
      AND attribute.attnum > 0
      AND NOT attribute.attisdropped
  )

  UNION ALL

  SELECT 'RLS disabled on public.' || required.table_name
  FROM (VALUES
    ('workouts'::text), ('workout_exercises'), ('trainer_hidden_exercises')
  ) AS required(table_name)
  WHERE NOT coalesce((
    SELECT relation.relrowsecurity
    FROM pg_catalog.pg_class AS relation
    WHERE relation.oid = to_regclass('public.' || required.table_name)
  ), false)

  UNION ALL

  SELECT format(
    'FK drift public.%s.%s -> public.%s.id (delete action %s)',
    expected.source_table,
    expected.source_column,
    expected.target_table,
    expected.delete_action
  )
  FROM expected_fk AS expected
  WHERE NOT (
    (
    SELECT count(*)
    FROM pg_catalog.pg_constraint AS constraint_row
    JOIN pg_catalog.pg_attribute AS source_attribute
      ON source_attribute.attrelid = constraint_row.conrelid
     AND constraint_row.conkey = ARRAY[source_attribute.attnum]::smallint[]
    JOIN pg_catalog.pg_attribute AS target_attribute
      ON target_attribute.attrelid = constraint_row.confrelid
     AND constraint_row.confkey = ARRAY[target_attribute.attnum]::smallint[]
    WHERE constraint_row.conrelid = to_regclass('public.' || expected.source_table)
      AND source_attribute.attname = expected.source_column
      AND constraint_row.confrelid = to_regclass('public.' || expected.target_table)
      AND target_attribute.attname = 'id'
      AND constraint_row.contype = 'f'
      AND constraint_row.convalidated
      AND constraint_row.confdeltype = expected.delete_action
    ) = 1
    AND (
      SELECT count(*)
      FROM pg_catalog.pg_constraint AS constraint_row
      JOIN pg_catalog.pg_attribute AS source_attribute
        ON source_attribute.attrelid = constraint_row.conrelid
       AND constraint_row.conkey = ARRAY[source_attribute.attnum]::smallint[]
      WHERE constraint_row.conrelid = to_regclass('public.' || expected.source_table)
        AND source_attribute.attname = expected.source_column
        AND constraint_row.contype = 'f'
    ) = 1
  )
), policy_issue(issue) AS (
  SELECT format('unexpected policy %s / %s (%s)', tablename, policyname, cmd)
  FROM (
    SELECT tablename, policyname, cmd FROM actual_policy
    EXCEPT
    SELECT tablename, policyname, cmd FROM expected_policy
  ) AS unexpected

  UNION ALL

  SELECT format('missing policy %s / %s (%s)', tablename, policyname, cmd)
  FROM (
    SELECT tablename, policyname, cmd FROM expected_policy
    EXCEPT
    SELECT tablename, policyname, cmd FROM actual_policy
  ) AS missing

  UNION ALL

  SELECT format('unexpected policy mode/role %s / %s', tablename, policyname)
  FROM actual_policy
  WHERE permissive <> 'PERMISSIVE'
     OR roles <> ARRAY['authenticated']::name[]
), workout_template_state AS (
  SELECT
    workout.id,
    CASE
      WHEN workout.template_id IS NULL THEN 'null'
      WHEN template.id IS NULL THEN 'missing'
      WHEN template.trainer_id IS NULL AND template.is_global = true
        THEN 'canonical_global'
      WHEN template.trainer_id = workout.trainer_id
        AND template.is_global = false
        AND lower(btrim(template.category)) <> 'global'
        THEN 'own_private'
      WHEN template.trainer_id IS NOT NULL
        AND template.trainer_id IS DISTINCT FROM workout.trainer_id
        THEN 'foreign_private'
      ELSE 'noncanonical'
    END AS reference_class,
    template.client_id IS NOT NULL
      AND template.client_id IS DISTINCT FROM workout.client_id AS client_mismatch
  FROM public.workouts AS workout
  LEFT JOIN public.workout_templates AS template
    ON template.id = workout.template_id
), current_exercise_state AS (
  SELECT
    workout_exercise.id,
    workout.status,
    exercise.is_archived,
    CASE
      WHEN workout.id IS NULL THEN 'missing_parent'
      WHEN exercise.id IS NULL THEN 'missing'
      WHEN exercise.trainer_id IS NULL AND exercise.is_custom = false
        THEN 'canonical_system'
      WHEN exercise.trainer_id = workout.trainer_id AND exercise.is_custom = true
        THEN 'own_custom'
      WHEN exercise.trainer_id IS NOT NULL
        AND exercise.trainer_id IS DISTINCT FROM workout.trainer_id
        THEN 'foreign_custom'
      ELSE 'noncanonical'
    END AS reference_class
  FROM public.workout_exercises AS workout_exercise
  LEFT JOIN public.workouts AS workout
    ON workout.id = workout_exercise.workout_id
  LEFT JOIN public.exercise_library AS exercise
    ON exercise.id = workout_exercise.exercise_id
), original_exercise_state AS (
  SELECT
    workout_exercise.id,
    workout.status,
    exercise.is_archived,
    CASE
      WHEN workout.id IS NULL THEN 'missing_parent'
      WHEN workout_exercise.original_exercise_id IS NULL THEN 'null'
      WHEN exercise.id IS NULL THEN 'missing'
      WHEN exercise.trainer_id IS NULL AND exercise.is_custom = false
        THEN 'canonical_system'
      WHEN exercise.trainer_id = workout.trainer_id AND exercise.is_custom = true
        THEN 'own_custom'
      WHEN exercise.trainer_id IS NOT NULL
        AND exercise.trainer_id IS DISTINCT FROM workout.trainer_id
        THEN 'foreign_custom'
      ELSE 'noncanonical'
    END AS reference_class
  FROM public.workout_exercises AS workout_exercise
  LEFT JOIN public.workouts AS workout
    ON workout.id = workout_exercise.workout_id
  LEFT JOIN public.exercise_library AS exercise
    ON exercise.id = workout_exercise.original_exercise_id
), hidden_exercise_state AS (
  SELECT
    hidden.trainer_id,
    hidden.exercise_id,
    CASE
      WHEN exercise.id IS NULL THEN 'missing'
      WHEN exercise.trainer_id IS NULL AND exercise.is_custom = false
        THEN 'canonical_system'
      WHEN exercise.trainer_id = hidden.trainer_id AND exercise.is_custom = true
        THEN 'own_custom'
      WHEN exercise.trainer_id IS NOT NULL
        AND exercise.trainer_id IS DISTINCT FROM hidden.trainer_id
        THEN 'foreign_custom'
      ELSE 'noncanonical'
    END AS reference_class
  FROM public.trainer_hidden_exercises AS hidden
  LEFT JOIN public.exercise_library AS exercise
    ON exercise.id = hidden.exercise_id
), wte_reference_state AS (
  SELECT
    template_exercise.id,
    CASE
      WHEN template.id IS NULL THEN 'missing_template'
      WHEN exercise.id IS NULL THEN 'missing_exercise'
      WHEN exercise.trainer_id IS NULL AND exercise.is_custom = false
        THEN 'canonical_system'
      WHEN exercise.trainer_id IS NOT NULL
        AND exercise.is_custom = true
        AND exercise.trainer_id = template.trainer_id
        THEN 'own_custom'
      WHEN exercise.trainer_id IS NOT NULL
        AND exercise.is_custom = true
        AND exercise.trainer_id IS DISTINCT FROM template.trainer_id
        THEN 'foreign_custom'
      ELSE 'noncanonical_exercise'
    END AS reference_class,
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
          (exercise.trainer_id = template.trainer_id AND exercise.is_custom = true)
          OR (exercise.trainer_id IS NULL AND exercise.is_custom = false)
        )
      )
    ) IS TRUE AS reference_is_valid
  FROM public.workout_template_exercises AS template_exercise
  LEFT JOIN public.workout_templates AS template
    ON template.id = template_exercise.template_id
  LEFT JOIN public.exercise_library AS exercise
    ON exercise.id = template_exercise.exercise_id
), checkpoint AS (
  SELECT
    1 AS checkpoint_order,
    '01_post_repair_ledger_exactly_1_to_30'::text AS checkpoint,
    ledger.object_count,
    pg_catalog.md5(coalesce((
      SELECT string_agg(version, '' ORDER BY version) FROM remote_ledger
    ), '')) AS fingerprint,
    ledger.object_count = 30
      AND ledger.first_version = '20260526000000'
      AND ledger.last_version = '20260904120000'
      AND ledger.migration_30_present
      AND ledger.exact AS passed,
    jsonb_build_object(
      'first_version', ledger.first_version,
      'last_version', ledger.last_version,
      'migration_30_present', ledger.migration_30_present,
      'migration_30_count', (
        SELECT count(*) FROM remote_ledger WHERE version = '20260904120000'
      ),
      'exactly_migrations_1_to_30', ledger.exact
    ) AS details
  FROM ledger_state AS ledger

  UNION ALL

  SELECT
    2,
    '02_schema_and_fk_shape'::text,
    (SELECT count(*) FROM schema_issue)::bigint AS object_count,
    pg_catalog.md5(coalesce((
      SELECT string_agg(issue, '' ORDER BY issue) FROM schema_issue
    ), '')) AS fingerprint,
    NOT EXISTS (SELECT 1 FROM schema_issue) AS passed,
    jsonb_build_object(
      'issue_count', (SELECT count(*) FROM schema_issue),
      'issues', coalesce((SELECT jsonb_agg(issue ORDER BY issue) FROM schema_issue), '[]'::jsonb)
    ) AS details

  UNION ALL

  SELECT
    3,
    '03_factual_migration_30_and_migration_29_policy_shape',
    count(*)::bigint,
    pg_catalog.md5(coalesce(string_agg(
      pg_catalog.md5(jsonb_build_array(
        tablename, policyname, permissive, to_jsonb(roles), cmd, qual, with_check
      )::text),
      '' ORDER BY tablename, policyname
    ), '')),
    NOT EXISTS (SELECT 1 FROM policy_issue)
      AND NOT EXISTS (
        SELECT 1 FROM wte_reference_state WHERE NOT reference_is_valid
      )
      AND (SELECT count(*) FROM wte_reference_state) = 169
      AND (SELECT count(*) FROM wte_reference_state
        WHERE reference_class = 'canonical_system') = 121
      AND (SELECT count(*) FROM wte_reference_state
        WHERE reference_class = 'own_custom') = 48,
    jsonb_build_object(
      'expected_policy_count', 25,
      'issue_count', (SELECT count(*) FROM policy_issue),
      'issues', coalesce((SELECT jsonb_agg(issue ORDER BY issue) FROM policy_issue), '[]'::jsonb),
      'per_table_fingerprints', coalesce((
        SELECT jsonb_object_agg(
          tablename,
          jsonb_build_object('count', policy_count, 'fingerprint', fingerprint)
          ORDER BY tablename
        )
        FROM policy_fingerprint
      ), '{}'::jsonb),
      'migration_29_wte_reference_count', (SELECT count(*) FROM wte_reference_state),
      'migration_29_wte_invalid_count', (
        SELECT count(*) FROM wte_reference_state WHERE NOT reference_is_valid
      ),
      'migration_29_wte_reference_classes', coalesce((
        SELECT jsonb_object_agg(reference_class, class_count ORDER BY reference_class)
        FROM (
          SELECT reference_class, count(*)::bigint AS class_count
          FROM wte_reference_state
          GROUP BY reference_class
        ) AS classes
      ), '{}'::jsonb),
      'hidden_upsert_update_policy_present', EXISTS (
        SELECT 1
        FROM actual_policy
        WHERE tablename = 'trainer_hidden_exercises'
          AND cmd IN ('ALL', 'UPDATE')
      )
    )
  FROM actual_policy

  UNION ALL

  SELECT
    4,
    '04_workout_template_references',
    count(*)::bigint,
    pg_catalog.md5(coalesce(string_agg(
      pg_catalog.md5(jsonb_build_array(id, reference_class, client_mismatch)::text),
      '' ORDER BY id
    ), '')),
    count(*) FILTER (WHERE reference_class NOT IN ('null', 'canonical_global', 'own_private')) = 0
      AND count(*) = 118
      AND pg_catalog.md5(coalesce(string_agg(
        pg_catalog.md5(jsonb_build_array(id, reference_class, client_mismatch)::text),
        '' ORDER BY id
      ), '')) = '7a8cb65b76fe07dc0bbbeb873fcadc3a',
    jsonb_build_object(
      'null_count', count(*) FILTER (WHERE reference_class = 'null'),
      'canonical_global_count', count(*) FILTER (WHERE reference_class = 'canonical_global'),
      'own_private_count', count(*) FILTER (WHERE reference_class = 'own_private'),
      'foreign_private_count', count(*) FILTER (WHERE reference_class = 'foreign_private'),
      'missing_count', count(*) FILTER (WHERE reference_class = 'missing'),
      'noncanonical_count', count(*) FILTER (WHERE reference_class = 'noncanonical'),
      'client_mismatch_informational_count', count(*) FILTER (WHERE client_mismatch),
      'client_binding_enforced_by_candidate', false
    )
  FROM workout_template_state

  UNION ALL

  SELECT
    5,
    '05_current_exercise_references',
    count(*)::bigint,
    pg_catalog.md5(coalesce(string_agg(
      pg_catalog.md5(jsonb_build_array(id, status, is_archived, reference_class)::text),
      '' ORDER BY id
    ), '')),
    count(*) FILTER (WHERE reference_class NOT IN ('canonical_system', 'own_custom')) = 0
      AND count(*) = 546
      AND pg_catalog.md5(coalesce(string_agg(
        pg_catalog.md5(jsonb_build_array(id, status, is_archived, reference_class)::text),
        '' ORDER BY id
      ), '')) = 'e7563a78ec042a1cf641fcc14876b5b9',
    jsonb_build_object(
      'canonical_system_count', count(*) FILTER (WHERE reference_class = 'canonical_system'),
      'own_custom_count', count(*) FILTER (WHERE reference_class = 'own_custom'),
      'foreign_custom_count', count(*) FILTER (WHERE reference_class = 'foreign_custom'),
      'missing_count', count(*) FILTER (WHERE reference_class = 'missing'),
      'missing_parent_count', count(*) FILTER (WHERE reference_class = 'missing_parent'),
      'noncanonical_count', count(*) FILTER (WHERE reference_class = 'noncanonical'),
      'archived_own_custom_count', count(*) FILTER (
        WHERE reference_class = 'own_custom' AND is_archived
      ),
      'archived_own_custom_completed_count', count(*) FILTER (
        WHERE reference_class = 'own_custom' AND is_archived AND status = 'completed'
      ),
      'completed_count', count(*) FILTER (WHERE status = 'completed')
    )
  FROM current_exercise_state

  UNION ALL

  SELECT
    6,
    '06_original_exercise_references',
    count(*)::bigint,
    pg_catalog.md5(coalesce(string_agg(
      pg_catalog.md5(jsonb_build_array(id, status, is_archived, reference_class)::text),
      '' ORDER BY id
    ), '')),
    count(*) FILTER (WHERE reference_class NOT IN ('null', 'canonical_system', 'own_custom')) = 0
      AND count(*) = 546
      AND pg_catalog.md5(coalesce(string_agg(
        pg_catalog.md5(jsonb_build_array(id, status, is_archived, reference_class)::text),
        '' ORDER BY id
      ), '')) = '84bafeef32ddbb69e8ac0e81013280fc',
    jsonb_build_object(
      'null_count', count(*) FILTER (WHERE reference_class = 'null'),
      'canonical_system_count', count(*) FILTER (WHERE reference_class = 'canonical_system'),
      'own_custom_count', count(*) FILTER (WHERE reference_class = 'own_custom'),
      'foreign_custom_count', count(*) FILTER (WHERE reference_class = 'foreign_custom'),
      'missing_count', count(*) FILTER (WHERE reference_class = 'missing'),
      'missing_parent_count', count(*) FILTER (WHERE reference_class = 'missing_parent'),
      'noncanonical_count', count(*) FILTER (WHERE reference_class = 'noncanonical'),
      'archived_own_custom_count', count(*) FILTER (
        WHERE reference_class = 'own_custom' AND is_archived
      ),
      'archived_own_custom_completed_count', count(*) FILTER (
        WHERE reference_class = 'own_custom' AND is_archived AND status = 'completed'
      ),
      'completed_non_null_count', count(*) FILTER (
        WHERE status = 'completed' AND reference_class <> 'null'
      )
    )
  FROM original_exercise_state

  UNION ALL

  SELECT
    7,
    '07_hidden_exercise_references',
    count(*)::bigint,
    pg_catalog.md5(coalesce(string_agg(
      pg_catalog.md5(jsonb_build_array(trainer_id, exercise_id, reference_class)::text),
      '' ORDER BY trainer_id, exercise_id
    ), '')),
    count(*) FILTER (WHERE reference_class NOT IN ('canonical_system', 'own_custom')) = 0
      AND count(*) = 1
      AND pg_catalog.md5(coalesce(string_agg(
        pg_catalog.md5(jsonb_build_array(trainer_id, exercise_id, reference_class)::text),
        '' ORDER BY trainer_id, exercise_id
      ), '')) = '34052dfbd65d8c9e535c6ccc07a14890',
    jsonb_build_object(
      'canonical_system_count', count(*) FILTER (WHERE reference_class = 'canonical_system'),
      'own_custom_count', count(*) FILTER (WHERE reference_class = 'own_custom'),
      'foreign_custom_count', count(*) FILTER (WHERE reference_class = 'foreign_custom'),
      'missing_count', count(*) FILTER (WHERE reference_class = 'missing'),
      'noncanonical_count', count(*) FILTER (WHERE reference_class = 'noncanonical')
    )
  FROM hidden_exercise_state
)
SELECT checkpoint, object_count, fingerprint, passed, details
FROM checkpoint
ORDER BY checkpoint_order;
