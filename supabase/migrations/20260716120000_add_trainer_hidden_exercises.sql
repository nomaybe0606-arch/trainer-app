CREATE TABLE IF NOT EXISTS trainer_hidden_exercises (
  trainer_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  exercise_id uuid NOT NULL REFERENCES exercise_library(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (trainer_id, exercise_id)
);

CREATE INDEX IF NOT EXISTS trainer_hidden_exercises_exercise_idx
  ON trainer_hidden_exercises (exercise_id);

ALTER TABLE trainer_hidden_exercises ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Trainers manage own hidden exercises" ON trainer_hidden_exercises;
CREATE POLICY "Trainers manage own hidden exercises"
  ON trainer_hidden_exercises
  FOR ALL
  TO authenticated
  USING (trainer_id = auth.uid())
  WITH CHECK (trainer_id = auth.uid());
