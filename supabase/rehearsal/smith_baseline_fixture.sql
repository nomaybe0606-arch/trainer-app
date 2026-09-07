/*
  LOCAL/DISPOSABLE REHEARSAL FIXTURE ONLY.

  Execute this file only with `supabase db query --local` after resetting the
  disposable database through migration 20260723120000. It reproduces the
  data-dependent condition that caused the later system Smith-squat seed to be
  skipped. This file is outside migrations/seeds and is never applied
  automatically.
*/

BEGIN;

DO $guard$
DECLARE
  applied_count bigint;
  latest_applied text;
BEGIN
  SELECT count(*), max(version::text)
  INTO applied_count, latest_applied
  FROM supabase_migrations.schema_migrations;

  IF applied_count <> 23 OR latest_applied <> '20260723120000' THEN
    RAISE EXCEPTION
      'Fixture requires exactly 23 applied migrations through 20260723120000; found count %, latest %',
      applied_count,
      latest_applied;
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.exercise_library
    WHERE lower(btrim(name)) = lower(btrim('Приседания в Смите'))
  ) THEN
    RAISE EXCEPTION 'Smith-squat name already exists; fixture refused';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM auth.users
    WHERE id = 'dad10000-0000-4000-8000-000000000001'::uuid
  ) THEN
    RAISE EXCEPTION 'Synthetic rehearsal auth user already exists';
  END IF;
END
$guard$;

INSERT INTO auth.users (
  id,
  email,
  raw_app_meta_data,
  raw_user_meta_data
)
VALUES (
  'dad10000-0000-4000-8000-000000000001'::uuid,
  'ledger-rehearsal@example.invalid',
  '{"provider":"email","providers":["email"]}'::jsonb,
  '{}'::jsonb
);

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
VALUES (
  'dad20000-0000-4000-8000-000000000001'::uuid,
  'dad10000-0000-4000-8000-000000000001'::uuid,
  'Приседания в Смите',
  'Квадрицепс',
  'custom',
  'Тренажёр',
  'приседание',
  'локальная rehearsal fixture',
  'Synthetic local-only row; never copy to a hosted project.',
  true,
  false,
  'none'
);

DO $verify$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM public.exercise_library
    WHERE id = 'dad20000-0000-4000-8000-000000000001'::uuid
      AND trainer_id = 'dad10000-0000-4000-8000-000000000001'::uuid
      AND is_custom = true
      AND lower(btrim(name)) = lower(btrim('Приседания в Смите'))
  ) THEN
    RAISE EXCEPTION 'Synthetic Smith fixture verification failed';
  END IF;
END
$verify$;

COMMIT;
