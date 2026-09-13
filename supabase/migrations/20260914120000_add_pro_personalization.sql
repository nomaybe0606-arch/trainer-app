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
