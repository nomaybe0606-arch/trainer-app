/*
  HOSTED DISPOSABLE REHEARSAL FIXTURE ONLY.

  Run in the SQL Editor of the disposable project after the transaction-wrapped
  01-23 baseline bundle has succeeded without creating migration metadata.
  First create exactly one synthetic Auth user from Dashboard > Authentication
  > Users, then replace the all-zero UUID below with that user's UUID.

  The guards intentionally require an absent migration ledger, the exact live
  v23 application state, one synthetic Auth user and no pre-existing
  trainer-owned application data.
*/

BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '2min';
SET LOCAL search_path = public, extensions;

/* Replace only this all-zero UUID with the synthetic Dashboard Auth user ID. */
SELECT pg_catalog.set_config(
  'coachflow.rehearsal_user_id',
  '00000000-0000-0000-0000-000000000000',
  true
);

DO $guard$
DECLARE
  rehearsal_user_id constant uuid :=
    current_setting('coachflow.rehearsal_user_id')::uuid;
  rehearsal_email text;
BEGIN
  IF rehearsal_user_id::text =
     repeat('0', 8) || '-' || repeat('0', 4) || '-' || repeat('0', 4)
       || '-' || repeat('0', 4) || '-' || repeat('0', 12) THEN
    RAISE EXCEPTION 'Replace rehearsal_user_id with the disposable Auth user UUID';
  END IF;

  IF current_user::text <> 'postgres'
     OR current_database() <> 'postgres'
     OR current_setting('server_version_num')::integer / 10000 <> 17
     OR pg_is_in_recovery() THEN
    RAISE EXCEPTION
      'Fixture requires postgres on a writable PostgreSQL 17 disposable database';
  END IF;

  IF to_regclass('supabase_migrations.schema_migrations') IS NOT NULL THEN
    RAISE EXCEPTION 'Fixture requires an absent migration ledger';
  END IF;

  IF (SELECT count(*) FROM auth.users) <> 1 THEN
    RAISE EXCEPTION 'Disposable project must contain exactly one synthetic Auth user';
  END IF;

  SELECT auth_user.email
  INTO rehearsal_email
  FROM auth.users AS auth_user
  WHERE auth_user.id = rehearsal_user_id;

  IF rehearsal_email IS NULL
     OR lower(rehearsal_email) NOT LIKE '%@example.invalid' THEN
    RAISE EXCEPTION
      'UUID must belong to the synthetic @example.invalid Auth user';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.trainer_profiles AS profile
    WHERE profile.id = rehearsal_user_id
  ) THEN
    RAISE EXCEPTION 'Signup trigger did not create the synthetic trainer profile';
  END IF;

  IF (SELECT count(*) FROM public.trainer_profiles) <> 1
     OR EXISTS (SELECT 1 FROM public.clients)
     OR EXISTS (SELECT 1 FROM public.exercise_library WHERE trainer_id IS NOT NULL)
     OR EXISTS (SELECT 1 FROM public.workout_templates WHERE trainer_id IS NOT NULL)
     OR EXISTS (SELECT 1 FROM public.workouts)
     OR EXISTS (SELECT 1 FROM public.workout_exercises)
     OR EXISTS (SELECT 1 FROM public.workout_exercise_sets)
     OR EXISTS (SELECT 1 FROM public.client_measurements)
     OR EXISTS (SELECT 1 FROM public.trainer_hidden_exercises) THEN
    RAISE EXCEPTION 'Unexpected application user data exists; fixture refused';
  END IF;

  IF (SELECT count(*) FROM public.exercise_library) <> 35
     OR (SELECT count(*) FROM public.exercise_library
         WHERE trainer_id IS NULL AND is_custom = false) <> 35
     OR (SELECT count(*) FROM public.workout_templates) <> 7
     OR (SELECT count(*) FROM public.workout_templates
         WHERE trainer_id IS NULL AND is_global = true) <> 7
     OR (SELECT count(*) FROM public.workout_template_exercises) <> 24
     OR (SELECT count(*)
         FROM public.workout_template_exercises AS template_exercise
         JOIN public.workout_templates AS template
           ON template.id = template_exercise.template_id
         WHERE template.trainer_id IS NULL AND template.is_global = true) <> 24 THEN
    RAISE EXCEPTION 'Canonical system baseline through version 23 is not present';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.exercise_library
    WHERE id = '33333333-3333-4333-8333-000000000072'::uuid
       OR lower(btrim(name)) = lower(btrim('Приседания в Смите'))
  ) THEN
    RAISE EXCEPTION 'Smith exercise already exists before collision fixture';
  END IF;
END
$guard$;

INSERT INTO public.exercise_library (
  id,
  trainer_id,
  name,
  muscle_group,
  category,
  equipment,
  pattern,
  goal,
  notes,
  is_custom,
  is_archived,
  variation_type
)
SELECT
  'dad30000-0000-4000-8000-000000000001'::uuid,
  current_setting('coachflow.rehearsal_user_id')::uuid,
  'Приседания в Смите',
  'Квадрицепс',
  'custom',
  'Тренажёр',
  'приседание',
  'hosted disposable rehearsal',
  'Synthetic disposable row; never copy to production.',
  true,
  false,
  'none';

DO $verify$
DECLARE
  rehearsal_user_id constant uuid :=
    current_setting('coachflow.rehearsal_user_id')::uuid;
BEGIN
  IF to_regclass('supabase_migrations.schema_migrations') IS NOT NULL
     OR (SELECT count(*) FROM auth.users) <> 1
     OR (SELECT count(*) FROM public.trainer_profiles) <> 1
     OR (SELECT count(*) FROM public.exercise_library) <> 36
     OR (SELECT count(*) FROM public.exercise_library
         WHERE trainer_id IS NULL AND is_custom = false) <> 35
     OR NOT EXISTS (
    SELECT 1
    FROM public.exercise_library
    WHERE id = 'dad30000-0000-4000-8000-000000000001'::uuid
      AND trainer_id = rehearsal_user_id
      AND is_custom = true
      AND lower(btrim(name)) = lower(btrim('Приседания в Смите'))
  ) THEN
    RAISE EXCEPTION 'Hosted Smith collision fixture verification failed';
  END IF;
END
$verify$;

COMMIT;

SELECT
  'hosted_smith_collision_fixture'::text AS check_name,
  to_regclass('supabase_migrations.schema_migrations')::text AS ledger_relation,
  trainer_id AS synthetic_trainer_id,
  id AS synthetic_exercise_id,
  name,
  is_custom,
  is_archived
FROM public.exercise_library
WHERE id = 'dad30000-0000-4000-8000-000000000001'::uuid;
