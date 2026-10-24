-- TEST ONLY: DELETE-ME-CoachFlow / njoazsdgeehxvaieyodw.
-- Applied to the authorized test project on 2026-10-13. Do not replay; see manifest.json.
-- Execute through an explicitly targeted Management API call, never a default linked target.
-- Historical migration below is embedded without edits. No reset or ledger DML.
BEGIN;
LOCK TABLE auth.users IN SHARE ROW EXCLUSIVE MODE;
LOCK TABLE public.clients,public.workouts,public.trainer_profiles IN SHARE ROW EXCLUSIVE MODE;
DO $$
BEGIN
 IF to_regclass('public.trainer_favorite_exercises') IS NOT NULL
   OR EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='clients' AND column_name='color_label')
   OR to_regclass('public.trainer_entitlements') IS NOT NULL THEN
   RAISE EXCEPTION 'Unexpected baseline: M35/Trial is already present. Stop and reinspect.';
 END IF;
 IF EXISTS(SELECT 1 FROM auth.users) OR EXISTS(SELECT 1 FROM public.clients)
   OR EXISTS(SELECT 1 FROM public.workouts) OR EXISTS(SELECT 1 FROM public.trainer_profiles)
   OR EXISTS(SELECT 1 FROM public.client_measurements)
   OR EXISTS(SELECT 1 FROM public.exercise_library WHERE trainer_id IS NOT NULL)
   OR EXISTS(SELECT 1 FROM public.workout_templates WHERE trainer_id IS NOT NULL)
   OR EXISTS(SELECT 1 FROM public.feedback) THEN
   RAISE EXCEPTION 'User data appeared; stop instead of altering an unqualified target.';
 END IF;
 IF to_regprocedure('public.save_workout_plan_atomic(uuid,uuid,uuid,text,date,time without time zone,jsonb,timestamptz)') IS NULL
   OR to_regprocedure('public.apply_workout_exercise_group_payload(uuid,uuid,jsonb)') IS NULL THEN
   RAISE EXCEPTION 'M32/M33 baseline is missing';
 END IF;
 IF has_function_privilege('anon','public.is_admin()','EXECUTE')
   OR has_function_privilege('anon','public.delete_trainer_account()','EXECUTE') THEN
   RAISE EXCEPTION 'M34 ACL baseline is missing';
 END IF;
END $$;
-- M35 SHA-256: f1dec58d19433fea78b990fbda8463a62c7fb9f6d08e87b666ae0ae3e869ceef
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

DO $$
BEGIN
 IF to_regclass('public.trainer_favorite_exercises') IS NULL
   OR NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='clients' AND column_name='color_label') THEN
   RAISE EXCEPTION 'M35 postcheck failed';
 END IF;
END $$;
COMMIT;
