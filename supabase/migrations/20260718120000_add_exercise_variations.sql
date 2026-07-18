/*
  # Exercise technique variations

  Adds an optional variation selector to exercises and stores the selected
  value on each performed set for history, analytics and AI use.
*/

ALTER TABLE exercise_library
  ADD COLUMN IF NOT EXISTS variation_type text NOT NULL DEFAULT 'none';

ALTER TABLE workout_exercise_sets
  ADD COLUMN IF NOT EXISTS variation_value text DEFAULT NULL;

UPDATE exercise_library
SET variation_type = CASE
  WHEN name ILIKE '%присед%'
    OR name ILIKE '%жим ногами%'
    OR name ILIKE '%становая тяга%'
    OR name ILIKE '%румынская тяга%'
    OR name IN ('Squat', 'Front Squat', 'Leg Press', 'Deadlift', 'Romanian Deadlift')
  THEN 'stance_width'
  WHEN name ILIKE '%подтяг%'
    OR lower(pattern) = 'тяга'
    OR name IN ('Pull-ups', 'Barbell Rows', 'Lat Pulldown', 'Seated Cable Row')
    OR (name ILIKE '%жим%' AND equipment = 'Штанга')
    OR (name ILIKE '%press%' AND equipment = 'Barbell')
  THEN 'grip_width'
  ELSE 'none'
END,
updated_at = now()
WHERE trainer_id IS NULL
  AND is_custom = false;

UPDATE exercise_library
SET variation_type = 'none'
WHERE variation_type IS NULL
   OR variation_type NOT IN ('none', 'grip_width', 'stance_width');

ALTER TABLE exercise_library
  ALTER COLUMN variation_type SET DEFAULT 'none';

ALTER TABLE exercise_library
  ALTER COLUMN variation_type SET NOT NULL;

UPDATE workout_exercise_sets
SET variation_value = NULL
WHERE variation_value IS NOT NULL
  AND variation_value NOT IN ('narrow', 'medium', 'wide');

ALTER TABLE exercise_library
  DROP CONSTRAINT IF EXISTS exercise_library_variation_type_check;

ALTER TABLE exercise_library
  ADD CONSTRAINT exercise_library_variation_type_check
  CHECK (variation_type IN ('none', 'grip_width', 'stance_width'));

ALTER TABLE workout_exercise_sets
  DROP CONSTRAINT IF EXISTS workout_exercise_sets_variation_value_check;

ALTER TABLE workout_exercise_sets
  ADD CONSTRAINT workout_exercise_sets_variation_value_check
  CHECK (variation_value IS NULL OR variation_value IN ('narrow', 'medium', 'wide'));
