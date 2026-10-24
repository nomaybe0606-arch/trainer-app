/*
  READ ONLY. Run separately on source and target and compare the JSON result.
  The identity table is resolved per environment without mutating either DB.
*/
WITH application_tables(table_name) AS (
  VALUES
    ('trainer_profiles'), ('clients'), ('client_measurements'),
    ('exercise_library'), ('trainer_hidden_exercises'),
    ('trainer_favorite_exercises'), ('workout_templates'),
    ('workout_template_exercises'), ('workout_template_exercise_groups'),
    ('workouts'), ('workout_exercises'), ('workout_exercise_sets'),
    ('workout_exercise_groups'), ('workout_exercise_group_slots'),
    ('user_roles'), ('feedback')
), counts AS (
  SELECT table_row.table_name,
    (xpath('/row/count/text()', query_to_xml(
      format('SELECT count(*) AS count FROM public.%I', table_row.table_name),
      false, true, ''
    )))[1]::text::bigint AS row_count
  FROM application_tables AS table_row
), foreign_key_violations AS (
  SELECT
    (SELECT count(*) FROM public.clients AS child
      LEFT JOIN public.trainer_profiles AS parent ON parent.id = child.trainer_id
      WHERE parent.id IS NULL) AS clients_without_trainer,
    (SELECT count(*) FROM public.workouts AS child
      LEFT JOIN public.clients AS parent ON parent.id = child.client_id
      WHERE parent.id IS NULL) AS workouts_without_client,
    (SELECT count(*) FROM public.workout_exercises AS child
      LEFT JOIN public.workouts AS parent ON parent.id = child.workout_id
      WHERE parent.id IS NULL) AS exercises_without_workout,
    (SELECT count(*) FROM public.workout_exercise_sets AS child
      LEFT JOIN public.workout_exercises AS parent ON parent.id = child.workout_exercise_id
      WHERE parent.id IS NULL) AS sets_without_exercise
), sequence_inventory AS (
  SELECT count(*)::bigint AS application_sequence_count
  FROM pg_catalog.pg_class AS relation
  JOIN pg_catalog.pg_namespace AS namespace_row
    ON namespace_row.oid = relation.relnamespace
  WHERE namespace_row.nspname = 'public' AND relation.relkind = 'S'
)
SELECT jsonb_build_object(
  'database', current_database(),
  'server_version', current_setting('server_version'),
  'tables', (SELECT jsonb_object_agg(table_name, row_count ORDER BY table_name) FROM counts),
  'foreign_key_violations', (SELECT to_jsonb(foreign_key_violations) FROM foreign_key_violations),
  'application_sequences', (SELECT application_sequence_count FROM sequence_inventory),
  'workout_group_integrity', jsonb_build_object(
    'slot_workout_mismatch', (
      SELECT count(*) FROM public.workout_exercise_group_slots AS slot
      JOIN public.workout_exercises AS exercise ON exercise.group_slot_id = slot.id
      WHERE exercise.workout_id <> slot.workout_id
    ),
    'group_workout_mismatch', (
      SELECT count(*) FROM public.workout_exercise_groups AS exercise_group
      JOIN public.workout_exercise_group_slots AS slot ON slot.group_id = exercise_group.id
      WHERE exercise_group.workout_id <> slot.workout_id
    )
  )
) AS coachflow_copy_validation;

