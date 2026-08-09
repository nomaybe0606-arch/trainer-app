/*
  # Custom exercise replacement classification

  Stores both the selected standard exercise and an immutable metadata snapshot.
  The snapshot keeps replacement matching stable if the source exercise is later
  renamed or removed. Existing exercises remain valid and unclassified.
*/

ALTER TABLE public.exercise_library
  ADD COLUMN IF NOT EXISTS similar_exercise_id uuid
    REFERENCES public.exercise_library(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS similarity_profile jsonb;

CREATE INDEX IF NOT EXISTS exercise_library_similar_exercise_idx
  ON public.exercise_library (trainer_id, similar_exercise_id)
  WHERE is_custom = true AND similar_exercise_id IS NOT NULL;

COMMENT ON COLUMN public.exercise_library.similar_exercise_id IS
  'Optional standard exercise selected as the closest analogue for replacement matching.';

COMMENT ON COLUMN public.exercise_library.similarity_profile IS
  'Stable versioned snapshot of internal replacement metadata derived from the selected analogue.';
