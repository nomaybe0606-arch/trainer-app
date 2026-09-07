/*
  READ-ONLY preflight for 20260813120000_harden_global_content_rls.sql.

  Run this in the target Supabase SQL Editor after taking a backup and before
  applying the migration. Every result set must be reviewed. This script does
  not update or delete data and does not change policies.
*/

-- Must return zero rows. These rows look system-wide but are trainer-owned, or
-- look custom while having no trainer owner.
SELECT
  id,
  name,
  trainer_id,
  is_custom
FROM public.exercise_library
WHERE NOT (
  (trainer_id IS NULL AND is_custom = false)
  OR (trainer_id IS NOT NULL AND is_custom = true)
)
ORDER BY created_at, id;

-- Review the complete system pool even when the query above is empty. Old demo
-- policies once allowed inserts with no trainer owner, so a pseudo-system row
-- can already look canonical. `seed_id_hint` is only an audit hint, never proof
-- that the row is legitimate. Unknown IDs require explicit investigation; seed
-- pattern rows still require name/content review.
SELECT
  id,
  name,
  muscle_group,
  equipment,
  created_at,
  CASE
    WHEN id::text LIKE '22222222-2222-2222-2222-%'
      OR id::text LIKE '33333333-3333-4333-8333-%'
      OR id::text LIKE '44444444-4444-4444-8444-%'
    THEN 'known seed ID pattern — verify content'
    ELSE 'UNKNOWN system ID — investigate'
  END AS seed_id_hint
FROM public.exercise_library
WHERE trainer_id IS NULL
  AND is_custom = false
ORDER BY seed_id_hint DESC, created_at, id;

-- Must return zero rows. Global templates must be database-owned; trainer-owned
-- templates must remain private and must not use the reserved global category.
SELECT
  id,
  name,
  trainer_id,
  client_id,
  is_global,
  category
FROM public.workout_templates
WHERE NOT (
  (trainer_id IS NULL AND is_global = true)
  OR (
    trainer_id IS NOT NULL
    AND is_global = false
    AND lower(btrim(category)) <> 'global'
  )
)
ORDER BY created_at, id;

-- Must return zero rows. A private template may reference only its trainer's
-- custom exercises or canonical system exercises. A global template may
-- reference only canonical system exercises.
SELECT
  template_exercise.id AS template_exercise_id,
  template.id AS template_id,
  template.trainer_id AS template_trainer_id,
  template.is_global AS template_is_global,
  exercise.id AS exercise_id,
  exercise.trainer_id AS exercise_trainer_id,
  exercise.is_custom AS exercise_is_custom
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
ORDER BY template_exercise.id;

-- Review every database-owned global template. The seven IDs below are the
-- current built-in seeds. Any other ID may still be legitimate, but requires an
-- explicit audit before policy hardening.
SELECT
  template.id,
  template.name,
  template.category,
  template.client_id,
  template.created_at,
  count(template_exercise.id)::integer AS exercise_count,
  CASE
    WHEN template.id IN (
      '11111111-1111-1111-1111-111111111101'::uuid,
      '11111111-1111-1111-1111-111111111102'::uuid,
      '11111111-1111-1111-1111-111111111103'::uuid,
      '11111111-1111-1111-1111-111111111104'::uuid,
      '11111111-1111-1111-1111-111111111105'::uuid,
      '11111111-1111-1111-1111-111111111106'::uuid,
      '11111111-1111-1111-1111-111111111107'::uuid
    )
    THEN 'known seed ID — verify content'
    ELSE 'UNKNOWN system ID — investigate'
  END AS seed_id_hint
FROM public.workout_templates AS template
LEFT JOIN public.workout_template_exercises AS template_exercise
  ON template_exercise.template_id = template.id
WHERE template.trainer_id IS NULL
  AND template.is_global = true
GROUP BY
  template.id,
  template.name,
  template.category,
  template.client_id,
  template.created_at
ORDER BY seed_id_hint DESC, template.created_at, template.id;

-- Review every row, including restrictive policies. Before the migration, only
-- the legacy policy names explicitly allowed by the migration preflight are
-- expected. Unexpected permissive policies make the migration abort; unexpected
-- restrictive policies do not bypass RLS but may still break application access.
SELECT
  schemaname,
  tablename,
  policyname,
  permissive,
  roles,
  cmd,
  qual,
  with_check
FROM pg_catalog.pg_policies
WHERE schemaname = 'public'
  AND tablename IN (
    'exercise_library',
    'workout_templates',
    'workout_template_exercises'
  )
ORDER BY tablename, policyname;
