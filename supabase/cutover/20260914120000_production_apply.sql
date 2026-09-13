-- Run the whole file in the SQL Editor of project hcmkxgdavtxeeekvucis.
-- This applies only M35. It does not write the migration ledger or test data.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

DO $m35_preflight$
BEGIN
  IF to_regclass('supabase_migrations.schema_migrations') IS NULL THEN
    RAISE EXCEPTION 'M35 preflight: migration ledger is absent';
  END IF;
  IF (SELECT count(*) FROM supabase_migrations.schema_migrations) <> 34
     OR (SELECT max(version::text) FROM supabase_migrations.schema_migrations) <> '20260910120000'
     OR (SELECT count(*) FROM supabase_migrations.schema_migrations
         WHERE version::text IN (
           '20260813120000', '20260904120000', '20260904130000',
           '20260906120000', '20260908120000', '20260910120000'
         )) <> 6 THEN
    RAISE EXCEPTION 'M35 preflight: expected exact ledger through M34';
  END IF;
  IF to_regclass('public.clients') IS NULL
     OR to_regclass('public.exercise_library') IS NULL
     OR to_regclass('auth.users') IS NULL THEN
    RAISE EXCEPTION 'M35 preflight: required parent table is absent';
  END IF;
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'clients' AND column_name = 'color_label'
  ) OR to_regclass('public.trainer_favorite_exercises') IS NOT NULL THEN
    RAISE EXCEPTION 'M35 preflight: personalization schema already exists';
  END IF;
END;
$m35_preflight$;

-- Exact canonical migration: 20260914120000_add_pro_personalization.sql
-- Additive personalization data. Entitlement remains application-level preview until billing exists.
ALTER TABLE public.clients
  ADD COLUMN IF NOT EXISTS color_label text;

ALTER TABLE public.clients
  ADD CONSTRAINT clients_color_label_palette_check
  CHECK (color_label IS NULL OR color_label IN (
    'violet', 'blue', 'cyan', 'green', 'olive', 'amber', 'orange', 'rose', 'neutral'
  ));

CREATE TABLE public.trainer_favorite_exercises (
  trainer_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  exercise_id uuid NOT NULL REFERENCES public.exercise_library(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (trainer_id, exercise_id)
);

CREATE INDEX trainer_favorite_exercises_exercise_idx
  ON public.trainer_favorite_exercises (exercise_id);

ALTER TABLE public.trainer_favorite_exercises ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Trainers read own favorite exercises"
  ON public.trainer_favorite_exercises FOR SELECT TO authenticated
  USING (trainer_id = (SELECT auth.uid()));

CREATE POLICY "Trainers favorite permitted exercises"
  ON public.trainer_favorite_exercises FOR INSERT TO authenticated
  WITH CHECK (
    trainer_id = (SELECT auth.uid())
    AND EXISTS (
      SELECT 1 FROM public.exercise_library AS exercise
      WHERE exercise.id = trainer_favorite_exercises.exercise_id
        AND exercise.is_archived = false
        AND (
          (exercise.trainer_id = (SELECT auth.uid()) AND exercise.is_custom = true)
          OR (exercise.trainer_id IS NULL AND exercise.is_custom = false)
        )
    )
  );

CREATE POLICY "Trainers remove own favorite exercises"
  ON public.trainer_favorite_exercises FOR DELETE TO authenticated
  USING (trainer_id = (SELECT auth.uid()));

REVOKE ALL ON public.trainer_favorite_exercises FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, DELETE ON public.trainer_favorite_exercises TO authenticated;

COMMIT;
