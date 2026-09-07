/*
  Migration 31 production preflight: one read-only SELECT.

  Run manually only in the Supabase SQL Editor for production project
  coachFlow (ref hcmkxgdavtxeeekvucis), after verifying the Dashboard project
  identity. SQL cannot independently expose a Supabase project ref.

  This statement performs catalog and application-table reads only. It does
  not invoke user-defined functions or modify data, schema, policies, ACLs,
  extensions, metadata, or the migration ledger.

  Frozen candidate:
  supabase/migrations/20260904130000_harden_similar_exercise_integrity.sql
  SHA-256: ae8632460f21ffc510083e4c95ac775c8814214bc311283dc083e49558ca899e
*/

WITH RECURSIVE expected_ledger(version, ordinal) AS (
  VALUES
    ('20260526000000'::text, 1), ('20260526143855', 2),
    ('20260526145349', 3), ('20260526200005', 4),
    ('20260527214335', 5), ('20260606124401', 6),
    ('20260630120000', 7), ('20260630123000', 8),
    ('20260701090000', 9), ('20260704120000', 10),
    ('20260705130000', 11), ('20260705143000', 12),
    ('20260705160000', 13), ('20260706120000', 14),
    ('20260706121000', 15), ('20260707190000', 16),
    ('20260710160000', 17), ('20260713120000', 18),
    ('20260716120000', 19), ('20260716130000', 20),
    ('20260716131000', 21), ('20260718120000', 22),
    ('20260723120000', 23), ('20260729120000', 24),
    ('20260809120000', 25), ('20260809150000', 26),
    ('20260809170000', 27), ('20260812120000', 28),
    ('20260813120000', 29), ('20260904120000', 30)
), remote_ledger AS (
  SELECT migration.version::text AS version
  FROM supabase_migrations.schema_migrations AS migration
), ledger_duplicate AS (
  SELECT version, count(*)::bigint AS occurrence_count
  FROM remote_ledger
  GROUP BY version
  HAVING count(*) <> 1
), ledger_difference AS (
  SELECT 'unexpected'::text AS difference, version
  FROM (
    SELECT version FROM remote_ledger
    EXCEPT
    SELECT version FROM expected_ledger
  ) AS unexpected

  UNION ALL

  SELECT 'missing', version
  FROM (
    SELECT version FROM expected_ledger
    EXCEPT
    SELECT version FROM remote_ledger
  ) AS missing
), ledger_state AS (
  SELECT
    count(*)::bigint AS ledger_count,
    min(version) AS first_version,
    max(version) AS last_version,
    count(*) FILTER (WHERE version = '20260904130000')::bigint
      AS migration_31_count,
    pg_catalog.md5(coalesce(string_agg(version, '' ORDER BY version), ''))
      AS fingerprint
  FROM remote_ledger
), expected_migration_29_policy(tablename, policyname, cmd) AS (
  VALUES
    ('exercise_library'::text,
     'Authenticated users read own custom and system exercises'::text,
     'SELECT'::text),
    ('exercise_library', 'Trainers create own custom exercises', 'INSERT'),
    ('exercise_library', 'Trainers update own custom exercises', 'UPDATE'),
    ('exercise_library', 'Trainers delete own custom exercises', 'DELETE'),
    ('workout_templates',
     'Authenticated users read own and system templates', 'SELECT'),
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
     'Trainers delete exercises from own private templates', 'DELETE')
), actual_migration_29_policy AS (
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
      'exercise_library', 'workout_templates',
      'workout_template_exercises'
    )
), migration_29_policy_difference AS (
  SELECT tablename, policyname, cmd
  FROM (
    SELECT tablename, policyname, cmd FROM actual_migration_29_policy
    EXCEPT
    SELECT tablename, policyname, cmd FROM expected_migration_29_policy
  ) AS unexpected

  UNION ALL

  SELECT tablename, policyname, cmd
  FROM (
    SELECT tablename, policyname, cmd FROM expected_migration_29_policy
    EXCEPT
    SELECT tablename, policyname, cmd FROM actual_migration_29_policy
  ) AS missing
), migration_29_policy_state AS (
  SELECT
    count(*)::bigint AS policy_count,
    coalesce(bool_and(
      permissive = 'PERMISSIVE'
      AND roles = ARRAY['authenticated']::name[]
    ), false) AS modes_valid,
    pg_catalog.md5(coalesce(string_agg(
      pg_catalog.md5(jsonb_build_array(
        policyname, permissive, to_jsonb(roles), cmd, qual, with_check
      )::text), '' ORDER BY policyname, cmd
    ) FILTER (WHERE tablename = 'exercise_library'), ''))
      AS exercise_fingerprint,
    pg_catalog.md5(coalesce(string_agg(
      pg_catalog.md5(jsonb_build_array(
        policyname, permissive, to_jsonb(roles), cmd, qual, with_check
      )::text), '' ORDER BY policyname, cmd
    ) FILTER (WHERE tablename = 'workout_template_exercises'), ''))
      AS wte_fingerprint
  FROM actual_migration_29_policy
), migration_29_row_issue AS (
  SELECT 'exercise_library canonical/custom row invariant'::text AS item
  FROM public.exercise_library
  WHERE NOT (
    (trainer_id IS NULL AND is_custom = false)
    OR (trainer_id IS NOT NULL AND is_custom = true)
  )

  UNION ALL

  SELECT 'workout_templates canonical/private row invariant'
  FROM public.workout_templates
  WHERE NOT (
    (trainer_id IS NULL AND is_global = true)
    OR (
      trainer_id IS NOT NULL
      AND is_global = false
      AND lower(btrim(category)) <> 'global'
    )
  )
), wte_reference_state AS (
  SELECT
    template_exercise.id,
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
          (exercise.trainer_id = template.trainer_id
            AND exercise.is_custom = true)
          OR (exercise.trainer_id IS NULL AND exercise.is_custom = false)
        )
      )
    ) IS TRUE AS valid
  FROM public.workout_template_exercises AS template_exercise
  LEFT JOIN public.workout_templates AS template
    ON template.id = template_exercise.template_id
  LEFT JOIN public.exercise_library AS exercise
    ON exercise.id = template_exercise.exercise_id
), expected_migration_30_policy(tablename, policyname, cmd) AS (
  VALUES
    ('workouts'::text, 'Trainers read own workouts'::text, 'SELECT'::text),
    ('workouts', 'Trainers create own workouts', 'INSERT'),
    ('workouts', 'Trainers update own workouts', 'UPDATE'),
    ('workouts', 'Trainers delete own workouts', 'DELETE'),
    ('workout_exercises',
     'Trainers read exercises in own workouts', 'SELECT'),
    ('workout_exercises',
     'Trainers create exercises in own workouts', 'INSERT'),
    ('workout_exercises',
     'Trainers update exercises in own workouts', 'UPDATE'),
    ('workout_exercises',
     'Trainers delete exercises from own workouts', 'DELETE'),
    ('trainer_hidden_exercises',
     'Trainers read own hidden exercises', 'SELECT'),
    ('trainer_hidden_exercises',
     'Trainers hide permitted exercises', 'INSERT'),
    ('trainer_hidden_exercises',
     'Trainers update own hidden exercises', 'UPDATE'),
    ('trainer_hidden_exercises',
     'Trainers unhide own exercises', 'DELETE')
), actual_migration_30_policy AS (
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
      'workouts', 'workout_exercises', 'trainer_hidden_exercises'
    )
), migration_30_policy_difference AS (
  SELECT tablename, policyname, cmd
  FROM (
    SELECT tablename, policyname, cmd FROM actual_migration_30_policy
    EXCEPT
    SELECT tablename, policyname, cmd FROM expected_migration_30_policy
  ) AS unexpected

  UNION ALL

  SELECT tablename, policyname, cmd
  FROM (
    SELECT tablename, policyname, cmd FROM expected_migration_30_policy
    EXCEPT
    SELECT tablename, policyname, cmd FROM actual_migration_30_policy
  ) AS missing
), migration_30_policy_state AS (
  SELECT
    count(*)::bigint AS policy_count,
    coalesce(bool_and(
      permissive = 'PERMISSIVE'
      AND roles = ARRAY['authenticated']::name[]
    ), false) AS modes_valid,
    pg_catalog.md5(coalesce(string_agg(
      pg_catalog.md5(jsonb_build_array(
        tablename, policyname, permissive, to_jsonb(roles),
        cmd, qual, with_check
      )::text), '' ORDER BY tablename, policyname
    ), '')) AS fingerprint
  FROM actual_migration_30_policy
), expected_migration_30_fk(
  source_table, source_column, target_table, delete_action
) AS (
  VALUES
    ('workouts'::text, 'template_id'::text,
     'workout_templates'::text, 'n'::"char"),
    ('workout_exercises', 'exercise_id',
     'exercise_library', 'r'::"char"),
    ('workout_exercises', 'original_exercise_id',
     'exercise_library', 'n'::"char"),
    ('trainer_hidden_exercises', 'exercise_id',
     'exercise_library', 'c'::"char")
), migration_30_fk_issue AS (
  SELECT format('%s.%s', expected.source_table, expected.source_column) AS item
  FROM expected_migration_30_fk AS expected
  WHERE (
    SELECT count(*)
    FROM pg_catalog.pg_constraint AS constraint_row
    JOIN pg_catalog.pg_attribute AS source_attribute
      ON source_attribute.attrelid = constraint_row.conrelid
     AND constraint_row.conkey = ARRAY[source_attribute.attnum]::smallint[]
    JOIN pg_catalog.pg_attribute AS target_attribute
      ON target_attribute.attrelid = constraint_row.confrelid
     AND constraint_row.confkey = ARRAY[target_attribute.attnum]::smallint[]
    WHERE constraint_row.conrelid =
        to_regclass('public.' || expected.source_table)
      AND source_attribute.attname = expected.source_column
      AND constraint_row.confrelid =
        to_regclass('public.' || expected.target_table)
      AND target_attribute.attname = 'id'
      AND constraint_row.contype = 'f'
      AND constraint_row.convalidated
      AND NOT constraint_row.condeferrable
      AND NOT constraint_row.condeferred
      AND constraint_row.confdeltype = expected.delete_action
      AND constraint_row.confupdtype = 'a'
  ) <> 1 OR (
    SELECT count(*)
    FROM pg_catalog.pg_constraint AS constraint_row
    JOIN pg_catalog.pg_attribute AS source_attribute
      ON source_attribute.attrelid = constraint_row.conrelid
     AND constraint_row.conkey = ARRAY[source_attribute.attnum]::smallint[]
    WHERE constraint_row.conrelid =
        to_regclass('public.' || expected.source_table)
      AND source_attribute.attname = expected.source_column
      AND constraint_row.contype = 'f'
  ) <> 1
), migration_30_invalid_reference AS (
  SELECT 'workouts.template_id'::text AS path
  FROM public.workouts AS workout
  WHERE workout.template_id IS NOT NULL
    AND NOT EXISTS (
      SELECT 1 FROM public.workout_templates AS template
      WHERE template.id = workout.template_id
        AND (
          (template.trainer_id = workout.trainer_id
            AND template.is_global = false
            AND lower(btrim(template.category)) <> 'global')
          OR (template.trainer_id IS NULL AND template.is_global = true)
        )
    )

  UNION ALL

  SELECT 'workout_exercises.exercise_id'
  FROM public.workout_exercises AS workout_exercise
  WHERE NOT EXISTS (
    SELECT 1 FROM public.workouts AS workout
    JOIN public.exercise_library AS exercise
      ON exercise.id = workout_exercise.exercise_id
    WHERE workout.id = workout_exercise.workout_id
      AND (
        (exercise.trainer_id = workout.trainer_id
          AND exercise.is_custom = true)
        OR (exercise.trainer_id IS NULL AND exercise.is_custom = false)
      )
  )

  UNION ALL

  SELECT 'workout_exercises.original_exercise_id'
  FROM public.workout_exercises AS workout_exercise
  WHERE workout_exercise.original_exercise_id IS NOT NULL
    AND NOT EXISTS (
      SELECT 1 FROM public.workouts AS workout
      JOIN public.exercise_library AS exercise
        ON exercise.id = workout_exercise.original_exercise_id
      WHERE workout.id = workout_exercise.workout_id
        AND (
          (exercise.trainer_id = workout.trainer_id
            AND exercise.is_custom = true)
          OR (exercise.trainer_id IS NULL AND exercise.is_custom = false)
        )
    )

  UNION ALL

  SELECT 'trainer_hidden_exercises.exercise_id'
  FROM public.trainer_hidden_exercises AS hidden
  WHERE NOT EXISTS (
    SELECT 1 FROM public.exercise_library AS exercise
    WHERE exercise.id = hidden.exercise_id
      AND (
        (exercise.trainer_id = hidden.trainer_id
          AND exercise.is_custom = true)
        OR (exercise.trainer_id IS NULL AND exercise.is_custom = false)
      )
  )
), candidate_required_column(column_name, type_oid, not_null) AS (
  VALUES
    ('id'::text, 'uuid'::regtype::oid, true),
    ('trainer_id', 'uuid'::regtype::oid, false),
    ('is_custom', 'boolean'::regtype::oid, true),
    ('similar_exercise_id', 'uuid'::regtype::oid, false)
), similarity_column AS (
  SELECT
    attribute.atttypid = 'uuid'::regtype AS type_valid,
    NOT attribute.attnotnull AS nullable,
    NOT attribute.atthasdef AS no_default
  FROM pg_catalog.pg_attribute AS attribute
  WHERE attribute.attrelid = 'public.exercise_library'::regclass
    AND attribute.attname = 'similar_exercise_id'
    AND attribute.attnum > 0
    AND NOT attribute.attisdropped
), similarity_fk AS (
  SELECT
    constraint_row.conname,
    constraint_row.convalidated,
    constraint_row.condeferrable,
    constraint_row.condeferred,
    constraint_row.confdeltype,
    constraint_row.confupdtype,
    pg_catalog.pg_get_constraintdef(constraint_row.oid, true) AS definition
  FROM pg_catalog.pg_constraint AS constraint_row
  JOIN pg_catalog.pg_attribute AS source_attribute
    ON source_attribute.attrelid = constraint_row.conrelid
   AND constraint_row.conkey = ARRAY[source_attribute.attnum]::smallint[]
  JOIN pg_catalog.pg_attribute AS target_attribute
    ON target_attribute.attrelid = constraint_row.confrelid
   AND constraint_row.confkey = ARRAY[target_attribute.attnum]::smallint[]
  WHERE constraint_row.conrelid = 'public.exercise_library'::regclass
    AND source_attribute.attname = 'similar_exercise_id'
    AND constraint_row.confrelid = 'public.exercise_library'::regclass
    AND target_attribute.attname = 'id'
    AND constraint_row.contype = 'f'
), similarity_index AS (
  SELECT index_row.indexname, index_row.indexdef
  FROM pg_catalog.pg_indexes AS index_row
  WHERE index_row.schemaname = 'public'
    AND index_row.tablename = 'exercise_library'
    AND index_row.indexdef ILIKE '%similar_exercise_id%'
), exercise_relation AS (
  SELECT relation.relrowsecurity, relation.relforcerowsecurity,
    relation.relowner
  FROM pg_catalog.pg_class AS relation
  WHERE relation.oid = 'public.exercise_library'::regclass
), exercise_trigger AS (
  SELECT
    trigger_row.tgname,
    trigger_row.tgenabled,
    procedure_row.oid AS function_oid,
    procedure_row.oid::regprocedure::text AS function_signature,
    procedure_row.prosecdef,
    pg_catalog.pg_get_triggerdef(trigger_row.oid, true) AS definition
  FROM pg_catalog.pg_trigger AS trigger_row
  JOIN pg_catalog.pg_proc AS procedure_row
    ON procedure_row.oid = trigger_row.tgfoid
  WHERE trigger_row.tgrelid = 'public.exercise_library'::regclass
    AND NOT trigger_row.tgisinternal
), validator_function AS (
  SELECT procedure_row.oid::regprocedure::text AS function_signature
  FROM pg_catalog.pg_proc AS procedure_row
  JOIN pg_catalog.pg_namespace AS namespace
    ON namespace.oid = procedure_row.pronamespace
  WHERE namespace.nspname = 'public'
    AND procedure_row.proname = 'validate_exercise_similarity_target'
), schema_issue AS (
  SELECT 'candidate-required column drift: ' || required.column_name AS item
  FROM candidate_required_column AS required
  WHERE NOT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_attribute AS attribute
    WHERE attribute.attrelid = 'public.exercise_library'::regclass
      AND attribute.attname = required.column_name
      AND attribute.atttypid = required.type_oid
      AND attribute.attnotnull = required.not_null
      AND attribute.attnum > 0
      AND NOT attribute.attisdropped
  )

  UNION ALL

  SELECT 'similar_exercise_id column shape drift'::text AS item
  WHERE (SELECT count(*) FROM similarity_column) <> 1
     OR EXISTS (
       SELECT 1 FROM similarity_column
       WHERE NOT type_valid OR NOT nullable OR NOT no_default
     )

  UNION ALL

  SELECT 'similar_exercise_id FK shape/action drift'
  WHERE (SELECT count(*) FROM similarity_fk) <> 1
     OR EXISTS (
       SELECT 1 FROM similarity_fk
       WHERE NOT convalidated
          OR condeferrable
          OR condeferred
          OR confdeltype <> 'n'
          OR confupdtype <> 'a'
     )

  UNION ALL

  SELECT 'similar_exercise_id index shape drift'
  WHERE (SELECT count(*) FROM similarity_index) <> 1
     OR NOT EXISTS (
       SELECT 1 FROM similarity_index
       WHERE indexname = 'exercise_library_similar_exercise_idx'
         AND indexdef ILIKE '%(trainer_id, similar_exercise_id)%'
         AND indexdef ILIKE
           '%WHERE%is_custom%true%similar_exercise_id IS NOT NULL%'
     )

  UNION ALL

  SELECT 'exercise_library RLS state drift'
  WHERE NOT coalesce((
    SELECT relrowsecurity AND NOT relforcerowsecurity
    FROM exercise_relation
  ), false)

  UNION ALL

  SELECT 'migration 31 validator function already present'
  WHERE EXISTS (SELECT 1 FROM validator_function)

  UNION ALL

  SELECT 'migration 31 validator trigger already present'
  WHERE EXISTS (
    SELECT 1 FROM exercise_trigger
    WHERE tgname = 'validate_exercise_similarity_target'
  )

  UNION ALL

  SELECT 'unexpected pre-migration-31 trigger baseline'
  WHERE (SELECT count(*) FROM exercise_trigger) <> 1
     OR NOT EXISTS (
       SELECT 1 FROM exercise_trigger
       WHERE tgname = 'set_exercise_library_updated_at'
         AND tgenabled IN ('O', 'A')
         AND function_oid = to_regprocedure('public.set_updated_at()')
     )
), current_role_state AS (
  SELECT
    role_row.rolname,
    role_row.rolsuper,
    role_row.rolbypassrls,
    relation.relowner = role_row.oid AS owns_exercise_library,
    role_row.rolsuper OR role_row.rolbypassrls
      OR relation.relowner = role_row.oid AS can_bypass_table_rls
  FROM pg_catalog.pg_roles AS role_row
  CROSS JOIN exercise_relation AS relation
  WHERE role_row.rolname = current_user
), residue_state AS (
  SELECT
    (to_regnamespace('phase1c_m31_concurrency') IS NOT NULL)::integer::bigint
      AS helper_schema_count,
    (SELECT count(*)::bigint FROM public.exercise_library
      WHERE id::text LIKE 'c1310000-%') AS exercise_fixture_count,
    (SELECT count(*)::bigint FROM auth.users
      WHERE id::text LIKE 'c1310000-%') AS auth_fixture_count,
    (SELECT count(*)::bigint FROM public.trainer_profiles
      WHERE id::text LIKE 'c1310000-%') AS profile_fixture_count,
    (SELECT count(*)::bigint FROM public.user_roles
      WHERE user_id::text LIKE 'c1310000-%') AS role_fixture_count
), similarity_state AS (
  SELECT
    source.id AS source_id,
    source.trainer_id AS source_trainer_id,
    source.is_custom AS source_is_custom,
    source.is_archived AS source_is_archived,
    source.similar_exercise_id,
    target.id AS target_id,
    target.trainer_id AS target_trainer_id,
    target.is_custom AS target_is_custom,
    target.is_archived AS target_is_archived,
    source.similar_exercise_id = source.id AS self_reference,
    CASE
      WHEN source.similar_exercise_id IS NULL THEN 'null'
      WHEN target.id IS NULL THEN 'missing'
      WHEN source.trainer_id IS NULL AND source.is_custom = false
        THEN 'canonical_source_to_target'
      WHEN source.trainer_id IS NOT NULL AND source.is_custom = true
        AND target.trainer_id IS NULL AND target.is_custom = false
        THEN 'custom_to_canonical'
      WHEN source.trainer_id IS NOT NULL AND source.is_custom = true
        AND target.trainer_id = source.trainer_id
        AND target.is_custom = true
        THEN 'custom_to_own_custom'
      WHEN source.trainer_id IS NOT NULL AND source.is_custom = true
        AND target.trainer_id IS NOT NULL
        AND target.trainer_id IS DISTINCT FROM source.trainer_id
        AND target.is_custom = true
        THEN 'custom_to_foreign_custom'
      ELSE 'other_noncanonical_target'
    END AS reference_class,
    (
      source.similar_exercise_id IS NULL
      OR (
        source.trainer_id IS NOT NULL
        AND source.is_custom = true
        AND source.similar_exercise_id IS DISTINCT FROM source.id
        AND target.id IS NOT NULL
        AND target.trainer_id IS NULL
        AND target.is_custom = false
      )
    ) IS TRUE AS intended_valid,
    (
      source.similar_exercise_id IS NOT NULL
      AND target.trainer_id IS NOT NULL
      AND target.trainer_id IS DISTINCT FROM source.trainer_id
    ) IS TRUE AS foreign_tenant_target
  FROM public.exercise_library AS source
  LEFT JOIN public.exercise_library AS target
    ON target.id = source.similar_exercise_id
), similarity_summary AS (
  SELECT
    count(*)::bigint AS total_count,
    count(*) FILTER (WHERE similar_exercise_id IS NULL)::bigint
      AS null_count,
    count(*) FILTER (WHERE similar_exercise_id IS NOT NULL)::bigint
      AS non_null_count,
    count(*) FILTER (WHERE reference_class = 'custom_to_canonical')::bigint
      AS custom_to_canonical_count,
    count(*) FILTER (
      WHERE reference_class = 'canonical_source_to_target'
    )::bigint AS canonical_source_to_any_target_count,
    count(*) FILTER (
      WHERE reference_class = 'custom_to_own_custom'
    )::bigint AS custom_to_own_custom_count,
    count(*) FILTER (
      WHERE reference_class = 'custom_to_foreign_custom'
    )::bigint AS custom_to_foreign_custom_count,
    count(*) FILTER (WHERE target_is_custom AND target_is_archived)::bigint
      AS archived_custom_target_count,
    count(*) FILTER (
      WHERE target_trainer_id IS NULL
        AND target_is_custom = false
        AND target_is_archived
    )::bigint AS archived_canonical_target_count,
    count(*) FILTER (WHERE self_reference)::bigint AS self_reference_count,
    count(*) FILTER (WHERE reference_class = 'missing')::bigint
      AS missing_target_count,
    count(*) FILTER (
      WHERE reference_class = 'other_noncanonical_target'
    )::bigint AS other_noncanonical_target_count,
    count(*) FILTER (WHERE foreign_tenant_target)::bigint
      AS foreign_tenant_target_count,
    count(*) FILTER (WHERE NOT intended_valid)::bigint AS invalid_count,
    pg_catalog.md5(coalesce(string_agg(
      pg_catalog.md5(jsonb_build_array(
        source_id, source_trainer_id, source_is_custom, source_is_archived,
        similar_exercise_id, target_id, target_trainer_id,
        target_is_custom, target_is_archived, reference_class, intended_valid
      )::text), '' ORDER BY source_id
    ), '')) AS fingerprint
  FROM similarity_state
), exercise_count AS (
  SELECT count(*)::integer AS row_count FROM public.exercise_library
), reference_walk(start_id, node_id, next_id, path, cycle_found) AS (
  SELECT
    exercise.id,
    exercise.id,
    exercise.similar_exercise_id,
    ARRAY[exercise.id]::uuid[],
    false
  FROM public.exercise_library AS exercise
  WHERE exercise.similar_exercise_id IS NOT NULL

  UNION ALL

  SELECT
    walk.start_id,
    target.id,
    target.similar_exercise_id,
    walk.path || target.id,
    target.id = ANY(walk.path)
  FROM reference_walk AS walk
  JOIN public.exercise_library AS target
    ON target.id = walk.next_id
  CROSS JOIN exercise_count
  WHERE NOT walk.cycle_found
    AND cardinality(walk.path) <= exercise_count.row_count
), cycle_summary AS (
  SELECT
    count(DISTINCT start_id) FILTER (WHERE cycle_found)::bigint
      AS cycle_reachable_source_count,
    coalesce(max(cardinality(path)), 0)::integer AS maximum_examined_depth
  FROM reference_walk
), referenced_target_summary AS (
  SELECT
    count(*)::bigint AS referencing_row_count,
    count(DISTINCT target_id)::bigint AS referenced_canonical_target_count,
    count(DISTINCT target_id) FILTER (WHERE target_is_archived)::bigint
      AS archived_referenced_canonical_target_count,
    coalesce(max(source_count), 0)::bigint AS maximum_target_fanout,
    pg_catalog.md5(coalesce(string_agg(
      pg_catalog.md5(jsonb_build_array(target_id, source_count)::text),
      '' ORDER BY target_id
    ), '')) AS fingerprint
  FROM (
    SELECT
      target_id,
      target_is_archived,
      count(*)::bigint AS source_count
    FROM similarity_state
    WHERE reference_class = 'custom_to_canonical'
    GROUP BY target_id, target_is_archived
  ) AS target
), gate AS (
  SELECT
    current_database() = 'postgres'
      AND current_user = 'postgres'
      AND coalesce(role_state.can_bypass_table_rls, false)
      AS sql_identity_compatible,
    residue.helper_schema_count = 0
      AND residue.exercise_fixture_count = 0
      AND residue.auth_fixture_count = 0
      AND residue.profile_fixture_count = 0
      AND residue.role_fixture_count = 0
      AS no_disposable_residue,
    ledger.ledger_count = 30
      AND ledger.first_version = '20260526000000'
      AND ledger.last_version = '20260904120000'
      AND ledger.migration_31_count = 0
      AND NOT EXISTS (SELECT 1 FROM ledger_duplicate)
      AND NOT EXISTS (SELECT 1 FROM ledger_difference)
      AS ledger_compatible,
    NOT EXISTS (SELECT 1 FROM schema_issue) AS schema_compatible,
    similarity.invalid_count = 0
      AND cycles.cycle_reachable_source_count = 0
      AS similarity_data_compatible,
    migration_29.policy_count = 12
      AND migration_29.modes_valid
      AND migration_29.exercise_fingerprint =
        'ba1c89f91824395a74e270bc98c324b5'
      AND migration_29.wte_fingerprint =
        '2de29b956c96d994fdd93e8a06806033'
      AND NOT EXISTS (SELECT 1 FROM migration_29_policy_difference)
      AND NOT EXISTS (SELECT 1 FROM migration_29_row_issue)
      AND NOT EXISTS (SELECT 1 FROM wte_reference_state WHERE NOT valid)
      AS migration_29_compatible,
    migration_30.policy_count = 12
      AND migration_30.modes_valid
      AND migration_30.fingerprint =
        'ea0184ded73e8ffc416946ef82e27d28'
      AND NOT EXISTS (SELECT 1 FROM migration_30_policy_difference)
      AND NOT EXISTS (SELECT 1 FROM migration_30_fk_issue)
      AND NOT EXISTS (SELECT 1 FROM migration_30_invalid_reference)
      AS migration_30_compatible
  FROM ledger_state AS ledger
  CROSS JOIN current_role_state AS role_state
  CROSS JOIN residue_state AS residue
  CROSS JOIN similarity_summary AS similarity
  CROSS JOIN cycle_summary AS cycles
  CROSS JOIN migration_29_policy_state AS migration_29
  CROSS JOIN migration_30_policy_state AS migration_30
), checkpoint AS (
  SELECT
    1 AS checkpoint_order,
    '01_production_identity_and_residue_gate'::text AS checkpoint,
    ((NOT gate.sql_identity_compatible)::integer
      + (NOT gate.no_disposable_residue)::integer)::bigint AS invalid_count,
    gate.sql_identity_compatible AND gate.no_disposable_residue AS passed,
    jsonb_build_object(
      'current_database', current_database(),
      'current_user', current_user,
      'backend_pid', pg_backend_pid(),
      'required_dashboard_project', 'coachFlow',
      'required_production_ref', 'hcmkxgdavtxeeekvucis',
      'forbidden_disposable_ref', 'wawvjwniavdmnzyozlbj',
      'sql_can_expose_project_ref', false,
      'operator_dashboard_confirmation_required', true,
      'migration_role_can_bypass_table_rls',
        coalesce(role_state.can_bypass_table_rls, false),
      'disposable_helper_or_fixture_residue', to_jsonb(residue)
    ) AS details
  FROM gate
  CROSS JOIN current_role_state AS role_state
  CROSS JOIN residue_state AS residue

  UNION ALL

  SELECT
    2,
    '02_ledger_exactly_migrations_1_to_30_and_31_absent',
    ((SELECT count(*) FROM ledger_duplicate)
      + (SELECT count(*) FROM ledger_difference)
      + CASE WHEN ledger.ledger_count = 30
          AND ledger.migration_31_count = 0 THEN 0 ELSE 1 END)::bigint,
    gate.ledger_compatible,
    jsonb_build_object(
      'ledger_count', ledger.ledger_count,
      'first_version', ledger.first_version,
      'last_version', ledger.last_version,
      'migration_31_count', ledger.migration_31_count,
      'duplicate_versions', coalesce((SELECT jsonb_agg(
        jsonb_build_object('version', version, 'count', occurrence_count)
        ORDER BY version
      ) FROM ledger_duplicate), '[]'::jsonb),
      'set_differences', coalesce((SELECT jsonb_agg(
        jsonb_build_object('kind', difference, 'version', version)
        ORDER BY difference, version
      ) FROM ledger_difference), '[]'::jsonb),
      'ledger_fingerprint', ledger.fingerprint
    )
  FROM ledger_state AS ledger
  CROSS JOIN gate

  UNION ALL

  SELECT
    3,
    '03_similarity_schema_fk_index_rls_and_candidate_absence',
    (SELECT count(*) FROM schema_issue)::bigint,
    gate.schema_compatible,
    jsonb_build_object(
      'issues', coalesce((SELECT jsonb_agg(item ORDER BY item)
        FROM schema_issue), '[]'::jsonb),
      'column', coalesce((SELECT to_jsonb(column_row)
        FROM similarity_column AS column_row), '{}'::jsonb),
      'foreign_keys', coalesce((SELECT jsonb_agg(to_jsonb(fk)
        ORDER BY fk.conname) FROM similarity_fk AS fk), '[]'::jsonb),
      'indexes', coalesce((SELECT jsonb_agg(to_jsonb(index_row)
        ORDER BY index_row.indexname) FROM similarity_index AS index_row),
        '[]'::jsonb),
      'rls', coalesce((SELECT to_jsonb(relation)
        FROM exercise_relation AS relation), '{}'::jsonb),
      'validator_function_count', (SELECT count(*) FROM validator_function),
      'validator_trigger_count', (SELECT count(*) FROM exercise_trigger
        WHERE tgname = 'validate_exercise_similarity_target'),
      'pre_candidate_triggers', coalesce((SELECT jsonb_agg(
        jsonb_build_object(
          'name', tgname, 'enabled', tgenabled,
          'function', function_signature, 'definition', definition
        ) ORDER BY tgname
      ) FROM exercise_trigger), '[]'::jsonb)
    )
  FROM gate

  UNION ALL

  SELECT
    4,
    '04_current_similarity_reference_classification',
    summary.invalid_count,
    summary.invalid_count = 0,
    jsonb_build_object(
      'total_rows', summary.total_count,
      'null_count', summary.null_count,
      'non_null_count', summary.non_null_count,
      'custom_source_to_canonical_target',
        summary.custom_to_canonical_count,
      'canonical_source_to_any_target',
        summary.canonical_source_to_any_target_count,
      'custom_to_own_custom', summary.custom_to_own_custom_count,
      'custom_to_foreign_custom', summary.custom_to_foreign_custom_count,
      'archived_custom_target', summary.archived_custom_target_count,
      'archived_canonical_target', summary.archived_canonical_target_count,
      'self_reference', summary.self_reference_count,
      'missing_target', summary.missing_target_count,
      'other_noncanonical_target',
        summary.other_noncanonical_target_count,
      'foreign_tenant_target', summary.foreign_tenant_target_count,
      'invalid_total', summary.invalid_count,
      'data_fingerprint', summary.fingerprint
    )
  FROM similarity_summary AS summary

  UNION ALL

  SELECT
    5,
    '05_cycle_and_candidate_data_compatibility',
    (summary.invalid_count + cycles.cycle_reachable_source_count)::bigint,
    gate.similarity_data_compatible,
    jsonb_build_object(
      'invalid_similarity_count', summary.invalid_count,
      'self_reference_count', summary.self_reference_count,
      'cycle_reachable_source_count', cycles.cycle_reachable_source_count,
      'maximum_examined_depth', cycles.maximum_examined_depth,
      'candidate_requires_data_rewrite', false,
      'existing_data_can_accept_candidate_without_rewrite',
        gate.similarity_data_compatible
    )
  FROM similarity_summary AS summary
  CROSS JOIN cycle_summary AS cycles
  CROSS JOIN gate

  UNION ALL

  SELECT
    6,
    '06_target_reclassification_exposure',
    0::bigint,
    summary.invalid_count = 0,
    jsonb_build_object(
      'referencing_rows_that_depend_on_canonical_metadata',
        targets.referencing_row_count,
      'referenced_canonical_targets',
        targets.referenced_canonical_target_count,
      'archived_referenced_canonical_targets',
        targets.archived_referenced_canonical_target_count,
      'maximum_target_fanout', targets.maximum_target_fanout,
      'current_rows_that_could_become_invalid_if_target_is_reclassified',
        targets.referencing_row_count,
      'privileged_reclassification_exposure_before_migration_31',
        targets.referencing_row_count > 0,
      'exposure_is_preexisting_candidate_rationale_not_data_blocker', true,
      'target_reference_fingerprint', targets.fingerprint
    )
  FROM referenced_target_summary AS targets
  CROSS JOIN similarity_summary AS summary

  UNION ALL

  SELECT
    7,
    '07_factual_migration_29_regression',
    ((SELECT count(*) FROM migration_29_policy_difference)
      + (SELECT count(*) FROM migration_29_row_issue)
      + (SELECT count(*) FROM wte_reference_state WHERE NOT valid)
      + CASE WHEN migration_29.policy_count = 12
          AND migration_29.modes_valid
          AND migration_29.exercise_fingerprint =
            'ba1c89f91824395a74e270bc98c324b5'
          AND migration_29.wte_fingerprint =
            '2de29b956c96d994fdd93e8a06806033'
        THEN 0 ELSE 1 END)::bigint,
    gate.migration_29_compatible,
    jsonb_build_object(
      'policy_count', migration_29.policy_count,
      'policy_modes_valid', migration_29.modes_valid,
      'policy_difference_count',
        (SELECT count(*) FROM migration_29_policy_difference),
      'policy_differences', coalesce((SELECT jsonb_agg(
        jsonb_build_object(
          'table', tablename, 'policy', policyname, 'command', cmd
        ) ORDER BY tablename, policyname, cmd
      ) FROM migration_29_policy_difference), '[]'::jsonb),
      'exercise_policy_fingerprint',
        migration_29.exercise_fingerprint,
      'wte_policy_fingerprint', migration_29.wte_fingerprint,
      'canonical_row_issue_count',
        (SELECT count(*) FROM migration_29_row_issue),
      'canonical_row_issue_classes', coalesce((
        SELECT jsonb_object_agg(item, item_count ORDER BY item)
        FROM (
          SELECT item, count(*)::bigint AS item_count
          FROM migration_29_row_issue
          GROUP BY item
        ) AS classes
      ), '{}'::jsonb),
      'wte_reference_count', (SELECT count(*) FROM wte_reference_state),
      'wte_invalid_count',
        (SELECT count(*) FROM wte_reference_state WHERE NOT valid)
    )
  FROM migration_29_policy_state AS migration_29
  CROSS JOIN gate

  UNION ALL

  SELECT
    8,
    '08_factual_migration_30_regression',
    ((SELECT count(*) FROM migration_30_policy_difference)
      + (SELECT count(*) FROM migration_30_fk_issue)
      + (SELECT count(*) FROM migration_30_invalid_reference)
      + CASE WHEN migration_30.policy_count = 12
          AND migration_30.modes_valid
          AND migration_30.fingerprint =
            'ea0184ded73e8ffc416946ef82e27d28'
        THEN 0 ELSE 1 END)::bigint,
    gate.migration_30_compatible,
    jsonb_build_object(
      'policy_count', migration_30.policy_count,
      'policy_modes_valid', migration_30.modes_valid,
      'policy_difference_count',
        (SELECT count(*) FROM migration_30_policy_difference),
      'policy_differences', coalesce((SELECT jsonb_agg(
        jsonb_build_object(
          'table', tablename, 'policy', policyname, 'command', cmd
        ) ORDER BY tablename, policyname, cmd
      ) FROM migration_30_policy_difference), '[]'::jsonb),
      'policy_fingerprint', migration_30.fingerprint,
      'fk_issue_count', (SELECT count(*) FROM migration_30_fk_issue),
      'fk_issues', coalesce((SELECT jsonb_agg(item ORDER BY item)
        FROM migration_30_fk_issue), '[]'::jsonb),
      'reference_invalid_count',
        (SELECT count(*) FROM migration_30_invalid_reference),
      'reference_invalid_classes', coalesce((
        SELECT jsonb_object_agg(path, item_count ORDER BY path)
        FROM (
          SELECT path, count(*)::bigint AS item_count
          FROM migration_30_invalid_reference
          GROUP BY path
        ) AS classes
      ), '{}'::jsonb)
    )
  FROM migration_30_policy_state AS migration_30
  CROSS JOIN gate

  UNION ALL

  SELECT
    9,
    '09_frozen_candidate_compatibility',
    ((NOT gate.sql_identity_compatible)::integer
      + (NOT gate.no_disposable_residue)::integer
      + (NOT gate.ledger_compatible)::integer
      + (NOT gate.schema_compatible)::integer
      + (NOT gate.similarity_data_compatible)::integer
      + (NOT gate.migration_29_compatible)::integer
      + (NOT gate.migration_30_compatible)::integer)::bigint,
    gate.sql_identity_compatible
      AND gate.no_disposable_residue
      AND gate.ledger_compatible
      AND gate.schema_compatible
      AND gate.similarity_data_compatible
      AND gate.migration_29_compatible
      AND gate.migration_30_compatible,
    jsonb_build_object(
      'candidate_file',
        'supabase/migrations/20260904130000_harden_similar_exercise_integrity.sql',
      'approved_candidate_sha256',
        'ae8632460f21ffc510083e4c95ac775c8814214bc311283dc083e49558ca899e',
      'locally_verified_candidate_sha256_at_preflight_generation',
        'ae8632460f21ffc510083e4c95ac775c8814214bc311283dc083e49558ca899e',
      'sql_editor_can_read_repository_file', false,
      'candidate_modification_needed', false,
      'data_rewrite_needed', false,
      'ledger_write_authorized', false,
      'approved_next_action_if_preflight_go_true',
        'STOP and report production preflight result; application is not authorized by this file'
    )
  FROM gate
)
SELECT
  checkpoint,
  invalid_count,
  passed,
  details,
  bool_and(passed) OVER () AS preflight_go
FROM checkpoint
ORDER BY checkpoint_order;
