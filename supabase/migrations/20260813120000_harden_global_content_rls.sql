/*
  # Harden system exercise and global template publishing

  Global content is owned by the database (`trainer_id IS NULL`). Authenticated
  trainers may manage only canonical private rows. This migration never repairs
  or deletes inconsistent data: its preflight aborts before policy changes when
  pseudo-global rows, invalid template-child exercise references or unexpected
  permissive policies are present.
*/

-- Hold concurrent writes until the preflight and policy replacement finish.
-- Apply this migration through transactional migration tooling and use a
-- maintenance window; statement-by-statement autocommit would release the lock.
LOCK TABLE
  public.exercise_library,
  public.workout_templates,
  public.workout_template_exercises
IN SHARE ROW EXCLUSIVE MODE;

DO $$
DECLARE
  invalid_exercise_count bigint;
  invalid_template_count bigint;
  invalid_template_exercise_reference_count bigint;
  invalid_exercise_sample text;
  invalid_template_sample text;
  invalid_template_exercise_reference_sample text;
  unexpected_policies text;
BEGIN
  SELECT count(*)
  INTO invalid_exercise_count
  FROM public.exercise_library
  WHERE NOT (
    (trainer_id IS NULL AND is_custom = false)
    OR (trainer_id IS NOT NULL AND is_custom = true)
  );

  SELECT string_agg(format('%s (%s)', invalid.id, invalid.name), ', ' ORDER BY invalid.id)
  INTO invalid_exercise_sample
  FROM (
    SELECT id, name
    FROM public.exercise_library
    WHERE NOT (
      (trainer_id IS NULL AND is_custom = false)
      OR (trainer_id IS NOT NULL AND is_custom = true)
    )
    ORDER BY id
    LIMIT 10
  ) AS invalid;

  SELECT count(*)
  INTO invalid_template_count
  FROM public.workout_templates
  WHERE NOT (
    (trainer_id IS NULL AND is_global = true)
    OR (
      trainer_id IS NOT NULL
      AND is_global = false
      AND lower(btrim(category)) <> 'global'
    )
  );

  SELECT string_agg(format('%s (%s)', invalid.id, invalid.name), ', ' ORDER BY invalid.id)
  INTO invalid_template_sample
  FROM (
    SELECT id, name
    FROM public.workout_templates
    WHERE NOT (
      (trainer_id IS NULL AND is_global = true)
      OR (
        trainer_id IS NOT NULL
        AND is_global = false
        AND lower(btrim(category)) <> 'global'
      )
    )
    ORDER BY id
    LIMIT 10
  ) AS invalid;

  SELECT count(*)
  INTO invalid_template_exercise_reference_count
  FROM public.workout_template_exercises AS template_exercise
  JOIN public.workout_templates AS template
    ON template.id = template_exercise.template_id
  JOIN public.exercise_library AS exercise
    ON exercise.id = template_exercise.exercise_id
  WHERE NOT (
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
  );

  SELECT string_agg(
    format(
      'child=%s template=%s exercise=%s',
      invalid.id,
      invalid.template_id,
      invalid.exercise_id
    ),
    ', ' ORDER BY invalid.id
  )
  INTO invalid_template_exercise_reference_sample
  FROM (
    SELECT
      template_exercise.id,
      template_exercise.template_id,
      template_exercise.exercise_id
    FROM public.workout_template_exercises AS template_exercise
    JOIN public.workout_templates AS template
      ON template.id = template_exercise.template_id
    JOIN public.exercise_library AS exercise
      ON exercise.id = template_exercise.exercise_id
    WHERE NOT (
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
    )
    ORDER BY template_exercise.id
    LIMIT 10
  ) AS invalid;

  IF invalid_exercise_count > 0
     OR invalid_template_count > 0
     OR invalid_template_exercise_reference_count > 0 THEN
    RAISE EXCEPTION USING
      MESSAGE = 'Global-content RLS hardening preflight failed: inconsistent rows exist',
      DETAIL = format(
        'Exercises: %s [%s]. Templates: %s [%s]. Template exercise references: %s [%s].',
        invalid_exercise_count,
        COALESCE(invalid_exercise_sample, 'none'),
        invalid_template_count,
        COALESCE(invalid_template_sample, 'none'),
        invalid_template_exercise_reference_count,
        COALESCE(invalid_template_exercise_reference_sample, 'none')
      ),
      HINT = 'Run supabase/preflight/20260813120000_harden_global_content_rls.sql, review every row, and do not delete or rewrite data automatically.';
  END IF;

  SELECT string_agg(
    format('%I.%I / %I (%s)', policy.schemaname, policy.tablename, policy.policyname, policy.cmd),
    ', ' ORDER BY policy.tablename, policy.policyname
  )
  INTO unexpected_policies
  FROM pg_catalog.pg_policies AS policy
  WHERE policy.schemaname = 'public'
    AND policy.tablename IN (
      'exercise_library',
      'workout_templates',
      'workout_template_exercises'
    )
    AND policy.permissive = 'PERMISSIVE'
    AND policy.cmd IN ('ALL', 'SELECT', 'INSERT', 'UPDATE', 'DELETE')
    AND NOT (
      (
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
    );

  IF unexpected_policies IS NOT NULL THEN
    RAISE EXCEPTION USING
      MESSAGE = 'Global-content RLS hardening preflight failed: unexpected permissive policies exist',
      DETAIL = unexpected_policies,
      HINT = 'Review the live pg_policies catalog before applying this migration. An extra permissive policy can bypass the intended restrictions.';
  END IF;
END $$;

ALTER TABLE public.exercise_library ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.workout_templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.workout_template_exercises ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Trainer exercises are private and global exercises are readable" ON public.exercise_library;
DROP POLICY IF EXISTS "Trainer manages own custom exercises" ON public.exercise_library;
DROP POLICY IF EXISTS "Authenticated users read own custom and system exercises" ON public.exercise_library;
DROP POLICY IF EXISTS "Trainers create own custom exercises" ON public.exercise_library;
DROP POLICY IF EXISTS "Trainers update own custom exercises" ON public.exercise_library;
DROP POLICY IF EXISTS "Trainers delete own custom exercises" ON public.exercise_library;

CREATE POLICY "Authenticated users read own custom and system exercises"
  ON public.exercise_library
  FOR SELECT
  TO authenticated
  USING (
    (trainer_id = (SELECT auth.uid()) AND is_custom = true)
    OR (trainer_id IS NULL AND is_custom = false)
  );

CREATE POLICY "Trainers create own custom exercises"
  ON public.exercise_library
  FOR INSERT
  TO authenticated
  WITH CHECK (trainer_id = (SELECT auth.uid()) AND is_custom = true);

CREATE POLICY "Trainers update own custom exercises"
  ON public.exercise_library
  FOR UPDATE
  TO authenticated
  USING (trainer_id = (SELECT auth.uid()) AND is_custom = true)
  WITH CHECK (trainer_id = (SELECT auth.uid()) AND is_custom = true);

CREATE POLICY "Trainers delete own custom exercises"
  ON public.exercise_library
  FOR DELETE
  TO authenticated
  USING (trainer_id = (SELECT auth.uid()) AND is_custom = true);

DROP POLICY IF EXISTS "Templates are own or global" ON public.workout_templates;
DROP POLICY IF EXISTS "Trainer manages own templates" ON public.workout_templates;
DROP POLICY IF EXISTS "Authenticated users read own and system templates" ON public.workout_templates;
DROP POLICY IF EXISTS "Trainers create own private templates" ON public.workout_templates;
DROP POLICY IF EXISTS "Trainers update own private templates" ON public.workout_templates;
DROP POLICY IF EXISTS "Trainers delete own private templates" ON public.workout_templates;

CREATE POLICY "Authenticated users read own and system templates"
  ON public.workout_templates
  FOR SELECT
  TO authenticated
  USING (
    (
      trainer_id = (SELECT auth.uid())
      AND is_global = false
      AND lower(btrim(category)) <> 'global'
    )
    OR (trainer_id IS NULL AND is_global = true)
  );

CREATE POLICY "Trainers create own private templates"
  ON public.workout_templates
  FOR INSERT
  TO authenticated
  WITH CHECK (
    trainer_id = (SELECT auth.uid())
    AND is_global = false
    AND lower(btrim(category)) <> 'global'
    AND (
      client_id IS NULL
      OR EXISTS (
        SELECT 1
        FROM public.clients
        WHERE clients.id = workout_templates.client_id
          AND clients.trainer_id = (SELECT auth.uid())
      )
    )
  );

CREATE POLICY "Trainers update own private templates"
  ON public.workout_templates
  FOR UPDATE
  TO authenticated
  USING (
    trainer_id = (SELECT auth.uid())
    AND is_global = false
    AND lower(btrim(category)) <> 'global'
  )
  WITH CHECK (
    trainer_id = (SELECT auth.uid())
    AND is_global = false
    AND lower(btrim(category)) <> 'global'
    AND (
      client_id IS NULL
      OR EXISTS (
        SELECT 1
        FROM public.clients
        WHERE clients.id = workout_templates.client_id
          AND clients.trainer_id = (SELECT auth.uid())
      )
    )
  );

CREATE POLICY "Trainers delete own private templates"
  ON public.workout_templates
  FOR DELETE
  TO authenticated
  USING (
    trainer_id = (SELECT auth.uid())
    AND is_global = false
    AND lower(btrim(category)) <> 'global'
  );

DROP POLICY IF EXISTS "Template exercises follow template ownership" ON public.workout_template_exercises;
DROP POLICY IF EXISTS "Trainer manages own template exercises" ON public.workout_template_exercises;
DROP POLICY IF EXISTS "Template exercises follow canonical template visibility" ON public.workout_template_exercises;
DROP POLICY IF EXISTS "Trainers create exercises in own private templates" ON public.workout_template_exercises;
DROP POLICY IF EXISTS "Trainers update exercises in own private templates" ON public.workout_template_exercises;
DROP POLICY IF EXISTS "Trainers delete exercises from own private templates" ON public.workout_template_exercises;

CREATE POLICY "Template exercises follow canonical template visibility"
  ON public.workout_template_exercises
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.workout_templates
      WHERE workout_templates.id = workout_template_exercises.template_id
        AND (
          (
            workout_templates.trainer_id = (SELECT auth.uid())
            AND workout_templates.is_global = false
            AND lower(btrim(workout_templates.category)) <> 'global'
          )
          OR (
            workout_templates.trainer_id IS NULL
            AND workout_templates.is_global = true
          )
        )
    )
  );

CREATE POLICY "Trainers create exercises in own private templates"
  ON public.workout_template_exercises
  FOR INSERT
  TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.workout_templates
      WHERE workout_templates.id = workout_template_exercises.template_id
        AND workout_templates.trainer_id = (SELECT auth.uid())
        AND workout_templates.is_global = false
        AND lower(btrim(workout_templates.category)) <> 'global'
    )
    AND EXISTS (
      SELECT 1
      FROM public.exercise_library AS referenced_exercise
      WHERE referenced_exercise.id = workout_template_exercises.exercise_id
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

CREATE POLICY "Trainers update exercises in own private templates"
  ON public.workout_template_exercises
  FOR UPDATE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.workout_templates
      WHERE workout_templates.id = workout_template_exercises.template_id
        AND workout_templates.trainer_id = (SELECT auth.uid())
        AND workout_templates.is_global = false
        AND lower(btrim(workout_templates.category)) <> 'global'
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.workout_templates
      WHERE workout_templates.id = workout_template_exercises.template_id
        AND workout_templates.trainer_id = (SELECT auth.uid())
        AND workout_templates.is_global = false
        AND lower(btrim(workout_templates.category)) <> 'global'
    )
    AND EXISTS (
      SELECT 1
      FROM public.exercise_library AS referenced_exercise
      WHERE referenced_exercise.id = workout_template_exercises.exercise_id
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

CREATE POLICY "Trainers delete exercises from own private templates"
  ON public.workout_template_exercises
  FOR DELETE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.workout_templates
      WHERE workout_templates.id = workout_template_exercises.template_id
        AND workout_templates.trainer_id = (SELECT auth.uid())
        AND workout_templates.is_global = false
        AND lower(btrim(workout_templates.category)) <> 'global'
    )
  );
