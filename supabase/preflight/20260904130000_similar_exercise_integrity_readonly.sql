/*
  Phase 1C production read-only audit for
  public.exercise_library.similar_exercise_id.

  This file is one SELECT statement. It does not create temporary objects,
  invoke application functions, mutate the migration ledger, or change data,
  schema, RLS, ACLs, functions, or triggers.
*/

WITH RECURSIVE expected_ledger(version) AS (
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
    count(*)::bigint AS ledger_count,
    min(version) AS first_version,
    max(version) AS last_version,
    count(*) FILTER (WHERE version = '20260904120000')::bigint AS migration_30_count,
    NOT EXISTS (
      (SELECT version FROM remote_ledger EXCEPT SELECT version FROM expected_ledger)
      UNION ALL
      (SELECT version FROM expected_ledger EXCEPT SELECT version FROM remote_ledger)
    ) AS exact
  FROM remote_ledger
), expected_policy(tablename, policyname, cmd) AS (
  VALUES
    ('exercise_library'::text,
     'Authenticated users read own custom and system exercises'::text, 'SELECT'::text),
    ('exercise_library', 'Trainers create own custom exercises', 'INSERT'),
    ('exercise_library', 'Trainers update own custom exercises', 'UPDATE'),
    ('exercise_library', 'Trainers delete own custom exercises', 'DELETE'),
    ('workout_template_exercises',
     'Template exercises follow canonical template visibility', 'SELECT'),
    ('workout_template_exercises',
     'Trainers create exercises in own private templates', 'INSERT'),
    ('workout_template_exercises',
     'Trainers update exercises in own private templates', 'UPDATE'),
    ('workout_template_exercises',
     'Trainers delete exercises from own private templates', 'DELETE'),
    ('workouts', 'Trainers read own workouts', 'SELECT'),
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
    policy.permissive,
    policy.roles,
    policy.cmd::text,
    policy.qual,
    policy.with_check
  FROM pg_catalog.pg_policies AS policy
  WHERE policy.schemaname = 'public'
    AND policy.tablename IN (
      'exercise_library', 'workout_template_exercises',
      'workouts', 'workout_exercises', 'trainer_hidden_exercises'
    )
), policy_difference AS (
  SELECT tablename, policyname, cmd
  FROM (
    SELECT tablename, policyname, cmd FROM actual_policy
    EXCEPT
    SELECT tablename, policyname, cmd FROM expected_policy
  ) AS unexpected

  UNION ALL

  SELECT tablename, policyname, cmd
  FROM (
    SELECT tablename, policyname, cmd FROM expected_policy
    EXCEPT
    SELECT tablename, policyname, cmd FROM actual_policy
  ) AS missing
), exercise_policy_state AS (
  SELECT
    count(*)::bigint AS policy_count,
    pg_catalog.md5(coalesce(string_agg(
      pg_catalog.md5(jsonb_build_array(
        policyname, permissive, to_jsonb(roles), cmd, qual, with_check
      )::text),
      '' ORDER BY policyname, cmd
    ), '')) AS fingerprint,
    coalesce(bool_and(
      permissive = 'PERMISSIVE'
      AND roles = ARRAY['authenticated']::name[]
    ), false) AS modes_valid
  FROM actual_policy
  WHERE tablename = 'exercise_library'
), wte_policy_state AS (
  SELECT
    count(*)::bigint AS policy_count,
    pg_catalog.md5(coalesce(string_agg(
      pg_catalog.md5(jsonb_build_array(
        policyname, permissive, to_jsonb(roles), cmd, qual, with_check
      )::text),
      '' ORDER BY policyname, cmd
    ), '')) AS fingerprint
  FROM actual_policy
  WHERE tablename = 'workout_template_exercises'
), migration_30_policy_state AS (
  SELECT
    count(*)::bigint AS policy_count,
    pg_catalog.md5(coalesce(string_agg(
      pg_catalog.md5(jsonb_build_array(
        tablename, policyname, permissive, to_jsonb(roles), cmd, qual, with_check
      )::text),
      '' ORDER BY tablename, policyname
    ), '')) AS fingerprint
  FROM actual_policy
  WHERE tablename IN ('workouts', 'workout_exercises', 'trainer_hidden_exercises')
), wte_state AS (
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
          (exercise.trainer_id = template.trainer_id AND exercise.is_custom = true)
          OR (exercise.trainer_id IS NULL AND exercise.is_custom = false)
        )
      )
    ) IS TRUE AS valid
  FROM public.workout_template_exercises AS template_exercise
  LEFT JOIN public.workout_templates AS template
    ON template.id = template_exercise.template_id
  LEFT JOIN public.exercise_library AS exercise
    ON exercise.id = template_exercise.exercise_id
), migration_30_fk_issue(issue) AS (
  SELECT format('FK drift %s.%s', expected.source_table, expected.source_column)
  FROM (VALUES
    ('workouts'::text, 'template_id'::text, 'workout_templates'::text, 'n'::"char"),
    ('workout_exercises', 'exercise_id', 'exercise_library', 'r'::"char"),
    ('workout_exercises', 'original_exercise_id', 'exercise_library', 'n'::"char"),
    ('trainer_hidden_exercises', 'exercise_id', 'exercise_library', 'c'::"char")
  ) AS expected(source_table, source_column, target_table, delete_action)
  WHERE (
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
  ) <> 1
), migration_30_reference_issue AS (
  SELECT 'workouts.template_id'::text AS path, workout.id
  FROM public.workouts AS workout
  LEFT JOIN public.workout_templates AS template ON template.id = workout.template_id
  WHERE workout.template_id IS NOT NULL
    AND NOT (
      (template.trainer_id IS NULL AND template.is_global = true)
      OR (
        template.trainer_id = workout.trainer_id
        AND template.is_global = false
        AND lower(btrim(template.category)) <> 'global'
      )
    ) IS TRUE

  UNION ALL

  SELECT 'workout_exercises.exercise_id', workout_exercise.id
  FROM public.workout_exercises AS workout_exercise
  LEFT JOIN public.workouts AS workout ON workout.id = workout_exercise.workout_id
  LEFT JOIN public.exercise_library AS exercise ON exercise.id = workout_exercise.exercise_id
  WHERE NOT (
    (exercise.trainer_id IS NULL AND exercise.is_custom = false)
    OR (exercise.trainer_id = workout.trainer_id AND exercise.is_custom = true)
  ) IS TRUE

  UNION ALL

  SELECT 'workout_exercises.original_exercise_id', workout_exercise.id
  FROM public.workout_exercises AS workout_exercise
  LEFT JOIN public.workouts AS workout ON workout.id = workout_exercise.workout_id
  LEFT JOIN public.exercise_library AS exercise
    ON exercise.id = workout_exercise.original_exercise_id
  WHERE workout_exercise.original_exercise_id IS NOT NULL
    AND NOT (
      (exercise.trainer_id IS NULL AND exercise.is_custom = false)
      OR (exercise.trainer_id = workout.trainer_id AND exercise.is_custom = true)
    ) IS TRUE

  UNION ALL

  SELECT 'trainer_hidden_exercises.exercise_id', hidden.exercise_id
  FROM public.trainer_hidden_exercises AS hidden
  LEFT JOIN public.exercise_library AS exercise ON exercise.id = hidden.exercise_id
  WHERE NOT (
    (exercise.trainer_id IS NULL AND exercise.is_custom = false)
    OR (exercise.trainer_id = hidden.trainer_id AND exercise.is_custom = true)
  ) IS TRUE
), regression_issue(issue) AS (
  SELECT 'ledger is not exact migrations 1-30'
  FROM ledger_state
  WHERE ledger_count <> 30
     OR first_version <> '20260526000000'
     OR last_version <> '20260904120000'
     OR migration_30_count <> 1
     OR NOT exact

  UNION ALL

  SELECT 'migration 29 exercise canonical-row invariant failed'
  WHERE EXISTS (
    SELECT 1 FROM public.exercise_library
    WHERE NOT (
      (trainer_id IS NULL AND is_custom = false)
      OR (trainer_id IS NOT NULL AND is_custom = true)
    )
  )

  UNION ALL

  SELECT 'migration 29 template canonical-row invariant failed'
  WHERE EXISTS (
    SELECT 1 FROM public.workout_templates
    WHERE NOT (
      (trainer_id IS NULL AND is_global = true)
      OR (
        trainer_id IS NOT NULL
        AND is_global = false
        AND lower(btrim(category)) <> 'global'
      )
    )
  )

  UNION ALL

  SELECT 'migration 29 WTE reference invariant failed'
  WHERE EXISTS (SELECT 1 FROM wte_state WHERE NOT valid)

  UNION ALL

  SELECT 'migration 29 exercise policy fingerprint drift'
  FROM exercise_policy_state
  WHERE policy_count <> 4
     OR fingerprint <> 'ba1c89f91824395a74e270bc98c324b5'
     OR NOT modes_valid

  UNION ALL

  SELECT 'migration 29 WTE policy fingerprint drift'
  FROM wte_policy_state
  WHERE policy_count <> 4
     OR fingerprint <> '2de29b956c96d994fdd93e8a06806033'

  UNION ALL

  SELECT 'migration 30 policy fingerprint drift'
  FROM migration_30_policy_state
  WHERE policy_count <> 12
     OR fingerprint <> 'ea0184ded73e8ffc416946ef82e27d28'

  UNION ALL

  SELECT 'migration 29/30 policy matrix difference'
  WHERE EXISTS (SELECT 1 FROM policy_difference)

  UNION ALL

  SELECT issue FROM migration_30_fk_issue

  UNION ALL

  SELECT 'migration 30 reference invariant failed: ' || path
  FROM migration_30_reference_issue
  GROUP BY path
), column_state AS (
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
    constraint_row.oid,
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
  SELECT
    index_row.indexname,
    index_row.indexdef
  FROM pg_catalog.pg_indexes AS index_row
  WHERE index_row.schemaname = 'public'
    AND index_row.tablename = 'exercise_library'
    AND index_row.indexdef ILIKE '%similar_exercise_id%'
), relation_state AS (
  SELECT relation.relrowsecurity, relation.relforcerowsecurity
  FROM pg_catalog.pg_class AS relation
  WHERE relation.oid = 'public.exercise_library'::regclass
), schema_issue(issue) AS (
  SELECT 'similar_exercise_id column shape drift'
  WHERE (SELECT count(*) FROM column_state) <> 1
     OR EXISTS (
       SELECT 1 FROM column_state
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
         AND indexdef ILIKE '%WHERE%is_custom%true%similar_exercise_id IS NOT NULL%'
     )

  UNION ALL

  SELECT 'exercise_library RLS state drift'
  FROM relation_state
  WHERE NOT relrowsecurity OR relforcerowsecurity
), exercise_trigger AS (
  SELECT
    trigger_row.tgname,
    trigger_row.tgenabled,
    procedure_row.oid AS function_oid,
    procedure_row.oid::regprocedure::text AS function_signature,
    procedure_row.prosecdef,
    procedure_row.proconfig,
    procedure_row.proacl::text AS explicit_acl,
    owner_role.rolname AS function_owner,
    pg_catalog.pg_get_triggerdef(trigger_row.oid, true) AS trigger_definition,
    pg_catalog.pg_get_functiondef(procedure_row.oid) AS function_definition
  FROM pg_catalog.pg_trigger AS trigger_row
  JOIN pg_catalog.pg_proc AS procedure_row ON procedure_row.oid = trigger_row.tgfoid
  JOIN pg_catalog.pg_roles AS owner_role ON owner_role.oid = procedure_row.proowner
  WHERE trigger_row.tgrelid = 'public.exercise_library'::regclass
    AND NOT trigger_row.tgisinternal
), validator_collision AS (
  SELECT 'function public.validate_exercise_similarity_target() already exists'::text AS issue
  WHERE to_regprocedure('public.validate_exercise_similarity_target()') IS NOT NULL

  UNION ALL

  SELECT 'trigger validate_exercise_similarity_target already exists'
  WHERE EXISTS (
    SELECT 1 FROM pg_catalog.pg_trigger
    WHERE tgrelid = 'public.exercise_library'::regclass
      AND tgname = 'validate_exercise_similarity_target'
      AND NOT tgisinternal
  )
), policy_trigger_issue(issue) AS (
  SELECT 'exercise policy count/fingerprint/mode drift'
  FROM exercise_policy_state
  WHERE policy_count <> 4
     OR fingerprint <> 'ba1c89f91824395a74e270bc98c324b5'
     OR NOT modes_valid

  UNION ALL

  SELECT 'unexpected exercise_library trigger/function state'
  WHERE (SELECT count(*) FROM exercise_trigger) <> 1
     OR NOT EXISTS (
       SELECT 1 FROM exercise_trigger
       WHERE tgname = 'set_exercise_library_updated_at'
         AND tgenabled IN ('O', 'A')
         AND function_oid = to_regprocedure('public.set_updated_at()')
         AND NOT prosecdef
     )

  UNION ALL

  SELECT issue FROM validator_collision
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
        AND target.trainer_id IS NULL AND target.is_custom = false
        THEN 'canonical_to_canonical'
      WHEN source.trainer_id IS NULL AND source.is_custom = false
        AND target.trainer_id IS NOT NULL AND target.is_custom = true
        THEN 'canonical_to_custom'
      WHEN source.trainer_id IS NOT NULL AND source.is_custom = true
        AND target.trainer_id IS NULL AND target.is_custom = false
        THEN 'custom_to_canonical'
      WHEN source.trainer_id IS NOT NULL AND source.is_custom = true
        AND target.trainer_id = source.trainer_id AND target.is_custom = true
        THEN 'custom_to_own_custom'
      WHEN source.trainer_id IS NOT NULL AND source.is_custom = true
        AND target.trainer_id IS NOT NULL
        AND target.trainer_id IS DISTINCT FROM source.trainer_id
        AND target.is_custom = true
        THEN 'custom_to_foreign_custom'
      ELSE 'noncanonical'
    END AS reference_class,
    (
      source.similar_exercise_id IS NULL
      OR (
        source.trainer_id IS NOT NULL
        AND source.is_custom = true
        AND source.similar_exercise_id IS DISTINCT FROM source.id
        AND target.trainer_id IS NULL
        AND target.is_custom = false
      )
    ) IS TRUE AS intended_valid
  FROM public.exercise_library AS source
  LEFT JOIN public.exercise_library AS target
    ON target.id = source.similar_exercise_id
), similarity_summary AS (
  SELECT
    count(*)::bigint AS total_count,
    count(*) FILTER (WHERE similar_exercise_id IS NULL)::bigint AS null_count,
    count(*) FILTER (WHERE similar_exercise_id IS NOT NULL)::bigint AS non_null_count,
    count(*) FILTER (
      WHERE source_trainer_id IS NULL
        AND source_is_custom = false
        AND similar_exercise_id IS NOT NULL
    )::bigint AS canonical_source_non_null_count,
    count(*) FILTER (WHERE reference_class = 'canonical_to_canonical')::bigint
      AS canonical_to_canonical_count,
    count(*) FILTER (WHERE reference_class = 'canonical_to_custom')::bigint
      AS canonical_to_custom_count,
    count(*) FILTER (WHERE reference_class = 'custom_to_canonical')::bigint
      AS custom_to_canonical_count,
    count(*) FILTER (WHERE reference_class = 'custom_to_own_custom')::bigint
      AS custom_to_own_custom_count,
    count(*) FILTER (WHERE reference_class = 'custom_to_foreign_custom')::bigint
      AS custom_to_foreign_custom_count,
    count(*) FILTER (WHERE reference_class = 'missing')::bigint AS missing_count,
    count(*) FILTER (WHERE reference_class = 'noncanonical')::bigint AS noncanonical_count,
    count(*) FILTER (WHERE self_reference)::bigint AS self_reference_count,
    count(*) FILTER (
      WHERE target_is_custom = true AND target_is_archived = true
    )::bigint AS archived_custom_target_count,
    count(*) FILTER (
      WHERE target_trainer_id IS NULL
        AND target_is_custom = false
        AND target_is_archived = true
    )::bigint AS archived_canonical_target_count,
    count(*) FILTER (
      WHERE source_is_custom = true AND source_is_archived = true
        AND similar_exercise_id IS NOT NULL
    )::bigint AS archived_custom_source_non_null_count,
    count(*) FILTER (WHERE NOT intended_valid)::bigint AS invalid_count,
    pg_catalog.md5(coalesce(string_agg(
      pg_catalog.md5(jsonb_build_array(
        source_id, source_is_custom, source_is_archived, similar_exercise_id,
        target_is_custom, target_is_archived, reference_class, intended_valid
      )::text),
      '' ORDER BY source_id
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
  JOIN public.exercise_library AS target ON target.id = walk.next_id
  CROSS JOIN exercise_count
  WHERE NOT walk.cycle_found
    AND cardinality(walk.path) <= exercise_count.row_count
), cycle_summary AS (
  SELECT
    count(DISTINCT start_id) FILTER (WHERE cycle_found)::bigint
      AS cycle_reachable_source_count,
    coalesce(max(cardinality(path)), 0)::integer AS maximum_examined_depth
  FROM reference_walk
), fanout_summary AS (
  SELECT
    count(*) FILTER (WHERE source_count > 1)::bigint AS shared_target_count,
    coalesce(max(source_count), 0)::bigint AS maximum_target_fanout
  FROM (
    SELECT similar_exercise_id, count(*)::bigint AS source_count
    FROM public.exercise_library
    WHERE similar_exercise_id IS NOT NULL
    GROUP BY similar_exercise_id
  ) AS fanout
), referenced_target_summary AS (
  SELECT
    count(DISTINCT target_id)::bigint AS referenced_canonical_target_count,
    count(DISTINCT target_id) FILTER (WHERE target_is_archived)::bigint
      AS archived_referenced_canonical_target_count,
    pg_catalog.md5(coalesce(string_agg(DISTINCT target_id::text, '' ORDER BY target_id::text), ''))
      AS target_fingerprint
  FROM similarity_state
  WHERE reference_class = 'custom_to_canonical'
), checkpoint AS (
  SELECT
    1 AS checkpoint_order,
    '01_ledger_and_regression'::text AS checkpoint,
    ledger.ledger_count AS object_count,
    (SELECT count(*) FROM regression_issue)::bigint AS invalid_count,
    pg_catalog.md5(coalesce((
      SELECT string_agg(version, '' ORDER BY version) FROM remote_ledger
    ), '')) AS fingerprint,
    NOT EXISTS (SELECT 1 FROM regression_issue) AS passed,
    jsonb_build_object(
      'ledger_count', ledger.ledger_count,
      'first_version', ledger.first_version,
      'last_version', ledger.last_version,
      'migration_30_count', ledger.migration_30_count,
      'exactly_migrations_1_to_30', ledger.exact,
      'migration_29_exercise_policy_fingerprint', exercise_policy.fingerprint,
      'migration_29_wte_policy_fingerprint', wte_policy.fingerprint,
      'migration_29_wte_count', (SELECT count(*) FROM wte_state),
      'migration_29_wte_invalid_count', (SELECT count(*) FROM wte_state WHERE NOT valid),
      'migration_30_policy_fingerprint', migration_30_policy.fingerprint,
      'migration_30_fk_issue_count', (SELECT count(*) FROM migration_30_fk_issue),
      'migration_30_reference_issue_count', (SELECT count(*) FROM migration_30_reference_issue),
      'issues', coalesce((SELECT jsonb_agg(issue ORDER BY issue) FROM regression_issue), '[]'::jsonb)
    ) AS details
  FROM ledger_state AS ledger
  CROSS JOIN exercise_policy_state AS exercise_policy
  CROSS JOIN wte_policy_state AS wte_policy
  CROSS JOIN migration_30_policy_state AS migration_30_policy

  UNION ALL

  SELECT
    2,
    '02_similar_exercise_schema_fk',
    ((SELECT count(*) FROM column_state)
      + (SELECT count(*) FROM similarity_fk)
      + (SELECT count(*) FROM similarity_index))::bigint,
    (SELECT count(*) FROM schema_issue)::bigint,
    pg_catalog.md5(jsonb_build_array(
      coalesce((SELECT jsonb_agg(to_jsonb(fk) ORDER BY fk.conname) FROM similarity_fk AS fk), '[]'::jsonb),
      coalesce((SELECT jsonb_agg(to_jsonb(idx) ORDER BY idx.indexname) FROM similarity_index AS idx), '[]'::jsonb)
    )::text),
    NOT EXISTS (SELECT 1 FROM schema_issue),
    jsonb_build_object(
      'column', coalesce((SELECT to_jsonb(column_row) FROM column_state AS column_row), '{}'::jsonb),
      'foreign_keys', coalesce((SELECT jsonb_agg(to_jsonb(fk) ORDER BY fk.conname) FROM similarity_fk AS fk), '[]'::jsonb),
      'indexes', coalesce((SELECT jsonb_agg(to_jsonb(idx) ORDER BY idx.indexname) FROM similarity_index AS idx), '[]'::jsonb),
      'issues', coalesce((SELECT jsonb_agg(issue ORDER BY issue) FROM schema_issue), '[]'::jsonb)
    )

  UNION ALL

  SELECT
    3,
    '03_similar_exercise_policy_trigger_function_state',
    (exercise_policy.policy_count + (SELECT count(*) FROM exercise_trigger))::bigint,
    (SELECT count(*) FROM policy_trigger_issue)::bigint,
    pg_catalog.md5(jsonb_build_array(
      exercise_policy.fingerprint,
      coalesce((SELECT jsonb_agg(to_jsonb(trigger_row) ORDER BY trigger_row.tgname) FROM exercise_trigger AS trigger_row), '[]'::jsonb)
    )::text),
    NOT EXISTS (SELECT 1 FROM policy_trigger_issue),
    jsonb_build_object(
      'rls', (SELECT to_jsonb(relation_row) FROM relation_state AS relation_row),
      'policy_count', exercise_policy.policy_count,
      'policy_fingerprint', exercise_policy.fingerprint,
      'policies', coalesce((
        SELECT jsonb_agg(jsonb_build_object(
          'name', policyname, 'command', cmd, 'permissive', permissive,
          'roles', roles, 'using', qual, 'with_check', with_check
        ) ORDER BY policyname)
        FROM actual_policy WHERE tablename = 'exercise_library'
      ), '[]'::jsonb),
      'triggers_and_functions', coalesce((
        SELECT jsonb_agg(to_jsonb(trigger_row) ORDER BY trigger_row.tgname)
        FROM exercise_trigger AS trigger_row
      ), '[]'::jsonb),
      'validator_name_collisions', coalesce((
        SELECT jsonb_agg(issue ORDER BY issue) FROM validator_collision
      ), '[]'::jsonb),
      'issues', coalesce((SELECT jsonb_agg(issue ORDER BY issue) FROM policy_trigger_issue), '[]'::jsonb)
    )
  FROM exercise_policy_state AS exercise_policy

  UNION ALL

  SELECT
    4,
    '04_source_target_classification',
    summary.total_count,
    summary.invalid_count,
    summary.fingerprint,
    summary.total_count = summary.null_count + summary.non_null_count
      AND summary.invalid_count = 0,
    jsonb_build_object(
      'total_rows', summary.total_count,
      'null_similar_exercise_id', summary.null_count,
      'non_null_similar_exercise_id', summary.non_null_count,
      'canonical_to_canonical', summary.canonical_to_canonical_count,
      'canonical_to_custom', summary.canonical_to_custom_count,
      'custom_to_canonical', summary.custom_to_canonical_count,
      'custom_to_own_custom', summary.custom_to_own_custom_count,
      'custom_to_foreign_custom', summary.custom_to_foreign_custom_count,
      'missing', summary.missing_count,
      'noncanonical', summary.noncanonical_count,
      'archived_custom_source_non_null', summary.archived_custom_source_non_null_count,
      'shared_target_count_informational', fanout.shared_target_count,
      'maximum_target_fanout_informational', fanout.maximum_target_fanout
    )
  FROM similarity_summary AS summary
  CROSS JOIN fanout_summary AS fanout

  UNION ALL

  SELECT
    5,
    '05_invalid_or_cross_tenant_references',
    summary.non_null_count,
    summary.invalid_count,
    summary.fingerprint,
    summary.missing_count = 0
      AND summary.canonical_to_canonical_count = 0
      AND summary.canonical_to_custom_count = 0
      AND summary.custom_to_own_custom_count = 0
      AND summary.custom_to_foreign_custom_count = 0
      AND summary.noncanonical_count = 0,
    jsonb_build_object(
      'missing_target_count', summary.missing_count,
      'canonical_source_non_null_count', summary.canonical_source_non_null_count,
      'custom_to_own_custom_count', summary.custom_to_own_custom_count,
      'custom_to_foreign_custom_count', summary.custom_to_foreign_custom_count,
      'foreign_target_uuid_count', summary.custom_to_foreign_custom_count,
      'cross_tenant_fk_side_effect_candidate_count', summary.custom_to_foreign_custom_count,
      'noncanonical_count', summary.noncanonical_count,
      'decision_1_canonical_only_consistent',
        summary.custom_to_own_custom_count = 0
        AND summary.custom_to_foreign_custom_count = 0
        AND summary.canonical_source_non_null_count = 0
        AND summary.missing_count = 0
        AND summary.noncanonical_count = 0
    )
  FROM similarity_summary AS summary

  UNION ALL

  SELECT
    6,
    '06_archived_target_semantics',
    summary.non_null_count,
    summary.archived_custom_target_count,
    summary.fingerprint,
    summary.archived_custom_target_count = 0,
    jsonb_build_object(
      'archived_custom_target_count', summary.archived_custom_target_count,
      'archived_canonical_target_count', summary.archived_canonical_target_count,
      'archived_canonical_is_blocker', false,
      'decision_2_archived_canonical_allow_consistent', true,
      'note', CASE
        WHEN summary.archived_canonical_target_count > 0
          THEN 'Production contains historical archived canonical targets; ALLOW preserves them.'
        ELSE 'No archived canonical reference currently exercises the ALLOW rule; production does not conflict with it.'
      END
    )
  FROM similarity_summary AS summary

  UNION ALL

  SELECT
    7,
    '07_self_and_cycle_checks',
    summary.non_null_count,
    greatest(summary.self_reference_count, cycles.cycle_reachable_source_count)::bigint,
    pg_catalog.md5(jsonb_build_array(
      summary.self_reference_count,
      cycles.cycle_reachable_source_count,
      cycles.maximum_examined_depth
    )::text),
    summary.self_reference_count = 0
      AND cycles.cycle_reachable_source_count = 0,
    jsonb_build_object(
      'self_reference_count', summary.self_reference_count,
      'cycle_reachable_source_count', cycles.cycle_reachable_source_count,
      'maximum_examined_depth', cycles.maximum_examined_depth
    )
  FROM similarity_summary AS summary
  CROSS JOIN cycle_summary AS cycles

  UNION ALL

  SELECT
    8,
    '08_target_reclassification_risk',
    targets.referenced_canonical_target_count,
    summary.invalid_count,
    targets.target_fingerprint,
    summary.invalid_count = 0
      AND exercise_policy.fingerprint = 'ba1c89f91824395a74e270bc98c324b5',
    jsonb_build_object(
      'referenced_canonical_target_count', targets.referenced_canonical_target_count,
      'archived_referenced_canonical_target_count', targets.archived_referenced_canonical_target_count,
      'authenticated_reclassification_blocked_by_migration_29_rls',
        exercise_policy.fingerprint = 'ba1c89f91824395a74e270bc98c324b5',
      'privileged_reclassification_currently_blocked_by_validator', false,
      'future_validator_required', true,
      'note', 'Current RLS blocks trainer reclassification; a privileged writer can still invalidate referenced target classification until the proposed validator exists.'
    )
  FROM referenced_target_summary AS targets
  CROSS JOIN similarity_summary AS summary
  CROSS JOIN exercise_policy_state AS exercise_policy
), final_result AS (
  SELECT
    checkpoint_order,
    checkpoint,
    object_count,
    invalid_count,
    fingerprint,
    passed,
    details,
    bool_and(passed) OVER () AS final_go
  FROM checkpoint
)
SELECT
  checkpoint,
  object_count,
  invalid_count,
  fingerprint,
  passed,
  details,
  final_go
FROM final_result
ORDER BY checkpoint_order;
