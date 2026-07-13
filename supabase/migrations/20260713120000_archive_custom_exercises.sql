ALTER TABLE exercise_library
  ADD COLUMN IF NOT EXISTS is_archived boolean NOT NULL DEFAULT false;

CREATE INDEX IF NOT EXISTS exercise_library_active_pool_idx
  ON exercise_library (trainer_id, is_archived, name);
