/*
  # Add domain integrity constraints

  Keeps template names and exercise ordering consistent even if writes happen
  from multiple screens or future API paths.
*/

CREATE UNIQUE INDEX IF NOT EXISTS workout_templates_client_unique_name_idx
  ON workout_templates (trainer_id, client_id, lower(btrim(name)))
  WHERE category = 'client' AND client_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS workout_templates_trainer_unique_name_idx
  ON workout_templates (trainer_id, lower(btrim(name)))
  WHERE category = 'trainer';

CREATE UNIQUE INDEX IF NOT EXISTS workout_template_exercises_template_order_idx
  ON workout_template_exercises (template_id, order_index);

CREATE UNIQUE INDEX IF NOT EXISTS workout_exercises_workout_order_idx
  ON workout_exercises (workout_id, order_index);
