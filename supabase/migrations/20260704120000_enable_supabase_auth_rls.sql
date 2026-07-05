/*
  # Enable real Supabase Auth isolation

  Removes public demo policies and binds trainer-owned data to auth.uid().
  Password storage and email uniqueness are handled by Supabase Auth; domain
  tables store only the authenticated trainer id in trainer_id columns.
*/

ALTER TABLE clients ENABLE ROW LEVEL SECURITY;
ALTER TABLE exercise_library ENABLE ROW LEVEL SECURITY;
ALTER TABLE workout_templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE workout_template_exercises ENABLE ROW LEVEL SECURITY;
ALTER TABLE workouts ENABLE ROW LEVEL SECURITY;
ALTER TABLE workout_exercises ENABLE ROW LEVEL SECURITY;
ALTER TABLE workout_exercise_sets ENABLE ROW LEVEL SECURITY;
ALTER TABLE client_measurements ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Anon can read clients" ON clients;
DROP POLICY IF EXISTS "Anon can insert clients" ON clients;
DROP POLICY IF EXISTS "Anon can update clients" ON clients;
DROP POLICY IF EXISTS "Anon can delete clients" ON clients;

DROP POLICY IF EXISTS "Anon can read trainer profiles" ON trainer_profiles;
DROP POLICY IF EXISTS "Anon can insert trainer profiles" ON trainer_profiles;
DROP POLICY IF EXISTS "Anon can update trainer profiles" ON trainer_profiles;

DROP POLICY IF EXISTS "Anon can read exercises" ON exercise_library;
DROP POLICY IF EXISTS "Anon can insert exercises" ON exercise_library;
DROP POLICY IF EXISTS "Anon can update exercises" ON exercise_library;
DROP POLICY IF EXISTS "Anon can delete exercises" ON exercise_library;

DROP POLICY IF EXISTS "Anon can read templates" ON workout_templates;
DROP POLICY IF EXISTS "Anon can insert templates" ON workout_templates;
DROP POLICY IF EXISTS "Anon can update templates" ON workout_templates;
DROP POLICY IF EXISTS "Anon can delete templates" ON workout_templates;

DROP POLICY IF EXISTS "Anon can read template exercises" ON workout_template_exercises;
DROP POLICY IF EXISTS "Anon can insert template exercises" ON workout_template_exercises;
DROP POLICY IF EXISTS "Anon can update template exercises" ON workout_template_exercises;
DROP POLICY IF EXISTS "Anon can delete template exercises" ON workout_template_exercises;

DROP POLICY IF EXISTS "Anon can read workouts" ON workouts;
DROP POLICY IF EXISTS "Anon can insert workouts" ON workouts;
DROP POLICY IF EXISTS "Anon can update workouts" ON workouts;
DROP POLICY IF EXISTS "Anon can delete workouts" ON workouts;

DROP POLICY IF EXISTS "Anon can read workout exercises" ON workout_exercises;
DROP POLICY IF EXISTS "Anon can insert workout exercises" ON workout_exercises;
DROP POLICY IF EXISTS "Anon can update workout exercises" ON workout_exercises;
DROP POLICY IF EXISTS "Anon can delete workout exercises" ON workout_exercises;

DROP POLICY IF EXISTS "Anon can read workout sets" ON workout_exercise_sets;
DROP POLICY IF EXISTS "Anon can insert workout sets" ON workout_exercise_sets;
DROP POLICY IF EXISTS "Anon can update workout sets" ON workout_exercise_sets;
DROP POLICY IF EXISTS "Anon can delete workout sets" ON workout_exercise_sets;

DROP POLICY IF EXISTS "Allow all operations on client measurements for demo" ON client_measurements;

DROP POLICY IF EXISTS "Clients are owned by trainer" ON clients;
CREATE POLICY "Clients are owned by trainer"
  ON clients
  FOR ALL
  TO authenticated
  USING (trainer_id = auth.uid())
  WITH CHECK (trainer_id = auth.uid());

DROP POLICY IF EXISTS "Trainer exercises are private and global exercises are readable" ON exercise_library;
CREATE POLICY "Trainer exercises are private and global exercises are readable"
  ON exercise_library
  FOR SELECT
  TO authenticated
  USING (trainer_id = auth.uid() OR is_custom = false);

DROP POLICY IF EXISTS "Trainer manages own custom exercises" ON exercise_library;
CREATE POLICY "Trainer manages own custom exercises"
  ON exercise_library
  FOR ALL
  TO authenticated
  USING (trainer_id = auth.uid())
  WITH CHECK (trainer_id = auth.uid());

DROP POLICY IF EXISTS "Templates are own or global" ON workout_templates;
CREATE POLICY "Templates are own or global"
  ON workout_templates
  FOR SELECT
  TO authenticated
  USING (trainer_id = auth.uid() OR is_global = true OR category = 'global');

DROP POLICY IF EXISTS "Trainer manages own templates" ON workout_templates;
CREATE POLICY "Trainer manages own templates"
  ON workout_templates
  FOR ALL
  TO authenticated
  USING (trainer_id = auth.uid())
  WITH CHECK (
    trainer_id = auth.uid()
    AND (
      client_id IS NULL
      OR EXISTS (
        SELECT 1
        FROM clients
        WHERE clients.id = workout_templates.client_id
          AND clients.trainer_id = auth.uid()
      )
    )
  );

DROP POLICY IF EXISTS "Template exercises follow template ownership" ON workout_template_exercises;
CREATE POLICY "Template exercises follow template ownership"
  ON workout_template_exercises
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM workout_templates
      WHERE workout_templates.id = workout_template_exercises.template_id
        AND (
          workout_templates.trainer_id = auth.uid()
          OR workout_templates.is_global = true
          OR workout_templates.category = 'global'
        )
    )
  );

DROP POLICY IF EXISTS "Trainer manages own template exercises" ON workout_template_exercises;
CREATE POLICY "Trainer manages own template exercises"
  ON workout_template_exercises
  FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM workout_templates
      WHERE workout_templates.id = workout_template_exercises.template_id
        AND workout_templates.trainer_id = auth.uid()
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM workout_templates
      WHERE workout_templates.id = workout_template_exercises.template_id
        AND workout_templates.trainer_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "Workouts are owned by trainer" ON workouts;
CREATE POLICY "Workouts are owned by trainer"
  ON workouts
  FOR ALL
  TO authenticated
  USING (trainer_id = auth.uid())
  WITH CHECK (
    trainer_id = auth.uid()
    AND EXISTS (
      SELECT 1
      FROM clients
      WHERE clients.id = workouts.client_id
        AND clients.trainer_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "Workout exercises follow workout ownership" ON workout_exercises;
CREATE POLICY "Workout exercises follow workout ownership"
  ON workout_exercises
  FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM workouts
      WHERE workouts.id = workout_exercises.workout_id
        AND workouts.trainer_id = auth.uid()
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM workouts
      WHERE workouts.id = workout_exercises.workout_id
        AND workouts.trainer_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "Workout sets follow workout ownership" ON workout_exercise_sets;
CREATE POLICY "Workout sets follow workout ownership"
  ON workout_exercise_sets
  FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM workout_exercises
      JOIN workouts ON workouts.id = workout_exercises.workout_id
      WHERE workout_exercises.id = workout_exercise_sets.workout_exercise_id
        AND workouts.trainer_id = auth.uid()
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM workout_exercises
      JOIN workouts ON workouts.id = workout_exercises.workout_id
      WHERE workout_exercises.id = workout_exercise_sets.workout_exercise_id
        AND workouts.trainer_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "Client measurements follow client ownership" ON client_measurements;
CREATE POLICY "Client measurements follow client ownership"
  ON client_measurements
  FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM clients
      WHERE clients.id = client_measurements.client_id
        AND clients.trainer_id = auth.uid()
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM clients
      WHERE clients.id = client_measurements.client_id
        AND clients.trainer_id = auth.uid()
    )
  );

DO $$
DECLARE
  ownership_check text;
BEGIN
  IF to_regclass('public.trainer_profiles') IS NULL THEN
    RETURN;
  END IF;

  EXECUTE 'ALTER TABLE trainer_profiles ENABLE ROW LEVEL SECURITY';

  IF EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'trainer_profiles'
      AND column_name = 'id'
  ) THEN
    ownership_check := 'id = auth.uid()';
  ELSIF EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'trainer_profiles'
      AND column_name = 'trainer_id'
  ) THEN
    ownership_check := 'trainer_id = auth.uid()';
  ELSE
    RETURN;
  END IF;

  EXECUTE 'DROP POLICY IF EXISTS "Trainer manages own profile" ON trainer_profiles';
  EXECUTE format(
    'CREATE POLICY "Trainer manages own profile" ON trainer_profiles FOR ALL TO authenticated USING (%s) WITH CHECK (%s)',
    ownership_check,
    ownership_check
  );
END $$;
