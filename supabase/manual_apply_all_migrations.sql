-- CoachFlow manual Supabase migration bundle
-- Generated from supabase/migrations in filename/date order.
-- Apply this file manually in Supabase SQL Editor on an empty/new project.
-- Do not run this file repeatedly without reading the repeat-run warnings in the assistant response.


-- ============================================================================
-- Migration: 20260526000000_initial_schema.sql
-- ============================================================================

/*
  # Initial CoachFlow schema

  Creates the base tables expected by later migrations. Later migration files
  add or refine columns, policies, indexes, and seed data, so this migration is
  intentionally limited to the foundational schema and stable seed exercises.
*/

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

CREATE TABLE IF NOT EXISTS trainer_profiles (
  id uuid PRIMARY KEY,
  email text UNIQUE,
  first_name text DEFAULT '',
  last_name text DEFAULT '',
  full_name text DEFAULT '',
  avatar_url text,
  phone text DEFAULT '',
  city text DEFAULT '',
  bio text DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS clients (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  trainer_id uuid NOT NULL,
  first_name text NOT NULL,
  last_name text NOT NULL DEFAULT '',
  phone text,
  email text,
  photo_url text,
  goal text NOT NULL DEFAULT '',
  notes text NOT NULL DEFAULT '',
  limitations text NOT NULL DEFAULT '',
  weight numeric,
  measurement_notes text NOT NULL DEFAULT '',
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS exercise_library (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  trainer_id uuid,
  name text NOT NULL,
  muscle_group text NOT NULL DEFAULT '',
  category text NOT NULL DEFAULT '',
  equipment text NOT NULL DEFAULT '',
  pattern text NOT NULL DEFAULT '',
  goal text NOT NULL DEFAULT '',
  notes text NOT NULL DEFAULT '',
  is_custom boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS workout_templates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  trainer_id uuid,
  name text NOT NULL,
  description text NOT NULL DEFAULT '',
  category text NOT NULL DEFAULT 'trainer',
  client_id uuid REFERENCES clients(id) ON DELETE SET NULL,
  is_global boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS workout_template_exercises (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  template_id uuid NOT NULL REFERENCES workout_templates(id) ON DELETE CASCADE,
  exercise_id uuid NOT NULL REFERENCES exercise_library(id) ON DELETE RESTRICT,
  order_index integer NOT NULL DEFAULT 0,
  target_sets integer NOT NULL DEFAULT 3,
  target_reps integer NOT NULL DEFAULT 10,
  target_rpe numeric,
  rest_seconds integer NOT NULL DEFAULT 90,
  notes text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS workouts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id uuid NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
  trainer_id uuid NOT NULL,
  template_id uuid REFERENCES workout_templates(id) ON DELETE SET NULL,
  name text NOT NULL DEFAULT 'Workout',
  scheduled_date date,
  scheduled_time time,
  status text NOT NULL DEFAULT 'draft',
  notes text NOT NULL DEFAULT '',
  completed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS workout_exercises (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workout_id uuid NOT NULL REFERENCES workouts(id) ON DELETE CASCADE,
  exercise_id uuid NOT NULL REFERENCES exercise_library(id) ON DELETE RESTRICT,
  order_index integer NOT NULL DEFAULT 0,
  prescribed_sets integer NOT NULL DEFAULT 3,
  prescribed_reps integer NOT NULL DEFAULT 10,
  prescribed_rpe numeric,
  rest_seconds integer NOT NULL DEFAULT 90,
  notes text NOT NULL DEFAULT '',
  is_substitution boolean NOT NULL DEFAULT false,
  original_exercise_id uuid REFERENCES exercise_library(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS workout_exercise_sets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workout_exercise_id uuid NOT NULL REFERENCES workout_exercises(id) ON DELETE CASCADE,
  set_number integer NOT NULL,
  weight numeric NOT NULL DEFAULT 0,
  reps integer NOT NULL DEFAULT 0,
  rpe numeric,
  completed boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS clients_trainer_active_created_idx
  ON clients(trainer_id, is_active, created_at);

CREATE INDEX IF NOT EXISTS exercise_library_trainer_custom_name_idx
  ON exercise_library(trainer_id, is_custom, name);

CREATE INDEX IF NOT EXISTS exercise_library_public_name_idx
  ON exercise_library(is_custom, name);

CREATE INDEX IF NOT EXISTS workout_templates_trainer_category_idx
  ON workout_templates(trainer_id, category, name);

CREATE INDEX IF NOT EXISTS workout_templates_client_idx
  ON workout_templates(client_id);

CREATE INDEX IF NOT EXISTS workout_template_exercises_template_idx
  ON workout_template_exercises(template_id, order_index);

CREATE INDEX IF NOT EXISTS workouts_trainer_created_idx
  ON workouts(trainer_id, created_at DESC);

CREATE INDEX IF NOT EXISTS workouts_client_scheduled_idx
  ON workouts(client_id, scheduled_date DESC);

CREATE INDEX IF NOT EXISTS workouts_trainer_scheduled_idx
  ON workouts(trainer_id, scheduled_date, scheduled_time);

CREATE INDEX IF NOT EXISTS workout_exercises_workout_idx
  ON workout_exercises(workout_id, order_index);

CREATE INDEX IF NOT EXISTS workout_exercises_exercise_idx
  ON workout_exercises(exercise_id);

CREATE INDEX IF NOT EXISTS workout_exercise_sets_exercise_idx
  ON workout_exercise_sets(workout_exercise_id, set_number);

DROP TRIGGER IF EXISTS set_trainer_profiles_updated_at ON trainer_profiles;
CREATE TRIGGER set_trainer_profiles_updated_at
  BEFORE UPDATE ON trainer_profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS set_clients_updated_at ON clients;
CREATE TRIGGER set_clients_updated_at
  BEFORE UPDATE ON clients
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS set_exercise_library_updated_at ON exercise_library;
CREATE TRIGGER set_exercise_library_updated_at
  BEFORE UPDATE ON exercise_library
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS set_workout_templates_updated_at ON workout_templates;
CREATE TRIGGER set_workout_templates_updated_at
  BEFORE UPDATE ON workout_templates
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS set_workout_template_exercises_updated_at ON workout_template_exercises;
CREATE TRIGGER set_workout_template_exercises_updated_at
  BEFORE UPDATE ON workout_template_exercises
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS set_workouts_updated_at ON workouts;
CREATE TRIGGER set_workouts_updated_at
  BEFORE UPDATE ON workouts
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS set_workout_exercises_updated_at ON workout_exercises;
CREATE TRIGGER set_workout_exercises_updated_at
  BEFORE UPDATE ON workout_exercises
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS set_workout_exercise_sets_updated_at ON workout_exercise_sets;
CREATE TRIGGER set_workout_exercise_sets_updated_at
  BEFORE UPDATE ON workout_exercise_sets
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

INSERT INTO exercise_library (id, name, muscle_group, category, equipment, is_custom)
VALUES
  ('22222222-2222-2222-2222-222222222201', 'Bench Press', 'Chest', 'Push', 'Barbell', false),
  ('22222222-2222-2222-2222-222222222202', 'Incline Bench Press', 'Chest', 'Push', 'Barbell', false),
  ('22222222-2222-2222-2222-222222222203', 'Dumbbell Bench Press', 'Chest', 'Push', 'Dumbbell', false),
  ('22222222-2222-2222-2222-222222222204', 'Overhead Press', 'Shoulders', 'Push', 'Barbell', false),
  ('22222222-2222-2222-2222-222222222205', 'Dumbbell Shoulder Press', 'Shoulders', 'Push', 'Dumbbell', false),
  ('22222222-2222-2222-2222-222222222206', 'Lateral Raises', 'Shoulders', 'Push', 'Dumbbell', false),
  ('22222222-2222-2222-2222-222222222207', 'Tricep Pushdown', 'Triceps', 'Push', 'Cable', false),
  ('22222222-2222-2222-2222-222222222208', 'Skull Crushers', 'Triceps', 'Push', 'Barbell', false),
  ('22222222-2222-2222-2222-222222222209', 'Squat', 'Quads', 'Squat', 'Barbell', false),
  ('22222222-2222-2222-2222-222222222210', 'Front Squat', 'Quads', 'Squat', 'Barbell', false),
  ('22222222-2222-2222-2222-222222222211', 'Leg Press', 'Quads', 'Squat', 'Machine', false),
  ('22222222-2222-2222-2222-222222222212', 'Romanian Deadlift', 'Hamstrings', 'Hinge', 'Barbell', false),
  ('22222222-2222-2222-2222-222222222213', 'Leg Curls', 'Hamstrings', 'Pull', 'Machine', false),
  ('22222222-2222-2222-2222-222222222214', 'Leg Extensions', 'Quads', 'Push', 'Machine', false),
  ('22222222-2222-2222-2222-222222222215', 'Calf Raises', 'Calves', 'Push', 'Machine', false),
  ('22222222-2222-2222-2222-222222222216', 'Deadlift', 'Back', 'Hinge', 'Barbell', false),
  ('22222222-2222-2222-2222-222222222217', 'Barbell Rows', 'Back', 'Pull', 'Barbell', false),
  ('22222222-2222-2222-2222-222222222218', 'Lat Pulldown', 'Back', 'Pull', 'Cable', false),
  ('22222222-2222-2222-2222-222222222219', 'Seated Cable Row', 'Back', 'Pull', 'Cable', false),
  ('22222222-2222-2222-2222-222222222220', 'Pull-ups', 'Back', 'Pull', 'Bodyweight', false),
  ('22222222-2222-2222-2222-222222222221', 'Bicep Curls', 'Biceps', 'Pull', 'Barbell', false),
  ('22222222-2222-2222-2222-222222222222', 'Hammer Curls', 'Biceps', 'Pull', 'Dumbbell', false)
ON CONFLICT (id) DO NOTHING;


-- ============================================================================
-- Migration: 20260526143855_add_client_weight_and_measurements.sql
-- ============================================================================

/*
  # Add weight and measurement notes to clients

  1. Modified Tables
    - `clients`
      - `weight` (numeric, nullable) — client's current body weight in kg
      - `measurement_notes` (text, default '') — notes for body measurements and tracking

  2. Security
    - No RLS changes needed — existing policies cover these columns
*/

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'clients' AND column_name = 'weight'
  ) THEN
    ALTER TABLE clients ADD COLUMN weight numeric;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'clients' AND column_name = 'measurement_notes'
  ) THEN
    ALTER TABLE clients ADD COLUMN measurement_notes text DEFAULT '';
  END IF;
END $$;


-- ============================================================================
-- Migration: 20260526145349_add_anon_policies_for_demo.sql
-- ============================================================================

/*
  # Add anon (public) read/write policies for demo mode

  Since the app currently runs without authentication (demo mode),
  all RLS policies require auth.uid() which returns null for anon users.
  This adds policies allowing the anon role to access all tables.

  1. Security
    - SELECT/INSERT/UPDATE/DELETE policies for anon role on all tables
    - These are permissive (OR) policies, existing auth-based policies still apply
    - For production, these should be removed and proper auth implemented
*/

-- Clients
CREATE POLICY "Anon can read clients" ON clients FOR SELECT TO anon USING (true);
CREATE POLICY "Anon can insert clients" ON clients FOR INSERT TO anon WITH CHECK (true);
CREATE POLICY "Anon can update clients" ON clients FOR UPDATE TO anon USING (true) WITH CHECK (true);
CREATE POLICY "Anon can delete clients" ON clients FOR DELETE TO anon USING (true);

-- Trainer profiles
CREATE POLICY "Anon can read trainer profiles" ON trainer_profiles FOR SELECT TO anon USING (true);
CREATE POLICY "Anon can insert trainer profiles" ON trainer_profiles FOR INSERT TO anon WITH CHECK (true);
CREATE POLICY "Anon can update trainer profiles" ON trainer_profiles FOR UPDATE TO anon USING (true) WITH CHECK (true);

-- Exercise library
CREATE POLICY "Anon can read exercises" ON exercise_library FOR SELECT TO anon USING (true);
CREATE POLICY "Anon can insert exercises" ON exercise_library FOR INSERT TO anon WITH CHECK (true);
CREATE POLICY "Anon can update exercises" ON exercise_library FOR UPDATE TO anon USING (true) WITH CHECK (true);
CREATE POLICY "Anon can delete exercises" ON exercise_library FOR DELETE TO anon USING (true);

-- Workout templates
CREATE POLICY "Anon can read templates" ON workout_templates FOR SELECT TO anon USING (true);
CREATE POLICY "Anon can insert templates" ON workout_templates FOR INSERT TO anon WITH CHECK (true);
CREATE POLICY "Anon can update templates" ON workout_templates FOR UPDATE TO anon USING (true) WITH CHECK (true);
CREATE POLICY "Anon can delete templates" ON workout_templates FOR DELETE TO anon USING (true);

-- Workout template exercises
CREATE POLICY "Anon can read template exercises" ON workout_template_exercises FOR SELECT TO anon USING (true);
CREATE POLICY "Anon can insert template exercises" ON workout_template_exercises FOR INSERT TO anon WITH CHECK (true);
CREATE POLICY "Anon can update template exercises" ON workout_template_exercises FOR UPDATE TO anon USING (true) WITH CHECK (true);
CREATE POLICY "Anon can delete template exercises" ON workout_template_exercises FOR DELETE TO anon USING (true);

-- Workouts
CREATE POLICY "Anon can read workouts" ON workouts FOR SELECT TO anon USING (true);
CREATE POLICY "Anon can insert workouts" ON workouts FOR INSERT TO anon WITH CHECK (true);
CREATE POLICY "Anon can update workouts" ON workouts FOR UPDATE TO anon USING (true) WITH CHECK (true);
CREATE POLICY "Anon can delete workouts" ON workouts FOR DELETE TO anon USING (true);

-- Workout exercises
CREATE POLICY "Anon can read workout exercises" ON workout_exercises FOR SELECT TO anon USING (true);
CREATE POLICY "Anon can insert workout exercises" ON workout_exercises FOR INSERT TO anon WITH CHECK (true);
CREATE POLICY "Anon can update workout exercises" ON workout_exercises FOR UPDATE TO anon USING (true) WITH CHECK (true);
CREATE POLICY "Anon can delete workout exercises" ON workout_exercises FOR DELETE TO anon USING (true);

-- Workout exercise sets
CREATE POLICY "Anon can read workout sets" ON workout_exercise_sets FOR SELECT TO anon USING (true);
CREATE POLICY "Anon can insert workout sets" ON workout_exercise_sets FOR INSERT TO anon WITH CHECK (true);
CREATE POLICY "Anon can update workout sets" ON workout_exercise_sets FOR UPDATE TO anon USING (true) WITH CHECK (true);
CREATE POLICY "Anon can delete workout sets" ON workout_exercise_sets FOR DELETE TO anon USING (true);


-- ============================================================================
-- Migration: 20260526200005_add_exercise_fields_and_russian_data.sql
-- ============================================================================

/*
  # Add pattern, goal, notes to exercise_library and update templates/exercises to Russian

  1. Modified Tables
    - `exercise_library`
      - `pattern` (text, default '') — movement pattern (жим, наклон, присед, тяга, разгибание, сгибание)
      - `goal` (text, default '') — exercise goal (сила, гипертрофия, реабилитация, техника)
      - `notes` (text, default '') — additional notes

  2. Data Updates
    - Update all exercise names to Russian
    - Update all workout templates to new structure with Russian descriptions
*/

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'exercise_library' AND column_name = 'pattern'
  ) THEN
    ALTER TABLE exercise_library ADD COLUMN pattern text DEFAULT '';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'exercise_library' AND column_name = 'goal'
  ) THEN
    ALTER TABLE exercise_library ADD COLUMN goal text DEFAULT '';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'exercise_library' AND column_name = 'notes'
  ) THEN
    ALTER TABLE exercise_library ADD COLUMN notes text DEFAULT '';
  END IF;
END $$;

-- Update existing exercises to Russian
UPDATE exercise_library SET 
  name = CASE name
    WHEN 'Bench Press' THEN 'Жим лёжа'
    WHEN 'Incline Bench Press' THEN 'Жим на наклонной скамье'
    WHEN 'Dumbbell Bench Press' THEN 'Жим гантелей лёжа'
    WHEN 'Overhead Press' THEN 'Армейский жим'
    WHEN 'Dumbbell Shoulder Press' THEN 'Жим гантелей сидя'
    WHEN 'Lateral Raises' THEN 'Махи гантелей в стороны'
    WHEN 'Tricep Pushdown' THEN 'Разгибания на блоке'
    WHEN 'Skull Crushers' THEN 'Французский жим лёжа'
    WHEN 'Squat' THEN 'Приседания со штангой'
    WHEN 'Front Squat' THEN 'Фронтальные приседания'
    WHEN 'Leg Press' THEN 'Жим ногами'
    WHEN 'Romanian Deadlift' THEN 'Румынская тяга'
    WHEN 'Leg Curls' THEN 'Сгибания ног'
    WHEN 'Leg Extensions' THEN 'Разгибания ног'
    WHEN 'Calf Raises' THEN 'Подъёмы на носки'
    WHEN 'Deadlift' THEN 'Становая тяга'
    WHEN 'Barbell Rows' THEN 'Тяга штанги в наклоне'
    WHEN 'Lat Pulldown' THEN 'Вертикальная тяга'
    WHEN 'Seated Cable Row' THEN 'Горизонтальная тяга'
    WHEN 'Pull-ups' THEN 'Подтягивания'
    WHEN 'Bicep Curls' THEN 'Сгибания рук со штангой'
    WHEN 'Hammer Curls' THEN 'Молотки'
    ELSE name
  END,
  muscle_group = CASE muscle_group
    WHEN 'Chest' THEN 'Грудь'
    WHEN 'Shoulders' THEN 'Плечи'
    WHEN 'Triceps' THEN 'Трицепс'
    WHEN 'Back' THEN 'Спина'
    WHEN 'Biceps' THEN 'Бицепс'
    WHEN 'Quads' THEN 'Квадрицепс'
    WHEN 'Hamstrings' THEN 'Бицепс бедра'
    WHEN 'Glutes' THEN 'Ягодицы'
    WHEN 'Calves' THEN 'Икры'
    WHEN 'Core' THEN 'Пресс'
    WHEN 'Legs' THEN 'Ноги'
    ELSE muscle_group
  END,
  category = CASE category
    WHEN 'Push' THEN 'Жим'
    WHEN 'Pull' THEN 'Тяга'
    WHEN 'Squat' THEN 'Присед'
    WHEN 'Hinge' THEN 'Наклон'
    ELSE category
  END,
  equipment = CASE equipment
    WHEN 'Barbell' THEN 'Штанга'
    WHEN 'Dumbbell' THEN 'Гантели'
    WHEN 'Cable' THEN 'Блок'
    WHEN 'Machine' THEN 'Тренажёр'
    WHEN 'Bodyweight' THEN 'Свой вес'
    ELSE equipment
  END;

-- Clear and recreate workout templates
DELETE FROM workout_template_exercises;
DELETE FROM workout_templates;

-- Insert new templates
INSERT INTO workout_templates (id, trainer_id, name, description, category, is_global) VALUES
-- Fullbody
('11111111-1111-1111-1111-111111111101', NULL, 'Fullbody', 'Полная тренировка всего тела. Идеально для начинающих и поддержания формы.', 'Fullbody', true),
-- Split variants
('11111111-1111-1111-1111-111111111102', NULL, 'Split 1', 'Сплит-система вариант 1: Грудь + Трицепс + Плечи', 'Split', true),
('11111111-1111-1111-1111-111111111103', NULL, 'Split 2', 'Сплит-система вариант 2: Спина + Бицепс', 'Split', true),
('11111111-1111-1111-1111-111111111104', NULL, 'Split 3', 'Сплит-система вариант 3: Ноги + Пресс', 'Split', true),
-- Upper
('11111111-1111-1111-1111-111111111105', NULL, 'Upper', 'Верх тела: Грудь, спина, плечи, руки. Отлично для развития торса.', 'Upper', true),
-- Lower
('11111111-1111-1111-1111-111111111106', NULL, 'Lower', 'Низ тела: Квадрицепс, бицепс бедра, ягодицы, икры, пресс.', 'Lower', true),
-- Push Pull Legs
('11111111-1111-1111-1111-111111111107', NULL, 'Push Pull Legs', 'Классическая схема: День жимов, день тяг, день ног.', 'Push Pull Legs', true);


-- ============================================================================
-- Migration: 20260527214335_20260527_add_scheduled_time_to_workouts.sql
-- ============================================================================

/*
  # Add scheduled_time to workouts

  Adds a time component to workouts for hourly scheduling.

  1. New Columns
    - `workouts.scheduled_time` (time) - Time of day for the workout (e.g., 11:00)
  
  2. Notes
    - Allows scheduling clients at specific hours like 11:00, 12:00
    - Defaults to null for backward compatibility
*/

ALTER TABLE workouts ADD COLUMN IF NOT EXISTS scheduled_time time;


-- ============================================================================
-- Migration: 20260606124401_add_client_id_and_fix_template_categories.sql
-- ============================================================================

-- Add client_id column to workout_templates
ALTER TABLE workout_templates ADD COLUMN IF NOT EXISTS client_id uuid REFERENCES clients(id) ON DELETE SET NULL;

-- Fix global templates: set category='global' for all is_global=true templates
UPDATE workout_templates SET category = 'global' WHERE is_global = true;

-- Fix existing trainer templates that were saved with wrong category
UPDATE workout_templates SET category = 'trainer' WHERE category = 'Мои шаблоны';

-- RLS policy for the new client_id column (already covered by existing trainer_id policies)


-- ============================================================================
-- Migration: 20260630120000_add_client_measurement_history.sql
-- ============================================================================

/*
  # Add client measurement history

  Stores every body measurement as a separate editable record so progress can be
  compared against the previous measurement instead of overwriting the initial
  values on the client row.
*/

CREATE TABLE IF NOT EXISTS client_measurements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id uuid NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
  measured_at date NOT NULL DEFAULT CURRENT_DATE,
  weight numeric,
  chest numeric,
  waist numeric,
  hips numeric,
  biceps numeric,
  thigh numeric,
  calf numeric,
  notes text DEFAULT '',
  created_at timestamptz DEFAULT now()
);

CREATE INDEX IF NOT EXISTS client_measurements_client_date_idx
  ON client_measurements(client_id, measured_at DESC, created_at DESC);

ALTER TABLE client_measurements ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'client_measurements'
      AND policyname = 'Allow all operations on client measurements for demo'
  ) THEN
    CREATE POLICY "Allow all operations on client measurements for demo"
      ON client_measurements
      FOR ALL
      USING (true)
      WITH CHECK (true);
  END IF;
END $$;


-- ============================================================================
-- Migration: 20260630123000_add_domain_integrity_constraints.sql
-- ============================================================================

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


-- ============================================================================
-- Migration: 20260701090000_update_exercise_categories.sql
-- ============================================================================

/*
  # Exercise category cleanup

  Aligns imported exercise categories with the UI.
*/

UPDATE exercise_library
SET muscle_group = 'Плечи'
WHERE muscle_group = 'Rear Delts';


-- ============================================================================
-- Migration: 20260704120000_enable_supabase_auth_rls.sql
-- ============================================================================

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


-- ============================================================================
-- Migration: 20260705130000_add_trainer_profile_contact_fields.sql
-- ============================================================================

/*
  # Add trainer profile contact fields

  Keeps optional trainer profile details empty by default while allowing trainers
  to save phone, city, and bio from the profile screen.
*/

ALTER TABLE trainer_profiles ADD COLUMN IF NOT EXISTS city text DEFAULT '';
ALTER TABLE trainer_profiles ALTER COLUMN phone SET DEFAULT '';
ALTER TABLE trainer_profiles ALTER COLUMN bio SET DEFAULT '';

UPDATE trainer_profiles
SET
  phone = COALESCE(phone, ''),
  city = COALESCE(city, ''),
  bio = COALESCE(bio, '');


-- ============================================================================
-- Migration: 20260705143000_enforce_auth_owned_trainer_data.sql
-- ============================================================================

/*
  # Enforce auth-owned trainer data

  Binds trainer-owned rows to Supabase Auth users, removes the legacy demo owner
  from global templates, and repairs existing trainer profile rows that still
  contain the old demo profile values.
*/

ALTER TABLE workout_templates ALTER COLUMN trainer_id DROP NOT NULL;

UPDATE workout_templates
SET trainer_id = NULL
WHERE is_global = true OR category = 'global';

ALTER TABLE trainer_profiles ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Trainer manages own profile" ON trainer_profiles;
CREATE POLICY "Trainer manages own profile"
  ON trainer_profiles
  FOR ALL
  TO authenticated
  USING (id = auth.uid())
  WITH CHECK (id = auth.uid());

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'trainer_profiles_id_auth_users_fk'
  ) THEN
    ALTER TABLE trainer_profiles
      ADD CONSTRAINT trainer_profiles_id_auth_users_fk
      FOREIGN KEY (id) REFERENCES auth.users(id) ON DELETE CASCADE NOT VALID;
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'clients_trainer_id_auth_users_fk'
  ) THEN
    ALTER TABLE clients
      ADD CONSTRAINT clients_trainer_id_auth_users_fk
      FOREIGN KEY (trainer_id) REFERENCES auth.users(id) ON DELETE CASCADE NOT VALID;
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'exercise_library_trainer_id_auth_users_fk'
  ) THEN
    ALTER TABLE exercise_library
      ADD CONSTRAINT exercise_library_trainer_id_auth_users_fk
      FOREIGN KEY (trainer_id) REFERENCES auth.users(id) ON DELETE CASCADE NOT VALID;
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'workout_templates_trainer_id_auth_users_fk'
  ) THEN
    ALTER TABLE workout_templates
      ADD CONSTRAINT workout_templates_trainer_id_auth_users_fk
      FOREIGN KEY (trainer_id) REFERENCES auth.users(id) ON DELETE CASCADE NOT VALID;
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'workouts_trainer_id_auth_users_fk'
  ) THEN
    ALTER TABLE workouts
      ADD CONSTRAINT workouts_trainer_id_auth_users_fk
      FOREIGN KEY (trainer_id) REFERENCES auth.users(id) ON DELETE CASCADE NOT VALID;
  END IF;
END $$;

INSERT INTO trainer_profiles (
  id,
  email,
  first_name,
  last_name,
  full_name,
  phone,
  city,
  bio
)
SELECT
  auth_user.id,
  COALESCE(auth_user.email, ''),
  CASE
    WHEN auth_user.raw_user_meta_data->>'first_name' = 'Алексей' THEN ''
    ELSE COALESCE(auth_user.raw_user_meta_data->>'first_name', '')
  END,
  CASE
    WHEN auth_user.raw_user_meta_data->>'last_name' = 'Петров' THEN ''
    ELSE COALESCE(auth_user.raw_user_meta_data->>'last_name', '')
  END,
  btrim(concat_ws(
    ' ',
    CASE
      WHEN auth_user.raw_user_meta_data->>'first_name' = 'Алексей' THEN ''
      ELSE COALESCE(auth_user.raw_user_meta_data->>'first_name', '')
    END,
    CASE
      WHEN auth_user.raw_user_meta_data->>'last_name' = 'Петров' THEN ''
      ELSE COALESCE(auth_user.raw_user_meta_data->>'last_name', '')
    END
  )),
  '',
  '',
  ''
FROM auth.users AS auth_user
WHERE NOT EXISTS (
  SELECT 1
  FROM trainer_profiles AS profile
  WHERE profile.id = auth_user.id
)
ON CONFLICT DO NOTHING;

UPDATE trainer_profiles AS profile
SET
  email = COALESCE(auth_user.email, profile.email, ''),
  first_name = CASE
    WHEN profile.first_name = 'Алексей'
      OR profile.last_name = 'Петров'
      OR profile.email = 'alexey@example.com'
    THEN CASE
      WHEN auth_user.raw_user_meta_data->>'first_name' = 'Алексей' THEN ''
      ELSE COALESCE(auth_user.raw_user_meta_data->>'first_name', '')
    END
    ELSE COALESCE(profile.first_name, '')
  END,
  last_name = CASE
    WHEN profile.first_name = 'Алексей'
      OR profile.last_name = 'Петров'
      OR profile.email = 'alexey@example.com'
    THEN CASE
      WHEN auth_user.raw_user_meta_data->>'last_name' = 'Петров' THEN ''
      ELSE COALESCE(auth_user.raw_user_meta_data->>'last_name', '')
    END
    ELSE COALESCE(profile.last_name, '')
  END,
  full_name = btrim(concat_ws(
    ' ',
    CASE
      WHEN profile.first_name = 'Алексей'
        OR profile.last_name = 'Петров'
        OR profile.email = 'alexey@example.com'
      THEN CASE
        WHEN auth_user.raw_user_meta_data->>'first_name' = 'Алексей' THEN ''
        ELSE COALESCE(auth_user.raw_user_meta_data->>'first_name', '')
      END
      ELSE COALESCE(profile.first_name, '')
    END,
    CASE
      WHEN profile.first_name = 'Алексей'
        OR profile.last_name = 'Петров'
        OR profile.email = 'alexey@example.com'
      THEN CASE
        WHEN auth_user.raw_user_meta_data->>'last_name' = 'Петров' THEN ''
        ELSE COALESCE(auth_user.raw_user_meta_data->>'last_name', '')
      END
      ELSE COALESCE(profile.last_name, '')
    END
  )),
  phone = CASE
    WHEN profile.first_name = 'Алексей'
      OR profile.last_name = 'Петров'
      OR profile.email = 'alexey@example.com'
      OR profile.phone = '+7 (999) 123-45-67'
    THEN ''
    ELSE COALESCE(profile.phone, '')
  END,
  city = CASE
    WHEN profile.first_name = 'Алексей'
      OR profile.last_name = 'Петров'
      OR profile.email = 'alexey@example.com'
      OR profile.city = 'Москва'
    THEN ''
    ELSE COALESCE(profile.city, '')
  END,
  bio = CASE
    WHEN profile.first_name = 'Алексей'
      OR profile.last_name = 'Петров'
      OR profile.email = 'alexey@example.com'
    THEN ''
    ELSE COALESCE(profile.bio, '')
  END
FROM auth.users AS auth_user
WHERE profile.id = auth_user.id
  AND (
    profile.first_name = 'Алексей'
    OR profile.last_name = 'Петров'
    OR profile.email = 'alexey@example.com'
    OR profile.phone = '+7 (999) 123-45-67'
    OR profile.city = 'Москва'
  );

-- 20260716130000_default_exercise_equipment.sql
UPDATE exercise_library
SET
  equipment = 'Без оборудования',
  updated_at = now()
WHERE equipment IS NULL
   OR btrim(equipment) = ''
   OR equipment = 'Другое';

ALTER TABLE exercise_library
  ALTER COLUMN equipment SET DEFAULT 'Без оборудования';

-- 20260716131000_add_gravitron_exercises.sql
INSERT INTO exercise_library (
  id, trainer_id, name, muscle_group, category, equipment, pattern, goal, notes, is_custom
)
SELECT seed.id, NULL, seed.name, seed.muscle_group, seed.category, seed.equipment,
  seed.pattern, seed.goal, seed.notes, false
FROM (
  VALUES
    (
      '22222222-2222-2222-2222-222222222234'::uuid,
      'Подтягивания в гравитроне', 'Спина', 'Силовое', 'Гравитрон', 'тяга', 'сила',
      'Сложность: средняя. Установи противовес, встань коленями или стопами на платформу и возьмись за перекладину хватом немного шире плеч. Опусти плечи, сведи лопатки и подтяни грудь к перекладине без раскачивания. Подконтрольно вернись вниз, сохраняя напряжение мышц спины. Основные работающие мышцы: широчайшие мышцы спины, ромбовидные, трапециевидные и бицепсы.'
    ),
    (
      '22222222-2222-2222-2222-222222222235'::uuid,
      'Отжимания на брусьях в гравитроне', 'Грудь', 'Силовое', 'Гравитрон', 'толчок', 'сила',
      'Сложность: средняя. Установи противовес, прими устойчивое положение на платформе и выпрями руки на брусьях. Слегка наклони корпус вперёд, плавно опустись до комфортной глубины, направляя локти назад. Выжми себя вверх без рывка и полного расслабления в верхней точке. Основные работающие мышцы: большие грудные, трицепсы и передние пучки дельтовидных мышц.'
    )
) AS seed(id, name, muscle_group, category, equipment, pattern, goal, notes)
WHERE NOT EXISTS (
  SELECT 1 FROM exercise_library existing
  WHERE lower(btrim(existing.name)) = lower(btrim(seed.name))
)
ON CONFLICT (id) DO NOTHING;

-- 20260718120000_add_exercise_variations.sql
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

/* 20260723120000_remove_upper_body_dumbbell_grip.sql */
UPDATE exercise_library
SET variation_type = 'none',
    updated_at = now()
WHERE equipment = 'Гантели'
  AND variation_type = 'grip_width'
  AND muscle_group NOT IN (
    'Ноги',
    'Ягодичные',
    'Приводящие',
    'Икры',
    'Бицепс бедра',
    'Квадрицепс'
  );

