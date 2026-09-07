-- AUTO-GENERATED FILE. DO NOT EDIT.
-- Source: supabase/migrations/20260904120000_harden_workout_cross_reference_integrity.sql
-- Generator: scripts/generate-phase1c-rehearsal-bundle.mjs
-- Candidate SHA-256: 5b498dd3171b35cfa669c598b1e83a076045dbc979df80135204c635b8792f91
-- Disposable ledger-1-28/manual-29 qualification only. Never run against production.

BEGIN;

DO $phase1c_disposable_ledger_guard$
DECLARE
  ledger_versions text[];
  migration_29_policy_count bigint;
  source_policy_count bigint;
BEGIN
  IF to_regclass('supabase_migrations.schema_migrations') IS NULL THEN
    RAISE EXCEPTION
      'Phase 1C disposable guard failed: migration ledger must exist';
  END IF;

  SELECT coalesce(
    array_agg(migration.version::text ORDER BY migration.version::text),
    ARRAY[]::text[]
  )
  INTO ledger_versions
  FROM supabase_migrations.schema_migrations AS migration;

  IF ledger_versions IS DISTINCT FROM ARRAY[
    '20260526000000',
    '20260526143855',
    '20260526145349',
    '20260526200005',
    '20260527214335',
    '20260606124401',
    '20260630120000',
    '20260630123000',
    '20260701090000',
    '20260704120000',
    '20260705130000',
    '20260705143000',
    '20260705160000',
    '20260706120000',
    '20260706121000',
    '20260707190000',
    '20260710160000',
    '20260713120000',
    '20260716120000',
    '20260716130000',
    '20260716131000',
    '20260718120000',
    '20260723120000',
    '20260729120000',
    '20260809120000',
    '20260809150000',
    '20260809170000',
    '20260812120000'
  ]::text[] THEN
    RAISE EXCEPTION USING
      MESSAGE = 'Phase 1C disposable guard failed: ledger is not exactly migrations 1-28',
      DETAIL = format('actual_versions=%s', ledger_versions);
  END IF;

  IF (SELECT count(*) FROM auth.users) <> 1 THEN
    RAISE EXCEPTION
      'Phase 1C disposable guard failed: expected exactly one synthetic auth user';
  END IF;

  WITH expected(tablename, policyname, cmd) AS (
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
  ), actual AS (
    SELECT
      policy.tablename::text,
      policy.policyname::text,
      policy.cmd::text,
      policy.permissive,
      policy.roles
    FROM pg_catalog.pg_policies AS policy
    WHERE policy.schemaname = 'public'
      AND policy.tablename IN (
        'exercise_library', 'workout_templates', 'workout_template_exercises'
      )
  )
  SELECT count(*)
  INTO migration_29_policy_count
  FROM actual
  JOIN expected USING (tablename, policyname, cmd)
  WHERE actual.permissive = 'PERMISSIVE'
    AND actual.roles = ARRAY['authenticated']::name[];

  IF migration_29_policy_count <> 12 OR (
    SELECT count(*)
    FROM pg_catalog.pg_policies
    WHERE schemaname = 'public'
      AND tablename IN (
        'exercise_library', 'workout_templates', 'workout_template_exercises'
      )
  ) <> 12 THEN
    RAISE EXCEPTION
      'Phase 1C disposable guard failed: exact migration 29 policy matrix is absent';
  END IF;

  SELECT count(*)
  INTO source_policy_count
  FROM pg_catalog.pg_policies AS policy
  WHERE policy.schemaname = 'public'
    AND (policy.tablename, policy.policyname, policy.cmd::text) IN (
      ('workouts', 'Workouts are owned by trainer', 'ALL'),
      ('workout_exercises', 'Workout exercises follow workout ownership', 'ALL'),
      ('trainer_hidden_exercises', 'Trainers manage own hidden exercises', 'ALL')
    )
    AND policy.permissive = 'PERMISSIVE'
    AND policy.roles = ARRAY['authenticated']::name[];

  IF source_policy_count <> 3 OR (
    SELECT count(*)
    FROM pg_catalog.pg_policies
    WHERE schemaname = 'public'
      AND tablename IN ('workouts', 'workout_exercises', 'trainer_hidden_exercises')
  ) <> 3 THEN
    RAISE EXCEPTION
      'Phase 1C disposable guard failed: exact pre-migration-30 policy matrix is absent';
  END IF;
END
$phase1c_disposable_ledger_guard$;

/*
  # Harden workout cross-reference integrity

  Restricts workout/template and workout/exercise references to canonical
  system rows or rows owned by the same authenticated trainer. Existing FK
  actions, nullability and historical workout rows are intentionally unchanged.

  Client-scoped templates are not required to match workouts.client_id in this
  candidate. That stronger product rule remains a separately documented gate.
  Archived own custom exercises remain valid reference targets so historical
  workouts and substitutions continue to work.
*/

LOCK TABLE
  public.exercise_library,
  public.workout_templates,
  public.workouts,
  public.workout_exercises,
  public.trainer_hidden_exercises
IN SHARE ROW EXCLUSIVE MODE;

DO $cross_reference_preflight$
DECLARE
  invalid_workout_template_count bigint;
  invalid_current_exercise_count bigint;
  invalid_original_exercise_count bigint;
  invalid_hidden_exercise_count bigint;
  invalid_workout_template_sample text;
  invalid_current_exercise_sample text;
  invalid_original_exercise_sample text;
  invalid_hidden_exercise_sample text;
  expected_column_count bigint;
  expected_fk_count bigint;
  expected_policy_count bigint;
BEGIN
  /* Exact column types and nullability required by this policy package. */
  WITH expected(table_name, column_name, type_oid, not_null) AS (
    VALUES
      ('clients'::text, 'id'::text, 'uuid'::regtype::oid, true),
      ('clients', 'trainer_id', 'uuid'::regtype::oid, true),
      ('exercise_library', 'id', 'uuid'::regtype::oid, true),
      ('exercise_library', 'trainer_id', 'uuid'::regtype::oid, false),
      ('exercise_library', 'is_custom', 'boolean'::regtype::oid, true),
      ('exercise_library', 'is_archived', 'boolean'::regtype::oid, true),
      ('workout_templates', 'id', 'uuid'::regtype::oid, true),
      ('workout_templates', 'trainer_id', 'uuid'::regtype::oid, false),
      ('workout_templates', 'client_id', 'uuid'::regtype::oid, false),
      ('workout_templates', 'is_global', 'boolean'::regtype::oid, true),
      ('workout_templates', 'category', 'text'::regtype::oid, true),
      ('workouts', 'id', 'uuid'::regtype::oid, true),
      ('workouts'::text, 'trainer_id'::text, 'uuid'::regtype::oid, true),
      ('workouts', 'client_id', 'uuid'::regtype::oid, true),
      ('workouts', 'template_id', 'uuid'::regtype::oid, false),
      ('workouts', 'status', 'text'::regtype::oid, true),
      ('workout_exercises', 'id', 'uuid'::regtype::oid, true),
      ('workout_exercises', 'workout_id', 'uuid'::regtype::oid, true),
      ('workout_exercises', 'exercise_id', 'uuid'::regtype::oid, true),
      ('workout_exercises', 'original_exercise_id', 'uuid'::regtype::oid, false),
      ('trainer_hidden_exercises', 'trainer_id', 'uuid'::regtype::oid, true),
      ('trainer_hidden_exercises', 'exercise_id', 'uuid'::regtype::oid, true)
  )
  SELECT count(*)
  INTO expected_column_count
  FROM expected
  JOIN pg_catalog.pg_class AS relation
    ON relation.oid = to_regclass('public.' || expected.table_name)
  JOIN pg_catalog.pg_attribute AS attribute
    ON attribute.attrelid = relation.oid
   AND attribute.attname = expected.column_name
   AND attribute.attnum > 0
   AND NOT attribute.attisdropped
   AND attribute.atttypid = expected.type_oid
   AND attribute.attnotnull = expected.not_null;

  IF expected_column_count <> 22 THEN
    RAISE EXCEPTION
      'Cross-reference hardening aborted: column type/nullability drift detected';
  END IF;

  /* Exact validated single-column FKs and existing delete actions. */
  WITH expected(source_table, source_column, target_table, delete_action) AS (
    VALUES
      ('workouts'::text, 'template_id'::text, 'workout_templates'::text, 'n'::"char"),
      ('workout_exercises', 'exercise_id', 'exercise_library', 'r'::"char"),
      ('workout_exercises', 'original_exercise_id', 'exercise_library', 'n'::"char"),
      ('trainer_hidden_exercises', 'exercise_id', 'exercise_library', 'c'::"char")
  )
  SELECT count(*)
  INTO expected_fk_count
  FROM expected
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
    ) = 1;

  IF expected_fk_count <> 4 THEN
    RAISE EXCEPTION
      'Cross-reference hardening aborted: FK validation/delete-action drift detected';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM pg_catalog.pg_class AS relation
    WHERE relation.oid IN (
      'public.workouts'::regclass,
      'public.workout_exercises'::regclass,
      'public.trainer_hidden_exercises'::regclass
    )
      AND NOT relation.relrowsecurity
  ) THEN
    RAISE EXCEPTION
      'Cross-reference hardening aborted: RLS is disabled on a target table';
  END IF;

  /* Refuse to run without the exact source and dependency policy baseline. */
  WITH expected(tablename, policyname, cmd) AS (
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
      ('workouts', 'Workouts are owned by trainer', 'ALL'),
      ('workout_exercises', 'Workout exercises follow workout ownership', 'ALL'),
      ('trainer_hidden_exercises', 'Trainers manage own hidden exercises', 'ALL')
  ), actual AS (
    SELECT
      policy.tablename::text,
      policy.policyname::text,
      policy.cmd::text,
      policy.permissive,
      policy.roles
    FROM pg_catalog.pg_policies AS policy
    WHERE policy.schemaname = 'public'
      AND policy.tablename IN (
        'clients', 'exercise_library', 'workout_templates', 'workouts',
        'workout_exercises', 'trainer_hidden_exercises'
      )
  )
  SELECT count(*)
  INTO expected_policy_count
  FROM actual
  JOIN expected USING (tablename, policyname, cmd)
  WHERE actual.permissive = 'PERMISSIVE'
    AND actual.roles = ARRAY['authenticated']::name[];

  IF expected_policy_count <> 12 OR (
    SELECT count(*)
    FROM pg_catalog.pg_policies AS policy
    WHERE policy.schemaname = 'public'
      AND policy.tablename IN (
        'clients', 'exercise_library', 'workout_templates', 'workouts',
        'workout_exercises', 'trainer_hidden_exercises'
      )
  ) <> 12 THEN
    RAISE EXCEPTION
      'Cross-reference hardening aborted: unexpected pre-migration policy catalog';
  END IF;

  SELECT count(*)
  INTO invalid_workout_template_count
  FROM public.workouts AS workout
  WHERE workout.template_id IS NOT NULL
    AND NOT EXISTS (
      SELECT 1
      FROM public.workout_templates AS template
      WHERE template.id = workout.template_id
        AND (
          (
            template.trainer_id = workout.trainer_id
            AND template.is_global = false
            AND lower(btrim(template.category)) <> 'global'
          )
          OR (
            template.trainer_id IS NULL
            AND template.is_global = true
          )
        )
    );

  SELECT string_agg(invalid.id::text, ', ' ORDER BY invalid.id)
  INTO invalid_workout_template_sample
  FROM (
    SELECT workout.id
    FROM public.workouts AS workout
    WHERE workout.template_id IS NOT NULL
      AND NOT EXISTS (
        SELECT 1
        FROM public.workout_templates AS template
        WHERE template.id = workout.template_id
          AND (
            (
              template.trainer_id = workout.trainer_id
              AND template.is_global = false
              AND lower(btrim(template.category)) <> 'global'
            )
            OR (template.trainer_id IS NULL AND template.is_global = true)
          )
      )
    ORDER BY workout.id
    LIMIT 10
  ) AS invalid;

  SELECT count(*)
  INTO invalid_current_exercise_count
  FROM public.workout_exercises AS workout_exercise
  WHERE NOT EXISTS (
    SELECT 1
    FROM public.workouts AS workout
    JOIN public.exercise_library AS exercise
      ON exercise.id = workout_exercise.exercise_id
    WHERE workout.id = workout_exercise.workout_id
      AND (
        (exercise.trainer_id = workout.trainer_id AND exercise.is_custom = true)
        OR (exercise.trainer_id IS NULL AND exercise.is_custom = false)
      )
  );

  SELECT string_agg(invalid.id::text, ', ' ORDER BY invalid.id)
  INTO invalid_current_exercise_sample
  FROM (
    SELECT workout_exercise.id
    FROM public.workout_exercises AS workout_exercise
    WHERE NOT EXISTS (
      SELECT 1
      FROM public.workouts AS workout
      JOIN public.exercise_library AS exercise
        ON exercise.id = workout_exercise.exercise_id
      WHERE workout.id = workout_exercise.workout_id
        AND (
          (exercise.trainer_id = workout.trainer_id AND exercise.is_custom = true)
          OR (exercise.trainer_id IS NULL AND exercise.is_custom = false)
        )
    )
    ORDER BY workout_exercise.id
    LIMIT 10
  ) AS invalid;

  SELECT count(*)
  INTO invalid_original_exercise_count
  FROM public.workout_exercises AS workout_exercise
  WHERE workout_exercise.original_exercise_id IS NOT NULL
    AND NOT EXISTS (
      SELECT 1
      FROM public.workouts AS workout
      JOIN public.exercise_library AS exercise
        ON exercise.id = workout_exercise.original_exercise_id
      WHERE workout.id = workout_exercise.workout_id
        AND (
          (exercise.trainer_id = workout.trainer_id AND exercise.is_custom = true)
          OR (exercise.trainer_id IS NULL AND exercise.is_custom = false)
        )
    );

  SELECT string_agg(invalid.id::text, ', ' ORDER BY invalid.id)
  INTO invalid_original_exercise_sample
  FROM (
    SELECT workout_exercise.id
    FROM public.workout_exercises AS workout_exercise
    WHERE workout_exercise.original_exercise_id IS NOT NULL
      AND NOT EXISTS (
        SELECT 1
        FROM public.workouts AS workout
        JOIN public.exercise_library AS exercise
          ON exercise.id = workout_exercise.original_exercise_id
        WHERE workout.id = workout_exercise.workout_id
          AND (
            (exercise.trainer_id = workout.trainer_id AND exercise.is_custom = true)
            OR (exercise.trainer_id IS NULL AND exercise.is_custom = false)
          )
      )
    ORDER BY workout_exercise.id
    LIMIT 10
  ) AS invalid;

  SELECT count(*)
  INTO invalid_hidden_exercise_count
  FROM public.trainer_hidden_exercises AS hidden
  WHERE NOT EXISTS (
    SELECT 1
    FROM public.exercise_library AS exercise
    WHERE exercise.id = hidden.exercise_id
      AND (
        (exercise.trainer_id = hidden.trainer_id AND exercise.is_custom = true)
        OR (exercise.trainer_id IS NULL AND exercise.is_custom = false)
      )
  );

  SELECT string_agg(
    format('%s/%s', invalid.trainer_id, invalid.exercise_id),
    ', ' ORDER BY invalid.trainer_id, invalid.exercise_id
  )
  INTO invalid_hidden_exercise_sample
  FROM (
    SELECT hidden.trainer_id, hidden.exercise_id
    FROM public.trainer_hidden_exercises AS hidden
    WHERE NOT EXISTS (
      SELECT 1
      FROM public.exercise_library AS exercise
      WHERE exercise.id = hidden.exercise_id
        AND (
          (exercise.trainer_id = hidden.trainer_id AND exercise.is_custom = true)
          OR (exercise.trainer_id IS NULL AND exercise.is_custom = false)
        )
    )
    ORDER BY hidden.trainer_id, hidden.exercise_id
    LIMIT 10
  ) AS invalid;

  IF invalid_workout_template_count > 0
     OR invalid_current_exercise_count > 0
     OR invalid_original_exercise_count > 0
     OR invalid_hidden_exercise_count > 0 THEN
    RAISE EXCEPTION USING
      MESSAGE = 'Cross-reference hardening preflight failed: invalid existing references',
      DETAIL = format(
        'workout templates=%s [%s]; current exercises=%s [%s]; original exercises=%s [%s]; hidden exercises=%s [%s]',
        invalid_workout_template_count,
        coalesce(invalid_workout_template_sample, 'none'),
        invalid_current_exercise_count,
        coalesce(invalid_current_exercise_sample, 'none'),
        invalid_original_exercise_count,
        coalesce(invalid_original_exercise_sample, 'none'),
        invalid_hidden_exercise_count,
        coalesce(invalid_hidden_exercise_sample, 'none')
      ),
      HINT = 'Stop. Review rows privately; do not rewrite or delete data automatically.';
  END IF;
END
$cross_reference_preflight$;

ALTER TABLE public.workouts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.workout_exercises ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.trainer_hidden_exercises ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Workouts are owned by trainer" ON public.workouts;

CREATE POLICY "Trainers read own workouts"
  ON public.workouts
  FOR SELECT
  TO authenticated
  USING (trainer_id = (SELECT auth.uid()));

CREATE POLICY "Trainers create own workouts"
  ON public.workouts
  FOR INSERT
  TO authenticated
  WITH CHECK (
    trainer_id = (SELECT auth.uid())
    AND EXISTS (
      SELECT 1
      FROM public.clients
      WHERE clients.id = workouts.client_id
        AND clients.trainer_id = (SELECT auth.uid())
    )
    AND (
      template_id IS NULL
      OR EXISTS (
        SELECT 1
        FROM public.workout_templates AS referenced_template
        WHERE referenced_template.id = workouts.template_id
          AND (
            (
              referenced_template.trainer_id = (SELECT auth.uid())
              AND referenced_template.is_global = false
              AND lower(btrim(referenced_template.category)) <> 'global'
            )
            OR (
              referenced_template.trainer_id IS NULL
              AND referenced_template.is_global = true
            )
          )
      )
    )
  );

CREATE POLICY "Trainers update own workouts"
  ON public.workouts
  FOR UPDATE
  TO authenticated
  USING (trainer_id = (SELECT auth.uid()))
  WITH CHECK (
    trainer_id = (SELECT auth.uid())
    AND EXISTS (
      SELECT 1
      FROM public.clients
      WHERE clients.id = workouts.client_id
        AND clients.trainer_id = (SELECT auth.uid())
    )
    AND (
      template_id IS NULL
      OR EXISTS (
        SELECT 1
        FROM public.workout_templates AS referenced_template
        WHERE referenced_template.id = workouts.template_id
          AND (
            (
              referenced_template.trainer_id = (SELECT auth.uid())
              AND referenced_template.is_global = false
              AND lower(btrim(referenced_template.category)) <> 'global'
            )
            OR (
              referenced_template.trainer_id IS NULL
              AND referenced_template.is_global = true
            )
          )
      )
    )
  );

CREATE POLICY "Trainers delete own workouts"
  ON public.workouts
  FOR DELETE
  TO authenticated
  USING (trainer_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS "Workout exercises follow workout ownership" ON public.workout_exercises;

CREATE POLICY "Trainers read exercises in own workouts"
  ON public.workout_exercises
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.workouts
      WHERE workouts.id = workout_exercises.workout_id
        AND workouts.trainer_id = (SELECT auth.uid())
    )
  );

CREATE POLICY "Trainers create exercises in own workouts"
  ON public.workout_exercises
  FOR INSERT
  TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.workouts
      WHERE workouts.id = workout_exercises.workout_id
        AND workouts.trainer_id = (SELECT auth.uid())
    )
    AND EXISTS (
      SELECT 1
      FROM public.exercise_library AS referenced_exercise
      WHERE referenced_exercise.id = workout_exercises.exercise_id
        AND (
          (
            referenced_exercise.trainer_id = (SELECT auth.uid())
            AND referenced_exercise.is_custom = true
          )
          OR (
            referenced_exercise.trainer_id IS NULL
            AND referenced_exercise.is_custom = false
          )
        )
    )
    AND (
      original_exercise_id IS NULL
      OR EXISTS (
        SELECT 1
        FROM public.exercise_library AS original_exercise
        WHERE original_exercise.id = workout_exercises.original_exercise_id
          AND (
            (
              original_exercise.trainer_id = (SELECT auth.uid())
              AND original_exercise.is_custom = true
            )
            OR (
              original_exercise.trainer_id IS NULL
              AND original_exercise.is_custom = false
            )
          )
      )
    )
  );

CREATE POLICY "Trainers update exercises in own workouts"
  ON public.workout_exercises
  FOR UPDATE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.workouts
      WHERE workouts.id = workout_exercises.workout_id
        AND workouts.trainer_id = (SELECT auth.uid())
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.workouts
      WHERE workouts.id = workout_exercises.workout_id
        AND workouts.trainer_id = (SELECT auth.uid())
    )
    AND EXISTS (
      SELECT 1
      FROM public.exercise_library AS referenced_exercise
      WHERE referenced_exercise.id = workout_exercises.exercise_id
        AND (
          (
            referenced_exercise.trainer_id = (SELECT auth.uid())
            AND referenced_exercise.is_custom = true
          )
          OR (
            referenced_exercise.trainer_id IS NULL
            AND referenced_exercise.is_custom = false
          )
        )
    )
    AND (
      original_exercise_id IS NULL
      OR EXISTS (
        SELECT 1
        FROM public.exercise_library AS original_exercise
        WHERE original_exercise.id = workout_exercises.original_exercise_id
          AND (
            (
              original_exercise.trainer_id = (SELECT auth.uid())
              AND original_exercise.is_custom = true
            )
            OR (
              original_exercise.trainer_id IS NULL
              AND original_exercise.is_custom = false
            )
          )
      )
    )
  );

CREATE POLICY "Trainers delete exercises from own workouts"
  ON public.workout_exercises
  FOR DELETE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.workouts
      WHERE workouts.id = workout_exercises.workout_id
        AND workouts.trainer_id = (SELECT auth.uid())
    )
  );

DROP POLICY IF EXISTS "Trainers manage own hidden exercises"
  ON public.trainer_hidden_exercises;

CREATE POLICY "Trainers read own hidden exercises"
  ON public.trainer_hidden_exercises
  FOR SELECT
  TO authenticated
  USING (trainer_id = (SELECT auth.uid()));

CREATE POLICY "Trainers hide permitted exercises"
  ON public.trainer_hidden_exercises
  FOR INSERT
  TO authenticated
  WITH CHECK (
    trainer_id = (SELECT auth.uid())
    AND EXISTS (
      SELECT 1
      FROM public.exercise_library AS referenced_exercise
      WHERE referenced_exercise.id = trainer_hidden_exercises.exercise_id
        AND (
          (
            referenced_exercise.trainer_id = (SELECT auth.uid())
            AND referenced_exercise.is_custom = true
          )
          OR (
            referenced_exercise.trainer_id IS NULL
            AND referenced_exercise.is_custom = false
          )
        )
    )
  );

CREATE POLICY "Trainers update own hidden exercises"
  ON public.trainer_hidden_exercises
  FOR UPDATE
  TO authenticated
  USING (trainer_id = (SELECT auth.uid()))
  WITH CHECK (
    trainer_id = (SELECT auth.uid())
    AND EXISTS (
      SELECT 1
      FROM public.exercise_library AS referenced_exercise
      WHERE referenced_exercise.id = trainer_hidden_exercises.exercise_id
        AND (
          (
            referenced_exercise.trainer_id = (SELECT auth.uid())
            AND referenced_exercise.is_custom = true
          )
          OR (
            referenced_exercise.trainer_id IS NULL
            AND referenced_exercise.is_custom = false
          )
        )
    )
  );

CREATE POLICY "Trainers unhide own exercises"
  ON public.trainer_hidden_exercises
  FOR DELETE
  TO authenticated
  USING (trainer_id = (SELECT auth.uid()));

DO $phase1c_disposable_verify$
DECLARE
  policy_count bigint;
  invalid_reference_count bigint;
BEGIN
  SELECT count(*)
  INTO policy_count
  FROM pg_catalog.pg_policies AS policy
  WHERE policy.schemaname = 'public'
    AND (policy.tablename, policy.policyname, policy.cmd::text) IN (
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
    )
    AND policy.permissive = 'PERMISSIVE'
    AND policy.roles = ARRAY['authenticated']::name[];

  IF policy_count <> 12 OR (
    SELECT count(*)
    FROM pg_catalog.pg_policies
    WHERE schemaname = 'public'
      AND tablename IN ('workouts', 'workout_exercises', 'trainer_hidden_exercises')
  ) <> 12 THEN
    RAISE EXCEPTION
      'Phase 1C disposable verification failed: policy matrix mismatch';
  END IF;

  WITH invalid_reference AS (
    SELECT workout.id::text AS item
    FROM public.workouts AS workout
    WHERE workout.template_id IS NOT NULL
      AND NOT EXISTS (
        SELECT 1 FROM public.workout_templates AS template
        WHERE template.id = workout.template_id
          AND (
            (template.trainer_id = workout.trainer_id
              AND NOT template.is_global
              AND lower(btrim(template.category)) <> 'global')
            OR (template.trainer_id IS NULL AND template.is_global)
          )
      )
    UNION ALL
    SELECT workout_exercise.id::text
    FROM public.workout_exercises AS workout_exercise
    WHERE NOT EXISTS (
      SELECT 1
      FROM public.workouts AS workout
      JOIN public.exercise_library AS exercise
        ON exercise.id = workout_exercise.exercise_id
      WHERE workout.id = workout_exercise.workout_id
        AND (
          (exercise.trainer_id = workout.trainer_id AND exercise.is_custom)
          OR (exercise.trainer_id IS NULL AND NOT exercise.is_custom)
        )
    )
    UNION ALL
    SELECT workout_exercise.id::text
    FROM public.workout_exercises AS workout_exercise
    WHERE workout_exercise.original_exercise_id IS NOT NULL
      AND NOT EXISTS (
        SELECT 1
        FROM public.workouts AS workout
        JOIN public.exercise_library AS exercise
          ON exercise.id = workout_exercise.original_exercise_id
        WHERE workout.id = workout_exercise.workout_id
          AND (
            (exercise.trainer_id = workout.trainer_id AND exercise.is_custom)
            OR (exercise.trainer_id IS NULL AND NOT exercise.is_custom)
          )
      )
    UNION ALL
    SELECT hidden.trainer_id::text || '/' || hidden.exercise_id::text
    FROM public.trainer_hidden_exercises AS hidden
    WHERE NOT EXISTS (
      SELECT 1 FROM public.exercise_library AS exercise
      WHERE exercise.id = hidden.exercise_id
        AND (
          (exercise.trainer_id = hidden.trainer_id AND exercise.is_custom)
          OR (exercise.trainer_id IS NULL AND NOT exercise.is_custom)
        )
    )
  )
  SELECT count(*) INTO invalid_reference_count FROM invalid_reference;

  IF invalid_reference_count <> 0 THEN
    RAISE EXCEPTION
      'Phase 1C disposable verification failed: % invalid references',
      invalid_reference_count;
  END IF;
END
$phase1c_disposable_verify$;

DO $phase1c_disposable_ledger_verify$
DECLARE
  actual_versions text[];
BEGIN
  SELECT coalesce(
    array_agg(migration.version::text ORDER BY migration.version::text),
    ARRAY[]::text[]
  )
  INTO actual_versions
  FROM supabase_migrations.schema_migrations AS migration;

  IF actual_versions IS DISTINCT FROM ARRAY[
    '20260526000000',
    '20260526143855',
    '20260526145349',
    '20260526200005',
    '20260527214335',
    '20260606124401',
    '20260630120000',
    '20260630123000',
    '20260701090000',
    '20260704120000',
    '20260705130000',
    '20260705143000',
    '20260705160000',
    '20260706120000',
    '20260706121000',
    '20260707190000',
    '20260710160000',
    '20260713120000',
    '20260716120000',
    '20260716130000',
    '20260716131000',
    '20260718120000',
    '20260723120000',
    '20260729120000',
    '20260809120000',
    '20260809150000',
    '20260809170000',
    '20260812120000'
  ]::text[] THEN
    RAISE EXCEPTION USING
      MESSAGE = 'Phase 1C disposable verification failed: ledger changed',
      DETAIL = format('actual_versions=%s', actual_versions);
  END IF;
END
$phase1c_disposable_ledger_verify$;

COMMIT;

SELECT
  'hosted_candidate_20260904120000_ledger_1_28_manual_29'::text AS check_name,
  '5b498dd3171b35cfa669c598b1e83a076045dbc979df80135204c635b8792f91'::text AS candidate_sha256,
  (SELECT count(*) FROM supabase_migrations.schema_migrations)::bigint AS ledger_count,
  (SELECT min(version::text) FROM supabase_migrations.schema_migrations) AS first_version,
  (SELECT max(version::text) FROM supabase_migrations.schema_migrations) AS last_version,
  (SELECT count(*) FROM supabase_migrations.schema_migrations
    WHERE version::text = '20260813120000')::bigint AS migration_29_ledger_count,
  (SELECT count(*) FROM supabase_migrations.schema_migrations
    WHERE version::text = '20260904120000')::bigint AS migration_30_ledger_count,
  (SELECT count(*) FROM auth.users)::bigint AS auth_users,
  (SELECT count(*) FROM pg_catalog.pg_policies WHERE schemaname = 'public')::bigint
    AS public_policy_count,
  (SELECT count(*) FROM pg_catalog.pg_policies
    WHERE schemaname = 'public'
      AND tablename IN ('workouts', 'workout_exercises', 'trainer_hidden_exercises'))::bigint
    AS target_policy_count;
