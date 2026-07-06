/*
  # Delete current trainer account

  Adds an authenticated RPC that deletes only the current auth user and the
  trainer-owned application data connected to that user.
*/

CREATE OR REPLACE FUNCTION public.delete_trainer_account()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  current_user_id uuid := auth.uid();
BEGIN
  IF current_user_id IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  DELETE FROM workout_exercise_sets AS workout_set
  USING workout_exercises AS workout_exercise, workouts AS workout
  WHERE workout_set.workout_exercise_id = workout_exercise.id
    AND workout_exercise.workout_id = workout.id
    AND workout.trainer_id = current_user_id;

  DELETE FROM workout_exercises AS workout_exercise
  USING workouts AS workout
  WHERE workout_exercise.workout_id = workout.id
    AND workout.trainer_id = current_user_id;

  DELETE FROM workouts
  WHERE trainer_id = current_user_id;

  DELETE FROM workout_template_exercises AS template_exercise
  USING workout_templates AS template
  WHERE template_exercise.template_id = template.id
    AND template.trainer_id = current_user_id;

  DELETE FROM workout_templates
  WHERE trainer_id = current_user_id;

  IF to_regclass('public.client_measurements') IS NOT NULL THEN
    DELETE FROM client_measurements AS measurement
    USING clients AS client
    WHERE measurement.client_id = client.id
      AND client.trainer_id = current_user_id;
  END IF;

  DELETE FROM clients
  WHERE trainer_id = current_user_id;

  DELETE FROM exercise_library
  WHERE trainer_id = current_user_id;

  DELETE FROM trainer_profiles
  WHERE id = current_user_id;

  DELETE FROM auth.users
  WHERE id = current_user_id;
END;
$$;

REVOKE ALL ON FUNCTION public.delete_trainer_account() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.delete_trainer_account() TO authenticated;
