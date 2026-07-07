/*
  # Seed global template exercises

  Adds exercise rows for built-in global templates. Older seed migrations created
  the template headers but did not attach exercises, so workouts created from
  those templates could open as empty.
*/

DELETE FROM workout_template_exercises
WHERE template_id IN (
  '11111111-1111-1111-1111-111111111101'::uuid,
  '11111111-1111-1111-1111-111111111102'::uuid,
  '11111111-1111-1111-1111-111111111103'::uuid,
  '11111111-1111-1111-1111-111111111104'::uuid,
  '11111111-1111-1111-1111-111111111105'::uuid,
  '11111111-1111-1111-1111-111111111106'::uuid,
  '11111111-1111-1111-1111-111111111107'::uuid
);

WITH seed(template_id, exercise_id, order_index) AS (
  VALUES
    -- Fullbody
    ('11111111-1111-1111-1111-111111111101'::uuid, '22222222-2222-2222-2222-222222222201'::uuid, 0),
    ('11111111-1111-1111-1111-111111111101'::uuid, '22222222-2222-2222-2222-222222222218'::uuid, 1),
    ('11111111-1111-1111-1111-111111111101'::uuid, '22222222-2222-2222-2222-222222222209'::uuid, 2),
    ('11111111-1111-1111-1111-111111111101'::uuid, '22222222-2222-2222-2222-222222222213'::uuid, 3),

    -- Split 1
    ('11111111-1111-1111-1111-111111111102'::uuid, '22222222-2222-2222-2222-222222222201'::uuid, 0),
    ('11111111-1111-1111-1111-111111111102'::uuid, '22222222-2222-2222-2222-222222222205'::uuid, 1),
    ('11111111-1111-1111-1111-111111111102'::uuid, '22222222-2222-2222-2222-222222222207'::uuid, 2),

    -- Split 2
    ('11111111-1111-1111-1111-111111111103'::uuid, '22222222-2222-2222-2222-222222222218'::uuid, 0),
    ('11111111-1111-1111-1111-111111111103'::uuid, '22222222-2222-2222-2222-222222222219'::uuid, 1),
    ('11111111-1111-1111-1111-111111111103'::uuid, '22222222-2222-2222-2222-222222222221'::uuid, 2),

    -- Split 3
    ('11111111-1111-1111-1111-111111111104'::uuid, '22222222-2222-2222-2222-222222222209'::uuid, 0),
    ('11111111-1111-1111-1111-111111111104'::uuid, '22222222-2222-2222-2222-222222222211'::uuid, 1),
    ('11111111-1111-1111-1111-111111111104'::uuid, '22222222-2222-2222-2222-222222222215'::uuid, 2),

    -- Upper
    ('11111111-1111-1111-1111-111111111105'::uuid, '22222222-2222-2222-2222-222222222201'::uuid, 0),
    ('11111111-1111-1111-1111-111111111105'::uuid, '22222222-2222-2222-2222-222222222218'::uuid, 1),
    ('11111111-1111-1111-1111-111111111105'::uuid, '22222222-2222-2222-2222-222222222205'::uuid, 2),
    ('11111111-1111-1111-1111-111111111105'::uuid, '22222222-2222-2222-2222-222222222221'::uuid, 3),

    -- Lower
    ('11111111-1111-1111-1111-111111111106'::uuid, '22222222-2222-2222-2222-222222222209'::uuid, 0),
    ('11111111-1111-1111-1111-111111111106'::uuid, '22222222-2222-2222-2222-222222222211'::uuid, 1),
    ('11111111-1111-1111-1111-111111111106'::uuid, '22222222-2222-2222-2222-222222222213'::uuid, 2),
    ('11111111-1111-1111-1111-111111111106'::uuid, '22222222-2222-2222-2222-222222222215'::uuid, 3),

    -- Push Pull Legs
    ('11111111-1111-1111-1111-111111111107'::uuid, '22222222-2222-2222-2222-222222222201'::uuid, 0),
    ('11111111-1111-1111-1111-111111111107'::uuid, '22222222-2222-2222-2222-222222222218'::uuid, 1),
    ('11111111-1111-1111-1111-111111111107'::uuid, '22222222-2222-2222-2222-222222222209'::uuid, 2)
)
INSERT INTO workout_template_exercises (
  template_id,
  exercise_id,
  order_index,
  target_sets,
  target_reps,
  target_rpe,
  rest_seconds
)
SELECT
  seed.template_id,
  seed.exercise_id,
  seed.order_index,
  0,
  0,
  NULL,
  0
FROM seed
WHERE EXISTS (SELECT 1 FROM workout_templates WHERE id = seed.template_id)
  AND EXISTS (SELECT 1 FROM exercise_library WHERE id = seed.exercise_id);

WITH template_names(template_id, name) AS (
  VALUES
    ('11111111-1111-1111-1111-111111111101'::uuid, 'Fullbody'),
    ('11111111-1111-1111-1111-111111111102'::uuid, 'Split 1'),
    ('11111111-1111-1111-1111-111111111103'::uuid, 'Split 2'),
    ('11111111-1111-1111-1111-111111111104'::uuid, 'Split 3'),
    ('11111111-1111-1111-1111-111111111105'::uuid, 'Upper'),
    ('11111111-1111-1111-1111-111111111106'::uuid, 'Lower'),
    ('11111111-1111-1111-1111-111111111107'::uuid, 'Push Pull Legs')
)
UPDATE workouts
SET template_id = template_names.template_id
FROM template_names
WHERE workouts.template_id IS NULL
  AND lower(btrim(workouts.name)) = lower(template_names.name)
  AND EXISTS (SELECT 1 FROM workout_templates WHERE id = template_names.template_id);

INSERT INTO workout_exercises (
  workout_id,
  exercise_id,
  order_index,
  prescribed_sets,
  prescribed_reps,
  prescribed_rpe,
  rest_seconds
)
SELECT
  workout.id,
  template_exercise.exercise_id,
  template_exercise.order_index,
  0,
  0,
  NULL,
  0
FROM workouts AS workout
JOIN workout_template_exercises AS template_exercise
  ON template_exercise.template_id = workout.template_id
WHERE workout.template_id IS NOT NULL
  AND NOT EXISTS (
    SELECT 1
    FROM workout_exercises AS existing_exercise
    WHERE existing_exercise.workout_id = workout.id
  );
