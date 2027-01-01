-- AUTO-GENERATED FILE. DO NOT EDIT.
-- Canonical source: supabase/migrations/*.sql
-- Generate: npm.cmd run db:bundle
-- Verify: npm.cmd run check:db-migrations
--
-- DEPLOYMENT SAFETY
-- 1. This bundle is only a convenience artifact for an EMPTY/NEW Supabase database.
-- 2. NEVER rerun the complete history on an existing or production database.
-- 3. Existing databases must apply only migrations not yet recorded in migration history.
-- 4. Historical data-repair migrations can update or delete data by design.
-- 5. This file intentionally does not wrap or rewrite the source migrations.
-- 6. Manual SQL Editor execution does not automatically record Supabase migration versions.

-- ============================================================================
-- Migration: 20260526000000_initial_schema.sql
-- Position: 01/51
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
-- Position: 02/51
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
-- Position: 03/51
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
-- Position: 04/51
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
-- Position: 05/51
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
-- Position: 06/51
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
-- Position: 07/51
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
-- Position: 08/51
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
-- Position: 09/51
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
-- Position: 10/51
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
-- Position: 11/51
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
-- Position: 12/51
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

-- ============================================================================
-- Migration: 20260705160000_create_trainer_profile_on_auth_signup.sql
-- Position: 13/51
-- ============================================================================

/*
  # Create trainer profile on auth signup

  Ensures every Supabase Auth user gets an isolated trainer profile row whose
  primary key is the same value as auth.uid(). Optional contact fields stay
  empty by default.
*/

CREATE OR REPLACE FUNCTION public.create_trainer_profile_for_auth_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  trainer_first_name text := COALESCE(NULLIF(btrim(NEW.raw_user_meta_data->>'first_name'), ''), '');
  trainer_last_name text := COALESCE(NULLIF(btrim(NEW.raw_user_meta_data->>'last_name'), ''), '');
  trainer_full_name text := btrim(concat_ws(' ', trainer_first_name, trainer_last_name));
BEGIN
  INSERT INTO public.trainer_profiles (
    id,
    email,
    first_name,
    last_name,
    full_name,
    phone,
    city,
    bio
  )
  VALUES (
    NEW.id,
    COALESCE(NEW.email, ''),
    trainer_first_name,
    trainer_last_name,
    trainer_full_name,
    '',
    '',
    ''
  )
  ON CONFLICT (id) DO UPDATE
  SET
    email = EXCLUDED.email,
    first_name = EXCLUDED.first_name,
    last_name = EXCLUDED.last_name,
    full_name = EXCLUDED.full_name,
    updated_at = now();

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS create_trainer_profile_on_auth_user ON auth.users;
CREATE TRIGGER create_trainer_profile_on_auth_user
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.create_trainer_profile_for_auth_user();

INSERT INTO public.trainer_profiles (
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
  COALESCE(NULLIF(btrim(auth_user.raw_user_meta_data->>'first_name'), ''), ''),
  COALESCE(NULLIF(btrim(auth_user.raw_user_meta_data->>'last_name'), ''), ''),
  btrim(concat_ws(
    ' ',
    COALESCE(NULLIF(btrim(auth_user.raw_user_meta_data->>'first_name'), ''), ''),
    COALESCE(NULLIF(btrim(auth_user.raw_user_meta_data->>'last_name'), ''), '')
  )),
  '',
  '',
  ''
FROM auth.users AS auth_user
WHERE NOT EXISTS (
  SELECT 1
  FROM public.trainer_profiles AS profile
  WHERE profile.id = auth_user.id
);

-- ============================================================================
-- Migration: 20260706120000_delete_trainer_account_rpc.sql
-- Position: 14/51
-- ============================================================================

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

-- ============================================================================
-- Migration: 20260706121000_repair_seed_cyrillic_text.sql
-- Position: 15/51
-- ============================================================================

/*
  # Repair seed Cyrillic text

  Rewrites known global exercise/template seed rows with proper UTF-8 Russian
  text so existing databases stop serving mojibake descriptions.
*/

UPDATE exercise_library AS exercise
SET
  name = seed.name,
  muscle_group = seed.muscle_group,
  category = seed.category,
  equipment = seed.equipment,
  pattern = seed.pattern,
  goal = seed.goal
FROM (
  VALUES
    ('22222222-2222-2222-2222-222222222201'::uuid, 'Жим лёжа', 'Грудь', 'Жим', 'Штанга', 'жим', 'сила'),
    ('22222222-2222-2222-2222-222222222202'::uuid, 'Жим на наклонной скамье', 'Грудь', 'Жим', 'Штанга', 'жим', 'гипертрофия'),
    ('22222222-2222-2222-2222-222222222203'::uuid, 'Жим гантелей лёжа', 'Грудь', 'Жим', 'Гантели', 'жим', 'гипертрофия'),
    ('22222222-2222-2222-2222-222222222204'::uuid, 'Армейский жим', 'Плечи', 'Жим', 'Штанга', 'жим', 'сила'),
    ('22222222-2222-2222-2222-222222222205'::uuid, 'Жим гантелей сидя', 'Плечи', 'Жим', 'Гантели', 'жим', 'гипертрофия'),
    ('22222222-2222-2222-2222-222222222206'::uuid, 'Махи гантелей в стороны', 'Плечи', 'Жим', 'Гантели', 'разгибание', 'гипертрофия'),
    ('22222222-2222-2222-2222-222222222207'::uuid, 'Разгибания на блоке', 'Трицепс', 'Жим', 'Блок', 'разгибание', 'гипертрофия'),
    ('22222222-2222-2222-2222-222222222208'::uuid, 'Французский жим лёжа', 'Трицепс', 'Жим', 'Штанга', 'разгибание', 'гипертрофия'),
    ('22222222-2222-2222-2222-222222222209'::uuid, 'Приседания со штангой', 'Квадрицепс', 'Присед', 'Штанга', 'приседание', 'сила'),
    ('22222222-2222-2222-2222-222222222210'::uuid, 'Фронтальные приседания', 'Квадрицепс', 'Присед', 'Штанга', 'приседание', 'техника'),
    ('22222222-2222-2222-2222-222222222211'::uuid, 'Жим ногами', 'Квадрицепс', 'Присед', 'Тренажёр', 'приседание', 'гипертрофия'),
    ('22222222-2222-2222-2222-222222222212'::uuid, 'Румынская тяга', 'Бицепс бедра', 'Наклон', 'Штанга', 'наклон', 'гипертрофия'),
    ('22222222-2222-2222-2222-222222222213'::uuid, 'Сгибания ног', 'Бицепс бедра', 'Тяга', 'Тренажёр', 'сгибание', 'гипертрофия'),
    ('22222222-2222-2222-2222-222222222214'::uuid, 'Разгибания ног', 'Квадрицепс', 'Жим', 'Тренажёр', 'разгибание', 'реабилитация'),
    ('22222222-2222-2222-2222-222222222215'::uuid, 'Подъёмы на носки', 'Икры', 'Жим', 'Тренажёр', 'разгибание', 'гипертрофия'),
    ('22222222-2222-2222-2222-222222222216'::uuid, 'Становая тяга', 'Спина', 'Наклон', 'Штанга', 'наклон', 'сила'),
    ('22222222-2222-2222-2222-222222222217'::uuid, 'Тяга штанги в наклоне', 'Спина', 'Тяга', 'Штанга', 'тяга', 'сила'),
    ('22222222-2222-2222-2222-222222222218'::uuid, 'Вертикальная тяга', 'Спина', 'Тяга', 'Блок', 'тяга', 'гипертрофия'),
    ('22222222-2222-2222-2222-222222222219'::uuid, 'Горизонтальная тяга', 'Спина', 'Тяга', 'Блок', 'тяга', 'гипертрофия'),
    ('22222222-2222-2222-2222-222222222220'::uuid, 'Подтягивания', 'Спина', 'Тяга', 'Свой вес', 'тяга', 'сила'),
    ('22222222-2222-2222-2222-222222222221'::uuid, 'Сгибания рук со штангой', 'Бицепс', 'Тяга', 'Штанга', 'сгибание', 'гипертрофия'),
    ('22222222-2222-2222-2222-222222222222'::uuid, 'Молотки', 'Бицепс', 'Тяга', 'Гантели', 'сгибание', 'гипертрофия')
) AS seed(id, name, muscle_group, category, equipment, pattern, goal)
WHERE exercise.id = seed.id;

UPDATE workout_templates AS template
SET
  name = seed.name,
  description = seed.description,
  category = seed.category,
  is_global = true,
  trainer_id = NULL
FROM (
  VALUES
    ('11111111-1111-1111-1111-111111111101'::uuid, 'Fullbody', 'Полная тренировка всего тела. Идеально для начинающих и поддержания формы.', 'Fullbody'),
    ('11111111-1111-1111-1111-111111111102'::uuid, 'Split 1', 'Сплит-система вариант 1: грудь, трицепс и плечи.', 'Split'),
    ('11111111-1111-1111-1111-111111111103'::uuid, 'Split 2', 'Сплит-система вариант 2: спина и бицепс.', 'Split'),
    ('11111111-1111-1111-1111-111111111104'::uuid, 'Split 3', 'Сплит-система вариант 3: ноги и пресс.', 'Split'),
    ('11111111-1111-1111-1111-111111111105'::uuid, 'Upper', 'Верх тела: грудь, спина, плечи и руки. Отлично для развития торса.', 'Upper'),
    ('11111111-1111-1111-1111-111111111106'::uuid, 'Lower', 'Низ тела: квадрицепс, бицепс бедра, ягодицы, икры и пресс.', 'Lower'),
    ('11111111-1111-1111-1111-111111111107'::uuid, 'Push Pull Legs', 'Классическая схема: день жимов, день тяг и день ног.', 'Push Pull Legs')
) AS seed(id, name, description, category)
WHERE template.id = seed.id;

-- ============================================================================
-- Migration: 20260707190000_seed_global_template_exercises.sql
-- Position: 16/51
-- ============================================================================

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

-- ============================================================================
-- Migration: 20260710160000_add_glute_and_expanded_exercise_pool.sql
-- Position: 17/51
-- ============================================================================

/*
  # Add glute group and expanded exercise pool

  Adds the new "Ягодичные" muscle group through global exercise rows, inserts
  the agreed ready-made exercises, and moves existing Romanian/deadlift seed
  exercises into the glute section.
*/

UPDATE exercise_library
SET
  muscle_group = 'Ягодичные',
  category = 'Силовое',
  updated_at = now()
WHERE id IN (
  '22222222-2222-2222-2222-222222222212'::uuid,
  '22222222-2222-2222-2222-222222222216'::uuid
)
OR name IN ('Румынская тяга', 'Становая тяга');

INSERT INTO exercise_library (
  id,
  trainer_id,
  name,
  muscle_group,
  category,
  equipment,
  pattern,
  goal,
  notes,
  is_custom
)
VALUES
  (
    '22222222-2222-2222-2222-222222222223',
    NULL,
    'Сгибание рук с гантелями (супинация)',
    'Бицепс',
    'Силовое',
    'Гантели',
    'сгибание',
    'сила',
    'Сложность: средняя. Техника: подъём с супинацией, завершение разворота к середине движения.',
    false
  ),
  (
    '22222222-2222-2222-2222-222222222224',
    NULL,
    'Экстензия на бицепс бедра',
    'Бицепс бедра',
    'Силовое',
    'Скамья',
    'разгибание',
    'сила',
    'Сложность: средняя/выше средней. Техника: опускание корпуса на скамье до натяжения, подъём усилием бицепса бедра.',
    false
  ),
  (
    '22222222-2222-2222-2222-222222222225',
    NULL,
    'Мёртвая тяга',
    'Бицепс бедра',
    'Силовое',
    'Штанга',
    'наклон',
    'сила',
    'Сложность: высокая. Техника: как румынская тяга, но с прямыми ногами.',
    false
  ),
  (
    '22222222-2222-2222-2222-222222222226',
    NULL,
    'Отжимания на брусьях',
    'Грудь',
    'Силовое',
    'Брусья',
    'жим',
    'сила',
    'Сложность: средняя. Техника: наклон вперёд, опускание и выжимание себя вверх.',
    false
  ),
  (
    '22222222-2222-2222-2222-222222222227',
    NULL,
    'Жим гантелей на наклонной скамье',
    'Грудь',
    'Силовое',
    'Наклонная скамья, гантели',
    'жим',
    'сила',
    'Сложность: высокая. Техника: опускание гантелей к груди, выжимание вверх.',
    false
  ),
  (
    '22222222-2222-2222-2222-222222222228',
    NULL,
    'Подъёмы на носки сидя',
    'Икры',
    'Силовое',
    'Тренажёр',
    'подъём',
    'сила',
    'Сложность: лёгкая. Техника: сидя, подъём пяток, сокращая икры. Акцент: камбаловидная мышца.',
    false
  ),
  (
    '22222222-2222-2222-2222-222222222229',
    NULL,
    'Махи на заднюю дельту',
    'Плечи',
    'Силовое',
    'Гантели',
    'разведение',
    'сила',
    'Сложность: средняя. Техника: наклон вперёд, разведение гантелей в стороны.',
    false
  ),
  (
    '22222222-2222-2222-2222-222222222230',
    NULL,
    'Тяга гантелей в наклоне на спину',
    'Спина',
    'Силовое',
    'Скамья, гантели',
    'тяга',
    'сила',
    'Сложность: высокая. Техника: одна рука и колено на скамье, тяга гантели к боку, опускание обратно.',
    false
  ),
  (
    '22222222-2222-2222-2222-222222222231',
    NULL,
    'Болгарские выпады',
    'Ягодичные',
    'Силовое',
    'Скамья, гантели',
    'выпад',
    'сила',
    'Сложность: высокая. Поставь одну ногу позади себя на скамью, вторую — перед собой. Сохраняя нейтральное положение корпуса, опускайся вниз до комфортной глубины, затем поднимайся вверх, отталкиваясь передней ногой. Основной акцент — на работе ягодичных мышц. Колено опорной ноги должно двигаться естественно, без завала внутрь.',
    false
  ),
  (
    '22222222-2222-2222-2222-222222222232',
    NULL,
    'Зашагивания на платформу',
    'Ягодичные',
    'Силовое',
    'Тумба / Платформа / Лавка',
    'зашагивание',
    'сила',
    'Сложность: высокая. Поставь одну ногу на платформу подходящей высоты. Оттолкнись этой ногой и полностью подними корпус на платформу, не помогая второй ногой. Медленно вернись в исходное положение и повтори движение. Основное усилие должно выполняться за счёт ягодичных мышц и квадрицепса опорной ноги.',
    false
  ),
  (
    '22222222-2222-2222-2222-222222222233',
    NULL,
    'Ягодичный мостик',
    'Ягодичные',
    'Силовое',
    'Лавка',
    'мост',
    'сила',
    'Сложность: средняя. Размести верхнюю часть спины на лавке, стопы поставь на ширине плеч. Подними таз вверх, максимально сокращая ягодичные мышцы в верхней точке. Затем медленно опусти таз вниз, сохраняя контроль над движением. Во время выполнения сохраняй нейтральное положение позвоночника и не переразгибай поясницу.',
    false
  )
ON CONFLICT (id) DO UPDATE
SET
  trainer_id = EXCLUDED.trainer_id,
  name = EXCLUDED.name,
  muscle_group = EXCLUDED.muscle_group,
  category = EXCLUDED.category,
  equipment = EXCLUDED.equipment,
  pattern = EXCLUDED.pattern,
  goal = EXCLUDED.goal,
  notes = EXCLUDED.notes,
  is_custom = EXCLUDED.is_custom,
  updated_at = now();

-- ============================================================================
-- Migration: 20260713120000_archive_custom_exercises.sql
-- Position: 18/51
-- ============================================================================

ALTER TABLE exercise_library
  ADD COLUMN IF NOT EXISTS is_archived boolean NOT NULL DEFAULT false;

CREATE INDEX IF NOT EXISTS exercise_library_active_pool_idx
  ON exercise_library (trainer_id, is_archived, name);

-- ============================================================================
-- Migration: 20260716120000_add_trainer_hidden_exercises.sql
-- Position: 19/51
-- ============================================================================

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

-- ============================================================================
-- Migration: 20260716130000_default_exercise_equipment.sql
-- Position: 20/51
-- ============================================================================

/*
  # Default equipment for exercises

  Keeps existing meaningful equipment values intact and normalizes legacy empty
  or generic values used by custom exercises.
*/

UPDATE exercise_library
SET
  equipment = 'Без оборудования',
  updated_at = now()
WHERE equipment IS NULL
   OR btrim(equipment) = ''
   OR equipment = 'Другое';

ALTER TABLE exercise_library
  ALTER COLUMN equipment SET DEFAULT 'Без оборудования';

-- ============================================================================
-- Migration: 20260716131000_add_gravitron_exercises.sql
-- Position: 21/51
-- ============================================================================

/*
  # Add standard gravitron exercises

  Adds global exercises only when an exercise with the same case-insensitive
  name does not already exist.
*/

INSERT INTO exercise_library (
  id,
  trainer_id,
  name,
  muscle_group,
  category,
  equipment,
  pattern,
  goal,
  notes,
  is_custom
)
SELECT
  seed.id,
  NULL,
  seed.name,
  seed.muscle_group,
  seed.category,
  seed.equipment,
  seed.pattern,
  seed.goal,
  seed.notes,
  false
FROM (
  VALUES
    (
      '22222222-2222-2222-2222-222222222234'::uuid,
      'Подтягивания в гравитроне',
      'Спина',
      'Силовое',
      'Гравитрон',
      'тяга',
      'сила',
      'Сложность: средняя. Установи противовес, встань коленями или стопами на платформу и возьмись за перекладину хватом немного шире плеч. Опусти плечи, сведи лопатки и подтяни грудь к перекладине без раскачивания. Подконтрольно вернись вниз, сохраняя напряжение мышц спины. Основные работающие мышцы: широчайшие мышцы спины, ромбовидные, трапециевидные и бицепсы.'
    ),
    (
      '22222222-2222-2222-2222-222222222235'::uuid,
      'Отжимания на брусьях в гравитроне',
      'Грудь',
      'Силовое',
      'Гравитрон',
      'толчок',
      'сила',
      'Сложность: средняя. Установи противовес, прими устойчивое положение на платформе и выпрями руки на брусьях. Слегка наклони корпус вперёд, плавно опустись до комфортной глубины, направляя локти назад. Выжми себя вверх без рывка и полного расслабления в верхней точке. Основные работающие мышцы: большие грудные, трицепсы и передние пучки дельтовидных мышц.'
    )
) AS seed(id, name, muscle_group, category, equipment, pattern, goal, notes)
WHERE NOT EXISTS (
  SELECT 1
  FROM exercise_library existing
  WHERE lower(btrim(existing.name)) = lower(btrim(seed.name))
)
ON CONFLICT (id) DO NOTHING;

-- ============================================================================
-- Migration: 20260718120000_add_exercise_variations.sql
-- Position: 22/51
-- ============================================================================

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

-- ============================================================================
-- Migration: 20260723120000_remove_upper_body_dumbbell_grip.sql
-- Position: 23/51
-- ============================================================================

/*
  Grip width is not a useful technique parameter for upper-body dumbbell
  exercises because each hand moves independently. Existing set history is
  intentionally preserved; only the exercise selector is disabled.
*/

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

-- ============================================================================
-- Migration: 20260729120000_expand_standard_exercise_library_to_200.sql
-- Position: 24/51
-- ============================================================================

/*
  Expand the global exercise pool from 35 to 200 entries.

  The seed keeps AI-relevant metadata in dedicated columns and in a compact,
  structured notes string: target, movement pattern, primary muscle group,
  technique cue and safety tags. Existing rows are never duplicated by name.
*/

WITH raw(seed_no, row_data) AS (
  VALUES
    (1, 'Жим в тренажёре на грудь|Грудь|Тренажёр|жим|гипертрофия|fixed_machine,supported_seated|none'),
    (2, 'Жим в хаммере на грудь|Грудь|Тренажёр|жим|гипертрофия|fixed_machine,supported_seated|none'),
    (3, 'Жим в хаммере на наклонной скамье|Грудь|Тренажёр|жим|верх груди|fixed_machine,supported_seated|none'),
    (4, 'Жим штанги на скамье с отрицательным наклоном|Грудь|Штанга|жим|низ груди|heavy_free_weight,high_bracing_demand|grip_width'),
    (5, 'Жим гантелей на скамье с отрицательным наклоном|Грудь|Гантели|жим|низ груди|supported_lying,strong_grip|none'),
    (6, 'Жим гантелей лёжа на полу|Грудь|Гантели|жим|грудь и трицепс|supported_lying,neutral_grip|none'),
    (7, 'Жим штанги лёжа в Смите|Грудь|Тренажёр|жим|сила и гипертрофия|fixed_machine,supported_lying|grip_width'),
    (8, 'Жим штанги на наклонной скамье в Смите|Грудь|Тренажёр|жим|верх груди|fixed_machine,supported_lying|grip_width'),
    (9, 'Жим одной рукой в кроссовере|Грудь|Блок|жим|грудь и стабилизация|supported_seated|none'),
    (10, 'Кроссовер стоя|Грудь|Блок|сведение|гипертрофия|shoulder_adduction|none'),
    (11, 'Кроссовер снизу вверх|Грудь|Блок|сведение|верх груди|shoulder_adduction|none'),
    (12, 'Кроссовер сверху вниз|Грудь|Блок|сведение|низ груди|shoulder_adduction|none'),
    (13, 'Сведение рук в тренажёре бабочка|Грудь|Тренажёр|сведение|изоляция груди|fixed_machine,supported_seated|none'),
    (14, 'Жим гантелей с прижатием друг к другу|Грудь|Гантели|жим|внутренняя часть груди|supported_lying,neutral_grip|none'),
    (15, 'Отжимания от возвышения|Грудь|Без оборудования|жим|облегчённая нагрузка|wrist_extension_load,scapular_control|none'),

    (16, 'Тяга Т-грифа с упором грудью|Спина|Тренажёр|тяга|толщина спины|fixed_machine,supported_seated|grip_width'),
    (17, 'Тяга гантелей лёжа грудью на наклонной скамье|Спина|Гантели|тяга|толщина спины|supported_lying,strong_grip|none'),
    (18, 'Тяга горизонтального блока с упором грудью|Спина|Блок|тяга|середина спины|supported_seated,neutral_grip|grip_width'),
    (19, 'Тяга горизонтального блока одной рукой|Спина|Блок|тяга|широчайшие и лопатка|supported_seated|none'),
    (20, 'Тяга верхнего блока нейтральным хватом|Спина|Блок|тяга|широчайшие|supported_seated,neutral_grip|grip_width'),
    (21, 'Тяга верхнего блока обратным хватом|Спина|Блок|тяга|широчайшие и бицепс|supported_seated,strong_grip|grip_width'),
    (22, 'Тяга верхнего блока широким хватом к груди|Спина|Блок|тяга|ширина спины|supported_seated,strong_grip|grip_width'),
    (23, 'Тяга прямыми руками на блоке|Спина|Блок|тяга|изоляция широчайших|supported_seated|grip_width'),
    (24, 'Пуловер в тренажёре|Спина|Тренажёр|тяга|широчайшие|fixed_machine,supported_seated,deep_shoulder_extension|none'),
    (25, 'Подтягивания нейтральным хватом|Спина|Без оборудования|тяга|широчайшие и бицепс|strong_grip,overhead_position|grip_width'),
    (26, 'Подтягивания обратным хватом|Спина|Без оборудования|тяга|широчайшие и бицепс|strong_grip,overhead_position|grip_width'),
    (27, 'Австралийские подтягивания|Спина|Без оборудования|тяга|середина спины|strong_grip,scapular_control|grip_width'),
    (28, 'Тяга штанги к поясу в Смите|Спина|Тренажёр|тяга|толщина спины|fixed_machine,unsupported_bent_position|grip_width'),
    (29, 'Тяга лэндмайн одной рукой|Спина|Штанга|тяга|широчайшие|strong_grip,unsupported_bent_position|none'),
    (30, 'Высокая тяга в тренажёре|Спина|Тренажёр|тяга|верх спины|fixed_machine,supported_seated|grip_width'),
    (31, 'Низкая тяга в тренажёре|Спина|Тренажёр|тяга|широчайшие|fixed_machine,supported_seated|grip_width'),
    (32, 'Тяга каната к груди сидя|Спина|Блок|тяга|ромбовидные и задняя дельта|supported_seated,neutral_grip|grip_width'),
    (33, 'Тяга блока к поясу узким параллельным хватом|Спина|Блок|тяга|широчайшие|supported_seated,neutral_grip|grip_width'),
    (34, 'Тяга блока к поясу широким хватом|Спина|Блок|тяга|верх спины|supported_seated,strong_grip|grip_width'),
    (35, 'Лопаточные подтягивания|Спина|Без оборудования|тяга|контроль лопаток|strong_grip,scapular_control|grip_width'),

    (36, 'Жим гантелей сидя нейтральным хватом|Плечи|Гантели|жим|передняя и средняя дельта|supported_seated,neutral_grip,overhead_load|none'),
    (37, 'Жим в тренажёре на плечи|Плечи|Тренажёр|жим|дельтовидные|fixed_machine,supported_seated,overhead_load|none'),
    (38, 'Жим Арнольда сидя|Плечи|Гантели|жим|дельтовидные|supported_seated,overhead_load|none'),
    (39, 'Жим одной рукой на блоке вверх|Плечи|Блок|жим|дельтовидные и стабилизация|supported_seated,overhead_load|none'),
    (40, 'Махи гантелей в стороны сидя|Плечи|Гантели|разведение|средняя дельта|supported_seated|none'),
    (41, 'Махи одной рукой на нижнем блоке|Плечи|Блок|разведение|средняя дельта|supported_seated|none'),
    (42, 'Махи в стороны в тренажёре|Плечи|Тренажёр|разведение|средняя дельта|fixed_machine,supported_seated|none'),
    (43, 'Обратная бабочка|Плечи|Тренажёр|разведение|задняя дельта|fixed_machine,supported_seated,scapular_control|none'),
    (44, 'Разведение рук на блоках на заднюю дельту|Плечи|Блок|разведение|задняя дельта|scapular_control|none'),
    (45, 'Тяга каната к лицу|Плечи|Блок|тяга|задняя дельта и ротаторы|neutral_grip,scapular_control|grip_width'),
    (46, 'Подъём гантелей перед собой сидя|Плечи|Гантели|подъём|передняя дельта|supported_seated|none'),
    (47, 'Подъём гантелей перед собой поочерёдно|Плечи|Гантели|подъём|передняя дельта|strong_grip|none'),
    (48, 'Y-подъёмы лёжа на наклонной скамье|Плечи|Гантели|подъём|нижняя трапеция и плечи|supported_lying,scapular_control|none'),
    (49, 'Внешняя ротация плеча на блоке|Плечи|Блок|вращение|ротаторная манжета|controlled_range|none'),
    (50, 'Внешняя ротация плеча лёжа с гантелью|Плечи|Гантели|вращение|ротаторная манжета|supported_lying,controlled_range|none'),

    (51, 'Сгибания рук на скамье Скотта со штангой|Бицепс|Штанга|сгибание|бицепс|supported_seated,strong_grip|none'),
    (52, 'Сгибания рук на скамье Скотта с гантелью|Бицепс|Гантели|сгибание|бицепс|supported_seated,strong_grip|none'),
    (53, 'Сгибания рук в тренажёре|Бицепс|Тренажёр|сгибание|бицепс|fixed_machine,supported_seated|none'),
    (54, 'Сгибания рук на нижнем блоке|Бицепс|Блок|сгибание|бицепс|supported_seated|none'),
    (55, 'Сгибания рук с канатом на блоке|Бицепс|Блок|сгибание|бицепс и брахиалис|neutral_grip|none'),
    (56, 'Концентрированные сгибания с гантелью|Бицепс|Гантели|сгибание|бицепс|supported_seated,strong_grip|none'),
    (57, 'Сгибания рук на наклонной скамье|Бицепс|Гантели|сгибание|длинная головка бицепса|supported_seated,strong_grip|none'),
    (58, 'Паучьи сгибания с гантелями|Бицепс|Гантели|сгибание|бицепс|supported_lying,strong_grip|none'),
    (59, 'Обратные сгибания рук со штангой|Бицепс|Штанга|сгибание|брахиалис и предплечья|strong_grip|none'),
    (60, 'Сгибания Зоттмана|Бицепс|Гантели|сгибание|бицепс и предплечья|strong_grip|none'),

    (61, 'Разгибания рук на блоке с канатом|Трицепс|Блок|разгибание|трицепс|neutral_grip|none'),
    (62, 'Разгибания рук на блоке обратным хватом|Трицепс|Блок|разгибание|трицепс|strong_grip|none'),
    (63, 'Разгибание руки на блоке одной рукой|Трицепс|Блок|разгибание|трицепс|controlled_range|none'),
    (64, 'Разгибания рук из-за головы с канатом|Трицепс|Блок|разгибание|длинная головка трицепса|neutral_grip,overhead_load|none'),
    (65, 'Французский жим с EZ-грифом лёжа|Трицепс|Штанга|разгибание|трицепс|straight_bar_elbow_extension,supported_lying|none'),
    (66, 'Французский жим с гантелями нейтральным хватом|Трицепс|Гантели|разгибание|трицепс|neutral_grip,supported_lying|none'),
    (67, 'Разгибание руки с гантелью из-за головы сидя|Трицепс|Гантели|разгибание|длинная головка трицепса|supported_seated,overhead_load|none'),
    (68, 'Жим узким хватом в Смите|Трицепс|Тренажёр|жим|трицепс и грудь|fixed_machine,supported_lying|grip_width'),
    (69, 'Отжимания узким хватом от возвышения|Трицепс|Без оборудования|жим|трицепс|wrist_extension_load|none'),
    (70, 'Разгибания рук в тренажёре|Трицепс|Тренажёр|разгибание|трицепс|fixed_machine,supported_seated|none'),

    (71, 'Гакк-приседания|Квадрицепс|Тренажёр|приседание|квадрицепс|fixed_machine,deep_knee_flexion,high_bracing_demand|stance_width'),
    (72, 'Приседания в Смите|Квадрицепс|Тренажёр|приседание|квадрицепс и ягодичные|fixed_machine,axial_load,deep_knee_flexion|stance_width'),
    (73, 'Приседания на ящик|Квадрицепс|Штанга|приседание|квадрицепс и контроль глубины|axial_load,heavy_free_weight|stance_width'),
    (74, 'Кубковые приседания|Квадрицепс|Гантели|приседание|квадрицепс и ягодичные|high_bracing_demand|stance_width'),
    (75, 'Полуприседы с собственным весом|Квадрицепс|Без оборудования|приседание|квадрицепс|controlled_range|stance_width'),
    (76, 'Приседания на стул|Квадрицепс|Без оборудования|приседание|квадрицепс и бытовая сила|controlled_range|stance_width'),
    (77, 'Сплит-приседания на месте|Квадрицепс|Гантели|выпад|квадрицепс и ягодичные|deep_knee_flexion,strong_grip|stance_width'),
    (78, 'Сплит-приседания в Смите|Квадрицепс|Тренажёр|выпад|квадрицепс и ягодичные|fixed_machine,deep_knee_flexion|stance_width'),
    (79, 'Выпады вперёд|Квадрицепс|Гантели|выпад|квадрицепс и ягодичные|dynamic_lunge,deep_knee_flexion|stance_width'),
    (80, 'Выпады назад|Квадрицепс|Гантели|выпад|квадрицепс и ягодичные|dynamic_lunge,deep_knee_flexion|stance_width'),
    (81, 'Выпады в ходьбе|Квадрицепс|Гантели|выпад|квадрицепс и ягодичные|dynamic_lunge,impact|stance_width'),
    (82, 'Жим ногами горизонтальный|Квадрицепс|Тренажёр|приседание|квадрицепс|fixed_machine,supported_seated,high_bracing_demand|stance_width'),
    (83, 'Жим ногами одной ногой|Квадрицепс|Тренажёр|приседание|квадрицепс и контроль сторон|fixed_machine,supported_seated|stance_width'),
    (84, 'Разгибания ног поочерёдно|Квадрицепс|Тренажёр|разгибание|квадрицепс|fixed_machine,open_chain_knee_extension|none'),
    (85, 'Удержание стульчика у стены|Квадрицепс|Без оборудования|стабилизация|изометрия квадрицепса|long_isometric|stance_width'),

    (86, 'Сгибания ног лёжа|Бицепс бедра|Тренажёр|сгибание|бицепс бедра|fixed_machine,supported_lying|none'),
    (87, 'Сгибания ног сидя|Бицепс бедра|Тренажёр|сгибание|бицепс бедра|fixed_machine,supported_seated|none'),
    (88, 'Сгибание ноги стоя в тренажёре|Бицепс бедра|Тренажёр|сгибание|бицепс бедра|fixed_machine|none'),
    (89, 'Румынская тяга с гантелями|Бицепс бедра|Гантели|наклон|бицепс бедра и ягодичные|loaded_hinge,high_bracing_demand|stance_width'),
    (90, 'Румынская тяга на одной ноге|Бицепс бедра|Гантели|наклон|бицепс бедра и баланс|loaded_hinge,unstable_surface|stance_width'),
    (91, 'Румынская тяга в Смите|Бицепс бедра|Тренажёр|наклон|бицепс бедра и ягодичные|fixed_machine,loaded_hinge|stance_width'),
    (92, 'Гудморнинг со штангой|Бицепс бедра|Штанга|наклон|задняя цепь|axial_load,loaded_hinge,unsupported_bent_position|stance_width'),
    (93, 'Гудморнинг в Смите|Бицепс бедра|Тренажёр|наклон|задняя цепь|fixed_machine,axial_load,loaded_hinge|stance_width'),
    (94, 'Нордические сгибания|Бицепс бедра|Без оборудования|сгибание|эксцентрическая сила бицепса бедра|high_tendon_load|none'),
    (95, 'Сгибания ног с фитболом|Бицепс бедра|Без оборудования|сгибание|бицепс бедра и кор|unstable_surface,supported_lying|none'),
    (96, 'Сгибания ног на скользящей опоре|Бицепс бедра|Без оборудования|сгибание|бицепс бедра и кор|supported_lying|none'),
    (97, 'Обратная гиперэкстензия|Бицепс бедра|Тренажёр|разгибание|задняя цепь|fixed_machine,spinal_extension|none'),

    (98, 'Хип-траст со штангой|Ягодичные|Штанга|мост|ягодичные|supported_lying,high_bracing_demand|stance_width'),
    (99, 'Хип-траст в Смите|Ягодичные|Тренажёр|мост|ягодичные|fixed_machine,supported_lying|stance_width'),
    (100, 'Хип-траст в тренажёре|Ягодичные|Тренажёр|мост|ягодичные|fixed_machine,supported_lying|stance_width'),
    (101, 'Ягодичный мост с гантелью|Ягодичные|Гантели|мост|ягодичные|supported_lying|stance_width'),
    (102, 'Ягодичный мост на одной ноге|Ягодичные|Без оборудования|мост|ягодичные и контроль сторон|supported_lying,unstable_surface|stance_width'),
    (103, 'Отведение ног сидя в тренажёре|Ягодичные|Тренажёр|отведение|средняя ягодичная|fixed_machine,supported_seated|none'),
    (104, 'Отведение ноги назад в кроссовере|Ягодичные|Блок|отведение|большая ягодичная|supported_seated|none'),
    (105, 'Отведение ноги в сторону в кроссовере|Ягодичные|Блок|отведение|средняя ягодичная|supported_seated|none'),
    (106, 'Отведение ноги лёжа на боку|Ягодичные|Без оборудования|отведение|средняя ягодичная|supported_lying|none'),
    (107, 'Ракушка лёжа на боку|Ягодичные|Без оборудования|отведение|средняя ягодичная и ротаторы|supported_lying|none'),
    (108, 'Зашагивания на низкую платформу|Ягодичные|Гантели|выпад|ягодичные и квадрицепс|dynamic_lunge,strong_grip|stance_width'),
    (109, 'Выпады реверанс|Ягодичные|Гантели|выпад|ягодичные|dynamic_lunge,deep_knee_flexion|stance_width'),
    (110, 'Сумо-приседания с гантелью|Ягодичные|Гантели|приседание|ягодичные и приводящие|deep_knee_flexion,high_bracing_demand|stance_width'),
    (111, 'Становая тяга сумо|Ягодичные|Штанга|наклон|ягодичные и приводящие|heavy_free_weight,loaded_hinge,high_bracing_demand|stance_width'),
    (112, 'Тяга каната между ног|Ягодичные|Блок|наклон|ягодичные и задняя цепь|loaded_hinge|stance_width'),

    (113, 'Подъёмы на носки стоя в тренажёре|Икры|Тренажёр|подъём|икроножная мышца|fixed_machine,standing_calf_load|none'),
    (114, 'Подъёмы на носки в Смите|Икры|Тренажёр|подъём|икроножная мышца|fixed_machine,standing_calf_load|none'),
    (115, 'Подъёмы на носки в жиме ногами|Икры|Тренажёр|подъём|икроножная мышца|fixed_machine,supported_lying|none'),
    (116, 'Подъёмы на носок одной ногой|Икры|Без оборудования|подъём|икроножная мышца|standing_calf_load,unstable_surface|none'),
    (117, 'Ослиные подъёмы на носки|Икры|Тренажёр|подъём|икроножная мышца|fixed_machine,unsupported_bent_position|none'),
    (118, 'Подъёмы носков сидя|Икры|Без оборудования|подъём|передняя большеберцовая|supported_seated|none'),
    (119, 'Подъёмы носков у стены|Икры|Без оборудования|подъём|передняя большеберцовая|supported_seated|none'),
    (120, 'Инверсия стопы на нижнем блоке|Икры|Блок|вращение|мышцы голени и стабилизация стопы|controlled_range|none'),

    (121, 'Приведение ног сидя в тренажёре|Приводящие|Тренажёр|приведение|приводящие мышцы|fixed_machine,supported_seated|none'),
    (122, 'Приведение ноги в кроссовере|Приводящие|Блок|приведение|приводящие мышцы|controlled_range|none'),
    (123, 'Приведение ноги лёжа на боку|Приводящие|Без оборудования|приведение|приводящие мышцы|supported_lying|none'),
    (124, 'Боковые выпады|Приводящие|Гантели|выпад|приводящие и ягодичные|dynamic_lunge,deep_knee_flexion|stance_width'),
    (125, 'Казачьи приседания|Приводящие|Без оборудования|приседание|приводящие и мобильность|deep_knee_flexion,extreme_range|stance_width'),
    (126, 'Сумо-приседания в Смите|Приводящие|Тренажёр|приседание|приводящие и ягодичные|fixed_machine,deep_knee_flexion|stance_width'),
    (127, 'Боковая планка Копенгаген|Приводящие|Без оборудования|стабилизация|приводящие и кор|long_isometric|none'),
    (128, 'Сведение ног с мячом лёжа|Приводящие|Без оборудования|приведение|приводящие мышцы|supported_lying,long_isometric|none'),

    (129, 'Планка на прямых руках|Пресс|Без оборудования|стабилизация|кор|long_isometric,wrist_extension_load|none'),
    (130, 'Боковая планка|Пресс|Без оборудования|стабилизация|косые мышцы и кор|long_isometric|none'),
    (131, 'Боковая планка с колен|Пресс|Без оборудования|стабилизация|косые мышцы и кор|controlled_core,long_isometric|none'),
    (132, 'Мёртвый жук|Пресс|Без оборудования|стабилизация|глубокие мышцы кора|controlled_core,supported_lying|none'),
    (133, 'Берд-дог|Пресс|Без оборудования|стабилизация|кор и контроль позвоночника|controlled_core|none'),
    (134, 'Жим Паллофа стоя|Пресс|Блок|стабилизация|анти-ротация|controlled_core|none'),
    (135, 'Жим Паллофа на коленях|Пресс|Блок|стабилизация|анти-ротация|controlled_core|none'),
    (136, 'Удержание корпуса hollow body|Пресс|Без оборудования|стабилизация|передняя цепь кора|long_isometric,high_bracing_demand|none'),
    (137, 'Скручивания на полу|Пресс|Без оборудования|скручивание|прямая мышца живота|spinal_flexion|none'),
    (138, 'Скручивания в тренажёре|Пресс|Тренажёр|скручивание|прямая мышца живота|fixed_machine,spinal_flexion|none'),
    (139, 'Скручивания на верхнем блоке|Пресс|Блок|скручивание|прямая мышца живота|spinal_flexion,high_bracing_demand|none'),
    (140, 'Обратные скручивания|Пресс|Без оборудования|скручивание|нижняя часть пресса|spinal_flexion,supported_lying|none'),
    (141, 'Подъём согнутых ног лёжа|Пресс|Без оборудования|подъём|нижняя часть пресса|supported_lying,high_bracing_demand|none'),
    (142, 'Подъём прямых ног лёжа|Пресс|Без оборудования|подъём|нижняя часть пресса|supported_lying,high_bracing_demand|none'),
    (143, 'Подъём коленей в висе|Пресс|Без оборудования|подъём|пресс и сгибатели бедра|hanging_leg_raise,strong_grip,high_bracing_demand|none'),
    (144, 'Подъём прямых ног в висе|Пресс|Без оборудования|подъём|пресс и сгибатели бедра|hanging_leg_raise,strong_grip,high_bracing_demand|none'),
    (145, 'Дровосек на верхнем блоке|Пресс|Блок|вращение|косые мышцы|spinal_rotation|none'),
    (146, 'Дровосек на нижнем блоке|Пресс|Блок|вращение|косые мышцы|spinal_rotation|none'),
    (147, 'Фермерская прогулка|Пресс|Гантели|перенос груза|кор и хват|strong_grip,axial_load,high_bracing_demand|none'),
    (148, 'Диафрагмальное дыхание лёжа|Пресс|Без оборудования|стабилизация|дыхание и глубокий кор|controlled_core,supported_lying|none'),

    (149, 'Ходьба на беговой дорожке|Кардио|Тренажёр|кардио|аэробная выносливость|low_impact_cardio|none'),
    (150, 'Ходьба на дорожке под уклоном|Кардио|Тренажёр|кардио|аэробная выносливость и ягодичные|low_impact_cardio|none'),
    (151, 'Лёгкий бег на дорожке|Кардио|Тренажёр|кардио|аэробная выносливость|impact|none'),
    (152, 'Спринт на дорожке|Кардио|Тренажёр|кардио|скорость и анаэробная выносливость|impact,high_intensity|none'),
    (153, 'Велотренажёр|Кардио|Тренажёр|кардио|аэробная выносливость|low_impact_cardio,supported_seated|none'),
    (154, 'Сайклинг с низким сопротивлением|Кардио|Тренажёр|кардио|восстановительное кардио|low_impact_cardio,supported_seated|none'),
    (155, 'Эллиптический тренажёр|Кардио|Тренажёр|кардио|аэробная выносливость|low_impact_cardio|none'),
    (156, 'Гребной тренажёр|Кардио|Тренажёр|кардио|общая выносливость|supported_seated,loaded_hinge|none'),
    (157, 'Степпер|Кардио|Тренажёр|кардио|выносливость ног|repeated_knee_flexion|none'),
    (158, 'Прыжки на скакалке|Кардио|Без оборудования|кардио|координация и выносливость|impact|none'),

    (159, 'Шраги с гантелями|Трапеция|Гантели|подъём|верх трапеции|strong_grip,axial_load|none'),
    (160, 'Шраги со штангой|Трапеция|Штанга|подъём|верх трапеции|strong_grip,heavy_free_weight,axial_load|grip_width'),
    (161, 'Шраги в Смите|Трапеция|Тренажёр|подъём|верх трапеции|fixed_machine,strong_grip|grip_width'),
    (162, 'Шраги на нижнем блоке|Трапеция|Блок|подъём|верх трапеции|strong_grip|grip_width'),
    (163, 'Шраги в тренажёре|Трапеция|Тренажёр|подъём|верх трапеции|fixed_machine|none'),
    (164, 'Подъём плеч лёжа грудью на скамье|Трапеция|Гантели|подъём|средняя трапеция|supported_lying,scapular_control|none'),
    (165, 'Сведение лопаток в тренажёре|Трапеция|Тренажёр|сведение|средняя и нижняя трапеция|fixed_machine,supported_seated,scapular_control|none')
),
seed AS (
  SELECT
    ('33333333-3333-4333-8333-' || lpad(seed_no::text, 12, '0'))::uuid AS id,
    split_part(row_data, '|', 1) AS name,
    split_part(row_data, '|', 2) AS muscle_group,
    split_part(row_data, '|', 3) AS equipment,
    split_part(row_data, '|', 4) AS pattern,
    split_part(row_data, '|', 5) AS goal,
    split_part(row_data, '|', 6) AS safety_tags,
    split_part(row_data, '|', 7) AS variation_type
  FROM raw
)
INSERT INTO exercise_library (
  id,
  trainer_id,
  name,
  muscle_group,
  category,
  equipment,
  pattern,
  goal,
  notes,
  variation_type,
  is_custom,
  is_archived
)
SELECT
  seed.id,
  NULL,
  seed.name,
  seed.muscle_group,
  CASE WHEN seed.muscle_group = 'Кардио' THEN 'Кардио' ELSE 'Силовое' END,
  seed.equipment,
  seed.pattern,
  seed.goal,
  concat(
    'AI: основная группа — ', seed.muscle_group,
    '; цель — ', seed.goal,
    '; паттерн — ', seed.pattern,
    '. Техника: контролируемая амплитуда, нейтральное положение суставов, выдох на усилии; индивидуально скорректировать под клиента. ',
    'Метки безопасности: ', seed.safety_tags, '.'
  ),
  seed.variation_type,
  false,
  false
FROM seed
WHERE NOT EXISTS (
  SELECT 1
  FROM exercise_library existing
  WHERE lower(btrim(existing.name)) = lower(btrim(seed.name))
)
ON CONFLICT (id) DO NOTHING;

-- ============================================================================
-- Migration: 20260809120000_add_feedback_and_admin_roles.sql
-- Position: 25/51
-- ============================================================================

/*
  # Feedback and administrator roles

  Keeps authorization roles outside editable trainer profiles. Regular users
  can create and read their own feedback. Only administrators can read all
  feedback and change its workflow status.
*/

CREATE TABLE IF NOT EXISTS public.user_roles (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  role text NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'admin')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS set_user_roles_updated_at ON public.user_roles;
CREATE TRIGGER set_user_roles_updated_at
  BEFORE UPDATE ON public.user_roles
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

INSERT INTO public.user_roles (user_id, role)
SELECT auth_user.id, 'user'
FROM auth.users AS auth_user
ON CONFLICT (user_id) DO NOTHING;

UPDATE public.user_roles AS user_role
SET role = 'admin', updated_at = now()
FROM auth.users AS auth_user
WHERE auth_user.id = user_role.user_id
  AND lower(auth_user.email) = lower('vlad06062001@mail.ru');

CREATE OR REPLACE FUNCTION public.create_default_user_role()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.user_roles (user_id, role)
  VALUES (NEW.id, 'user')
  ON CONFLICT (user_id) DO NOTHING;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS create_default_role_on_auth_user ON auth.users;
CREATE TRIGGER create_default_role_on_auth_user
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.create_default_user_role();

ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can read own role" ON public.user_roles;
CREATE POLICY "Users can read own role"
  ON public.user_roles
  FOR SELECT
  TO authenticated
  USING (user_id = auth.uid());

REVOKE ALL ON public.user_roles FROM anon, authenticated;
GRANT SELECT ON public.user_roles TO authenticated;

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.user_roles
    WHERE user_id = auth.uid()
      AND role = 'admin'
  );
$$;

REVOKE ALL ON FUNCTION public.is_admin() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_admin() TO authenticated;

CREATE TABLE IF NOT EXISTS public.feedback (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.trainer_profiles(id) ON DELETE CASCADE,
  type text NOT NULL CHECK (type IN ('bug', 'idea')),
  message text NOT NULL CHECK (char_length(btrim(message)) > 0),
  additional_context text,
  status text NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'in_progress', 'resolved')),
  source_screen text,
  technical_info jsonb NOT NULL DEFAULT '{}'::jsonb,
  attachment_url text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS feedback_status_created_idx
  ON public.feedback (status, created_at DESC);

CREATE INDEX IF NOT EXISTS feedback_user_created_idx
  ON public.feedback (user_id, created_at DESC);

DROP TRIGGER IF EXISTS set_feedback_updated_at ON public.feedback;
CREATE TRIGGER set_feedback_updated_at
  BEFORE UPDATE ON public.feedback
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.feedback ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can create own feedback" ON public.feedback;
CREATE POLICY "Users can create own feedback"
  ON public.feedback
  FOR INSERT
  TO authenticated
  WITH CHECK (user_id = auth.uid() AND status = 'new');

DROP POLICY IF EXISTS "Users can read own feedback" ON public.feedback;
CREATE POLICY "Users can read own feedback"
  ON public.feedback
  FOR SELECT
  TO authenticated
  USING (user_id = auth.uid() OR public.is_admin());

DROP POLICY IF EXISTS "Admins can update feedback" ON public.feedback;
CREATE POLICY "Admins can update feedback"
  ON public.feedback
  FOR UPDATE
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "Admins can read trainer profiles" ON public.trainer_profiles;
CREATE POLICY "Admins can read trainer profiles"
  ON public.trainer_profiles
  FOR SELECT
  TO authenticated
  USING (public.is_admin());

REVOKE ALL ON public.feedback FROM anon;
GRANT SELECT, INSERT, UPDATE ON public.feedback TO authenticated;

-- ============================================================================
-- Migration: 20260809150000_add_feedback_archive.sql
-- Position: 26/51
-- ============================================================================

/*
  # Archive processed feedback

  Keeps the admin inbox clean without deleting support history.
*/

ALTER TABLE public.feedback
  ADD COLUMN IF NOT EXISTS archived_at timestamptz;

CREATE INDEX IF NOT EXISTS feedback_inbox_created_idx
  ON public.feedback (created_at DESC)
  WHERE archived_at IS NULL;

-- ============================================================================
-- Migration: 20260809170000_add_custom_exercise_similarity.sql
-- Position: 27/51
-- ============================================================================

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

-- ============================================================================
-- Migration: 20260812120000_expand_system_exercise_library.sql
-- Position: 28/51
-- ============================================================================

/*
  # Expand the CoachFlow system exercise library

  Adds 94 reviewed global exercises after exact and semantic deduplication.
  Existing global and custom exercises, workouts, history and relationships are
  never updated or deleted. Re-running this migration is safe: both stable IDs
  and normalized Russian/English aliases protect against duplicate insertion.
*/

WITH raw(seed_no, row_data) AS (
  VALUES
    (1, 'Приседания с поясом|Квадрицепс|Тренажёр|приседание|квадрицепс и ягодичные|supported_upright,deep_knee_flexion|stance_width|Закрепить пояс, держать корпус вертикально и приседать до контролируемой глубины.|Belt Squat'),
    (2, 'Маятниковые приседания|Квадрицепс|Тренажёр|приседание|квадрицепс и ягодичные|fixed_machine,deep_knee_flexion|stance_width|Плотно прижать спину к опоре, вести колени по направлению стоп и плавно разогнуть ноги.|Pendulum Squat'),
    (3, 'Сисси-приседания|Квадрицепс|Без оборудования|приседание|квадрицепс|deep_knee_flexion,balance_demand|stance_width|Удерживая опору, вывести колени вперёд и отклонить корпус назад без сгибания в тазу.|Sissy Squat'),
    (4, 'Испанские приседания с резинкой|Квадрицепс|Резинка|приседание|квадрицепс|band_resistance,deep_knee_flexion|stance_width|Расположить ленту под коленями, сесть назад с вертикальным корпусом и разогнуть ноги.|Spanish Squat'),
    (5, 'Приседания «пистолет»|Квадрицепс|Без оборудования|приседание|квадрицепс и ягодичные|unilateral,balance_demand,deep_knee_flexion|stance_width|Приседать на одной ноге, удерживая вторую впереди и контролируя положение колена.|Pistol Squat~Single Leg Squat'),
    (6, 'Спуск с платформы одной ногой|Квадрицепс|Без оборудования|выпад|квадрицепс и контроль таза|unilateral,balance_demand,controlled_range|none|Медленно опустить свободную пятку к полу, сохраняя таз ровным и колено опорной ноги стабильным.|Step Down~Single Leg Step Down'),
    (7, 'Сплит-приседания с передней ногой на возвышении|Квадрицепс|Гантели|выпад|квадрицепс и ягодичные|unilateral,deep_knee_flexion,strong_grip|none|Поставить переднюю стопу на невысокую опору и опускаться вертикально в комфортной амплитуде.|Front Foot Elevated Split Squat'),
    (8, 'Обратные нордические разгибания|Квадрицепс|Без оборудования|разгибание ног|квадрицепс|deep_knee_flexion,controlled_range|none|Стоя на коленях, отклонить прямой корпус назад и вернуться усилием квадрицепсов.|Reverse Nordic Curl'),

    (9, 'Становая тяга с трэп-грифом|Бицепс бедра|Штанга|тазодоминантное движение|задняя цепь и квадрицепс|heavy_free_weight,axial_load,strong_grip|stance_width|Встать в центр грифа, создать жёсткий корпус и подняться одновременным разгибанием коленей и таза.|Trap Bar Deadlift~Hex Bar Deadlift'),
    (10, 'Становая тяга с гирей|Бицепс бедра|Гиря|тазодоминантное движение|задняя цепь|free_weight,high_bracing_demand|stance_width|Расположить гирю между стопами и поднять её разгибанием таза, сохраняя нейтральную спину.|Kettlebell Deadlift'),
    (11, 'Румынская тяга на нижнем блоке|Бицепс бедра|Блок|тазодоминантное движение|бицепс бедра и ягодичные|cable_resistance,high_bracing_demand|stance_width|Отвести таз назад с мягкими коленями и вернуться разгибанием таза без округления спины.|Cable Romanian Deadlift~Cable RDL'),
    (12, 'Гиперэкстензия под углом 45°|Бицепс бедра|Тренажёр|тазодоминантное движение|задняя цепь|supported_hinge,spinal_control|none|Сгибаться преимущественно в тазобедренных суставах и подниматься до нейтральной линии корпуса.|45 Degree Back Extension~45 Degree Hyperextension'),
    (13, 'Сгибание ноги на нижнем блоке лёжа|Бицепс бедра|Блок|сгибание ног|бицепс бедра|cable_resistance,supported_lying|none|Закрепить манжету на голени и согнуть колено без отрыва таза от опоры.|Lying Cable Leg Curl'),
    (14, 'Сгибание ног лёжа с резинкой|Бицепс бедра|Резинка|сгибание ног|бицепс бедра|band_resistance,supported_lying|none|Зафиксировать ленту, согнуть колени и медленно вернуть ноги, сохраняя таз неподвижным.|Banded Lying Leg Curl'),
    (15, 'Ягодичный мост «лягушка»|Ягодичные|Без оборудования|мост|ягодичные|supported_lying,hip_external_rotation|none|Соединить стопы, развести колени и поднять таз сокращением ягодичных без прогиба поясницы.|Frog Pump~Frog Bridge'),
    (16, 'Хип-траст на одной ноге|Ягодичные|Без оборудования|мост|ягодичные|unilateral,supported_upper_back|none|Опираясь лопатками на скамью, поднять таз одной ногой и удержать таз без разворота.|Single Leg Hip Thrust'),
    (17, 'Разгибание бедра на четвереньках с резинкой|Ягодичные|Резинка|разгибание бедра|ягодичные|band_resistance,quadruped|none|Из положения на четвереньках отвести бедро назад, не разворачивая таз и не прогибая поясницу.|Banded Donkey Kick'),

    (18, 'Боковая ходьба с резинкой|Отводящие|Резинка|отведение бедра|средняя ягодичная и отводящие|band_resistance,lateral_movement|none|Сохранять натяжение ленты и выполнять короткие шаги в сторону без раскачивания таза.|Lateral Band Walk'),
    (19, 'Ходьба «монстр» с резинкой|Отводящие|Резинка|отведение бедра|средняя ягодичная и отводящие|band_resistance,diagonal_movement|none|Двигаться диагональными шагами вперёд и назад, удерживая колени направленными наружу.|Monster Walk'),
    (20, 'Отведение ноги стоя с резинкой|Отводящие|Резинка|отведение бедра|отводящие мышцы бедра|band_resistance,balance_demand|none|Отвести прямую ногу в сторону без наклона корпуса и подконтрольно вернуть её.|Standing Band Hip Abduction'),
    (21, 'Боковая планка с отведением ноги|Отводящие|Без оборудования|антибоковое сгибание|отводящие и кор|unilateral,shoulder_support|none|Удерживать боковую планку и поднять верхнюю ногу без провисания таза.|Side Plank Hip Abduction'),
    (22, 'Сгибание бедра на нижнем блоке|Сгибатели бедра|Блок|сгибание бедра|сгибатели бедра|cable_resistance,balance_demand|none|Закрепить манжету на голени и поднять бедро вперёд без отклонения корпуса.|Cable Hip Flexion'),
    (23, 'Марш с резинкой на сгибатели бедра|Сгибатели бедра|Резинка|сгибание бедра|сгибатели бедра и стабилизация|band_resistance,unilateral_stability|none|Поочерёдно поднимать колени против ленты, сохраняя корпус и таз неподвижными.|Banded Psoas March~Banded Hip Flexor March'),
    (25, 'Подъёмы на носки сидя в Смите|Икры|Тренажёр|подъём на носки|камбаловидная мышца|fixed_machine,supported_seated|none|Разместить мягкую опору грифа над коленями и поднимать пятки через полную контролируемую амплитуду.|Smith Seated Calf Raise'),
    (26, 'Подъём на носок сидя одной ногой с гантелью|Икры|Гантели|подъём на носки|камбаловидная мышца|unilateral,supported_seated|none|Поставить носок на опору, расположить гантель над коленом и поднимать пятку одной ноги.|Single Leg Seated Calf Raise'),
    (27, 'Эверсия стопы на нижнем блоке|Икры|Блок|эверсия стопы|малоберцовые мышцы|cable_resistance,controlled_range|none|Закрепить манжету на передней части стопы и повернуть стопу наружу без движения колена.|Cable Foot Eversion~Cable Ankle Eversion'),

    (28, 'Отжимания от пола|Грудь|Без оборудования|горизонтальный жим|грудь и трицепс|wrist_extension_load,scapular_control|none|Сохранять прямую линию корпуса, опустить грудь между ладонями и выжать себя вверх.|Push Up~Push-Up'),
    (29, 'Отжимания с колен|Грудь|Без оборудования|горизонтальный жим|грудь и трицепс|wrist_extension_load,reduced_load|none|Опираясь на колени, удерживать корпус прямым от колен до головы и выполнить отжимание.|Knee Push Up~Modified Push Up'),
    (30, 'Отжимания с ногами на возвышении|Грудь|Без оборудования|горизонтальный жим|верх груди и плечи|wrist_extension_load,elevated_feet|none|Поставить стопы на опору и выполнить отжимание без провисания поясницы.|Decline Push Up~Feet Elevated Push Up'),
    (31, 'Разведение гантелей лёжа|Грудь|Гантели|сведение плеч|грудные мышцы|supported_lying,deep_shoulder_extension|none|С мягкими локтями развести гантели до комфортного растяжения и свести руки над грудью.|Dumbbell Fly~Dumbbell Chest Fly'),
    (32, 'Сведение рук на блоках лёжа|Грудь|Блок|сведение плеч|грудные мышцы|cable_resistance,supported_lying|none|Лёжа между блоками, свести рукояти над грудью по дуге и медленно развести руки.|Lying Cable Fly'),
    (33, 'Жим гантели лёжа одной рукой|Грудь|Гантели|горизонтальный жим|грудь и стабилизация|unilateral,supported_lying|none|Зафиксировать таз и корпус, опустить одну гантель к груди и выжать без разворота тела.|Single Arm Dumbbell Bench Press'),
    (34, 'Жим одной рукой в тренажёре на грудь|Грудь|Тренажёр|горизонтальный жим|грудь и стабилизация|fixed_machine,unilateral,supported_seated|none|Прижать спину к опоре и выжать рукоять одной рукой без разворота корпуса.|Single Arm Machine Chest Press'),
    (35, 'Жим от груди в петлях TRX|Грудь|TRX|горизонтальный жим|грудь и трицепс|suspension,core_stability|none|Наклонить прямой корпус вперёд, опустить грудь между рукоятями и выжать себя назад.|TRX Chest Press~Suspension Chest Press'),

    (36, 'Тяга верхнего блока одной рукой|Спина|Блок|вертикальная тяга|широчайшие|cable_resistance,unilateral,supported_seated|none|Опустить плечо и привести локоть одной руки к боку без разворота корпуса.|Single Arm Lat Pulldown'),
    (37, 'Тяга Пендли|Спина|Штанга|горизонтальная тяга|середина спины|heavy_free_weight,unsupported_bent_position|grip_width|Из фиксированного наклона тянуть штангу от пола к нижней части груди и опускать на пол.|Pendlay Row'),
    (38, 'Тяга штанги лёжа на скамье|Спина|Штанга|горизонтальная тяга|середина спины|supported_lying,strong_grip|grip_width|Лечь грудью на высокую скамью и тянуть штангу к её нижней поверхности без отрыва корпуса.|Seal Row~Prone Barbell Row'),
    (39, 'Тяга одной рукой в тренажёре|Спина|Тренажёр|горизонтальная тяга|широчайшие и середина спины|fixed_machine,unilateral,supported_seated|none|Сохранять грудь у опоры и тянуть рукоять локтем назад без поворота таза.|Single Arm Machine Row'),
    (40, 'Пуловер с гантелью|Спина|Гантели|вертикальная тяга|широчайшие и грудные|supported_lying,deep_shoulder_extension|none|Лёжа поперёк или вдоль скамьи, опустить гантель за голову и вернуть усилием широчайших.|Dumbbell Pullover'),
    (41, 'Горизонтальная тяга с резинкой|Спина|Резинка|горизонтальная тяга|середина спины|band_resistance,scapular_control|grip_width|Закрепить ленту перед собой и тянуть её к поясу, сводя лопатки без подъёма плеч.|Resistance Band Row~Standing Tubing Row'),
    (42, 'Тяга сверху с резинкой|Спина|Резинка|вертикальная тяга|широчайшие|band_resistance,overhead_position|grip_width|Закрепить ленту сверху и привести локти к бокам, сохраняя рёбра под контролем.|Band Lat Pulldown~Resistance Band Pulldown'),
    (43, 'Горизонтальная тяга в петлях TRX|Спина|TRX|горизонтальная тяга|середина спины|suspension,scapular_control|none|Удерживая прямой корпус, подтянуть грудь к рукоятям и подконтрольно отклониться назад.|TRX Row~Suspension Row'),
    (44, 'Тяга прямыми руками с резинкой|Спина|Резинка|вертикальная тяга|широчайшие|band_resistance,straight_arm_pull|none|С прямыми мягкими локтями опустить ленту от уровня головы к бёдрам без прогиба поясницы.|Band Straight Arm Pulldown'),

    (45, 'Жим лэндмайн одной рукой|Плечи|Штанга|вертикальный жим|передняя дельта и стабилизация|unilateral,angled_press|none|Удерживать конец грифа у плеча и выжать его вперёд-вверх без разворота корпуса.|Single Arm Landmine Press'),
    (46, 'Отжимания уголком|Плечи|Без оборудования|вертикальный жим|плечи и трицепс|bodyweight,overhead_load|none|Поднять таз, направить голову между ладонями и выжать корпус вверх без провисания поясницы.|Pike Push Up'),
    (47, 'Махи на блоке из-за корпуса|Плечи|Блок|отведение плеч|средняя дельта|cable_resistance,controlled_range|none|Взять нижний блок позади корпуса и поднять руку в сторону не выше комфортного уровня.|Behind The Back Cable Lateral Raise'),
    (48, 'Тяга гантелей на заднюю дельту|Плечи|Гантели|горизонтальная тяга|задняя дельта и верх спины|unsupported_bent_position,strong_grip|none|В наклоне тянуть локти в стороны к уровню плеч, сохраняя шею нейтральной.|Dumbbell Rear Delt Row'),
    (49, 'Разведение резинки перед собой|Плечи|Резинка|контроль лопаток|задняя дельта и лопатки|band_resistance,scapular_control|none|На уровне груди растянуть ленту прямыми руками, сводя лопатки без подъёма плеч.|Band Pull Apart'),
    (50, 'W-подъёмы лёжа|Плечи|Без оборудования|контроль лопаток|ротаторная манжета и нижняя трапеция|supported_lying,scapular_control|none|Лёжа лицом вниз, поднять согнутые руки в форме W и мягко свести лопатки.|Prone W Raise'),
    (51, 'Лопаточные отжимания|Плечи|Без оборудования|контроль лопаток|передняя зубчатая и лопатки|wrist_extension_load,scapular_control|none|В планке оставить локти прямыми и сводить и разводить лопатки движением грудной клетки.|Scapular Push Up'),
    (52, 'Внутренняя ротация плеча на блоке|Плечи|Блок|внутренняя ротация плеча|ротаторная манжета|cable_resistance,controlled_range|none|Прижать локоть к боку и повернуть предплечье к животу без движения плеча вперёд.|Cable Shoulder Internal Rotation'),
    (53, 'Жим гири над головой|Плечи|Гиря|вертикальный жим|плечи и трицепс|free_weight,overhead_load,unilateral|none|Из положения гири у плеча выжать её над головой, сохраняя запястье и корпус стабильными.|Kettlebell Overhead Press'),

    (54, 'Байесовские сгибания рук на блоке|Бицепс|Блок|сгибание рук|длинная головка бицепса|cable_resistance,shoulder_extension|none|Стоя спиной к нижнему блоку, удерживать плечо позади корпуса и сгибать локоть.|Bayesian Cable Curl'),
    (55, 'Молотковые сгибания к противоположному плечу|Бицепс|Гантели|сгибание рук|брахиалис и бицепс|neutral_grip,strong_grip|none|С нейтральной кистью направлять гантель к противоположному плечу без движения локтя вперёд.|Cross Body Hammer Curl'),
    (56, 'Паучьи сгибания со штангой|Бицепс|Штанга|сгибание рук|бицепс|supported_lying,strong_grip|none|Лечь грудью на наклонную скамью и сгибать руки со свободно свисающим грифом.|Barbell Spider Curl'),
    (57, 'Сгибания рук на скамье Скотта с блоком|Бицепс|Блок|сгибание рук|бицепс|cable_resistance,supported_seated|none|Зафиксировать плечи на скамье и сгибать рукоять блока без отрыва локтей.|Cable Preacher Curl'),
    (58, 'Обратные сгибания рук на блоке|Бицепс|Блок|сгибание рук|брахиалис и предплечья|cable_resistance,pronated_grip|none|Взять прямую рукоять сверху и сгибать локти, удерживая запястья нейтральными.|Reverse Cable Curl'),

    (59, 'Жим штанги лёжа узким хватом|Трицепс|Штанга|горизонтальный жим|трицепс и грудь|heavy_free_weight,supported_lying|grip_width|Опустить гриф к нижней части груди с локтями ближе к корпусу и выжать вверх.|Close Grip Barbell Bench Press'),
    (60, 'Обратные отжимания от скамьи|Трицепс|Без оборудования|разгибание рук|трицепс|shoulder_extension,wrist_extension_load|none|Опираясь ладонями на скамью, согнуть локти до комфортной глубины и разогнуть руки.|Bench Dips'),
    (61, 'Разгибание руки с гантелью в наклоне|Трицепс|Гантели|разгибание рук|трицепс|unsupported_bent_position,unilateral|none|Зафиксировать плечо вдоль корпуса и полностью разогнуть локоть без маха.|Dumbbell Triceps Kickback'),
    (62, 'Разгибание гантели из-за головы двумя руками|Трицепс|Гантели|разгибание рук|длинная головка трицепса|supported_seated,overhead_load|none|Удерживать одну гантель двумя руками, согнуть локти за головой и разогнуть их вверх.|Two Hand Dumbbell Overhead Triceps Extension'),

    (63, 'Сгибания кистей со штангой|Предплечья|Штанга|сгибание кистей|сгибатели предплечья|supported_seated,strong_grip|none|Положить предплечья на опору и сгибать кисти, не отрывая предплечий.|Barbell Wrist Curl'),
    (64, 'Разгибания кистей со штангой|Предплечья|Штанга|разгибание кистей|разгибатели предплечья|supported_seated,strong_grip|none|С хватом сверху зафиксировать предплечья и поднять тыльную сторону кистей.|Reverse Barbell Wrist Curl~Barbell Wrist Extension'),
    (65, 'Пронация и супинация предплечья с гантелью|Предплечья|Гантели|вращение предплечья|ротаторы предплечья|supported_seated,controlled_range|none|Зафиксировать локоть и медленно поворачивать предплечье ладонью вверх и вниз.|Dumbbell Forearm Pronation Supination'),
    (66, 'Вращение кистевого роллера|Предплечья|Тренажёр|хват|предплечья и хват|sustained_grip,overhead_hold|none|Вращать рукоять попеременно кистями, поднимая и опуская груз без движения плеч.|Wrist Roller'),
    (67, 'Удержание дисков пальцами|Предплечья|Штанга|хват|щипковый хват|sustained_grip|none|Сжать гладкие стороны дисков пальцами и удерживать их при нейтральном запястье.|Plate Pinch Hold'),
    (68, 'Вис на перекладине|Предплечья|Без оборудования|хват|хват и плечевой пояс|sustained_grip,overhead_position|grip_width|Повиснуть на перекладине без раскачивания, сохраняя контролируемое положение плеч.|Dead Hang'),
    (69, 'Вис на полотенце|Предплечья|Без оборудования|хват|хват и предплечья|sustained_grip,overhead_position|none|Удерживаться за перекинутое через перекладину полотенце без раскачивания корпуса.|Towel Hang'),

    (70, 'Планка на локтях|Пресс|Без оборудования|антиразгибание|кор|static_core,elbow_pressure|none|Удерживать прямую линию тела, слегка подкрутить таз и не допускать прогиба поясницы.|Forearm Plank~Elbow Plank'),
    (71, 'Медвежья планка|Пресс|Без оборудования|антиразгибание|кор и стабилизация|quadruped,static_core|none|Поднять колени на несколько сантиметров от пола и удерживать таз неподвижным.|Bear Plank'),
    (72, 'Планка с движением корпуса назад|Пресс|Без оборудования|антиразгибание|кор|dynamic_core,shoulder_support|none|Из планки на локтях плавно смещать корпус назад и возвращаться без прогиба поясницы.|Body Saw Plank~Body Saw'),
    (73, 'Выкатывание ролика|Пресс|Без оборудования|антиразгибание|кор и широчайшие|dynamic_core,shoulder_overhead|none|Катить ролик вперёд только до сохранения нейтральной поясницы и вернуть корпус усилием кора.|Ab Wheel Rollout'),
    (74, 'Выкатывание на фитболе|Пресс|Без оборудования|антиразгибание|кор|dynamic_core,unstable_support|none|Стоя на коленях с предплечьями на мяче, прокатить его вперёд без потери положения таза.|Stability Ball Rollout'),
    (75, 'Переноска чемодана|Пресс|Гантели|перенос груза|кор и хват|unilateral,strong_grip,anti_lateral_flexion|none|Идти с гантелью в одной руке, сохраняя плечи и таз горизонтальными.|Suitcase Carry'),
    (76, 'Переноска гантели над головой|Пресс|Гантели|перенос груза|кор и плечевой пояс|unilateral,overhead_load,strong_grip|none|Идти с устойчиво выпрямленной рукой над головой, не отклоняя корпус в сторону.|Dumbbell Overhead Carry~Waiter Carry'),
    (77, 'Переноска гири у груди|Пресс|Гиря|перенос груза|кор и верх спины|front_rack,strong_grip|none|Удерживать гирю у плеча или две гири у груди и идти без переразгибания поясницы.|Kettlebell Front Rack Carry'),
    (78, 'Русские скручивания|Пресс|Без оборудования|ротация кора|косые мышцы живота|seated_rotation,spinal_flexion|none|Сидя с устойчивым корпусом, поворачивать грудную клетку в стороны в контролируемой амплитуде.|Russian Twist'),
    (79, 'Горизонтальное вращение корпуса на блоке|Пресс|Блок|ротация кора|косые мышцы живота|cable_resistance,rotational|none|Поворачивать грудную клетку и таз единым блоком, контролируя возврат рукояти.|Cable Core Rotation~Horizontal Cable Rotation'),
    (80, 'Вращение лэндмайн|Пресс|Штанга|ротация кора|кор и плечевой пояс|rotational,strong_grip|none|Перемещать конец грифа по дуге от плеча к плечу, разворачивая корпус под контролем.|Landmine Rotation~Landmine 180'),
    (82, 'Медвежья ходьба|Пресс|Без оборудования|стабилизация|кор и плечевой пояс|quadruped,locomotion|none|Перемещать противоположные руку и ногу короткими шагами, удерживая таз низко и ровно.|Bear Crawl'),
    (83, 'Турецкий подъём|Пресс|Гиря|стабилизация|кор и плечевой пояс|unilateral,overhead_load,complex|none|Поэтапно подняться из положения лёжа в стойку, сохраняя гирю над плечом и взгляд на ней.|Turkish Get Up'),

    (84, 'Махи гирей|Ягодичные|Гиря|силовое тазодоминантное|ягодичные и задняя цепь|ballistic_hinge,strong_grip|none|Отвести таз назад и разогнать гирю разгибанием таза без подъёма руками.|Kettlebell Swing'),
    (85, 'Взятие гири на грудь|Ягодичные|Гиря|силовое тазодоминантное|задняя цепь и плечевой пояс|ballistic_hinge,strong_grip|none|Разогнать гирю тазом и мягко принять её у предплечья без удара о запястье.|Kettlebell Clean'),
    (86, 'Рывок гири|Ягодичные|Гиря|силовое тазодоминантное|задняя цепь и плечевой пояс|ballistic_hinge,overhead_load|none|Разогнать гирю тазом и вывести её над головой одним плавным движением без удара о кисть.|Kettlebell Snatch'),
    (87, 'Фронтальные приседания с двумя гирями|Квадрицепс|Гиря|приседание|квадрицепс и ягодичные|front_rack,high_bracing_demand|stance_width|Удерживать гири у плеч, присесть между стопами и подняться без потери положения корпуса.|Double Kettlebell Front Squat'),
    (88, 'Выпады назад с гирями у груди|Квадрицепс|Гиря|выпад|квадрицепс и ягодичные|front_rack,unilateral|none|Удерживая гири у плеч, сделать шаг назад и опуститься вертикально на передней ноге.|Kettlebell Front Rack Reverse Lunge'),
    (89, 'Толкание саней|Кардио|Сани|кондиционирование|ноги и общая выносливость|sled,high_intensity|none|Наклониться к рукоятям и толкать сани короткими мощными шагами без округления спины.|Sled Push~Prowler Push'),
    (90, 'Тяга саней|Кардио|Сани|кондиционирование|ноги и общая выносливость|sled,high_intensity|none|Двигаться назад или вперёд, равномерно натягивая ремни и сохраняя устойчивое положение корпуса.|Sled Pull~Sled Drag'),
    (91, 'Волны с канатами|Кардио|Канаты|кондиционирование|плечевой пояс и общая выносливость|high_intensity,strong_grip|none|Сохраняя устойчивую стойку, создавать равномерные волны попеременными движениями рук.|Battle Ropes~Rope Waves'),
    (92, 'Сгибания рук в петлях TRX|Бицепс|TRX|сгибание рук|бицепс|suspension,body_angle_load|none|Отклонить прямой корпус назад и подтянуть кисти ко лбу сгибанием локтей.|TRX Biceps Curl~Suspension Biceps Curl'),
    (93, 'Разгибания рук в петлях TRX|Трицепс|TRX|разгибание рук|трицепс|suspension,body_angle_load|none|Наклонить корпус вперёд, согнуть локти у головы и разогнуть руки без движения плеч.|TRX Triceps Extension~Suspension Triceps Extension'),
    (94, 'Сгибания ног в петлях TRX|Бицепс бедра|TRX|сгибание ног|бицепс бедра и ягодичные|suspension,supported_lying|none|Лёжа с пятками в петлях, поднять таз и подтянуть пятки к ягодицам.|TRX Hamstring Curl~Suspension Leg Curl'),
    (95, 'Бёрпи|Кардио|Без оборудования|кондиционирование|общая выносливость|impact,high_intensity|none|Перейти из стойки в упор, вернуть ноги вперёд и подняться или выпрыгнуть с контролем приземления.|Burpee'),
    (96, 'Прыжки на тумбу|Кардио|Без оборудования|нижняя плиометрика|взрывная сила ног|impact,high_intensity|none|Запрыгнуть на устойчивую тумбу, мягко приземлиться всей стопой и сойти вниз под контролем.|Box Jump')
),
seed AS (
  SELECT
    ('44444444-4444-4444-8444-' || lpad(seed_no::text, 12, '0'))::uuid AS id,
    split_part(row_data, '|', 1) AS name,
    split_part(row_data, '|', 2) AS muscle_group,
    split_part(row_data, '|', 3) AS equipment,
    split_part(row_data, '|', 4) AS pattern,
    split_part(row_data, '|', 5) AS goal,
    split_part(row_data, '|', 6) AS safety_tags,
    split_part(row_data, '|', 7) AS variation_type,
    split_part(row_data, '|', 8) AS technique,
    split_part(row_data, '|', 9) AS aliases
  FROM raw
),
prepared AS (
  SELECT
    seed.*,
    regexp_replace(replace(lower(btrim(seed.name)), 'ё', 'е'), '[^a-zа-я0-9]+', '', 'g') AS normalized_name
  FROM seed
)
INSERT INTO public.exercise_library (
  id, trainer_id, name, muscle_group, category, equipment, pattern, goal,
  notes, variation_type, is_custom, is_archived
)
SELECT
  prepared.id,
  NULL,
  prepared.name,
  prepared.muscle_group,
  CASE WHEN prepared.muscle_group = 'Кардио' THEN 'Кардио' ELSE 'Силовое' END,
  prepared.equipment,
  prepared.pattern,
  prepared.goal,
  concat(
    'AI: основная группа — ', prepared.muscle_group,
    '; цель — ', prepared.goal,
    '; паттерн — ', prepared.pattern,
    '. Техника: ', prepared.technique,
    ' Метки безопасности: ', prepared.safety_tags,
    '. Поисковые алиасы: ', prepared.aliases, '.'
  ),
  prepared.variation_type,
  false,
  false
FROM prepared
WHERE NOT EXISTS (
  SELECT 1
  FROM public.exercise_library existing
  WHERE existing.trainer_id IS NULL
    AND existing.is_custom = false
    AND (
      regexp_replace(replace(lower(btrim(existing.name)), 'ё', 'е'), '[^a-zа-я0-9]+', '', 'g') = prepared.normalized_name
      OR EXISTS (
        SELECT 1
        FROM unnest(string_to_array(prepared.aliases, '~')) AS alias_name
        WHERE regexp_replace(replace(lower(btrim(alias_name)), 'ё', 'е'), '[^a-zа-я0-9]+', '', 'g') =
          regexp_replace(replace(lower(btrim(existing.name)), 'ё', 'е'), '[^a-zа-я0-9]+', '', 'g')
      )
    )
)
ON CONFLICT (id) DO NOTHING;

-- ============================================================================
-- Migration: 20260813120000_harden_global_content_rls.sql
-- Position: 29/51
-- ============================================================================

/*
  # Harden system exercise and global template publishing

  Global content is owned by the database (`trainer_id IS NULL`). Authenticated
  trainers may manage only canonical private rows. This migration never repairs
  or deletes inconsistent data: its preflight aborts before policy changes when
  pseudo-global rows, invalid template-child exercise references or unexpected
  permissive policies are present.
*/

-- Hold concurrent writes until the preflight and policy replacement finish.
-- Apply this migration through transactional migration tooling and use a
-- maintenance window; statement-by-statement autocommit would release the lock.
LOCK TABLE
  public.exercise_library,
  public.workout_templates,
  public.workout_template_exercises
IN SHARE ROW EXCLUSIVE MODE;

DO $$
DECLARE
  invalid_exercise_count bigint;
  invalid_template_count bigint;
  invalid_template_exercise_reference_count bigint;
  invalid_exercise_sample text;
  invalid_template_sample text;
  invalid_template_exercise_reference_sample text;
  unexpected_policies text;
BEGIN
  SELECT count(*)
  INTO invalid_exercise_count
  FROM public.exercise_library
  WHERE NOT (
    (trainer_id IS NULL AND is_custom = false)
    OR (trainer_id IS NOT NULL AND is_custom = true)
  );

  SELECT string_agg(format('%s (%s)', invalid.id, invalid.name), ', ' ORDER BY invalid.id)
  INTO invalid_exercise_sample
  FROM (
    SELECT id, name
    FROM public.exercise_library
    WHERE NOT (
      (trainer_id IS NULL AND is_custom = false)
      OR (trainer_id IS NOT NULL AND is_custom = true)
    )
    ORDER BY id
    LIMIT 10
  ) AS invalid;

  SELECT count(*)
  INTO invalid_template_count
  FROM public.workout_templates
  WHERE NOT (
    (trainer_id IS NULL AND is_global = true)
    OR (
      trainer_id IS NOT NULL
      AND is_global = false
      AND lower(btrim(category)) <> 'global'
    )
  );

  SELECT string_agg(format('%s (%s)', invalid.id, invalid.name), ', ' ORDER BY invalid.id)
  INTO invalid_template_sample
  FROM (
    SELECT id, name
    FROM public.workout_templates
    WHERE NOT (
      (trainer_id IS NULL AND is_global = true)
      OR (
        trainer_id IS NOT NULL
        AND is_global = false
        AND lower(btrim(category)) <> 'global'
      )
    )
    ORDER BY id
    LIMIT 10
  ) AS invalid;

  SELECT count(*)
  INTO invalid_template_exercise_reference_count
  FROM public.workout_template_exercises AS template_exercise
  JOIN public.workout_templates AS template
    ON template.id = template_exercise.template_id
  JOIN public.exercise_library AS exercise
    ON exercise.id = template_exercise.exercise_id
  WHERE NOT (
    (
      template.trainer_id IS NULL
      AND template.is_global = true
      AND exercise.trainer_id IS NULL
      AND exercise.is_custom = false
    )
    OR (
      template.trainer_id IS NOT NULL
      AND template.is_global = false
      AND lower(btrim(template.category)) <> 'global'
      AND (
        (
          exercise.trainer_id = template.trainer_id
          AND exercise.is_custom = true
        )
        OR (
          exercise.trainer_id IS NULL
          AND exercise.is_custom = false
        )
      )
    )
  );

  SELECT string_agg(
    format(
      'child=%s template=%s exercise=%s',
      invalid.id,
      invalid.template_id,
      invalid.exercise_id
    ),
    ', ' ORDER BY invalid.id
  )
  INTO invalid_template_exercise_reference_sample
  FROM (
    SELECT
      template_exercise.id,
      template_exercise.template_id,
      template_exercise.exercise_id
    FROM public.workout_template_exercises AS template_exercise
    JOIN public.workout_templates AS template
      ON template.id = template_exercise.template_id
    JOIN public.exercise_library AS exercise
      ON exercise.id = template_exercise.exercise_id
    WHERE NOT (
      (
        template.trainer_id IS NULL
        AND template.is_global = true
        AND exercise.trainer_id IS NULL
        AND exercise.is_custom = false
      )
      OR (
        template.trainer_id IS NOT NULL
        AND template.is_global = false
        AND lower(btrim(template.category)) <> 'global'
        AND (
          (
            exercise.trainer_id = template.trainer_id
            AND exercise.is_custom = true
          )
          OR (
            exercise.trainer_id IS NULL
            AND exercise.is_custom = false
          )
        )
      )
    )
    ORDER BY template_exercise.id
    LIMIT 10
  ) AS invalid;

  IF invalid_exercise_count > 0
     OR invalid_template_count > 0
     OR invalid_template_exercise_reference_count > 0 THEN
    RAISE EXCEPTION USING
      MESSAGE = 'Global-content RLS hardening preflight failed: inconsistent rows exist',
      DETAIL = format(
        'Exercises: %s [%s]. Templates: %s [%s]. Template exercise references: %s [%s].',
        invalid_exercise_count,
        COALESCE(invalid_exercise_sample, 'none'),
        invalid_template_count,
        COALESCE(invalid_template_sample, 'none'),
        invalid_template_exercise_reference_count,
        COALESCE(invalid_template_exercise_reference_sample, 'none')
      ),
      HINT = 'Run supabase/preflight/20260813120000_harden_global_content_rls.sql, review every row, and do not delete or rewrite data automatically.';
  END IF;

  SELECT string_agg(
    format('%I.%I / %I (%s)', policy.schemaname, policy.tablename, policy.policyname, policy.cmd),
    ', ' ORDER BY policy.tablename, policy.policyname
  )
  INTO unexpected_policies
  FROM pg_catalog.pg_policies AS policy
  WHERE policy.schemaname = 'public'
    AND policy.tablename IN (
      'exercise_library',
      'workout_templates',
      'workout_template_exercises'
    )
    AND policy.permissive = 'PERMISSIVE'
    AND policy.cmd IN ('ALL', 'SELECT', 'INSERT', 'UPDATE', 'DELETE')
    AND NOT (
      (
        policy.tablename = 'exercise_library'
        AND policy.policyname IN (
          'Trainer exercises are private and global exercises are readable',
          'Trainer manages own custom exercises',
          'Authenticated users read own custom and system exercises',
          'Trainers create own custom exercises',
          'Trainers update own custom exercises',
          'Trainers delete own custom exercises'
        )
      )
      OR (
        policy.tablename = 'workout_templates'
        AND policy.policyname IN (
          'Templates are own or global',
          'Trainer manages own templates',
          'Authenticated users read own and system templates',
          'Trainers create own private templates',
          'Trainers update own private templates',
          'Trainers delete own private templates'
        )
      )
      OR (
        policy.tablename = 'workout_template_exercises'
        AND policy.policyname IN (
          'Template exercises follow template ownership',
          'Trainer manages own template exercises',
          'Template exercises follow canonical template visibility',
          'Trainers create exercises in own private templates',
          'Trainers update exercises in own private templates',
          'Trainers delete exercises from own private templates'
        )
      )
    );

  IF unexpected_policies IS NOT NULL THEN
    RAISE EXCEPTION USING
      MESSAGE = 'Global-content RLS hardening preflight failed: unexpected permissive policies exist',
      DETAIL = unexpected_policies,
      HINT = 'Review the live pg_policies catalog before applying this migration. An extra permissive policy can bypass the intended restrictions.';
  END IF;
END $$;

ALTER TABLE public.exercise_library ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.workout_templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.workout_template_exercises ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Trainer exercises are private and global exercises are readable" ON public.exercise_library;
DROP POLICY IF EXISTS "Trainer manages own custom exercises" ON public.exercise_library;
DROP POLICY IF EXISTS "Authenticated users read own custom and system exercises" ON public.exercise_library;
DROP POLICY IF EXISTS "Trainers create own custom exercises" ON public.exercise_library;
DROP POLICY IF EXISTS "Trainers update own custom exercises" ON public.exercise_library;
DROP POLICY IF EXISTS "Trainers delete own custom exercises" ON public.exercise_library;

CREATE POLICY "Authenticated users read own custom and system exercises"
  ON public.exercise_library
  FOR SELECT
  TO authenticated
  USING (
    (trainer_id = (SELECT auth.uid()) AND is_custom = true)
    OR (trainer_id IS NULL AND is_custom = false)
  );

CREATE POLICY "Trainers create own custom exercises"
  ON public.exercise_library
  FOR INSERT
  TO authenticated
  WITH CHECK (trainer_id = (SELECT auth.uid()) AND is_custom = true);

CREATE POLICY "Trainers update own custom exercises"
  ON public.exercise_library
  FOR UPDATE
  TO authenticated
  USING (trainer_id = (SELECT auth.uid()) AND is_custom = true)
  WITH CHECK (trainer_id = (SELECT auth.uid()) AND is_custom = true);

CREATE POLICY "Trainers delete own custom exercises"
  ON public.exercise_library
  FOR DELETE
  TO authenticated
  USING (trainer_id = (SELECT auth.uid()) AND is_custom = true);

DROP POLICY IF EXISTS "Templates are own or global" ON public.workout_templates;
DROP POLICY IF EXISTS "Trainer manages own templates" ON public.workout_templates;
DROP POLICY IF EXISTS "Authenticated users read own and system templates" ON public.workout_templates;
DROP POLICY IF EXISTS "Trainers create own private templates" ON public.workout_templates;
DROP POLICY IF EXISTS "Trainers update own private templates" ON public.workout_templates;
DROP POLICY IF EXISTS "Trainers delete own private templates" ON public.workout_templates;

CREATE POLICY "Authenticated users read own and system templates"
  ON public.workout_templates
  FOR SELECT
  TO authenticated
  USING (
    (
      trainer_id = (SELECT auth.uid())
      AND is_global = false
      AND lower(btrim(category)) <> 'global'
    )
    OR (trainer_id IS NULL AND is_global = true)
  );

CREATE POLICY "Trainers create own private templates"
  ON public.workout_templates
  FOR INSERT
  TO authenticated
  WITH CHECK (
    trainer_id = (SELECT auth.uid())
    AND is_global = false
    AND lower(btrim(category)) <> 'global'
    AND (
      client_id IS NULL
      OR EXISTS (
        SELECT 1
        FROM public.clients
        WHERE clients.id = workout_templates.client_id
          AND clients.trainer_id = (SELECT auth.uid())
      )
    )
  );

CREATE POLICY "Trainers update own private templates"
  ON public.workout_templates
  FOR UPDATE
  TO authenticated
  USING (
    trainer_id = (SELECT auth.uid())
    AND is_global = false
    AND lower(btrim(category)) <> 'global'
  )
  WITH CHECK (
    trainer_id = (SELECT auth.uid())
    AND is_global = false
    AND lower(btrim(category)) <> 'global'
    AND (
      client_id IS NULL
      OR EXISTS (
        SELECT 1
        FROM public.clients
        WHERE clients.id = workout_templates.client_id
          AND clients.trainer_id = (SELECT auth.uid())
      )
    )
  );

CREATE POLICY "Trainers delete own private templates"
  ON public.workout_templates
  FOR DELETE
  TO authenticated
  USING (
    trainer_id = (SELECT auth.uid())
    AND is_global = false
    AND lower(btrim(category)) <> 'global'
  );

DROP POLICY IF EXISTS "Template exercises follow template ownership" ON public.workout_template_exercises;
DROP POLICY IF EXISTS "Trainer manages own template exercises" ON public.workout_template_exercises;
DROP POLICY IF EXISTS "Template exercises follow canonical template visibility" ON public.workout_template_exercises;
DROP POLICY IF EXISTS "Trainers create exercises in own private templates" ON public.workout_template_exercises;
DROP POLICY IF EXISTS "Trainers update exercises in own private templates" ON public.workout_template_exercises;
DROP POLICY IF EXISTS "Trainers delete exercises from own private templates" ON public.workout_template_exercises;

CREATE POLICY "Template exercises follow canonical template visibility"
  ON public.workout_template_exercises
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.workout_templates
      WHERE workout_templates.id = workout_template_exercises.template_id
        AND (
          (
            workout_templates.trainer_id = (SELECT auth.uid())
            AND workout_templates.is_global = false
            AND lower(btrim(workout_templates.category)) <> 'global'
          )
          OR (
            workout_templates.trainer_id IS NULL
            AND workout_templates.is_global = true
          )
        )
    )
  );

CREATE POLICY "Trainers create exercises in own private templates"
  ON public.workout_template_exercises
  FOR INSERT
  TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.workout_templates
      WHERE workout_templates.id = workout_template_exercises.template_id
        AND workout_templates.trainer_id = (SELECT auth.uid())
        AND workout_templates.is_global = false
        AND lower(btrim(workout_templates.category)) <> 'global'
    )
    AND EXISTS (
      SELECT 1
      FROM public.exercise_library AS referenced_exercise
      WHERE referenced_exercise.id = workout_template_exercises.exercise_id
        AND (
          (
            referenced_exercise.trainer_id = (SELECT auth.uid())
            AND referenced_exercise.is_custom = true
          )
          OR (
            referenced_exercise.trainer_id IS NULL
            AND referenced_exercise.is_custom = false
          )
        )
    )
  );

CREATE POLICY "Trainers update exercises in own private templates"
  ON public.workout_template_exercises
  FOR UPDATE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.workout_templates
      WHERE workout_templates.id = workout_template_exercises.template_id
        AND workout_templates.trainer_id = (SELECT auth.uid())
        AND workout_templates.is_global = false
        AND lower(btrim(workout_templates.category)) <> 'global'
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.workout_templates
      WHERE workout_templates.id = workout_template_exercises.template_id
        AND workout_templates.trainer_id = (SELECT auth.uid())
        AND workout_templates.is_global = false
        AND lower(btrim(workout_templates.category)) <> 'global'
    )
    AND EXISTS (
      SELECT 1
      FROM public.exercise_library AS referenced_exercise
      WHERE referenced_exercise.id = workout_template_exercises.exercise_id
        AND (
          (
            referenced_exercise.trainer_id = (SELECT auth.uid())
            AND referenced_exercise.is_custom = true
          )
          OR (
            referenced_exercise.trainer_id IS NULL
            AND referenced_exercise.is_custom = false
          )
        )
    )
  );

CREATE POLICY "Trainers delete exercises from own private templates"
  ON public.workout_template_exercises
  FOR DELETE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.workout_templates
      WHERE workout_templates.id = workout_template_exercises.template_id
        AND workout_templates.trainer_id = (SELECT auth.uid())
        AND workout_templates.is_global = false
        AND lower(btrim(workout_templates.category)) <> 'global'
    )
  );

-- ============================================================================
-- Migration: 20260904120000_harden_workout_cross_reference_integrity.sql
-- Position: 30/51
-- ============================================================================

/*
  # Harden workout cross-reference integrity

  Restricts workout/template and workout/exercise references to canonical
  system rows or rows owned by the same authenticated trainer. Existing FK
  actions, nullability and historical workout rows are intentionally unchanged.

  Client-scoped templates are not required to match workouts.client_id in this
  candidate. That stronger product rule remains a separately documented gate.
  Archived own custom exercises remain valid reference targets so historical
  workouts and substitutions continue to work.
*/

LOCK TABLE
  public.exercise_library,
  public.workout_templates,
  public.workouts,
  public.workout_exercises,
  public.trainer_hidden_exercises
IN SHARE ROW EXCLUSIVE MODE;

DO $cross_reference_preflight$
DECLARE
  invalid_workout_template_count bigint;
  invalid_current_exercise_count bigint;
  invalid_original_exercise_count bigint;
  invalid_hidden_exercise_count bigint;
  invalid_workout_template_sample text;
  invalid_current_exercise_sample text;
  invalid_original_exercise_sample text;
  invalid_hidden_exercise_sample text;
  expected_column_count bigint;
  expected_fk_count bigint;
  expected_policy_count bigint;
BEGIN
  /* Exact column types and nullability required by this policy package. */
  WITH expected(table_name, column_name, type_oid, not_null) AS (
    VALUES
      ('clients'::text, 'id'::text, 'uuid'::regtype::oid, true),
      ('clients', 'trainer_id', 'uuid'::regtype::oid, true),
      ('exercise_library', 'id', 'uuid'::regtype::oid, true),
      ('exercise_library', 'trainer_id', 'uuid'::regtype::oid, false),
      ('exercise_library', 'is_custom', 'boolean'::regtype::oid, true),
      ('exercise_library', 'is_archived', 'boolean'::regtype::oid, true),
      ('workout_templates', 'id', 'uuid'::regtype::oid, true),
      ('workout_templates', 'trainer_id', 'uuid'::regtype::oid, false),
      ('workout_templates', 'client_id', 'uuid'::regtype::oid, false),
      ('workout_templates', 'is_global', 'boolean'::regtype::oid, true),
      ('workout_templates', 'category', 'text'::regtype::oid, true),
      ('workouts', 'id', 'uuid'::regtype::oid, true),
      ('workouts'::text, 'trainer_id'::text, 'uuid'::regtype::oid, true),
      ('workouts', 'client_id', 'uuid'::regtype::oid, true),
      ('workouts', 'template_id', 'uuid'::regtype::oid, false),
      ('workouts', 'status', 'text'::regtype::oid, true),
      ('workout_exercises', 'id', 'uuid'::regtype::oid, true),
      ('workout_exercises', 'workout_id', 'uuid'::regtype::oid, true),
      ('workout_exercises', 'exercise_id', 'uuid'::regtype::oid, true),
      ('workout_exercises', 'original_exercise_id', 'uuid'::regtype::oid, false),
      ('trainer_hidden_exercises', 'trainer_id', 'uuid'::regtype::oid, true),
      ('trainer_hidden_exercises', 'exercise_id', 'uuid'::regtype::oid, true)
  )
  SELECT count(*)
  INTO expected_column_count
  FROM expected
  JOIN pg_catalog.pg_class AS relation
    ON relation.oid = to_regclass('public.' || expected.table_name)
  JOIN pg_catalog.pg_attribute AS attribute
    ON attribute.attrelid = relation.oid
   AND attribute.attname = expected.column_name
   AND attribute.attnum > 0
   AND NOT attribute.attisdropped
   AND attribute.atttypid = expected.type_oid
   AND attribute.attnotnull = expected.not_null;

  IF expected_column_count <> 22 THEN
    RAISE EXCEPTION
      'Cross-reference hardening aborted: column type/nullability drift detected';
  END IF;

  /* Exact validated single-column FKs and existing delete actions. */
  WITH expected(source_table, source_column, target_table, delete_action) AS (
    VALUES
      ('workouts'::text, 'template_id'::text, 'workout_templates'::text, 'n'::"char"),
      ('workout_exercises', 'exercise_id', 'exercise_library', 'r'::"char"),
      ('workout_exercises', 'original_exercise_id', 'exercise_library', 'n'::"char"),
      ('trainer_hidden_exercises', 'exercise_id', 'exercise_library', 'c'::"char")
  )
  SELECT count(*)
  INTO expected_fk_count
  FROM expected
  WHERE (
    SELECT count(*)
    FROM pg_catalog.pg_constraint AS constraint_row
    JOIN pg_catalog.pg_attribute AS source_attribute
      ON source_attribute.attrelid = constraint_row.conrelid
     AND constraint_row.conkey = ARRAY[source_attribute.attnum]::smallint[]
    JOIN pg_catalog.pg_attribute AS target_attribute
      ON target_attribute.attrelid = constraint_row.confrelid
     AND constraint_row.confkey = ARRAY[target_attribute.attnum]::smallint[]
    WHERE constraint_row.conrelid = to_regclass('public.' || expected.source_table)
      AND source_attribute.attname = expected.source_column
      AND constraint_row.confrelid = to_regclass('public.' || expected.target_table)
      AND target_attribute.attname = 'id'
      AND constraint_row.contype = 'f'
      AND constraint_row.convalidated
      AND constraint_row.confdeltype = expected.delete_action
  ) = 1
    AND (
      SELECT count(*)
      FROM pg_catalog.pg_constraint AS constraint_row
      JOIN pg_catalog.pg_attribute AS source_attribute
        ON source_attribute.attrelid = constraint_row.conrelid
       AND constraint_row.conkey = ARRAY[source_attribute.attnum]::smallint[]
      WHERE constraint_row.conrelid = to_regclass('public.' || expected.source_table)
        AND source_attribute.attname = expected.source_column
        AND constraint_row.contype = 'f'
    ) = 1;

  IF expected_fk_count <> 4 THEN
    RAISE EXCEPTION
      'Cross-reference hardening aborted: FK validation/delete-action drift detected';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM pg_catalog.pg_class AS relation
    WHERE relation.oid IN (
      'public.workouts'::regclass,
      'public.workout_exercises'::regclass,
      'public.trainer_hidden_exercises'::regclass
    )
      AND NOT relation.relrowsecurity
  ) THEN
    RAISE EXCEPTION
      'Cross-reference hardening aborted: RLS is disabled on a target table';
  END IF;

  /* Refuse to run without the exact source and dependency policy baseline. */
  WITH expected(tablename, policyname, cmd) AS (
    VALUES
      ('clients'::text, 'Clients are owned by trainer'::text, 'ALL'::text),
      ('exercise_library', 'Authenticated users read own custom and system exercises', 'SELECT'),
      ('exercise_library', 'Trainers create own custom exercises', 'INSERT'),
      ('exercise_library', 'Trainers update own custom exercises', 'UPDATE'),
      ('exercise_library', 'Trainers delete own custom exercises', 'DELETE'),
      ('workout_templates', 'Authenticated users read own and system templates', 'SELECT'),
      ('workout_templates', 'Trainers create own private templates', 'INSERT'),
      ('workout_templates', 'Trainers update own private templates', 'UPDATE'),
      ('workout_templates', 'Trainers delete own private templates', 'DELETE'),
      ('workouts', 'Workouts are owned by trainer', 'ALL'),
      ('workout_exercises', 'Workout exercises follow workout ownership', 'ALL'),
      ('trainer_hidden_exercises', 'Trainers manage own hidden exercises', 'ALL')
  ), actual AS (
    SELECT
      policy.tablename::text,
      policy.policyname::text,
      policy.cmd::text,
      policy.permissive,
      policy.roles
    FROM pg_catalog.pg_policies AS policy
    WHERE policy.schemaname = 'public'
      AND policy.tablename IN (
        'clients', 'exercise_library', 'workout_templates', 'workouts',
        'workout_exercises', 'trainer_hidden_exercises'
      )
  )
  SELECT count(*)
  INTO expected_policy_count
  FROM actual
  JOIN expected USING (tablename, policyname, cmd)
  WHERE actual.permissive = 'PERMISSIVE'
    AND actual.roles = ARRAY['authenticated']::name[];

  IF expected_policy_count <> 12 OR (
    SELECT count(*)
    FROM pg_catalog.pg_policies AS policy
    WHERE policy.schemaname = 'public'
      AND policy.tablename IN (
        'clients', 'exercise_library', 'workout_templates', 'workouts',
        'workout_exercises', 'trainer_hidden_exercises'
      )
  ) <> 12 THEN
    RAISE EXCEPTION
      'Cross-reference hardening aborted: unexpected pre-migration policy catalog';
  END IF;

  SELECT count(*)
  INTO invalid_workout_template_count
  FROM public.workouts AS workout
  WHERE workout.template_id IS NOT NULL
    AND NOT EXISTS (
      SELECT 1
      FROM public.workout_templates AS template
      WHERE template.id = workout.template_id
        AND (
          (
            template.trainer_id = workout.trainer_id
            AND template.is_global = false
            AND lower(btrim(template.category)) <> 'global'
          )
          OR (
            template.trainer_id IS NULL
            AND template.is_global = true
          )
        )
    );

  SELECT string_agg(invalid.id::text, ', ' ORDER BY invalid.id)
  INTO invalid_workout_template_sample
  FROM (
    SELECT workout.id
    FROM public.workouts AS workout
    WHERE workout.template_id IS NOT NULL
      AND NOT EXISTS (
        SELECT 1
        FROM public.workout_templates AS template
        WHERE template.id = workout.template_id
          AND (
            (
              template.trainer_id = workout.trainer_id
              AND template.is_global = false
              AND lower(btrim(template.category)) <> 'global'
            )
            OR (template.trainer_id IS NULL AND template.is_global = true)
          )
      )
    ORDER BY workout.id
    LIMIT 10
  ) AS invalid;

  SELECT count(*)
  INTO invalid_current_exercise_count
  FROM public.workout_exercises AS workout_exercise
  WHERE NOT EXISTS (
    SELECT 1
    FROM public.workouts AS workout
    JOIN public.exercise_library AS exercise
      ON exercise.id = workout_exercise.exercise_id
    WHERE workout.id = workout_exercise.workout_id
      AND (
        (exercise.trainer_id = workout.trainer_id AND exercise.is_custom = true)
        OR (exercise.trainer_id IS NULL AND exercise.is_custom = false)
      )
  );

  SELECT string_agg(invalid.id::text, ', ' ORDER BY invalid.id)
  INTO invalid_current_exercise_sample
  FROM (
    SELECT workout_exercise.id
    FROM public.workout_exercises AS workout_exercise
    WHERE NOT EXISTS (
      SELECT 1
      FROM public.workouts AS workout
      JOIN public.exercise_library AS exercise
        ON exercise.id = workout_exercise.exercise_id
      WHERE workout.id = workout_exercise.workout_id
        AND (
          (exercise.trainer_id = workout.trainer_id AND exercise.is_custom = true)
          OR (exercise.trainer_id IS NULL AND exercise.is_custom = false)
        )
    )
    ORDER BY workout_exercise.id
    LIMIT 10
  ) AS invalid;

  SELECT count(*)
  INTO invalid_original_exercise_count
  FROM public.workout_exercises AS workout_exercise
  WHERE workout_exercise.original_exercise_id IS NOT NULL
    AND NOT EXISTS (
      SELECT 1
      FROM public.workouts AS workout
      JOIN public.exercise_library AS exercise
        ON exercise.id = workout_exercise.original_exercise_id
      WHERE workout.id = workout_exercise.workout_id
        AND (
          (exercise.trainer_id = workout.trainer_id AND exercise.is_custom = true)
          OR (exercise.trainer_id IS NULL AND exercise.is_custom = false)
        )
    );

  SELECT string_agg(invalid.id::text, ', ' ORDER BY invalid.id)
  INTO invalid_original_exercise_sample
  FROM (
    SELECT workout_exercise.id
    FROM public.workout_exercises AS workout_exercise
    WHERE workout_exercise.original_exercise_id IS NOT NULL
      AND NOT EXISTS (
        SELECT 1
        FROM public.workouts AS workout
        JOIN public.exercise_library AS exercise
          ON exercise.id = workout_exercise.original_exercise_id
        WHERE workout.id = workout_exercise.workout_id
          AND (
            (exercise.trainer_id = workout.trainer_id AND exercise.is_custom = true)
            OR (exercise.trainer_id IS NULL AND exercise.is_custom = false)
          )
      )
    ORDER BY workout_exercise.id
    LIMIT 10
  ) AS invalid;

  SELECT count(*)
  INTO invalid_hidden_exercise_count
  FROM public.trainer_hidden_exercises AS hidden
  WHERE NOT EXISTS (
    SELECT 1
    FROM public.exercise_library AS exercise
    WHERE exercise.id = hidden.exercise_id
      AND (
        (exercise.trainer_id = hidden.trainer_id AND exercise.is_custom = true)
        OR (exercise.trainer_id IS NULL AND exercise.is_custom = false)
      )
  );

  SELECT string_agg(
    format('%s/%s', invalid.trainer_id, invalid.exercise_id),
    ', ' ORDER BY invalid.trainer_id, invalid.exercise_id
  )
  INTO invalid_hidden_exercise_sample
  FROM (
    SELECT hidden.trainer_id, hidden.exercise_id
    FROM public.trainer_hidden_exercises AS hidden
    WHERE NOT EXISTS (
      SELECT 1
      FROM public.exercise_library AS exercise
      WHERE exercise.id = hidden.exercise_id
        AND (
          (exercise.trainer_id = hidden.trainer_id AND exercise.is_custom = true)
          OR (exercise.trainer_id IS NULL AND exercise.is_custom = false)
        )
    )
    ORDER BY hidden.trainer_id, hidden.exercise_id
    LIMIT 10
  ) AS invalid;

  IF invalid_workout_template_count > 0
     OR invalid_current_exercise_count > 0
     OR invalid_original_exercise_count > 0
     OR invalid_hidden_exercise_count > 0 THEN
    RAISE EXCEPTION USING
      MESSAGE = 'Cross-reference hardening preflight failed: invalid existing references',
      DETAIL = format(
        'workout templates=%s [%s]; current exercises=%s [%s]; original exercises=%s [%s]; hidden exercises=%s [%s]',
        invalid_workout_template_count,
        coalesce(invalid_workout_template_sample, 'none'),
        invalid_current_exercise_count,
        coalesce(invalid_current_exercise_sample, 'none'),
        invalid_original_exercise_count,
        coalesce(invalid_original_exercise_sample, 'none'),
        invalid_hidden_exercise_count,
        coalesce(invalid_hidden_exercise_sample, 'none')
      ),
      HINT = 'Stop. Review rows privately; do not rewrite or delete data automatically.';
  END IF;
END
$cross_reference_preflight$;

ALTER TABLE public.workouts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.workout_exercises ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.trainer_hidden_exercises ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Workouts are owned by trainer" ON public.workouts;

CREATE POLICY "Trainers read own workouts"
  ON public.workouts
  FOR SELECT
  TO authenticated
  USING (trainer_id = (SELECT auth.uid()));

CREATE POLICY "Trainers create own workouts"
  ON public.workouts
  FOR INSERT
  TO authenticated
  WITH CHECK (
    trainer_id = (SELECT auth.uid())
    AND EXISTS (
      SELECT 1
      FROM public.clients
      WHERE clients.id = workouts.client_id
        AND clients.trainer_id = (SELECT auth.uid())
    )
    AND (
      template_id IS NULL
      OR EXISTS (
        SELECT 1
        FROM public.workout_templates AS referenced_template
        WHERE referenced_template.id = workouts.template_id
          AND (
            (
              referenced_template.trainer_id = (SELECT auth.uid())
              AND referenced_template.is_global = false
              AND lower(btrim(referenced_template.category)) <> 'global'
            )
            OR (
              referenced_template.trainer_id IS NULL
              AND referenced_template.is_global = true
            )
          )
      )
    )
  );

CREATE POLICY "Trainers update own workouts"
  ON public.workouts
  FOR UPDATE
  TO authenticated
  USING (trainer_id = (SELECT auth.uid()))
  WITH CHECK (
    trainer_id = (SELECT auth.uid())
    AND EXISTS (
      SELECT 1
      FROM public.clients
      WHERE clients.id = workouts.client_id
        AND clients.trainer_id = (SELECT auth.uid())
    )
    AND (
      template_id IS NULL
      OR EXISTS (
        SELECT 1
        FROM public.workout_templates AS referenced_template
        WHERE referenced_template.id = workouts.template_id
          AND (
            (
              referenced_template.trainer_id = (SELECT auth.uid())
              AND referenced_template.is_global = false
              AND lower(btrim(referenced_template.category)) <> 'global'
            )
            OR (
              referenced_template.trainer_id IS NULL
              AND referenced_template.is_global = true
            )
          )
      )
    )
  );

CREATE POLICY "Trainers delete own workouts"
  ON public.workouts
  FOR DELETE
  TO authenticated
  USING (trainer_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS "Workout exercises follow workout ownership" ON public.workout_exercises;

CREATE POLICY "Trainers read exercises in own workouts"
  ON public.workout_exercises
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.workouts
      WHERE workouts.id = workout_exercises.workout_id
        AND workouts.trainer_id = (SELECT auth.uid())
    )
  );

CREATE POLICY "Trainers create exercises in own workouts"
  ON public.workout_exercises
  FOR INSERT
  TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.workouts
      WHERE workouts.id = workout_exercises.workout_id
        AND workouts.trainer_id = (SELECT auth.uid())
    )
    AND EXISTS (
      SELECT 1
      FROM public.exercise_library AS referenced_exercise
      WHERE referenced_exercise.id = workout_exercises.exercise_id
        AND (
          (
            referenced_exercise.trainer_id = (SELECT auth.uid())
            AND referenced_exercise.is_custom = true
          )
          OR (
            referenced_exercise.trainer_id IS NULL
            AND referenced_exercise.is_custom = false
          )
        )
    )
    AND (
      original_exercise_id IS NULL
      OR EXISTS (
        SELECT 1
        FROM public.exercise_library AS original_exercise
        WHERE original_exercise.id = workout_exercises.original_exercise_id
          AND (
            (
              original_exercise.trainer_id = (SELECT auth.uid())
              AND original_exercise.is_custom = true
            )
            OR (
              original_exercise.trainer_id IS NULL
              AND original_exercise.is_custom = false
            )
          )
      )
    )
  );

CREATE POLICY "Trainers update exercises in own workouts"
  ON public.workout_exercises
  FOR UPDATE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.workouts
      WHERE workouts.id = workout_exercises.workout_id
        AND workouts.trainer_id = (SELECT auth.uid())
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.workouts
      WHERE workouts.id = workout_exercises.workout_id
        AND workouts.trainer_id = (SELECT auth.uid())
    )
    AND EXISTS (
      SELECT 1
      FROM public.exercise_library AS referenced_exercise
      WHERE referenced_exercise.id = workout_exercises.exercise_id
        AND (
          (
            referenced_exercise.trainer_id = (SELECT auth.uid())
            AND referenced_exercise.is_custom = true
          )
          OR (
            referenced_exercise.trainer_id IS NULL
            AND referenced_exercise.is_custom = false
          )
        )
    )
    AND (
      original_exercise_id IS NULL
      OR EXISTS (
        SELECT 1
        FROM public.exercise_library AS original_exercise
        WHERE original_exercise.id = workout_exercises.original_exercise_id
          AND (
            (
              original_exercise.trainer_id = (SELECT auth.uid())
              AND original_exercise.is_custom = true
            )
            OR (
              original_exercise.trainer_id IS NULL
              AND original_exercise.is_custom = false
            )
          )
      )
    )
  );

CREATE POLICY "Trainers delete exercises from own workouts"
  ON public.workout_exercises
  FOR DELETE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.workouts
      WHERE workouts.id = workout_exercises.workout_id
        AND workouts.trainer_id = (SELECT auth.uid())
    )
  );

DROP POLICY IF EXISTS "Trainers manage own hidden exercises"
  ON public.trainer_hidden_exercises;

CREATE POLICY "Trainers read own hidden exercises"
  ON public.trainer_hidden_exercises
  FOR SELECT
  TO authenticated
  USING (trainer_id = (SELECT auth.uid()));

CREATE POLICY "Trainers hide permitted exercises"
  ON public.trainer_hidden_exercises
  FOR INSERT
  TO authenticated
  WITH CHECK (
    trainer_id = (SELECT auth.uid())
    AND EXISTS (
      SELECT 1
      FROM public.exercise_library AS referenced_exercise
      WHERE referenced_exercise.id = trainer_hidden_exercises.exercise_id
        AND (
          (
            referenced_exercise.trainer_id = (SELECT auth.uid())
            AND referenced_exercise.is_custom = true
          )
          OR (
            referenced_exercise.trainer_id IS NULL
            AND referenced_exercise.is_custom = false
          )
        )
    )
  );

CREATE POLICY "Trainers update own hidden exercises"
  ON public.trainer_hidden_exercises
  FOR UPDATE
  TO authenticated
  USING (trainer_id = (SELECT auth.uid()))
  WITH CHECK (
    trainer_id = (SELECT auth.uid())
    AND EXISTS (
      SELECT 1
      FROM public.exercise_library AS referenced_exercise
      WHERE referenced_exercise.id = trainer_hidden_exercises.exercise_id
        AND (
          (
            referenced_exercise.trainer_id = (SELECT auth.uid())
            AND referenced_exercise.is_custom = true
          )
          OR (
            referenced_exercise.trainer_id IS NULL
            AND referenced_exercise.is_custom = false
          )
        )
    )
  );

CREATE POLICY "Trainers unhide own exercises"
  ON public.trainer_hidden_exercises
  FOR DELETE
  TO authenticated
  USING (trainer_id = (SELECT auth.uid()));

-- ============================================================================
-- Migration: 20260904130000_harden_similar_exercise_integrity.sql
-- Position: 31/51
-- ============================================================================

/*
  # Harden similar-exercise integrity

  Enforces the narrow Phase 1C invariant for
  public.exercise_library.similar_exercise_id:

  - NULL remains valid for every source row;
  - a non-NULL source must be a trainer-owned custom exercise;
  - a non-NULL target must be a canonical system exercise;
  - archived canonical targets remain valid;
  - referenced canonical targets cannot be reclassified into invalid targets.

  This migration performs no data rewrite and does not change RLS policies,
  FK semantics, nullability, indexes, similarity_profile, or the migration
  ledger. Every rejected relationship uses the same SQLSTATE/message so the
  validator does not disclose target existence or ownership.
*/

/* Close the preflight-to-trigger-install race for this one DDL transaction. */
LOCK TABLE public.exercise_library IN SHARE ROW EXCLUSIVE MODE;

DO $similar_exercise_preflight$
DECLARE
  invalid_reference_count bigint;
  exercise_policy_count bigint;
  exercise_policy_fingerprint text;
  migration_owner_can_bypass_rls boolean;
BEGIN
  IF to_regclass('public.exercise_library') IS NULL THEN
    RAISE EXCEPTION
      'Similar-exercise hardening aborted: required table is absent';
  END IF;

  SELECT
    role_row.rolsuper
      OR role_row.rolbypassrls
      OR relation.relowner = role_row.oid
  INTO migration_owner_can_bypass_rls
  FROM pg_catalog.pg_roles AS role_row
  CROSS JOIN pg_catalog.pg_class AS relation
  WHERE role_row.rolname = current_user
    AND relation.oid = 'public.exercise_library'::regclass;

  IF migration_owner_can_bypass_rls IS DISTINCT FROM true THEN
    RAISE EXCEPTION
      'Similar-exercise hardening aborted: migration owner cannot bypass table RLS';
  END IF;

  IF (
    SELECT count(*)
    FROM pg_catalog.pg_attribute AS attribute
    WHERE attribute.attrelid = 'public.exercise_library'::regclass
      AND attribute.attnum > 0
      AND NOT attribute.attisdropped
      AND (attribute.attname, attribute.atttypid, attribute.attnotnull) IN (
        ('id', 'uuid'::regtype::oid, true),
        ('trainer_id', 'uuid'::regtype::oid, false),
        ('is_custom', 'boolean'::regtype::oid, true),
        ('similar_exercise_id', 'uuid'::regtype::oid, false)
      )
  ) <> 4 OR EXISTS (
    SELECT 1
    FROM pg_catalog.pg_attribute AS attribute
    WHERE attribute.attrelid = 'public.exercise_library'::regclass
      AND attribute.attname = 'similar_exercise_id'
      AND attribute.attnum > 0
      AND NOT attribute.attisdropped
      AND attribute.atthasdef
  ) THEN
    RAISE EXCEPTION
      'Similar-exercise hardening aborted: required column shape drifted';
  END IF;

  IF NOT coalesce((
    SELECT relation.relrowsecurity AND NOT relation.relforcerowsecurity
    FROM pg_catalog.pg_class AS relation
    WHERE relation.oid = 'public.exercise_library'::regclass
  ), false) THEN
    RAISE EXCEPTION
      'Similar-exercise hardening aborted: exercise_library RLS state drifted';
  END IF;

  IF (
    SELECT count(*)
    FROM pg_catalog.pg_constraint AS constraint_row
    JOIN pg_catalog.pg_attribute AS source_attribute
      ON source_attribute.attrelid = constraint_row.conrelid
     AND constraint_row.conkey = ARRAY[source_attribute.attnum]::smallint[]
    JOIN pg_catalog.pg_attribute AS target_attribute
      ON target_attribute.attrelid = constraint_row.confrelid
     AND constraint_row.confkey = ARRAY[target_attribute.attnum]::smallint[]
    WHERE constraint_row.conrelid = 'public.exercise_library'::regclass
      AND source_attribute.attname = 'similar_exercise_id'
      AND constraint_row.confrelid = 'public.exercise_library'::regclass
      AND target_attribute.attname = 'id'
      AND constraint_row.contype = 'f'
      AND constraint_row.convalidated
      AND NOT constraint_row.condeferrable
      AND NOT constraint_row.condeferred
      AND constraint_row.confdeltype = 'n'
      AND constraint_row.confupdtype = 'a'
  ) <> 1 THEN
    RAISE EXCEPTION
      'Similar-exercise hardening aborted: self-FK shape or actions drifted';
  END IF;

  IF (
    SELECT count(*)
    FROM pg_catalog.pg_indexes AS index_row
    WHERE index_row.schemaname = 'public'
      AND index_row.tablename = 'exercise_library'
      AND index_row.indexdef ILIKE '%similar_exercise_id%'
  ) <> 1 OR NOT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_indexes AS index_row
    WHERE index_row.schemaname = 'public'
      AND index_row.tablename = 'exercise_library'
      AND index_row.indexname = 'exercise_library_similar_exercise_idx'
      AND index_row.indexdef ILIKE '%(trainer_id, similar_exercise_id)%'
      AND index_row.indexdef ILIKE
        '%WHERE%is_custom%true%similar_exercise_id IS NOT NULL%'
  ) THEN
    RAISE EXCEPTION
      'Similar-exercise hardening aborted: similarity index drifted';
  END IF;

  SELECT
    count(*)::bigint,
    pg_catalog.md5(coalesce(string_agg(
      pg_catalog.md5(jsonb_build_array(
        policy.policyname, policy.permissive, to_jsonb(policy.roles),
        policy.cmd, policy.qual, policy.with_check
      )::text),
      '' ORDER BY policy.policyname, policy.cmd
    ), ''))
  INTO exercise_policy_count, exercise_policy_fingerprint
  FROM pg_catalog.pg_policies AS policy
  WHERE policy.schemaname = 'public'
    AND policy.tablename = 'exercise_library';

  IF exercise_policy_count <> 4
     OR exercise_policy_fingerprint <> 'ba1c89f91824395a74e270bc98c324b5'
     OR EXISTS (
       SELECT 1
       FROM pg_catalog.pg_policies AS policy
       WHERE policy.schemaname = 'public'
         AND policy.tablename = 'exercise_library'
         AND (
           policy.permissive <> 'PERMISSIVE'
           OR policy.roles <> ARRAY['authenticated']::name[]
         )
     ) THEN
    RAISE EXCEPTION
      'Similar-exercise hardening aborted: migration-29 policy state drifted';
  END IF;

  IF (
    SELECT count(*)
    FROM pg_catalog.pg_trigger AS trigger_row
    WHERE trigger_row.tgrelid = 'public.exercise_library'::regclass
      AND NOT trigger_row.tgisinternal
  ) <> 1 OR NOT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_trigger AS trigger_row
    WHERE trigger_row.tgrelid = 'public.exercise_library'::regclass
      AND NOT trigger_row.tgisinternal
      AND trigger_row.tgname = 'set_exercise_library_updated_at'
      AND trigger_row.tgenabled IN ('O', 'A')
      AND trigger_row.tgfoid = to_regprocedure('public.set_updated_at()')
  ) THEN
    RAISE EXCEPTION
      'Similar-exercise hardening aborted: existing trigger state drifted';
  END IF;

  IF to_regprocedure('public.validate_exercise_similarity_target()') IS NOT NULL
     OR EXISTS (
       SELECT 1
       FROM pg_catalog.pg_trigger AS trigger_row
       WHERE trigger_row.tgrelid = 'public.exercise_library'::regclass
         AND NOT trigger_row.tgisinternal
         AND trigger_row.tgname = 'validate_exercise_similarity_target'
     ) THEN
    RAISE EXCEPTION
      'Similar-exercise hardening aborted: validator object already exists';
  END IF;

  SELECT count(*)::bigint
  INTO invalid_reference_count
  FROM public.exercise_library AS source
  LEFT JOIN public.exercise_library AS target
    ON target.id = source.similar_exercise_id
  WHERE source.similar_exercise_id IS NOT NULL
    AND NOT (
      source.trainer_id IS NOT NULL
      AND source.is_custom = true
      AND source.similar_exercise_id IS DISTINCT FROM source.id
      AND target.id IS NOT NULL
      AND target.trainer_id IS NULL
      AND target.is_custom = false
    );

  IF invalid_reference_count <> 0 THEN
    RAISE EXCEPTION
      'Similar-exercise hardening aborted: % existing relationships violate the candidate invariant',
      invalid_reference_count;
  END IF;
END
$similar_exercise_preflight$;

CREATE FUNCTION public.validate_exercise_similarity_target()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $validator$
DECLARE
  canonical_target_found boolean;
BEGIN
  /*
    A target UPDATE already holds its row lock before this BEFORE trigger runs.
    Rejecting a canonical-to-noncanonical transition while references exist
    closes the reverse direction even for RLS-bypassing writers.
  */
  IF TG_OP = 'UPDATE'
     AND OLD.trainer_id IS NULL
     AND OLD.is_custom = false
     AND NOT (NEW.trainer_id IS NULL AND NEW.is_custom = false)
     AND EXISTS (
       SELECT 1
       FROM public.exercise_library AS referencing_source
       WHERE referencing_source.similar_exercise_id = OLD.id
     ) THEN
    RAISE EXCEPTION USING
      ERRCODE = '23514',
      MESSAGE = 'Similar exercise relationship violates canonical target integrity';
  END IF;

  IF NEW.similar_exercise_id IS NULL THEN
    RETURN NEW;
  END IF;

  IF NEW.trainer_id IS NULL
     OR NEW.is_custom IS DISTINCT FROM true
     OR NEW.similar_exercise_id = NEW.id THEN
    RAISE EXCEPTION USING
      ERRCODE = '23514',
      MESSAGE = 'Similar exercise relationship violates canonical target integrity';
  END IF;

  /*
    Hold a row-level SHARE lock through transaction end. Target reclassification,
    key changes, and deletion must wait; after waiting, this predicate is
    rechecked against the current tuple before a relationship can commit.
  */
  SELECT true
  INTO canonical_target_found
  FROM public.exercise_library AS target
  WHERE target.id = NEW.similar_exercise_id
    AND target.trainer_id IS NULL
    AND target.is_custom = false
  FOR SHARE;

  IF canonical_target_found IS DISTINCT FROM true THEN
    RAISE EXCEPTION USING
      ERRCODE = '23514',
      MESSAGE = 'Similar exercise relationship violates canonical target integrity';
  END IF;

  RETURN NEW;
END
$validator$;

CREATE TRIGGER validate_exercise_similarity_target
  BEFORE INSERT OR UPDATE OF id, trainer_id, is_custom, similar_exercise_id
  ON public.exercise_library
  FOR EACH ROW
  EXECUTE FUNCTION public.validate_exercise_similarity_target();

REVOKE EXECUTE ON FUNCTION public.validate_exercise_similarity_target() FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.validate_exercise_similarity_target() FROM anon;
REVOKE EXECUTE ON FUNCTION public.validate_exercise_similarity_target() FROM authenticated;

DO $similar_exercise_postcondition$
DECLARE
  validator_oid oid := to_regprocedure(
    'public.validate_exercise_similarity_target()'
  );
  validator_owner oid;
BEGIN
  SELECT procedure_row.proowner
  INTO validator_owner
  FROM pg_catalog.pg_proc AS procedure_row
  WHERE procedure_row.oid = validator_oid;

  IF validator_oid IS NULL OR NOT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_proc AS procedure_row
    JOIN pg_catalog.pg_namespace AS namespace_row
      ON namespace_row.oid = procedure_row.pronamespace
    WHERE procedure_row.oid = validator_oid
      AND namespace_row.nspname = 'public'
      AND procedure_row.proname = 'validate_exercise_similarity_target'
      AND procedure_row.prorettype = 'trigger'::regtype
      AND procedure_row.prosecdef
      AND procedure_row.proconfig = ARRAY['search_path=pg_catalog']::text[]
      AND (
        EXISTS (
          SELECT 1 FROM pg_catalog.pg_roles AS owner_role
          WHERE owner_role.oid = procedure_row.proowner
            AND (owner_role.rolsuper OR owner_role.rolbypassrls)
        )
        OR procedure_row.proowner = (
          SELECT relation.relowner
          FROM pg_catalog.pg_class AS relation
          WHERE relation.oid = 'public.exercise_library'::regclass
        )
      )
  ) THEN
    RAISE EXCEPTION
      'Similar-exercise hardening aborted: validator function shape is unsafe';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM pg_catalog.aclexplode(coalesce(
      (SELECT procedure_row.proacl
       FROM pg_catalog.pg_proc AS procedure_row
       WHERE procedure_row.oid = validator_oid),
      pg_catalog.acldefault('f', validator_owner)
    )) AS privilege_row
    WHERE privilege_row.privilege_type = 'EXECUTE'
      AND privilege_row.grantee IN (
        0,
        coalesce((SELECT oid FROM pg_catalog.pg_roles WHERE rolname = 'anon'), 0),
        coalesce((SELECT oid FROM pg_catalog.pg_roles WHERE rolname = 'authenticated'), 0)
      )
  ) THEN
    RAISE EXCEPTION
      'Similar-exercise hardening aborted: validator EXECUTE ACL is too broad';
  END IF;

  IF (
    SELECT count(*)
    FROM pg_catalog.pg_trigger AS trigger_row
    WHERE trigger_row.tgrelid = 'public.exercise_library'::regclass
      AND NOT trigger_row.tgisinternal
      AND trigger_row.tgname = 'validate_exercise_similarity_target'
      AND trigger_row.tgenabled IN ('O', 'A')
      AND trigger_row.tgfoid = validator_oid
      AND (trigger_row.tgtype & 1) = 1
      AND (trigger_row.tgtype & 2) = 2
      AND (trigger_row.tgtype & 4) = 4
      AND (trigger_row.tgtype & 16) = 16
      AND pg_catalog.pg_get_triggerdef(trigger_row.oid, true) ILIKE
        '%BEFORE INSERT OR UPDATE OF id, trainer_id, is_custom, similar_exercise_id%'
  ) <> 1 THEN
    RAISE EXCEPTION
      'Similar-exercise hardening aborted: validator trigger shape is invalid';
  END IF;
END
$similar_exercise_postcondition$;

-- ============================================================================
-- Migration: 20260906120000_transactional_workout_mutations.sql
-- Position: 32/51
-- ============================================================================

/*
  # Transactional workout mutations

  Replaces three browser-orchestrated mutation graphs with one database
  transaction each: save/edit a workout aggregate, reschedule/merge a workout,
  and replace the remaining sets of one workout exercise.

  These RPCs are SECURITY DEFINER because each operation must mutate several
  RLS-protected tables atomically. Every function fixes search_path, derives the
  trainer from auth.uid(), performs its own ownership/reference checks, locks
  mutable rows in stable UUID order, and is executable only by authenticated.
*/

DO $migration_32_preflight$
DECLARE
  migration_owner_can_bypass_rls boolean;
BEGIN
  IF to_regclass('public.clients') IS NULL
     OR to_regclass('public.exercise_library') IS NULL
     OR to_regclass('public.workout_templates') IS NULL
     OR to_regclass('public.workouts') IS NULL
     OR to_regclass('public.workout_exercises') IS NULL
     OR to_regclass('public.workout_exercise_sets') IS NULL THEN
    RAISE EXCEPTION
      'Transactional workout mutations aborted: required relation is absent';
  END IF;

  SELECT role_row.rolsuper
      OR role_row.rolbypassrls
      OR bool_and(relation.relowner = role_row.oid)
  INTO migration_owner_can_bypass_rls
  FROM pg_catalog.pg_roles AS role_row
  CROSS JOIN pg_catalog.pg_class AS relation
  WHERE role_row.rolname = current_user
    AND relation.oid IN (
      'public.clients'::regclass,
      'public.exercise_library'::regclass,
      'public.workout_templates'::regclass,
      'public.workouts'::regclass,
      'public.workout_exercises'::regclass,
      'public.workout_exercise_sets'::regclass
    )
  GROUP BY role_row.rolsuper, role_row.rolbypassrls;

  IF migration_owner_can_bypass_rls IS DISTINCT FROM true THEN
    RAISE EXCEPTION
      'Transactional workout mutations aborted: function owner cannot safely access required relations';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM pg_catalog.pg_class AS relation
    WHERE relation.oid IN (
      'public.clients'::regclass,
      'public.exercise_library'::regclass,
      'public.workout_templates'::regclass,
      'public.workouts'::regclass,
      'public.workout_exercises'::regclass,
      'public.workout_exercise_sets'::regclass
    )
      AND NOT relation.relrowsecurity
  ) THEN
    RAISE EXCEPTION
      'Transactional workout mutations aborted: required RLS state drifted';
  END IF;

  IF to_regprocedure(
      'public.save_workout_plan_atomic(uuid,uuid,uuid,text,date,time without time zone,jsonb,timestamp with time zone)'
    ) IS NOT NULL
     OR to_regprocedure(
      'public.reschedule_workout_atomic(uuid,date,time without time zone,boolean,text)'
    ) IS NOT NULL
     OR to_regprocedure(
      'public.replace_remaining_workout_sets_atomic(uuid,uuid,uuid[])'
    ) IS NOT NULL THEN
    RAISE EXCEPTION
      'Transactional workout mutations aborted: a migration-32 RPC already exists';
  END IF;
END
$migration_32_preflight$;

CREATE FUNCTION public.save_workout_plan_atomic(
  p_workout_id uuid,
  p_template_id uuid,
  p_client_id uuid,
  p_name text,
  p_scheduled_date date,
  p_scheduled_time time without time zone,
  p_entries jsonb,
  p_expected_updated_at timestamp with time zone DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $save_workout$
DECLARE
  v_trainer_id uuid := auth.uid();
  v_source public.workouts%ROWTYPE;
  v_target public.workouts%ROWTYPE;
  v_target_id uuid;
  v_entry record;
  v_workout_exercise_id uuid;
  v_previous_ids uuid[] := ARRAY[]::uuid[];
  v_kept_ids uuid[] := ARRAY[]::uuid[];
  v_entry_count integer;
  v_valid_count integer;
  v_existing_set_count integer;
BEGIN
  IF v_trainer_id IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = '42501',
      MESSAGE = 'Authentication is required';
  END IF;

  IF p_client_id IS NULL OR p_entries IS NULL
     OR pg_catalog.jsonb_typeof(p_entries) <> 'array' THEN
    RAISE EXCEPTION USING ERRCODE = '22023',
      MESSAGE = 'Workout payload is invalid';
  END IF;

  SELECT count(*)::integer
  INTO v_entry_count
  FROM pg_catalog.jsonb_to_recordset(p_entries) AS entry(
    workout_exercise_id uuid,
    exercise_id uuid,
    sets integer,
    reps integer,
    rpe numeric,
    rest_seconds integer,
    weight numeric
  );

  IF EXISTS (
    SELECT 1
    FROM pg_catalog.jsonb_to_recordset(p_entries) AS entry(
      workout_exercise_id uuid,
      exercise_id uuid,
      sets integer,
      reps integer,
      rpe numeric,
      rest_seconds integer,
      weight numeric
    )
    WHERE entry.exercise_id IS NULL
       OR entry.sets IS NULL OR entry.sets < 0
       OR entry.reps IS NULL OR entry.reps < 0
       OR entry.rest_seconds IS NULL OR entry.rest_seconds < 0
  ) OR EXISTS (
    SELECT entry.workout_exercise_id
    FROM pg_catalog.jsonb_to_recordset(p_entries) AS entry(
      workout_exercise_id uuid,
      exercise_id uuid,
      sets integer,
      reps integer,
      rpe numeric,
      rest_seconds integer,
      weight numeric
    )
    WHERE entry.workout_exercise_id IS NOT NULL
    GROUP BY entry.workout_exercise_id
    HAVING count(*) > 1
  ) THEN
    RAISE EXCEPTION USING ERRCODE = '22023',
      MESSAGE = 'Workout entries are invalid';
  END IF;

  /* One advisory key serializes creation/merge decisions for a schedule slot. */
  IF p_scheduled_date IS NOT NULL AND p_scheduled_time IS NOT NULL THEN
    PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(
      v_trainer_id::text || '|' || p_client_id::text || '|'
        || p_scheduled_date::text || '|' || p_scheduled_time::text,
      0
    ));
  END IF;

  /* Lock the source and every potential collision in stable UUID order. */
  PERFORM 1
  FROM public.workouts AS workout
  WHERE workout.id = p_workout_id
     OR (
       p_scheduled_date IS NOT NULL
       AND p_scheduled_time IS NOT NULL
       AND workout.trainer_id = v_trainer_id
       AND workout.client_id = p_client_id
       AND workout.scheduled_date = p_scheduled_date
       AND workout.scheduled_time = p_scheduled_time
       AND workout.status <> 'completed'
     )
  ORDER BY workout.id
  FOR UPDATE;

  IF p_workout_id IS NOT NULL THEN
    SELECT * INTO v_source
    FROM public.workouts AS workout
    WHERE workout.id = p_workout_id
      AND workout.trainer_id = v_trainer_id;

    IF NOT FOUND THEN
      RAISE EXCEPTION USING ERRCODE = 'P0001',
        MESSAGE = 'Workout was not found or is unavailable';
    END IF;
    IF v_source.client_id IS DISTINCT FROM p_client_id THEN
      RAISE EXCEPTION USING ERRCODE = '23514',
        MESSAGE = 'Workout client cannot be changed by save';
    END IF;
    IF p_expected_updated_at IS NOT NULL
       AND v_source.updated_at IS DISTINCT FROM p_expected_updated_at THEN
      RAISE EXCEPTION USING ERRCODE = '40001',
        MESSAGE = 'Workout changed since it was loaded';
    END IF;
  END IF;

  PERFORM 1
  FROM public.clients AS client
  WHERE client.id = p_client_id
    AND client.trainer_id = v_trainer_id
  FOR KEY SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = '23514',
      MESSAGE = 'Workout client is unavailable';
  END IF;

  IF p_template_id IS NOT NULL THEN
    PERFORM 1
    FROM public.workout_templates AS template
    WHERE template.id = p_template_id
      AND (
        (template.trainer_id = v_trainer_id
          AND template.is_global = false
          AND pg_catalog.lower(pg_catalog.btrim(template.category)) <> 'global')
        OR (template.trainer_id IS NULL AND template.is_global = true)
      )
    FOR SHARE;
    IF NOT FOUND THEN
      RAISE EXCEPTION USING ERRCODE = '23514',
        MESSAGE = 'Workout template is unavailable';
    END IF;
  END IF;

  v_target_id := p_workout_id;
  IF p_scheduled_date IS NOT NULL AND p_scheduled_time IS NOT NULL THEN
    SELECT candidate.* INTO v_target
    FROM public.workouts AS candidate
    WHERE candidate.trainer_id = v_trainer_id
      AND candidate.client_id = p_client_id
      AND candidate.scheduled_date = p_scheduled_date
      AND candidate.scheduled_time = p_scheduled_time
      AND candidate.status <> 'completed'
      AND candidate.id IS DISTINCT FROM p_workout_id
      AND (
        (p_workout_id IS NULL AND NOT EXISTS (
          SELECT 1 FROM public.workout_exercises AS target_exercise
          WHERE target_exercise.workout_id = candidate.id
        ))
        OR (p_workout_id IS NOT NULL AND (
          NOT EXISTS (
          SELECT 1 FROM public.workout_exercises AS source_exercise
          WHERE source_exercise.workout_id = p_workout_id
        )
          OR NOT EXISTS (
            SELECT 1 FROM public.workout_exercises AS target_exercise
            WHERE target_exercise.workout_id = candidate.id
          )
        ))
      )
    ORDER BY candidate.created_at, candidate.id
    LIMIT 1;

    IF FOUND THEN
      v_target_id := v_target.id;
    ELSIF EXISTS (
      SELECT 1 FROM public.workouts AS collision
      WHERE collision.trainer_id = v_trainer_id
        AND collision.client_id = p_client_id
        AND collision.scheduled_date = p_scheduled_date
        AND collision.scheduled_time = p_scheduled_time
        AND collision.status <> 'completed'
        AND collision.id IS DISTINCT FROM p_workout_id
    ) THEN
      RAISE EXCEPTION USING ERRCODE = '23505',
        MESSAGE = 'A populated workout already occupies this schedule slot';
    END IF;
  END IF;

  /* Lock aggregate children after parent locks, always in UUID order. */
  PERFORM 1
  FROM public.workout_exercises AS workout_exercise
  WHERE workout_exercise.workout_id = ANY(
    pg_catalog.array_remove(ARRAY[p_workout_id, v_target_id]::uuid[], NULL)
  )
  ORDER BY workout_exercise.id
  FOR UPDATE;

  PERFORM 1
  FROM public.workout_exercise_sets AS workout_set
  JOIN public.workout_exercises AS workout_exercise
    ON workout_exercise.id = workout_set.workout_exercise_id
  WHERE workout_exercise.workout_id = ANY(
    pg_catalog.array_remove(ARRAY[p_workout_id, v_target_id]::uuid[], NULL)
  )
  ORDER BY workout_set.id
  FOR UPDATE OF workout_set;

  SELECT count(*)::integer INTO v_valid_count
  FROM (
    SELECT DISTINCT entry.exercise_id
    FROM pg_catalog.jsonb_to_recordset(p_entries) AS entry(
      workout_exercise_id uuid,
      exercise_id uuid,
      sets integer,
      reps integer,
      rpe numeric,
      rest_seconds integer,
      weight numeric
    )
  ) AS requested
  JOIN public.exercise_library AS exercise ON exercise.id = requested.exercise_id
  WHERE (exercise.trainer_id = v_trainer_id AND exercise.is_custom = true)
     OR (exercise.trainer_id IS NULL AND exercise.is_custom = false);

  IF v_valid_count <> (
    SELECT count(DISTINCT entry.exercise_id)::integer
    FROM pg_catalog.jsonb_to_recordset(p_entries) AS entry(
      workout_exercise_id uuid,
      exercise_id uuid,
      sets integer,
      reps integer,
      rpe numeric,
      rest_seconds integer,
      weight numeric
    )
  ) THEN
    RAISE EXCEPTION USING ERRCODE = '23514',
      MESSAGE = 'A workout exercise is unavailable';
  END IF;

  PERFORM 1
  FROM public.exercise_library AS exercise
  JOIN (
    SELECT DISTINCT entry.exercise_id
    FROM pg_catalog.jsonb_to_recordset(p_entries) AS entry(
      workout_exercise_id uuid,
      exercise_id uuid,
      sets integer,
      reps integer,
      rpe numeric,
      rest_seconds integer,
      weight numeric
    )
  ) AS requested ON requested.exercise_id = exercise.id
  ORDER BY exercise.id
  FOR SHARE OF exercise;

  IF EXISTS (
    SELECT 1
    FROM pg_catalog.jsonb_to_recordset(p_entries) AS entry(
      workout_exercise_id uuid,
      exercise_id uuid,
      sets integer,
      reps integer,
      rpe numeric,
      rest_seconds integer,
      weight numeric
    )
    WHERE entry.workout_exercise_id IS NOT NULL
      AND NOT EXISTS (
        SELECT 1 FROM public.workout_exercises AS existing
        WHERE existing.id = entry.workout_exercise_id
          AND existing.workout_id = ANY(
            pg_catalog.array_remove(ARRAY[p_workout_id, v_target_id]::uuid[], NULL)
          )
      )
  ) THEN
    RAISE EXCEPTION USING ERRCODE = '40001',
      MESSAGE = 'Workout exercise list changed since it was loaded';
  END IF;

  IF v_target_id IS NULL THEN
    INSERT INTO public.workouts (
      client_id, trainer_id, template_id, name, scheduled_date,
      scheduled_time, status
    ) VALUES (
      p_client_id, v_trainer_id, p_template_id,
      coalesce(nullif(pg_catalog.btrim(p_name), ''), 'Workout'),
      p_scheduled_date, p_scheduled_time, 'scheduled'
    ) RETURNING id INTO v_target_id;
  ELSE
    IF p_workout_id IS NOT NULL AND v_target_id <> p_workout_id THEN
      /* A merge is permitted only when one side is empty; preserve source rows. */
      UPDATE public.workout_exercises
      SET workout_id = v_target_id
      WHERE workout_id = p_workout_id;
    END IF;

    UPDATE public.workouts
    SET name = coalesce(
          nullif(pg_catalog.btrim(p_name), ''), 'Workout'
        ),
        status = 'scheduled',
        template_id = p_template_id,
        scheduled_date = p_scheduled_date,
        scheduled_time = p_scheduled_time
    WHERE id = v_target_id;

    IF p_workout_id IS NOT NULL AND v_target_id <> p_workout_id THEN
      DELETE FROM public.workouts WHERE id = p_workout_id;
    END IF;
  END IF;

  SELECT coalesce(array_agg(workout_exercise.id), ARRAY[]::uuid[])
  INTO v_previous_ids
  FROM public.workout_exercises AS workout_exercise
  WHERE workout_exercise.workout_id = v_target_id;

  /* Vacate the unique order namespace before rebuilding the requested order. */
  WITH ordered AS (
    SELECT workout_exercise.id,
      row_number() OVER (ORDER BY workout_exercise.id)::integer AS ordinal
    FROM public.workout_exercises AS workout_exercise
    WHERE workout_exercise.workout_id = v_target_id
  )
  UPDATE public.workout_exercises AS workout_exercise
  SET order_index = -1000000 - ordered.ordinal
  FROM ordered
  WHERE workout_exercise.id = ordered.id;

  FOR v_entry IN
    SELECT
      nullif(item.value ->> 'workout_exercise_id', '')::uuid
        AS workout_exercise_id,
      (item.value ->> 'exercise_id')::uuid AS exercise_id,
      (item.value ->> 'sets')::integer AS sets,
      (item.value ->> 'reps')::integer AS reps,
      (item.value ->> 'rpe')::numeric AS rpe,
      (item.value ->> 'rest_seconds')::integer AS rest_seconds,
      (item.value ->> 'weight')::numeric AS weight,
      item.ordinal::integer - 1 AS order_index
    FROM pg_catalog.jsonb_array_elements(p_entries)
      WITH ORDINALITY AS item(value, ordinal)
    ORDER BY item.ordinal
  LOOP
    v_workout_exercise_id := v_entry.workout_exercise_id;

    IF v_workout_exercise_id IS NOT NULL
       AND v_workout_exercise_id = ANY(v_previous_ids) THEN
      UPDATE public.workout_exercises
      SET exercise_id = v_entry.exercise_id,
          order_index = v_entry.order_index,
          prescribed_sets = v_entry.sets,
          prescribed_reps = v_entry.reps,
          prescribed_rpe = v_entry.rpe,
          rest_seconds = v_entry.rest_seconds
      WHERE id = v_workout_exercise_id;
    ELSE
      INSERT INTO public.workout_exercises (
        workout_id, exercise_id, order_index, prescribed_sets,
        prescribed_reps, prescribed_rpe, rest_seconds
      ) VALUES (
        v_target_id, v_entry.exercise_id, v_entry.order_index, v_entry.sets,
        v_entry.reps, v_entry.rpe, v_entry.rest_seconds
      ) RETURNING id INTO v_workout_exercise_id;
    END IF;

    v_kept_ids := array_append(v_kept_ids, v_workout_exercise_id);

    SELECT count(*)::integer INTO v_existing_set_count
    FROM public.workout_exercise_sets AS workout_set
    WHERE workout_set.workout_exercise_id = v_workout_exercise_id;

    IF v_existing_set_count < v_entry.sets THEN
      INSERT INTO public.workout_exercise_sets (
        workout_exercise_id, set_number, weight, reps, rpe, completed
      )
      SELECT v_workout_exercise_id, generated.set_number,
        coalesce(v_entry.weight, 0), v_entry.reps, v_entry.rpe, false
      FROM pg_catalog.generate_series(
        v_existing_set_count + 1, v_entry.sets
      ) AS generated(set_number);
    ELSIF v_existing_set_count > v_entry.sets THEN
      DELETE FROM public.workout_exercise_sets AS workout_set
      WHERE workout_set.id IN (
        SELECT removable.id
        FROM public.workout_exercise_sets AS removable
        WHERE removable.workout_exercise_id = v_workout_exercise_id
        ORDER BY removable.set_number, removable.id
        OFFSET v_entry.sets
      );
    END IF;

    WITH numbered AS (
      SELECT workout_set.id,
        row_number() OVER (
          ORDER BY workout_set.set_number, workout_set.id
        )::integer AS set_number
      FROM public.workout_exercise_sets AS workout_set
      WHERE workout_set.workout_exercise_id = v_workout_exercise_id
    )
    UPDATE public.workout_exercise_sets AS workout_set
    SET set_number = numbered.set_number
    FROM numbered
    WHERE workout_set.id = numbered.id;
  END LOOP;

  DELETE FROM public.workout_exercises AS workout_exercise
  WHERE workout_exercise.workout_id = v_target_id
    AND NOT (workout_exercise.id = ANY(v_kept_ids));

  IF pg_catalog.cardinality(v_kept_ids) <> v_entry_count THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001',
      MESSAGE = 'Workout was not saved with every requested exercise';
  END IF;

  RETURN v_target_id;
END
$save_workout$;

CREATE FUNCTION public.reschedule_workout_atomic(
  p_workout_id uuid,
  p_scheduled_date date,
  p_scheduled_time time without time zone,
  p_update_time boolean DEFAULT true,
  p_name text DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $reschedule_workout$
DECLARE
  v_trainer_id uuid := auth.uid();
  v_source public.workouts%ROWTYPE;
  v_target public.workouts%ROWTYPE;
  v_effective_time time without time zone;
  v_source_has_exercises boolean;
  v_target_has_exercises boolean;
BEGIN
  IF v_trainer_id IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = '42501',
      MESSAGE = 'Authentication is required';
  END IF;

  SELECT * INTO v_source
  FROM public.workouts AS workout
  WHERE workout.id = p_workout_id
    AND workout.trainer_id = v_trainer_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001',
      MESSAGE = 'Workout was not found or is unavailable';
  END IF;

  v_effective_time := CASE
    WHEN p_update_time THEN p_scheduled_time
    ELSE v_source.scheduled_time
  END;

  IF p_scheduled_date IS NOT NULL AND v_effective_time IS NOT NULL
     AND v_source.status <> 'completed' THEN
    PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(
      v_trainer_id::text || '|' || v_source.client_id::text || '|'
        || p_scheduled_date::text || '|' || v_effective_time::text,
      0
    ));
  END IF;

  PERFORM 1
  FROM public.workouts AS workout
  WHERE workout.id = p_workout_id
     OR (
       p_scheduled_date IS NOT NULL
       AND v_effective_time IS NOT NULL
       AND v_source.status <> 'completed'
       AND workout.trainer_id = v_trainer_id
       AND workout.client_id = v_source.client_id
       AND workout.scheduled_date = p_scheduled_date
       AND workout.scheduled_time = v_effective_time
       AND workout.status <> 'completed'
     )
  ORDER BY workout.id
  FOR UPDATE;

  SELECT * INTO v_source
  FROM public.workouts AS workout
  WHERE workout.id = p_workout_id
    AND workout.trainer_id = v_trainer_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = '40001',
      MESSAGE = 'Workout changed while rescheduling';
  END IF;

  v_effective_time := CASE
    WHEN p_update_time THEN p_scheduled_time
    ELSE v_source.scheduled_time
  END;

  IF p_scheduled_date IS NOT NULL AND v_effective_time IS NOT NULL
     AND v_source.status <> 'completed' THEN
    SELECT EXISTS (
      SELECT 1 FROM public.workout_exercises AS source_exercise
      WHERE source_exercise.workout_id = p_workout_id
    ) INTO v_source_has_exercises;

    SELECT candidate.* INTO v_target
    FROM public.workouts AS candidate
    WHERE candidate.trainer_id = v_trainer_id
      AND candidate.client_id = v_source.client_id
      AND candidate.scheduled_date = p_scheduled_date
      AND candidate.scheduled_time = v_effective_time
      AND candidate.status <> 'completed'
      AND candidate.id <> p_workout_id
      AND (
        NOT v_source_has_exercises
        OR NOT EXISTS (
          SELECT 1 FROM public.workout_exercises AS target_exercise
          WHERE target_exercise.workout_id = candidate.id
        )
      )
    ORDER BY candidate.created_at, candidate.id
    LIMIT 1;

    IF FOUND THEN
      SELECT EXISTS (
        SELECT 1 FROM public.workout_exercises AS target_exercise
        WHERE target_exercise.workout_id = v_target.id
      ) INTO v_target_has_exercises;

      PERFORM 1
      FROM public.workout_exercises AS workout_exercise
      WHERE workout_exercise.workout_id IN (p_workout_id, v_target.id)
      ORDER BY workout_exercise.id
      FOR UPDATE;

      IF NOT v_target_has_exercises THEN
        UPDATE public.workout_exercises
        SET workout_id = v_target.id
        WHERE workout_id = p_workout_id;

        UPDATE public.workouts
        SET name = coalesce(
              nullif(pg_catalog.btrim(p_name), ''), v_source.name
            ),
            status = v_source.status,
            template_id = v_source.template_id
        WHERE id = v_target.id;
      ELSIF p_name IS NOT NULL AND pg_catalog.btrim(p_name) <> '' THEN
        UPDATE public.workouts SET name = p_name WHERE id = v_target.id;
      END IF;

      DELETE FROM public.workouts WHERE id = p_workout_id;
      RETURN v_target.id;
    END IF;

    IF EXISTS (
      SELECT 1 FROM public.workouts AS collision
      WHERE collision.trainer_id = v_trainer_id
        AND collision.client_id = v_source.client_id
        AND collision.scheduled_date = p_scheduled_date
        AND collision.scheduled_time = v_effective_time
        AND collision.status <> 'completed'
        AND collision.id <> p_workout_id
    ) THEN
      RAISE EXCEPTION USING ERRCODE = '23505',
        MESSAGE = 'A populated workout already occupies this schedule slot';
    END IF;
  END IF;

  UPDATE public.workouts
  SET scheduled_date = p_scheduled_date,
      scheduled_time = CASE
        WHEN p_update_time THEN p_scheduled_time
        ELSE scheduled_time
      END,
      name = CASE
        WHEN p_name IS NOT NULL AND pg_catalog.btrim(p_name) <> '' THEN p_name
        ELSE name
      END
  WHERE id = p_workout_id;

  RETURN p_workout_id;
END
$reschedule_workout$;

CREATE FUNCTION public.replace_remaining_workout_sets_atomic(
  p_workout_exercise_id uuid,
  p_replacement_exercise_id uuid,
  p_ordered_workout_exercise_ids uuid[]
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $replace_remaining_sets$
DECLARE
  v_trainer_id uuid := auth.uid();
  v_workout_id uuid;
  v_original public.workout_exercises%ROWTYPE;
  v_replacement_id uuid;
  v_remaining_ids uuid[];
  v_remaining_count integer;
  v_completed_count integer;
  v_source_index integer;
  v_next_order uuid[];
BEGIN
  IF v_trainer_id IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = '42501',
      MESSAGE = 'Authentication is required';
  END IF;

  SELECT workout_exercise.workout_id INTO v_workout_id
  FROM public.workout_exercises AS workout_exercise
  WHERE workout_exercise.id = p_workout_exercise_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001',
      MESSAGE = 'Workout exercise was not found or is unavailable';
  END IF;

  PERFORM 1
  FROM public.workouts AS workout
  WHERE workout.id = v_workout_id
    AND workout.trainer_id = v_trainer_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001',
      MESSAGE = 'Workout exercise was not found or is unavailable';
  END IF;

  PERFORM 1
  FROM public.workout_exercises AS workout_exercise
  WHERE workout_exercise.workout_id = v_workout_id
  ORDER BY workout_exercise.id
  FOR UPDATE;

  SELECT * INTO v_original
  FROM public.workout_exercises AS workout_exercise
  WHERE workout_exercise.id = p_workout_exercise_id
    AND workout_exercise.workout_id = v_workout_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = '40001',
      MESSAGE = 'Workout exercise changed while replacing sets';
  END IF;

  PERFORM 1
  FROM public.workout_exercise_sets AS workout_set
  JOIN public.workout_exercises AS workout_exercise
    ON workout_exercise.id = workout_set.workout_exercise_id
  WHERE workout_exercise.workout_id = v_workout_id
  ORDER BY workout_set.id
  FOR UPDATE OF workout_set;

  PERFORM 1
  FROM public.exercise_library AS exercise
  WHERE exercise.id = p_replacement_exercise_id
    AND (
      (exercise.trainer_id = v_trainer_id AND exercise.is_custom = true)
      OR (exercise.trainer_id IS NULL AND exercise.is_custom = false)
    )
  FOR SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = '23514',
      MESSAGE = 'Replacement exercise is unavailable';
  END IF;

  IF p_ordered_workout_exercise_ids IS NULL
     OR pg_catalog.cardinality(p_ordered_workout_exercise_ids) <> (
       SELECT count(*) FROM public.workout_exercises AS workout_exercise
       WHERE workout_exercise.workout_id = v_workout_id
     )
     OR (
       SELECT count(DISTINCT ordered.id)
       FROM pg_catalog.unnest(p_ordered_workout_exercise_ids) AS ordered(id)
     ) <> pg_catalog.cardinality(p_ordered_workout_exercise_ids)
     OR EXISTS (
       (SELECT workout_exercise.id
        FROM public.workout_exercises AS workout_exercise
        WHERE workout_exercise.workout_id = v_workout_id
        EXCEPT
        SELECT ordered.id
        FROM pg_catalog.unnest(p_ordered_workout_exercise_ids) AS ordered(id))
       UNION ALL
       (SELECT ordered.id
        FROM pg_catalog.unnest(p_ordered_workout_exercise_ids) AS ordered(id)
        EXCEPT
        SELECT workout_exercise.id
        FROM public.workout_exercises AS workout_exercise
        WHERE workout_exercise.workout_id = v_workout_id)
     ) THEN
    RAISE EXCEPTION USING ERRCODE = '40001',
      MESSAGE = 'Workout exercise order changed since it was loaded';
  END IF;

  SELECT coalesce(array_agg(workout_set.id ORDER BY workout_set.set_number, workout_set.id), ARRAY[]::uuid[]),
    count(*)::integer
  INTO v_remaining_ids, v_remaining_count
  FROM public.workout_exercise_sets AS workout_set
  WHERE workout_set.workout_exercise_id = p_workout_exercise_id
    AND NOT workout_set.completed;

  IF v_remaining_count = 0 THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001',
      MESSAGE = 'There are no remaining sets to replace';
  END IF;

  SELECT count(*)::integer INTO v_completed_count
  FROM public.workout_exercise_sets AS workout_set
  WHERE workout_set.workout_exercise_id = p_workout_exercise_id
    AND workout_set.completed;

  INSERT INTO public.workout_exercises (
    workout_id, exercise_id, order_index, prescribed_sets, prescribed_reps,
    prescribed_rpe, rest_seconds, notes, is_substitution,
    original_exercise_id
  ) VALUES (
    v_workout_id,
    p_replacement_exercise_id,
    -2000000,
    v_remaining_count,
    v_original.prescribed_reps,
    v_original.prescribed_rpe,
    v_original.rest_seconds,
    coalesce(v_original.notes, ''),
    true,
    v_original.exercise_id
  ) RETURNING id INTO v_replacement_id;

  UPDATE public.workout_exercise_sets
  SET workout_exercise_id = v_replacement_id
  WHERE id = ANY(v_remaining_ids);

  WITH completed AS (
    SELECT workout_set.id,
      row_number() OVER (
        ORDER BY workout_set.set_number, workout_set.id
      )::integer AS set_number
    FROM public.workout_exercise_sets AS workout_set
    WHERE workout_set.workout_exercise_id = p_workout_exercise_id
  )
  UPDATE public.workout_exercise_sets AS workout_set
  SET set_number = completed.set_number
  FROM completed
  WHERE workout_set.id = completed.id;

  WITH remaining AS (
    SELECT workout_set.id,
      row_number() OVER (
        ORDER BY workout_set.set_number, workout_set.id
      )::integer AS set_number
    FROM public.workout_exercise_sets AS workout_set
    WHERE workout_set.workout_exercise_id = v_replacement_id
  )
  UPDATE public.workout_exercise_sets AS workout_set
  SET set_number = remaining.set_number
  FROM remaining
  WHERE workout_set.id = remaining.id;

  UPDATE public.workout_exercises
  SET prescribed_sets = v_completed_count
  WHERE id = p_workout_exercise_id;

  v_source_index := pg_catalog.array_position(
    p_ordered_workout_exercise_ids, p_workout_exercise_id
  );
  v_next_order := p_ordered_workout_exercise_ids[1:v_source_index]
    || ARRAY[v_replacement_id]::uuid[]
    || p_ordered_workout_exercise_ids[v_source_index + 1:
      pg_catalog.cardinality(p_ordered_workout_exercise_ids)];

  WITH temporary AS (
    SELECT ordered.id, ordered.ordinality::integer AS ordinal
    FROM pg_catalog.unnest(v_next_order) WITH ORDINALITY AS ordered(id, ordinality)
  )
  UPDATE public.workout_exercises AS workout_exercise
  SET order_index = -1000000 - temporary.ordinal
  FROM temporary
  WHERE workout_exercise.id = temporary.id;

  WITH final_order AS (
    SELECT ordered.id, ordered.ordinality::integer - 1 AS order_index
    FROM pg_catalog.unnest(v_next_order) WITH ORDINALITY AS ordered(id, ordinality)
  )
  UPDATE public.workout_exercises AS workout_exercise
  SET order_index = final_order.order_index
  FROM final_order
  WHERE workout_exercise.id = final_order.id;

  /* Invalidate stale aggregate-save payloads after this child-graph mutation. */
  UPDATE public.workouts
  SET updated_at = pg_catalog.clock_timestamp()
  WHERE id = v_workout_id;

  RETURN v_replacement_id;
END
$replace_remaining_sets$;

REVOKE ALL ON FUNCTION public.save_workout_plan_atomic(
  uuid, uuid, uuid, text, date, time without time zone, jsonb,
  timestamp with time zone
) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.reschedule_workout_atomic(
  uuid, date, time without time zone, boolean, text
) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.replace_remaining_workout_sets_atomic(
  uuid, uuid, uuid[]
) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.save_workout_plan_atomic(
  uuid, uuid, uuid, text, date, time without time zone, jsonb,
  timestamp with time zone
) TO authenticated;
GRANT EXECUTE ON FUNCTION public.reschedule_workout_atomic(
  uuid, date, time without time zone, boolean, text
) TO authenticated;
GRANT EXECUTE ON FUNCTION public.replace_remaining_workout_sets_atomic(
  uuid, uuid, uuid[]
) TO authenticated;

COMMENT ON FUNCTION public.save_workout_plan_atomic(
  uuid, uuid, uuid, text, date, time without time zone, jsonb,
  timestamp with time zone
) IS 'Atomically creates or edits a trainer-owned workout aggregate.';
COMMENT ON FUNCTION public.reschedule_workout_atomic(
  uuid, date, time without time zone, boolean, text
) IS 'Atomically reschedules or merges a trainer-owned workout.';
COMMENT ON FUNCTION public.replace_remaining_workout_sets_atomic(
  uuid, uuid, uuid[]
) IS 'Atomically moves incomplete sets into a replacement workout exercise.';

DO $migration_32_postcondition$
DECLARE
  function_oid oid;
  function_owner oid;
  function_signature text;
BEGIN
  FOREACH function_signature IN ARRAY ARRAY[
    'public.save_workout_plan_atomic(uuid,uuid,uuid,text,date,time without time zone,jsonb,timestamp with time zone)',
    'public.reschedule_workout_atomic(uuid,date,time without time zone,boolean,text)',
    'public.replace_remaining_workout_sets_atomic(uuid,uuid,uuid[])'
  ]::text[]
  LOOP
    function_oid := to_regprocedure(function_signature);
    SELECT procedure_row.proowner INTO function_owner
    FROM pg_catalog.pg_proc AS procedure_row
    WHERE procedure_row.oid = function_oid;

    IF function_oid IS NULL OR NOT EXISTS (
      SELECT 1
      FROM pg_catalog.pg_proc AS procedure_row
      WHERE procedure_row.oid = function_oid
        AND procedure_row.prosecdef
        AND procedure_row.proconfig = ARRAY['search_path=pg_catalog']::text[]
    ) THEN
      RAISE EXCEPTION
        'Transactional workout mutations aborted: unsafe function shape for %',
        function_signature;
    END IF;

    IF EXISTS (
      SELECT 1
      FROM pg_catalog.aclexplode(coalesce(
        (SELECT procedure_row.proacl
         FROM pg_catalog.pg_proc AS procedure_row
         WHERE procedure_row.oid = function_oid),
        pg_catalog.acldefault('f', function_owner)
      )) AS privilege_row
      WHERE privilege_row.privilege_type = 'EXECUTE'
        AND privilege_row.grantee IN (
          0,
          coalesce((SELECT oid FROM pg_catalog.pg_roles WHERE rolname = 'anon'), 0)
        )
    ) OR NOT pg_catalog.has_function_privilege(
      'authenticated', function_oid, 'EXECUTE'
    ) THEN
      RAISE EXCEPTION
        'Transactional workout mutations aborted: unsafe function ACL for %',
        function_signature;
    END IF;
  END LOOP;
END
$migration_32_postcondition$;

-- ============================================================================
-- Migration: 20260908120000_add_exercise_group_foundation.sql
-- Position: 33/51
-- ============================================================================

/*
  # Exercise group backend foundation

  Adds stable logical group slots without changing the frozen migration 32.
  A workout_exercise is a physical continuation segment; slot cardinality,
  rather than row cardinality, determines superset/triset/giant-set semantics.
*/

CREATE TABLE public.workout_exercise_groups (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workout_id uuid NOT NULL REFERENCES public.workouts(id) ON DELETE CASCADE,
  rest_between_exercises_seconds integer NOT NULL DEFAULT 0
    CHECK (rest_between_exercises_seconds BETWEEN 0 AND 3600),
  rest_between_rounds_seconds integer NOT NULL DEFAULT 90
    CHECK (rest_between_rounds_seconds BETWEEN 0 AND 3600),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, workout_id)
);

CREATE TABLE public.workout_exercise_group_slots (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workout_id uuid NOT NULL REFERENCES public.workouts(id) ON DELETE CASCADE,
  group_id uuid,
  position integer,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT workout_group_slot_membership_shape CHECK (
    (group_id IS NULL AND position IS NULL)
    OR (group_id IS NOT NULL AND position IS NOT NULL AND position >= 0)
  ),
  CONSTRAINT workout_group_slot_group_fk
    FOREIGN KEY (group_id, workout_id)
    REFERENCES public.workout_exercise_groups(id, workout_id)
    ON DELETE CASCADE
    DEFERRABLE INITIALLY DEFERRED,
  UNIQUE (id, workout_id)
);

ALTER TABLE public.workout_exercises
  ADD COLUMN group_slot_id uuid,
  ADD COLUMN continuation_index integer NOT NULL DEFAULT 0
    CHECK (continuation_index >= 0),
  ADD COLUMN round_offset integer NOT NULL DEFAULT 0
    CHECK (round_offset >= 0),
  ADD CONSTRAINT workout_exercises_group_slot_fk
    FOREIGN KEY (group_slot_id, workout_id)
    REFERENCES public.workout_exercise_group_slots(id, workout_id)
    ON DELETE NO ACTION
    DEFERRABLE INITIALLY DEFERRED,
  ADD CONSTRAINT workout_exercises_continuation_shape CHECK (
    group_slot_id IS NOT NULL OR (continuation_index = 0 AND round_offset = 0)
  );

CREATE UNIQUE INDEX workout_group_slots_group_position_idx
  ON public.workout_exercise_group_slots(group_id, position)
  WHERE group_id IS NOT NULL;

CREATE UNIQUE INDEX workout_exercises_slot_continuation_idx
  ON public.workout_exercises(group_slot_id, continuation_index)
  WHERE group_slot_id IS NOT NULL;

CREATE INDEX workout_exercise_groups_workout_idx
  ON public.workout_exercise_groups(workout_id);
CREATE INDEX workout_group_slots_workout_idx
  ON public.workout_exercise_group_slots(workout_id);

CREATE TABLE public.workout_template_exercise_groups (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  template_id uuid NOT NULL
    REFERENCES public.workout_templates(id) ON DELETE CASCADE,
  rest_between_exercises_seconds integer NOT NULL DEFAULT 0
    CHECK (rest_between_exercises_seconds BETWEEN 0 AND 3600),
  rest_between_rounds_seconds integer NOT NULL DEFAULT 90
    CHECK (rest_between_rounds_seconds BETWEEN 0 AND 3600),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, template_id)
);

ALTER TABLE public.workout_template_exercises
  ADD COLUMN group_id uuid,
  ADD COLUMN group_order integer,
  ADD CONSTRAINT workout_template_exercise_group_shape CHECK (
    (group_id IS NULL AND group_order IS NULL)
    OR (group_id IS NOT NULL AND group_order IS NOT NULL AND group_order >= 0)
  ),
  ADD CONSTRAINT workout_template_exercise_group_fk
    FOREIGN KEY (group_id, template_id)
    REFERENCES public.workout_template_exercise_groups(id, template_id)
    ON DELETE NO ACTION
    DEFERRABLE INITIALLY DEFERRED;

CREATE UNIQUE INDEX workout_template_exercises_group_order_idx
  ON public.workout_template_exercises(group_id, group_order)
  WHERE group_id IS NOT NULL;
CREATE INDEX workout_template_exercise_groups_template_idx
  ON public.workout_template_exercise_groups(template_id);

CREATE TRIGGER set_workout_exercise_groups_updated_at
  BEFORE UPDATE ON public.workout_exercise_groups
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER set_workout_exercise_group_slots_updated_at
  BEFORE UPDATE ON public.workout_exercise_group_slots
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER set_workout_template_exercise_groups_updated_at
  BEFORE UPDATE ON public.workout_template_exercise_groups
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.workout_exercise_groups ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.workout_exercise_group_slots ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.workout_template_exercise_groups ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Trainers read groups in own workouts"
  ON public.workout_exercise_groups FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.workouts
    WHERE workouts.id = workout_exercise_groups.workout_id
      AND workouts.trainer_id = (SELECT auth.uid())
  ));

CREATE POLICY "Trainers read slots in own workouts"
  ON public.workout_exercise_group_slots FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.workouts
    WHERE workouts.id = workout_exercise_group_slots.workout_id
      AND workouts.trainer_id = (SELECT auth.uid())
  ));

CREATE POLICY "Authenticated users read groups in visible templates"
  ON public.workout_template_exercise_groups FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.workout_templates AS template
    WHERE template.id = workout_template_exercise_groups.template_id
      AND ((template.trainer_id = (SELECT auth.uid())
            AND NOT template.is_global
            AND lower(btrim(template.category)) <> 'global')
        OR (template.trainer_id IS NULL AND template.is_global))
  ));

CREATE POLICY "Trainers create groups in own private templates"
  ON public.workout_template_exercise_groups FOR INSERT TO authenticated
  WITH CHECK (EXISTS (
    SELECT 1 FROM public.workout_templates AS template
    WHERE template.id = workout_template_exercise_groups.template_id
      AND template.trainer_id = (SELECT auth.uid())
      AND NOT template.is_global
      AND lower(btrim(template.category)) <> 'global'
  ));

CREATE POLICY "Trainers update groups in own private templates"
  ON public.workout_template_exercise_groups FOR UPDATE TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.workout_templates AS template
    WHERE template.id = workout_template_exercise_groups.template_id
      AND template.trainer_id = (SELECT auth.uid())
      AND NOT template.is_global
      AND lower(btrim(template.category)) <> 'global'
  ))
  WITH CHECK (EXISTS (
    SELECT 1 FROM public.workout_templates AS template
    WHERE template.id = workout_template_exercise_groups.template_id
      AND template.trainer_id = (SELECT auth.uid())
      AND NOT template.is_global
      AND lower(btrim(template.category)) <> 'global'
  ));

CREATE POLICY "Trainers delete groups from own private templates"
  ON public.workout_template_exercise_groups FOR DELETE TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.workout_templates AS template
    WHERE template.id = workout_template_exercise_groups.template_id
      AND template.trainer_id = (SELECT auth.uid())
      AND NOT template.is_global
      AND lower(btrim(template.category)) <> 'global'
  ));

REVOKE ALL ON public.workout_exercise_groups,
  public.workout_exercise_group_slots FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.workout_exercise_groups,
  public.workout_exercise_group_slots TO authenticated;
REVOKE ALL ON public.workout_template_exercise_groups FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE
  ON public.workout_template_exercise_groups TO authenticated;

CREATE FUNCTION public.normalize_exercise_group_singletons()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $normalize_groups$
BEGIN
  DELETE FROM public.workout_exercise_group_slots AS slot
  WHERE NOT EXISTS (
    SELECT 1 FROM public.workout_exercises AS workout_exercise
    WHERE workout_exercise.group_slot_id = slot.id
  );

  /* Keep a standalone slot when it owns continuation segments. */
  UPDATE public.workout_exercise_group_slots AS slot
  SET group_id = NULL, position = NULL
  WHERE slot.group_id IN (
    SELECT exercise_group.id
    FROM public.workout_exercise_groups AS exercise_group
    LEFT JOIN public.workout_exercise_group_slots AS member
      ON member.group_id = exercise_group.id
    GROUP BY exercise_group.id
    HAVING count(member.id) = 1
  );

  DELETE FROM public.workout_exercise_groups AS exercise_group
  WHERE NOT EXISTS (
    SELECT 1 FROM public.workout_exercise_group_slots AS slot
    WHERE slot.group_id = exercise_group.id
  );

  UPDATE public.workout_template_exercises AS template_exercise
  SET group_id = NULL, group_order = NULL
  WHERE template_exercise.group_id IN (
    SELECT template_group.id
    FROM public.workout_template_exercise_groups AS template_group
    LEFT JOIN public.workout_template_exercises AS member
      ON member.group_id = template_group.id
    GROUP BY template_group.id
    HAVING count(member.id) = 1
  );

  DELETE FROM public.workout_template_exercise_groups AS template_group
  WHERE NOT EXISTS (
    SELECT 1 FROM public.workout_template_exercises AS template_exercise
    WHERE template_exercise.group_id = template_group.id
  );
END
$normalize_groups$;

CREATE FUNCTION public.assert_exercise_group_integrity()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $assert_groups$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM public.workout_exercise_groups AS exercise_group
    LEFT JOIN public.workout_exercise_group_slots AS slot
      ON slot.group_id = exercise_group.id
    GROUP BY exercise_group.id
    HAVING count(slot.id) < 2
  ) THEN
    RAISE EXCEPTION USING ERRCODE = '23514',
      MESSAGE = 'Exercise group must contain at least two logical slots';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM (
      SELECT slot.group_id, count(*) AS slot_count,
        min(slot.position) AS minimum_position,
        max(slot.position) AS maximum_position
      FROM public.workout_exercise_group_slots AS slot
      WHERE slot.group_id IS NOT NULL
      GROUP BY slot.group_id
    ) AS grouped_slot
    WHERE grouped_slot.minimum_position <> 0
       OR grouped_slot.maximum_position <> grouped_slot.slot_count - 1
  ) THEN
    RAISE EXCEPTION USING ERRCODE = '23514',
      MESSAGE = 'Exercise group slot positions must be contiguous from zero';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM (
      SELECT workout_exercise.group_slot_id,
        count(*) AS segment_count,
        min(workout_exercise.continuation_index) AS minimum_index,
        max(workout_exercise.continuation_index) AS maximum_index
      FROM public.workout_exercises AS workout_exercise
      WHERE workout_exercise.group_slot_id IS NOT NULL
      GROUP BY workout_exercise.group_slot_id
    ) AS continuation
    WHERE continuation.minimum_index <> 0
       OR continuation.maximum_index <> continuation.segment_count - 1
  ) THEN
    RAISE EXCEPTION USING ERRCODE = '23514',
      MESSAGE = 'Exercise continuation indexes must be contiguous from zero';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM (
      SELECT workout_exercise.id, workout_exercise.round_offset,
        coalesce(sum(workout_exercise.prescribed_sets) OVER (
          PARTITION BY workout_exercise.group_slot_id
          ORDER BY workout_exercise.continuation_index
          ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING
        ), 0)::integer AS expected_offset
      FROM public.workout_exercises AS workout_exercise
      WHERE workout_exercise.group_slot_id IS NOT NULL
    ) AS continuation
    WHERE continuation.round_offset <> continuation.expected_offset
  ) THEN
    RAISE EXCEPTION USING ERRCODE = '23514',
      MESSAGE = 'Exercise continuation round offsets are invalid';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM (
      SELECT workout_exercise.group_slot_id, count(*) AS segment_count,
        min(workout_exercise.order_index) AS minimum_order,
        max(workout_exercise.order_index) AS maximum_order
      FROM public.workout_exercises AS workout_exercise
      WHERE workout_exercise.group_slot_id IS NOT NULL
      GROUP BY workout_exercise.group_slot_id
    ) AS slot_segment
    WHERE slot_segment.maximum_order - slot_segment.minimum_order + 1
      <> slot_segment.segment_count
  ) THEN
    RAISE EXCEPTION USING ERRCODE = '23514',
      MESSAGE = 'Continuation segments of a logical slot must remain contiguous';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM (
      SELECT slot.group_id, count(workout_exercise.id) AS row_count,
        min(workout_exercise.order_index) AS minimum_order,
        max(workout_exercise.order_index) AS maximum_order
      FROM public.workout_exercise_group_slots AS slot
      JOIN public.workout_exercises AS workout_exercise
        ON workout_exercise.group_slot_id = slot.id
      WHERE slot.group_id IS NOT NULL
      GROUP BY slot.group_id
    ) AS group_row
    WHERE group_row.maximum_order - group_row.minimum_order + 1
      <> group_row.row_count
  ) THEN
    RAISE EXCEPTION USING ERRCODE = '23514',
      MESSAGE = 'Grouped logical slots must remain contiguous in workout order';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM (
      SELECT slot.id, slot.position,
        row_number() OVER (
          PARTITION BY slot.group_id
          ORDER BY min(workout_exercise.order_index), slot.id
        )::integer - 1 AS expected_position
      FROM public.workout_exercise_group_slots AS slot
      JOIN public.workout_exercises AS workout_exercise
        ON workout_exercise.group_slot_id = slot.id
      WHERE slot.group_id IS NOT NULL
      GROUP BY slot.id, slot.group_id, slot.position
    ) AS ordered_slot
    WHERE ordered_slot.position <> ordered_slot.expected_position
  ) THEN
    RAISE EXCEPTION USING ERRCODE = '23514',
      MESSAGE = 'Exercise group slot position disagrees with workout order';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.workout_exercise_group_slots AS slot
    JOIN public.workout_exercises AS workout_exercise
      ON workout_exercise.group_slot_id = slot.id
    WHERE slot.workout_id <> workout_exercise.workout_id
  ) OR EXISTS (
    SELECT 1
    FROM public.workout_exercise_groups AS exercise_group
    JOIN public.workout_exercise_group_slots AS slot
      ON slot.group_id = exercise_group.id
    WHERE slot.workout_id <> exercise_group.workout_id
  ) THEN
    RAISE EXCEPTION USING ERRCODE = '23514',
      MESSAGE = 'Exercise group ownership graph is invalid';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.workout_template_exercise_groups AS template_group
    LEFT JOIN public.workout_template_exercises AS template_exercise
      ON template_exercise.group_id = template_group.id
    GROUP BY template_group.id
    HAVING count(template_exercise.id) < 2
  ) THEN
    RAISE EXCEPTION USING ERRCODE = '23514',
      MESSAGE = 'Template exercise group must contain at least two exercises';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM (
      SELECT template_exercise.group_id, count(*) AS member_count,
        min(template_exercise.group_order) AS minimum_order,
        max(template_exercise.group_order) AS maximum_order,
        min(template_exercise.order_index) AS minimum_global_order,
        max(template_exercise.order_index) AS maximum_global_order
      FROM public.workout_template_exercises AS template_exercise
      WHERE template_exercise.group_id IS NOT NULL
      GROUP BY template_exercise.group_id
    ) AS template_group
    WHERE template_group.minimum_order <> 0
       OR template_group.maximum_order <> template_group.member_count - 1
       OR template_group.maximum_global_order
          - template_group.minimum_global_order + 1 <> template_group.member_count
  ) THEN
    RAISE EXCEPTION USING ERRCODE = '23514',
      MESSAGE = 'Template exercise group order must be contiguous';
  END IF;


  IF EXISTS (
    SELECT 1
    FROM (
      SELECT template_exercise.id, template_exercise.group_order,
        row_number() OVER (
          PARTITION BY template_exercise.group_id
          ORDER BY template_exercise.order_index, template_exercise.id
        )::integer - 1 AS expected_group_order
      FROM public.workout_template_exercises AS template_exercise
      WHERE template_exercise.group_id IS NOT NULL
    ) AS ordered_template_exercise
    WHERE ordered_template_exercise.group_order
      <> ordered_template_exercise.expected_group_order
  ) THEN
    RAISE EXCEPTION USING ERRCODE = '23514',
      MESSAGE = 'Template group order disagrees with template exercise order';
  END IF;
END
$assert_groups$;

CREATE FUNCTION public.enforce_exercise_group_integrity()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $enforce_groups$
BEGIN
  PERFORM public.normalize_exercise_group_singletons();
  PERFORM public.assert_exercise_group_integrity();
  RETURN NULL;
END
$enforce_groups$;

CREATE CONSTRAINT TRIGGER enforce_workout_exercise_group_integrity
  AFTER INSERT OR UPDATE OR DELETE ON public.workout_exercise_groups
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW
  EXECUTE FUNCTION public.enforce_exercise_group_integrity();
CREATE CONSTRAINT TRIGGER enforce_workout_group_slot_integrity
  AFTER INSERT OR UPDATE OR DELETE ON public.workout_exercise_group_slots
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW
  EXECUTE FUNCTION public.enforce_exercise_group_integrity();
CREATE CONSTRAINT TRIGGER enforce_workout_exercise_membership_integrity
  AFTER INSERT OR UPDATE OR DELETE ON public.workout_exercises
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW
  EXECUTE FUNCTION public.enforce_exercise_group_integrity();
CREATE CONSTRAINT TRIGGER enforce_template_exercise_group_integrity
  AFTER INSERT OR UPDATE OR DELETE ON public.workout_template_exercise_groups
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW
  EXECUTE FUNCTION public.enforce_exercise_group_integrity();
CREATE CONSTRAINT TRIGGER enforce_template_exercise_membership_integrity
  AFTER INSERT OR UPDATE OR DELETE ON public.workout_template_exercises
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW
  EXECUTE FUNCTION public.enforce_exercise_group_integrity();

REVOKE ALL ON FUNCTION public.normalize_exercise_group_singletons() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.assert_exercise_group_integrity() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.enforce_exercise_group_integrity() FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.apply_workout_exercise_group_payload(
  p_workout_id uuid,
  p_template_id uuid,
  p_entries jsonb
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $apply_group_payload$
DECLARE
  has_explicit_group_payload boolean;
  group_row record;
  slot_row record;
  entry_row record;
  generated_group_id uuid;
  generated_slot_id uuid;
BEGIN
  SELECT EXISTS (
    SELECT 1
    FROM pg_catalog.jsonb_array_elements(p_entries) AS item(value)
    WHERE item.value ?| ARRAY[
      'group_id', 'group_slot_id', 'group_order', 'continuation_index',
      'round_offset', 'group_rest_between_exercises_seconds',
      'group_rest_between_rounds_seconds'
    ]
  ) INTO has_explicit_group_payload;

  IF NOT has_explicit_group_payload THEN
    /* Old callers preserve an already-grouped aggregate exactly as it is. */
    IF EXISTS (
      SELECT 1 FROM public.workout_exercises AS workout_exercise
      WHERE workout_exercise.workout_id = p_workout_id
        AND workout_exercise.group_slot_id IS NOT NULL
    ) OR p_template_id IS NULL OR NOT EXISTS (
      SELECT 1 FROM public.workout_template_exercises AS template_exercise
      WHERE template_exercise.template_id = p_template_id
        AND template_exercise.group_id IS NOT NULL
    ) THEN
      PERFORM public.normalize_exercise_group_singletons();
      PERFORM public.assert_exercise_group_integrity();
      RETURN;
    END IF;

    /* Auto-materialize template groups only for an exact ordered template copy. */
    IF (SELECT count(*) FROM public.workout_template_exercises
        WHERE template_id = p_template_id) <> pg_catalog.jsonb_array_length(p_entries)
       OR EXISTS (
         SELECT 1
         FROM pg_catalog.jsonb_array_elements(p_entries)
           WITH ORDINALITY AS item(value, ordinal)
         LEFT JOIN public.workout_template_exercises AS template_exercise
           ON template_exercise.template_id = p_template_id
          AND template_exercise.order_index = item.ordinal::integer - 1
         WHERE template_exercise.id IS NULL
            OR template_exercise.exercise_id IS DISTINCT FROM
              (item.value ->> 'exercise_id')::uuid
       ) THEN
      RETURN;
    END IF;

    FOR group_row IN
      SELECT template_group.*
      FROM public.workout_template_exercise_groups AS template_group
      WHERE template_group.template_id = p_template_id
      ORDER BY template_group.id
    LOOP
      generated_group_id := pg_catalog.gen_random_uuid();
      INSERT INTO public.workout_exercise_groups(
        id, workout_id, rest_between_exercises_seconds,
        rest_between_rounds_seconds
      ) VALUES (
        generated_group_id, p_workout_id,
        group_row.rest_between_exercises_seconds,
        group_row.rest_between_rounds_seconds
      );

      FOR slot_row IN
        SELECT template_exercise.order_index, template_exercise.group_order
        FROM public.workout_template_exercises AS template_exercise
        WHERE template_exercise.template_id = p_template_id
          AND template_exercise.group_id = group_row.id
        ORDER BY template_exercise.group_order
      LOOP
        generated_slot_id := pg_catalog.gen_random_uuid();
        INSERT INTO public.workout_exercise_group_slots(
          id, workout_id, group_id, position
        ) VALUES (
          generated_slot_id, p_workout_id, generated_group_id,
          slot_row.group_order
        );

        UPDATE public.workout_exercises AS workout_exercise
        SET group_slot_id = generated_slot_id,
            continuation_index = 0,
            round_offset = 0
        WHERE workout_exercise.workout_id = p_workout_id
          AND workout_exercise.order_index = slot_row.order_index;
      END LOOP;
    END LOOP;

    PERFORM public.normalize_exercise_group_singletons();
    PERFORM public.assert_exercise_group_integrity();
    RETURN;
  END IF;

  IF pg_catalog.jsonb_array_length(p_entries) <> (
    SELECT count(*) FROM public.workout_exercises AS workout_exercise
    WHERE workout_exercise.workout_id = p_workout_id
  ) THEN
    RAISE EXCEPTION USING ERRCODE = '22023',
      MESSAGE = 'Workout group payload does not match the saved exercise list';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM pg_catalog.jsonb_to_recordset(p_entries) AS entry(
      group_id uuid, group_slot_id uuid, group_order integer,
      continuation_index integer, round_offset integer,
      group_rest_between_exercises_seconds integer,
      group_rest_between_rounds_seconds integer
    )
    WHERE (entry.group_id IS NOT NULL AND
          (entry.group_slot_id IS NULL OR entry.group_order IS NULL
           OR entry.group_rest_between_exercises_seconds IS NULL
           OR entry.group_rest_between_rounds_seconds IS NULL))
       OR (entry.group_id IS NULL AND entry.group_order IS NOT NULL)
       OR coalesce(entry.group_order, 0) < 0
       OR coalesce(entry.continuation_index, 0) < 0
       OR coalesce(entry.round_offset, 0) < 0
       OR coalesce(entry.group_rest_between_exercises_seconds, 0)
          NOT BETWEEN 0 AND 3600
       OR coalesce(entry.group_rest_between_rounds_seconds, 0)
          NOT BETWEEN 0 AND 3600
  ) THEN
    RAISE EXCEPTION USING ERRCODE = '22023',
      MESSAGE = 'Workout group payload is invalid';
  END IF;

  IF EXISTS (
    SELECT entry.group_id
    FROM pg_catalog.jsonb_to_recordset(p_entries) AS entry(
      group_id uuid, group_slot_id uuid, group_order integer,
      group_rest_between_exercises_seconds integer,
      group_rest_between_rounds_seconds integer
    )
    WHERE entry.group_id IS NOT NULL
    GROUP BY entry.group_id
    HAVING count(DISTINCT entry.group_rest_between_exercises_seconds) <> 1
       OR count(DISTINCT entry.group_rest_between_rounds_seconds) <> 1
  ) OR EXISTS (
    SELECT entry.group_slot_id
    FROM pg_catalog.jsonb_to_recordset(p_entries) AS entry(
      group_id uuid, group_slot_id uuid, group_order integer
    )
    WHERE entry.group_slot_id IS NOT NULL
    GROUP BY entry.group_slot_id
    HAVING count(DISTINCT entry.group_id) > 1
       OR count(*) FILTER (WHERE entry.group_id IS NULL) NOT IN (0, count(*))
       OR count(DISTINCT entry.group_order) > 1
       OR count(*) FILTER (WHERE entry.group_order IS NULL) NOT IN (0, count(*))
  ) THEN
    RAISE EXCEPTION USING ERRCODE = '22023',
      MESSAGE = 'Workout group identity is inconsistent';
  END IF;

  IF EXISTS (
    WITH parsed AS (
      SELECT entry.*, item.ordinal::integer - 1 AS ordinal
      FROM pg_catalog.jsonb_array_elements(p_entries)
        WITH ORDINALITY AS item(value, ordinal)
      CROSS JOIN LATERAL pg_catalog.jsonb_to_record(item.value) AS entry(
        group_id uuid, group_slot_id uuid, group_order integer,
        continuation_index integer, round_offset integer, sets integer
      )
    ), continued AS (
      SELECT parsed.*,
        coalesce(sum(parsed.sets) OVER (
          PARTITION BY parsed.group_slot_id
          ORDER BY coalesce(parsed.continuation_index, 0)
          ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING
        ), 0)::integer AS expected_offset,
        count(*) OVER (PARTITION BY parsed.group_slot_id) AS segment_count,
        min(parsed.ordinal) OVER (PARTITION BY parsed.group_slot_id) AS first_order,
        max(parsed.ordinal) OVER (PARTITION BY parsed.group_slot_id) AS last_order
      FROM parsed
      WHERE parsed.group_slot_id IS NOT NULL
    )
    SELECT 1 FROM continued
    WHERE coalesce(continued.round_offset, 0) <> continued.expected_offset
       OR continued.last_order - continued.first_order + 1
          <> continued.segment_count
  ) OR EXISTS (
    WITH parsed AS (
      SELECT entry.*, item.ordinal::integer - 1 AS ordinal
      FROM pg_catalog.jsonb_array_elements(p_entries)
        WITH ORDINALITY AS item(value, ordinal)
      CROSS JOIN LATERAL pg_catalog.jsonb_to_record(item.value) AS entry(
        group_id uuid, group_slot_id uuid, group_order integer
      )
    ), logical_slots AS (
      SELECT group_id, group_slot_id, group_order,
        min(ordinal) AS first_order, max(ordinal) AS last_order
      FROM parsed WHERE group_id IS NOT NULL
      GROUP BY group_id, group_slot_id, group_order
    ), grouped AS (
      SELECT group_id, count(*) AS slot_count,
        min(group_order) AS first_position,
        max(group_order) AS last_position,
        min(first_order) AS first_order,
        max(last_order) AS last_order,
        sum(last_order - first_order + 1) AS physical_count
      FROM logical_slots GROUP BY group_id
    )
    SELECT 1 FROM grouped
    WHERE first_position <> 0 OR last_position <> slot_count - 1
       OR last_order - first_order + 1 <> physical_count
  ) THEN
    RAISE EXCEPTION USING ERRCODE = '22023',
      MESSAGE = 'Workout group ordering or continuation chain is invalid';
  END IF;

  /* Rebuild only grouping metadata; M32 has already preserved rows and sets. */
  UPDATE public.workout_exercises AS workout_exercise
  SET group_slot_id = NULL, continuation_index = 0, round_offset = 0
  WHERE workout_exercise.workout_id = p_workout_id;
  DELETE FROM public.workout_exercise_group_slots AS slot
  WHERE slot.workout_id = p_workout_id;
  DELETE FROM public.workout_exercise_groups AS exercise_group
  WHERE exercise_group.workout_id = p_workout_id;

  FOR group_row IN
    SELECT entry.group_id,
      min(entry.group_rest_between_exercises_seconds) AS between_exercises,
      min(entry.group_rest_between_rounds_seconds) AS between_rounds
    FROM pg_catalog.jsonb_to_recordset(p_entries) AS entry(
      group_id uuid, group_slot_id uuid,
      group_rest_between_exercises_seconds integer,
      group_rest_between_rounds_seconds integer
    )
    WHERE entry.group_id IS NOT NULL
    GROUP BY entry.group_id
    HAVING count(DISTINCT entry.group_slot_id) >= 2
    ORDER BY entry.group_id
  LOOP
    INSERT INTO public.workout_exercise_groups(
      id, workout_id, rest_between_exercises_seconds,
      rest_between_rounds_seconds
    ) VALUES (
      group_row.group_id, p_workout_id, group_row.between_exercises,
      group_row.between_rounds
    );
  END LOOP;

  FOR slot_row IN
    WITH parsed AS (
      SELECT entry.*
      FROM pg_catalog.jsonb_to_recordset(p_entries) AS entry(
        group_id uuid, group_slot_id uuid, group_order integer,
        continuation_index integer
      )
    ), slot_summary AS (
      SELECT group_id, group_slot_id, min(group_order) AS group_order,
        count(*) AS segment_count
      FROM parsed
      WHERE group_slot_id IS NOT NULL
      GROUP BY group_id, group_slot_id
    )
    SELECT summary.group_slot_id,
      CASE WHEN exercise_group.id IS NULL THEN NULL ELSE summary.group_id END AS group_id,
      CASE WHEN exercise_group.id IS NULL THEN NULL ELSE summary.group_order END AS group_order
    FROM slot_summary AS summary
    LEFT JOIN public.workout_exercise_groups AS exercise_group
      ON exercise_group.id = summary.group_id
     AND exercise_group.workout_id = p_workout_id
    WHERE exercise_group.id IS NOT NULL OR summary.segment_count > 1
    ORDER BY summary.group_slot_id
  LOOP
    INSERT INTO public.workout_exercise_group_slots(
      id, workout_id, group_id, position
    ) VALUES (
      slot_row.group_slot_id, p_workout_id, slot_row.group_id,
      slot_row.group_order
    );
  END LOOP;

  FOR entry_row IN
    SELECT item.ordinal::integer - 1 AS order_index,
      entry.group_slot_id, coalesce(entry.continuation_index, 0) AS continuation_index,
      coalesce(entry.round_offset, 0) AS round_offset
    FROM pg_catalog.jsonb_array_elements(p_entries)
      WITH ORDINALITY AS item(value, ordinal)
    CROSS JOIN LATERAL pg_catalog.jsonb_to_record(item.value) AS entry(
      group_slot_id uuid, continuation_index integer, round_offset integer
    )
    ORDER BY item.ordinal
  LOOP
    UPDATE public.workout_exercises AS workout_exercise
    SET group_slot_id = slot.id,
        continuation_index = CASE WHEN slot.id IS NULL THEN 0
          ELSE entry_row.continuation_index END,
        round_offset = CASE WHEN slot.id IS NULL THEN 0
          ELSE entry_row.round_offset END
    FROM (SELECT entry_row.group_slot_id AS id) AS requested
    LEFT JOIN public.workout_exercise_group_slots AS slot
      ON slot.id = requested.id AND slot.workout_id = p_workout_id
    WHERE workout_exercise.workout_id = p_workout_id
      AND workout_exercise.order_index = entry_row.order_index;
  END LOOP;

  PERFORM public.normalize_exercise_group_singletons();
  PERFORM public.assert_exercise_group_integrity();
END
$apply_group_payload$;

REVOKE ALL ON FUNCTION public.apply_workout_exercise_group_payload(uuid,uuid,jsonb)
  FROM PUBLIC, anon, authenticated;

ALTER FUNCTION public.save_workout_plan_atomic(
  uuid,uuid,uuid,text,date,time without time zone,jsonb,timestamp with time zone
) RENAME TO save_workout_plan_atomic_m32_base;

CREATE FUNCTION public.save_workout_plan_atomic(
  p_workout_id uuid,
  p_template_id uuid,
  p_client_id uuid,
  p_name text,
  p_scheduled_date date,
  p_scheduled_time time without time zone,
  p_entries jsonb,
  p_expected_updated_at timestamp with time zone DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $save_grouped_workout$
DECLARE
  v_trainer_id uuid := auth.uid();
  result_workout_id uuid;
  merge_target_id uuid;
BEGIN
  IF p_workout_id IS NOT NULL
     AND p_scheduled_date IS NOT NULL AND p_scheduled_time IS NOT NULL
     AND v_trainer_id IS NOT NULL THEN
    PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(
      v_trainer_id::text || '|' || p_client_id::text || '|'
        || p_scheduled_date::text || '|' || p_scheduled_time::text,
      0
    ));

    SELECT candidate.id INTO merge_target_id
    FROM public.workouts AS candidate
    WHERE candidate.trainer_id = v_trainer_id
      AND candidate.client_id = p_client_id
      AND candidate.scheduled_date = p_scheduled_date
      AND candidate.scheduled_time = p_scheduled_time
      AND candidate.status <> 'completed'
      AND candidate.id <> p_workout_id
      AND (
        NOT EXISTS (
          SELECT 1 FROM public.workout_exercises AS source_exercise
          WHERE source_exercise.workout_id = p_workout_id
        )
        OR NOT EXISTS (
          SELECT 1 FROM public.workout_exercises AS target_exercise
          WHERE target_exercise.workout_id = candidate.id
        )
      )
    ORDER BY candidate.created_at, candidate.id
    LIMIT 1
    FOR UPDATE;

    IF merge_target_id IS NOT NULL AND EXISTS (
      SELECT 1 FROM public.workout_exercise_group_slots AS slot
      WHERE slot.workout_id = p_workout_id
    ) THEN
      UPDATE public.workout_exercise_groups
      SET workout_id = merge_target_id
      WHERE workout_id = p_workout_id;
      UPDATE public.workout_exercise_group_slots
      SET workout_id = merge_target_id
      WHERE workout_id = p_workout_id;
    END IF;
  END IF;

  result_workout_id := public.save_workout_plan_atomic_m32_base(
    p_workout_id, p_template_id, p_client_id, p_name, p_scheduled_date,
    p_scheduled_time, p_entries, p_expected_updated_at
  );
  IF merge_target_id IS NOT NULL
     AND result_workout_id IS DISTINCT FROM merge_target_id THEN
    RAISE EXCEPTION USING ERRCODE = '40001',
      MESSAGE = 'Workout save target changed while moving exercise groups';
  END IF;
  PERFORM public.apply_workout_exercise_group_payload(
    result_workout_id, p_template_id, p_entries
  );
  RETURN result_workout_id;
END
$save_grouped_workout$;

ALTER FUNCTION public.reschedule_workout_atomic(
  uuid,date,time without time zone,boolean,text
) RENAME TO reschedule_workout_atomic_m32_base;

CREATE FUNCTION public.reschedule_workout_atomic(
  p_workout_id uuid,
  p_scheduled_date date,
  p_scheduled_time time without time zone,
  p_update_time boolean DEFAULT true,
  p_name text DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $reschedule_grouped_workout$
DECLARE
  v_trainer_id uuid := auth.uid();
  source_workout public.workouts%ROWTYPE;
  target_workout public.workouts%ROWTYPE;
  effective_time time without time zone;
  source_has_exercises boolean;
  result_workout_id uuid;
BEGIN
  SELECT * INTO source_workout
  FROM public.workouts AS workout
  WHERE workout.id = p_workout_id
    AND workout.trainer_id = v_trainer_id;

  IF FOUND THEN
    effective_time := CASE WHEN p_update_time THEN p_scheduled_time
      ELSE source_workout.scheduled_time END;

    IF p_scheduled_date IS NOT NULL AND effective_time IS NOT NULL
       AND source_workout.status <> 'completed' THEN
      PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(
        v_trainer_id::text || '|' || source_workout.client_id::text || '|'
          || p_scheduled_date::text || '|' || effective_time::text,
        0
      ));

      SELECT EXISTS (
        SELECT 1 FROM public.workout_exercises AS source_exercise
        WHERE source_exercise.workout_id = p_workout_id
      ) INTO source_has_exercises;

      SELECT candidate.* INTO target_workout
      FROM public.workouts AS candidate
      WHERE candidate.trainer_id = v_trainer_id
        AND candidate.client_id = source_workout.client_id
        AND candidate.scheduled_date = p_scheduled_date
        AND candidate.scheduled_time = effective_time
        AND candidate.status <> 'completed'
        AND candidate.id <> p_workout_id
        AND (
          NOT source_has_exercises
          OR NOT EXISTS (
            SELECT 1 FROM public.workout_exercises AS target_exercise
            WHERE target_exercise.workout_id = candidate.id
          )
        )
      ORDER BY candidate.created_at, candidate.id
      LIMIT 1
      FOR UPDATE;

      IF FOUND AND EXISTS (
        SELECT 1 FROM public.workout_exercise_group_slots AS slot
        WHERE slot.workout_id = p_workout_id
      ) THEN
        /* Deferred composite FKs allow the complete graph to move atomically. */
        UPDATE public.workout_exercise_groups
        SET workout_id = target_workout.id
        WHERE workout_id = p_workout_id;
        UPDATE public.workout_exercise_group_slots
        SET workout_id = target_workout.id
        WHERE workout_id = p_workout_id;
      END IF;
    END IF;
  END IF;

  result_workout_id := public.reschedule_workout_atomic_m32_base(
    p_workout_id, p_scheduled_date, p_scheduled_time, p_update_time, p_name
  );

  IF target_workout.id IS NOT NULL
     AND result_workout_id IS DISTINCT FROM target_workout.id THEN
    RAISE EXCEPTION USING ERRCODE = '40001',
      MESSAGE = 'Workout merge target changed while moving exercise groups';
  END IF;

  PERFORM public.normalize_exercise_group_singletons();
  PERFORM public.assert_exercise_group_integrity();
  RETURN result_workout_id;
END
$reschedule_grouped_workout$;

ALTER FUNCTION public.replace_remaining_workout_sets_atomic(uuid,uuid,uuid[])
  RENAME TO replace_remaining_workout_sets_atomic_m32_base;

CREATE FUNCTION public.replace_remaining_workout_sets_atomic(
  p_workout_exercise_id uuid,
  p_replacement_exercise_id uuid,
  p_ordered_workout_exercise_ids uuid[]
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $replace_grouped_remaining_sets$
DECLARE
  v_trainer_id uuid := auth.uid();
  source_slot_id uuid;
  source_continuation_index integer;
  source_round_offset integer;
  completed_source_count integer;
  next_continuation_index integer;
  replacement_id uuid;
BEGIN
  SELECT workout_exercise.group_slot_id,
    workout_exercise.continuation_index,
    workout_exercise.round_offset,
    count(workout_set.id) FILTER (WHERE workout_set.completed)::integer
  INTO source_slot_id, source_continuation_index, source_round_offset,
    completed_source_count
  FROM public.workout_exercises AS workout_exercise
  JOIN public.workouts AS workout ON workout.id = workout_exercise.workout_id
  LEFT JOIN public.workout_exercise_sets AS workout_set
    ON workout_set.workout_exercise_id = workout_exercise.id
  WHERE workout_exercise.id = p_workout_exercise_id
    AND workout.trainer_id = v_trainer_id
  GROUP BY workout_exercise.group_slot_id,
    workout_exercise.continuation_index, workout_exercise.round_offset;

  replacement_id := public.replace_remaining_workout_sets_atomic_m32_base(
    p_workout_exercise_id, p_replacement_exercise_id,
    p_ordered_workout_exercise_ids
  );

  IF source_slot_id IS NOT NULL THEN
    SELECT coalesce(max(workout_exercise.continuation_index), -1) + 1
    INTO next_continuation_index
    FROM public.workout_exercises AS workout_exercise
    WHERE workout_exercise.group_slot_id = source_slot_id;

    UPDATE public.workout_exercises
    SET group_slot_id = source_slot_id,
        continuation_index = next_continuation_index,
        round_offset = source_round_offset + completed_source_count
    WHERE id = replacement_id;
  END IF;

  PERFORM public.assert_exercise_group_integrity();
  RETURN replacement_id;
END
$replace_grouped_remaining_sets$;

REVOKE ALL ON FUNCTION public.save_workout_plan_atomic_m32_base(
  uuid,uuid,uuid,text,date,time without time zone,jsonb,timestamp with time zone
) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.reschedule_workout_atomic_m32_base(
  uuid,date,time without time zone,boolean,text
) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.replace_remaining_workout_sets_atomic_m32_base(
  uuid,uuid,uuid[]
) FROM PUBLIC, anon, authenticated, service_role;

REVOKE ALL ON FUNCTION public.save_workout_plan_atomic(
  uuid,uuid,uuid,text,date,time without time zone,jsonb,timestamp with time zone
) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.reschedule_workout_atomic(
  uuid,date,time without time zone,boolean,text
) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.replace_remaining_workout_sets_atomic(
  uuid,uuid,uuid[]
) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.save_workout_plan_atomic(
  uuid,uuid,uuid,text,date,time without time zone,jsonb,timestamp with time zone
) TO authenticated;
GRANT EXECUTE ON FUNCTION public.reschedule_workout_atomic(
  uuid,date,time without time zone,boolean,text
) TO authenticated;
GRANT EXECUTE ON FUNCTION public.replace_remaining_workout_sets_atomic(
  uuid,uuid,uuid[]
) TO authenticated;

COMMENT ON FUNCTION public.save_workout_plan_atomic(
  uuid,uuid,uuid,text,date,time without time zone,jsonb,timestamp with time zone
) IS 'Atomically creates or edits a trainer-owned workout aggregate, including stable logical exercise group slots.';
COMMENT ON FUNCTION public.reschedule_workout_atomic(
  uuid,date,time without time zone,boolean,text
) IS 'Atomically reschedules or merges a trainer-owned workout and its exercise groups.';
COMMENT ON FUNCTION public.replace_remaining_workout_sets_atomic(
  uuid,uuid,uuid[]
) IS 'Atomically moves incomplete sets into the next continuation segment of the same logical group slot.';

DO $exercise_group_postcondition$
DECLARE
  signature text;
  function_oid oid;
BEGIN
  FOREACH signature IN ARRAY ARRAY[
    'public.save_workout_plan_atomic(uuid,uuid,uuid,text,date,time without time zone,jsonb,timestamp with time zone)',
    'public.reschedule_workout_atomic(uuid,date,time without time zone,boolean,text)',
    'public.replace_remaining_workout_sets_atomic(uuid,uuid,uuid[])'
  ]::text[] LOOP
    function_oid := to_regprocedure(signature);
    IF function_oid IS NULL OR NOT EXISTS (
      SELECT 1 FROM pg_catalog.pg_proc AS procedure_row
      WHERE procedure_row.oid = function_oid
        AND procedure_row.prosecdef
        AND procedure_row.proconfig = ARRAY['search_path=pg_catalog']::text[]
    ) OR NOT pg_catalog.has_function_privilege(
      'authenticated', function_oid, 'EXECUTE'
    ) OR pg_catalog.has_function_privilege('anon', function_oid, 'EXECUTE') THEN
      RAISE EXCEPTION 'Exercise group foundation has an unsafe RPC: %', signature;
    END IF;
  END LOOP;

  PERFORM public.normalize_exercise_group_singletons();
  PERFORM public.assert_exercise_group_integrity();
END
$exercise_group_postcondition$;

-- ============================================================================
-- Migration: 20260910120000_revoke_anon_account_admin_rpc_execute.sql
-- Position: 34/51
-- ============================================================================

REVOKE EXECUTE ON FUNCTION public.delete_trainer_account() FROM anon;
REVOKE EXECUTE ON FUNCTION public.is_admin() FROM anon;

-- ============================================================================
-- Migration: 20260914120000_add_pro_personalization.sql
-- Position: 35/51
-- ============================================================================

-- Additive personalization data. Entitlement remains application-level preview until billing exists.
ALTER TABLE public.clients
  ADD COLUMN IF NOT EXISTS color_label text;

ALTER TABLE public.clients
  ADD CONSTRAINT clients_color_label_palette_check
  CHECK (color_label IS NULL OR color_label IN (
    'violet', 'blue', 'cyan', 'green', 'olive', 'amber', 'orange', 'rose', 'neutral'
  ));

CREATE TABLE public.trainer_favorite_exercises (
  trainer_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  exercise_id uuid NOT NULL REFERENCES public.exercise_library(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (trainer_id, exercise_id)
);

CREATE INDEX trainer_favorite_exercises_exercise_idx
  ON public.trainer_favorite_exercises (exercise_id);

ALTER TABLE public.trainer_favorite_exercises ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Trainers read own favorite exercises"
  ON public.trainer_favorite_exercises FOR SELECT TO authenticated
  USING (trainer_id = (SELECT auth.uid()));

CREATE POLICY "Trainers favorite permitted exercises"
  ON public.trainer_favorite_exercises FOR INSERT TO authenticated
  WITH CHECK (
    trainer_id = (SELECT auth.uid())
    AND EXISTS (
      SELECT 1 FROM public.exercise_library AS exercise
      WHERE exercise.id = trainer_favorite_exercises.exercise_id
        AND exercise.is_archived = false
        AND (
          (exercise.trainer_id = (SELECT auth.uid()) AND exercise.is_custom = true)
          OR (exercise.trainer_id IS NULL AND exercise.is_custom = false)
        )
    )
  );

CREATE POLICY "Trainers remove own favorite exercises"
  ON public.trainer_favorite_exercises FOR DELETE TO authenticated
  USING (trainer_id = (SELECT auth.uid()));

REVOKE ALL ON public.trainer_favorite_exercises FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, DELETE ON public.trainer_favorite_exercises TO authenticated;

-- ============================================================================
-- Migration: 20261010120000_pro_trial_entitlements.sql
-- Position: 36/51
-- ============================================================================

-- M36. Add server-owned entitlement sources; do not issue trials to existing users.
-- Apply only to an isolated database until a separate production approval.
-- Run the whole migration in one transaction. Serialize Auth signup across the legacy/trial cutoff.
LOCK TABLE auth.users IN SHARE ROW EXCLUSIVE MODE;
CREATE SCHEMA coachflow_private;
REVOKE ALL ON SCHEMA coachflow_private FROM PUBLIC, anon;
GRANT USAGE ON SCHEMA coachflow_private TO authenticated;

CREATE TABLE public.trainer_entitlements (
  trainer_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  policy_version text NOT NULL CHECK (policy_version IN ('legacy', 'trial14')),
  trial_started_at timestamptz,
  trial_ends_at timestamptz,
  pro_source text CHECK (pro_source IN ('beta','manual','billing')),
  pro_valid_from timestamptz,
  pro_valid_until timestamptz,
  free_access_fixed_at timestamptz,
  CHECK ((trial_started_at IS NULL) = (trial_ends_at IS NULL)),
  CHECK (trial_ends_at IS NULL OR trial_ends_at > trial_started_at),
  CHECK ((pro_source IS NULL) = (pro_valid_from IS NULL)),
  CHECK (pro_valid_until IS NULL OR pro_valid_until > pro_valid_from)
);
CREATE TABLE public.trainer_client_access (
  trainer_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  -- Retain an allocation tombstone when the client is archived/deleted.
  client_id uuid NOT NULL,
  slot smallint CHECK (slot BETWEEN 1 AND 3),
  allocated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  retired_at timestamptz,
  PRIMARY KEY (trainer_id, client_id),
  UNIQUE (trainer_id, slot),
  CHECK (retired_at IS NULL OR slot IS NULL)
);
CREATE TABLE public.trainer_personalization (
  trainer_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  preferred_accent_theme text CHECK (preferred_accent_theme IN ('standard','olive','sand','dusty-rose')),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE TABLE public.trainer_trial_notices (
  trainer_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  stage text NOT NULL CHECK (stage IN ('three_days','one_day','ended')),
  claimed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (trainer_id,stage)
);
CREATE TABLE public.workout_start_receipts (
  workout_id uuid PRIMARY KEY REFERENCES public.workouts(id) ON DELETE CASCADE,
  trainer_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  client_id uuid NOT NULL,
  started_at timestamptz NOT NULL,
  trial_ends_at timestamptz,
  completion_deadline timestamptz,
  finished_at timestamptz,
  CHECK ((trial_ends_at IS NULL) = (completion_deadline IS NULL)),
  CHECK (trial_ends_at IS NULL OR started_at < trial_ends_at),
  CHECK (completion_deadline IS NULL OR completion_deadline = trial_ends_at + interval '3 hours')
);
CREATE INDEX workout_start_receipts_trainer_idx ON public.workout_start_receipts(trainer_id);
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['trainer_entitlements','trainer_client_access','trainer_personalization','trainer_trial_notices','workout_start_receipts'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',t);
    EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC, anon, authenticated',t);
    EXECUTE format('GRANT ALL ON public.%I TO service_role',t);
  END LOOP;
END $$;

-- Preserve old conditions. Beta grant moves out of the frontend allowlist.
INSERT INTO public.trainer_entitlements(trainer_id,policy_version,pro_source,pro_valid_from)
SELECT id,'legacy',
  CASE WHEN id='2e4e401d-e804-438e-ad89-40d616e3dda4'::uuid THEN 'beta' END,
  CASE WHEN id='2e4e401d-e804-438e-ad89-40d616e3dda4'::uuid THEN clock_timestamp() END
FROM auth.users;

CREATE FUNCTION coachflow_private.enroll_new_trainer() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE started timestamptz := clock_timestamp();
BEGIN
  INSERT INTO public.trainer_entitlements(trainer_id,policy_version,trial_started_at,trial_ends_at)
  VALUES (NEW.id,'trial14',started,
    ((started AT TIME ZONE 'Europe/Moscow') + interval '14 days') AT TIME ZONE 'Europe/Moscow')
  ON CONFLICT (trainer_id) DO NOTHING;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION coachflow_private.enroll_new_trainer() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER enroll_new_trainer_pro_trial AFTER INSERT ON auth.users
FOR EACH ROW EXECUTE FUNCTION coachflow_private.enroll_new_trainer();

CREATE FUNCTION coachflow_private.has_pro(p_trainer uuid) RETURNS boolean
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path=pg_catalog AS $$
  SELECT COALESCE((SELECT
    (e.pro_source IS NOT NULL AND e.pro_valid_from<=clock_timestamp()
      AND (e.pro_valid_until IS NULL OR clock_timestamp()<e.pro_valid_until))
    OR (e.trial_started_at<=clock_timestamp() AND clock_timestamp()<e.trial_ends_at)
    FROM public.trainer_entitlements e WHERE e.trainer_id=p_trainer),false);
$$;
REVOKE ALL ON FUNCTION coachflow_private.has_pro(uuid) FROM PUBLIC,anon,authenticated;

CREATE FUNCTION coachflow_private.ensure_free_access(p_trainer uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE e public.trainer_entitlements;
BEGIN
  SELECT * INTO e FROM public.trainer_entitlements WHERE trainer_id=p_trainer FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Entitlement is missing' USING ERRCODE='42501'; END IF;
  IF coachflow_private.has_pro(p_trainer) OR e.policy_version='legacy' OR e.free_access_fixed_at IS NOT NULL THEN RETURN; END IF;
  INSERT INTO public.trainer_client_access(trainer_id,client_id,slot)
  SELECT p_trainer,id,row_number() OVER (ORDER BY created_at,id)::smallint
  FROM (SELECT id,created_at FROM public.clients WHERE trainer_id=p_trainer AND is_active
        ORDER BY created_at,id LIMIT 3) first_clients;
  UPDATE public.trainer_entitlements SET free_access_fixed_at=clock_timestamp() WHERE trainer_id=p_trainer;
END $$;
REVOKE ALL ON FUNCTION coachflow_private.ensure_free_access(uuid) FROM PUBLIC,anon,authenticated;

CREATE FUNCTION public.get_my_entitlement() RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE trainer uuid := auth.uid(); e public.trainer_entitlements; pref text; pro boolean; n timestamptz;
BEGIN
  IF trainer IS NULL THEN RAISE EXCEPTION 'Authentication required' USING ERRCODE='42501'; END IF;
  PERFORM coachflow_private.ensure_free_access(trainer);
  SELECT * INTO STRICT e FROM public.trainer_entitlements WHERE trainer_id=trainer;
  SELECT preferred_accent_theme INTO pref FROM public.trainer_personalization WHERE trainer_id=trainer;
  pro := coachflow_private.has_pro(trainer); n := clock_timestamp();
  RETURN jsonb_build_object('trainer_id',trainer,'plan',CASE WHEN pro THEN 'pro' ELSE 'free' END,
    'source',CASE WHEN pro AND e.pro_source IS NOT NULL AND e.pro_valid_from<=n
      AND (e.pro_valid_until IS NULL OR n<e.pro_valid_until) THEN e.pro_source
      WHEN pro THEN 'trial' ELSE NULL END,
    'trial_started_at',e.trial_started_at,'trial_ends_at',e.trial_ends_at,'server_now',n,
    'remaining_days',GREATEST(0,ceil(extract(epoch FROM (e.trial_ends_at-n))/86400))::int,
    'preferred_accent_theme',pref,'effective_accent_theme',CASE WHEN pro THEN COALESCE(pref,'standard') ELSE 'standard' END,
    'free_access_fixed_at',e.free_access_fixed_at);
END $$;

CREATE FUNCTION public.set_my_accent_theme(p_theme text, p_only_if_unset boolean DEFAULT false) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE trainer uuid := auth.uid();
BEGIN
  IF trainer IS NULL THEN RAISE EXCEPTION 'Authentication required' USING ERRCODE='42501'; END IF;
  PERFORM coachflow_private.ensure_free_access(trainer);
  IF p_theme NOT IN ('standard','olive','sand','dusty-rose') OR p_theme IS NULL THEN
    RAISE EXCEPTION 'Invalid theme' USING ERRCODE='23514';
  END IF;
  IF NOT coachflow_private.has_pro(trainer) THEN
    RAISE EXCEPTION 'Pro personalization is unavailable' USING ERRCODE='42501';
  END IF;
  INSERT INTO public.trainer_personalization(trainer_id,preferred_accent_theme) VALUES(trainer,p_theme)
  ON CONFLICT (trainer_id) DO UPDATE SET preferred_accent_theme=EXCLUDED.preferred_accent_theme,updated_at=clock_timestamp()
  WHERE NOT p_only_if_unset OR trainer_personalization.preferred_accent_theme IS NULL;
  RETURN public.get_my_entitlement();
END $$;

CREATE FUNCTION public.claim_trial_notice() RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE trainer uuid := auth.uid(); e public.trainer_entitlements; stage_due text; claimed text; days_to_end int;
BEGIN
  IF trainer IS NULL THEN RAISE EXCEPTION 'Authentication required' USING ERRCODE='42501'; END IF;
  PERFORM coachflow_private.ensure_free_access(trainer);
  SELECT * INTO STRICT e FROM public.trainer_entitlements WHERE trainer_id=trainer;
  IF e.trial_ends_at IS NULL THEN RETURN NULL; END IF;
  IF e.pro_source IS NOT NULL AND e.pro_valid_from<=clock_timestamp()
    AND (e.pro_valid_until IS NULL OR e.pro_valid_until>clock_timestamp()) THEN RETURN NULL; END IF;
  days_to_end := (e.trial_ends_at AT TIME ZONE 'Europe/Moscow')::date
    - (clock_timestamp() AT TIME ZONE 'Europe/Moscow')::date;
  IF clock_timestamp()>=e.trial_ends_at THEN
    IF coachflow_private.has_pro(trainer) THEN RETURN NULL; END IF;
    stage_due := 'ended';
  ELSIF days_to_end<=1 THEN stage_due := 'one_day';
  ELSIF days_to_end<=3 THEN stage_due := 'three_days';
  ELSE RETURN NULL;
  END IF;
  INSERT INTO public.trainer_trial_notices(trainer_id,stage) VALUES(trainer,stage_due)
  ON CONFLICT DO NOTHING RETURNING stage INTO claimed;
  RETURN claimed;
END $$;
REVOKE ALL ON FUNCTION public.get_my_entitlement(),public.set_my_accent_theme(text,boolean),
  public.claim_trial_notice() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.get_my_entitlement(),public.set_my_accent_theme(text,boolean),
  public.claim_trial_notice() TO authenticated;

-- ============================================================================
-- Migration: 20261010130000_enforce_pro_trial_access.sql
-- Position: 37/51
-- ============================================================================


-- An explicit account deletion must still remove the trainer's own data,
-- including locked history. This transaction-bound capability is not client-writable.
CREATE TABLE coachflow_private.account_deletion_requests(trainer_id uuid PRIMARY KEY, transaction_id xid8 NOT NULL);
REVOKE ALL ON coachflow_private.account_deletion_requests FROM PUBLIC,anon,authenticated;
CREATE FUNCTION coachflow_private.deleting_own_account() RETURNS boolean
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT EXISTS(SELECT 1 FROM coachflow_private.account_deletion_requests
   WHERE trainer_id=auth.uid() AND transaction_id=pg_current_xact_id());
$$;
REVOKE ALL ON FUNCTION coachflow_private.deleting_own_account() FROM PUBLIC,anon,authenticated;
ALTER FUNCTION public.delete_trainer_account() RENAME TO delete_trainer_account_m37_base;
REVOKE ALL ON FUNCTION public.delete_trainer_account_m37_base() FROM PUBLIC,anon,authenticated;
CREATE FUNCTION public.delete_trainer_account() RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE trainer uuid:=auth.uid();
BEGIN
 IF trainer IS NULL THEN RAISE EXCEPTION 'Not authenticated' USING ERRCODE='42501'; END IF;
 INSERT INTO coachflow_private.account_deletion_requests VALUES(trainer,pg_current_xact_id());
 PERFORM public.delete_trainer_account_m37_base();
 DELETE FROM coachflow_private.account_deletion_requests WHERE trainer_id=trainer;
END $$;
REVOKE ALL ON FUNCTION public.delete_trainer_account() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.delete_trainer_account() TO authenticated;

-- M37. Apply entitlement checks in addition to the historical ownership policies.
-- M32/M33 functions remain intact behind guarded wrappers.
CREATE FUNCTION coachflow_private.can_client(p_client uuid) RETURNS boolean
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path=pg_catalog AS $$
  SELECT EXISTS(SELECT 1 FROM public.clients c JOIN public.trainer_entitlements e ON e.trainer_id=c.trainer_id
    WHERE c.id=p_client AND c.trainer_id=auth.uid() AND c.is_active AND
      (coachflow_private.has_pro(c.trainer_id) OR e.policy_version='legacy'
       OR EXISTS(SELECT 1 FROM public.trainer_client_access a WHERE a.trainer_id=c.trainer_id
         AND a.client_id=c.id AND a.slot IS NOT NULL AND a.retired_at IS NULL)));
$$;
CREATE FUNCTION coachflow_private.can_workout(p_workout uuid) RETURNS boolean
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path=pg_catalog AS $$
  SELECT EXISTS(SELECT 1 FROM public.workouts w WHERE w.id=p_workout AND w.trainer_id=auth.uid()
    AND (coachflow_private.can_client(w.client_id)
      OR EXISTS(SELECT 1 FROM public.workout_start_receipts r WHERE r.workout_id=w.id
        AND r.trainer_id=w.trainer_id AND r.client_id=w.client_id AND r.started_at<r.trial_ends_at
        AND clock_timestamp()<r.completion_deadline)));
$$;
CREATE FUNCTION coachflow_private.can_exercise(p_exercise uuid) RETURNS boolean
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path=pg_catalog AS $$
  SELECT EXISTS(SELECT 1 FROM public.workout_exercises x WHERE x.id=p_exercise AND coachflow_private.can_workout(x.workout_id));
$$;
CREATE FUNCTION coachflow_private.can_template(p_template uuid) RETURNS boolean
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path=pg_catalog AS $$
  SELECT EXISTS(SELECT 1 FROM public.workout_templates t WHERE t.id=p_template AND
    ((t.trainer_id IS NULL AND t.is_global) OR
      (t.trainer_id=auth.uid() AND (t.client_id IS NULL OR coachflow_private.can_client(t.client_id)))));
$$;
CREATE FUNCTION coachflow_private.my_pro() RETURNS boolean
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path=pg_catalog AS $$
  SELECT auth.uid() IS NOT NULL AND coachflow_private.has_pro(auth.uid());
$$;
REVOKE ALL ON FUNCTION coachflow_private.can_client(uuid),coachflow_private.can_workout(uuid),
 coachflow_private.can_exercise(uuid),coachflow_private.can_template(uuid),coachflow_private.my_pro() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION coachflow_private.can_client(uuid),coachflow_private.can_workout(uuid),
 coachflow_private.can_exercise(uuid),coachflow_private.can_template(uuid),coachflow_private.my_pro() TO authenticated;

-- M37 integration fix: SELECT/RETURNING checks run before the new tuple is query-visible.
-- Verify the row fields rather than looking up the same row by ID.
CREATE FUNCTION coachflow_private.can_client_row(p_trainer uuid,p_client uuid,p_active boolean)
RETURNS boolean LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT p_trainer=auth.uid() AND p_active AND EXISTS(
  SELECT 1 FROM public.trainer_entitlements e WHERE e.trainer_id=p_trainer
  AND (coachflow_private.has_pro(p_trainer) OR e.policy_version='legacy' OR EXISTS(
   SELECT 1 FROM public.trainer_client_access a WHERE a.trainer_id=p_trainer AND a.client_id=p_client
   AND a.slot IS NOT NULL AND a.retired_at IS NULL)));
$$;
CREATE FUNCTION coachflow_private.can_workout_row(p_trainer uuid,p_workout uuid,p_client uuid)
RETURNS boolean LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT p_trainer=auth.uid() AND (coachflow_private.can_client(p_client) OR EXISTS(
  SELECT 1 FROM public.workout_start_receipts r WHERE r.workout_id=p_workout AND r.trainer_id=p_trainer
   AND r.client_id=p_client AND r.started_at<r.trial_ends_at AND clock_timestamp()<r.completion_deadline));
$$;
REVOKE ALL ON FUNCTION coachflow_private.can_client_row(uuid,uuid,boolean),coachflow_private.can_workout_row(uuid,uuid,uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION coachflow_private.can_client_row(uuid,uuid,boolean),coachflow_private.can_workout_row(uuid,uuid,uuid) TO authenticated;

CREATE POLICY "Entitlement client reads" ON public.clients AS RESTRICTIVE FOR SELECT TO authenticated
 USING (coachflow_private.can_client_row(trainer_id,id,is_active));
CREATE POLICY "Entitlement client updates" ON public.clients AS RESTRICTIVE FOR UPDATE TO authenticated
 USING (coachflow_private.can_client(id)) WITH CHECK (trainer_id=auth.uid());
CREATE POLICY "Entitlement client deletes" ON public.clients AS RESTRICTIVE FOR DELETE TO authenticated USING(false);
-- Hard deletion of a client is never the downgrade/slot-release operation.
REVOKE DELETE ON public.clients FROM authenticated;
-- Raw stored Pro colors must not be readable through the public table.
REVOKE SELECT ON public.clients FROM authenticated;
DO $$
DECLARE cols text;
BEGIN
 SELECT string_agg(quote_ident(attname),',' ORDER BY attnum) INTO cols FROM pg_attribute
 WHERE attrelid='public.clients'::regclass AND attnum>0 AND NOT attisdropped AND attname<>'color_label';
 EXECUTE 'GRANT SELECT (' || cols || ') ON public.clients TO authenticated';
END $$;

CREATE POLICY "Entitlement workout reads" ON public.workouts AS RESTRICTIVE FOR SELECT TO authenticated
 USING(coachflow_private.can_workout_row(trainer_id,id,client_id));
CREATE POLICY "Entitlement workout inserts" ON public.workouts AS RESTRICTIVE FOR INSERT TO authenticated
 WITH CHECK(coachflow_private.can_client(client_id));
CREATE POLICY "Entitlement workout updates" ON public.workouts AS RESTRICTIVE FOR UPDATE TO authenticated
 USING(coachflow_private.can_workout(id)) WITH CHECK(trainer_id=auth.uid());
CREATE POLICY "Entitlement workout deletes" ON public.workouts AS RESTRICTIVE FOR DELETE TO authenticated
 USING(coachflow_private.can_client(client_id));

CREATE POLICY "Entitlement workout exercises" ON public.workout_exercises AS RESTRICTIVE FOR ALL TO authenticated
 USING(coachflow_private.can_workout(workout_id)) WITH CHECK(coachflow_private.can_workout(workout_id));
CREATE POLICY "Entitlement workout sets" ON public.workout_exercise_sets AS RESTRICTIVE FOR ALL TO authenticated
 USING(coachflow_private.can_exercise(workout_exercise_id)) WITH CHECK(coachflow_private.can_exercise(workout_exercise_id));
CREATE POLICY "Entitlement workout groups" ON public.workout_exercise_groups AS RESTRICTIVE FOR ALL TO authenticated
 USING(coachflow_private.can_workout(workout_id)) WITH CHECK(coachflow_private.can_workout(workout_id));
CREATE POLICY "Entitlement workout slots" ON public.workout_exercise_group_slots AS RESTRICTIVE FOR ALL TO authenticated
 USING(coachflow_private.can_workout(workout_id)) WITH CHECK(coachflow_private.can_workout(workout_id));
CREATE POLICY "Entitlement measurements" ON public.client_measurements AS RESTRICTIVE FOR ALL TO authenticated
 USING(coachflow_private.can_client(client_id)) WITH CHECK(coachflow_private.can_client(client_id));
CREATE POLICY "Entitlement templates" ON public.workout_templates AS RESTRICTIVE FOR ALL TO authenticated
 USING(client_id IS NULL OR coachflow_private.can_client(client_id))
 WITH CHECK(client_id IS NULL OR coachflow_private.can_client(client_id));
CREATE POLICY "Entitlement template exercises" ON public.workout_template_exercises AS RESTRICTIVE FOR ALL TO authenticated
 USING(coachflow_private.can_template(template_id)) WITH CHECK(coachflow_private.can_template(template_id));
CREATE POLICY "Entitlement template groups" ON public.workout_template_exercise_groups AS RESTRICTIVE FOR ALL TO authenticated
 USING(coachflow_private.can_template(template_id)) WITH CHECK(coachflow_private.can_template(template_id));
CREATE POLICY "Entitlement favorites" ON public.trainer_favorite_exercises AS RESTRICTIVE FOR ALL TO authenticated
 USING(coachflow_private.my_pro()) WITH CHECK(coachflow_private.my_pro());

CREATE FUNCTION coachflow_private.guard_client() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE trainer uuid := auth.uid(); free_slot smallint; e public.trainer_entitlements;
BEGIN
  IF coachflow_private.deleting_own_account() THEN RETURN NEW; END IF;
  IF trainer IS NULL THEN RETURN NEW; END IF; -- trusted maintenance; browser still subject to ownership RLS
  IF NEW.trainer_id<>trainer OR (TG_OP='UPDATE' AND OLD.trainer_id<>trainer) THEN
    RAISE EXCEPTION 'Client ownership mismatch' USING ERRCODE='42501';
  END IF;
  PERFORM coachflow_private.ensure_free_access(trainer);
  SELECT * INTO STRICT e FROM public.trainer_entitlements WHERE trainer_id=trainer;
  IF TG_OP='UPDATE' AND (NEW.id<>OLD.id OR NEW.created_at<>OLD.created_at) THEN
    RAISE EXCEPTION 'Client identity/order is immutable' USING ERRCODE='42501';
  END IF;
  IF NOT coachflow_private.has_pro(trainer) AND
    ((TG_OP='INSERT' AND NEW.color_label IS NOT NULL) OR
     (TG_OP='UPDATE' AND NEW.color_label IS DISTINCT FROM OLD.color_label)) THEN
    RAISE EXCEPTION 'Pro color labels are unavailable' USING ERRCODE='42501';
  END IF;
  IF TG_OP='INSERT' THEN
    NEW.created_at:=clock_timestamp();
    IF NOT coachflow_private.has_pro(trainer) AND NEW.is_active THEN
      IF e.policy_version='legacy' THEN
        IF (SELECT count(*) FROM public.clients WHERE trainer_id=trainer AND is_active)>=3 THEN
          RAISE EXCEPTION 'Free client limit reached' USING ERRCODE='42501';
        END IF;
      ELSE
        SELECT s::smallint INTO free_slot FROM generate_series(1,3) s WHERE NOT EXISTS(
          SELECT 1 FROM public.trainer_client_access a WHERE a.trainer_id=trainer AND a.slot=s) ORDER BY s LIMIT 1;
        IF free_slot IS NULL THEN RAISE EXCEPTION 'Free client limit reached' USING ERRCODE='42501'; END IF;
        INSERT INTO public.trainer_client_access(trainer_id,client_id,slot) VALUES(trainer,NEW.id,free_slot);
      END IF;
    END IF;
  ELSIF NOT coachflow_private.has_pro(trainer) THEN
    IF OLD.is_active=false AND NEW.is_active=true THEN
      RAISE EXCEPTION 'Only new clients may fill a released Free slot' USING ERRCODE='42501';
    END IF;
    IF OLD.is_active AND NOT coachflow_private.can_client(OLD.id) THEN
      RAISE EXCEPTION 'Client is locked' USING ERRCODE='42501';
    END IF;

  END IF;
  IF TG_OP='UPDATE' AND OLD.is_active AND NOT NEW.is_active THEN
    UPDATE public.trainer_client_access SET slot=NULL,retired_at=clock_timestamp() WHERE trainer_id=trainer AND client_id=OLD.id;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER aa_entitlement_client_guard BEFORE INSERT OR UPDATE ON public.clients
 FOR EACH ROW EXECUTE FUNCTION coachflow_private.guard_client();

CREATE FUNCTION coachflow_private.assert_workout_write(p_workout uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE w public.workouts;
BEGIN
  PERFORM coachflow_private.ensure_free_access(auth.uid());
  SELECT * INTO w FROM public.workouts WHERE id=p_workout AND trainer_id=auth.uid();
  IF NOT FOUND THEN RAISE EXCEPTION 'Workout was not found or is unavailable' USING ERRCODE='P0001'; END IF;
  IF NOT coachflow_private.can_workout(p_workout) THEN
    RAISE EXCEPTION 'Workout access expired or unavailable' USING ERRCODE='42501';
  END IF;
  IF NOT coachflow_private.can_client(w.client_id) AND
    (w.status='completed' OR EXISTS(SELECT 1 FROM public.workout_start_receipts WHERE workout_id=w.id AND finished_at IS NOT NULL)) THEN
    RAISE EXCEPTION 'Grace workout is already completed' USING ERRCODE='42501';
  END IF;
END $$;
CREATE FUNCTION coachflow_private.guard_workout() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE trainer uuid:=auth.uid();
BEGIN
  IF coachflow_private.deleting_own_account() THEN IF TG_OP='DELETE' THEN RETURN OLD; ELSE RETURN NEW; END IF; END IF;
  IF trainer IS NULL THEN IF TG_OP='DELETE' THEN RETURN OLD; ELSE RETURN NEW; END IF; END IF;
  PERFORM coachflow_private.ensure_free_access(trainer);
  IF TG_OP='INSERT' THEN
    IF NEW.trainer_id<>trainer OR NOT coachflow_private.can_client(NEW.client_id) THEN
      RAISE EXCEPTION 'Workout client is unavailable' USING ERRCODE='42501';
    END IF;
  ELSE
    PERFORM coachflow_private.assert_workout_write(OLD.id);
    IF TG_OP='DELETE' THEN
      IF NOT coachflow_private.can_client(OLD.client_id) THEN RAISE EXCEPTION 'Grace cannot delete workouts' USING ERRCODE='42501'; END IF;
      RETURN OLD;
    END IF;
    IF NEW.id<>OLD.id OR NEW.trainer_id<>OLD.trainer_id OR NEW.created_at<>OLD.created_at THEN
      RAISE EXCEPTION 'Workout identity is immutable' USING ERRCODE='42501';
    END IF;
    IF NOT coachflow_private.can_client(OLD.client_id) THEN
      IF NEW.client_id<>OLD.client_id OR NEW.template_id IS DISTINCT FROM OLD.template_id
        OR NEW.scheduled_date IS DISTINCT FROM OLD.scheduled_date OR NEW.scheduled_time IS DISTINCT FROM OLD.scheduled_time THEN
        RAISE EXCEPTION 'Grace only permits saving this workout' USING ERRCODE='42501';
      END IF;
    ELSIF NOT coachflow_private.can_client(NEW.client_id) THEN
      RAISE EXCEPTION 'Target client is locked' USING ERRCODE='42501';
    END IF;
    IF NEW.client_id<>OLD.client_id THEN DELETE FROM public.workout_start_receipts WHERE workout_id=OLD.id; END IF;
    IF NEW.status='completed' AND OLD.status<>'completed' THEN
      NEW.completed_at:=clock_timestamp();
      UPDATE public.workout_start_receipts SET finished_at=clock_timestamp() WHERE workout_id=OLD.id;
    END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER aa_entitlement_workout_guard BEFORE INSERT OR UPDATE OR DELETE ON public.workouts
 FOR EACH ROW EXECUTE FUNCTION coachflow_private.guard_workout();

CREATE FUNCTION coachflow_private.guard_workout_child() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE previous_id uuid; next_id uuid;
BEGIN
 IF coachflow_private.deleting_own_account() THEN IF TG_OP='DELETE' THEN RETURN OLD; ELSE RETURN NEW; END IF; END IF;
 IF auth.uid() IS NULL THEN IF TG_OP='DELETE' THEN RETURN OLD; ELSE RETURN NEW; END IF; END IF;
 IF TG_TABLE_NAME='workout_exercise_sets' THEN
   IF TG_OP<>'INSERT' THEN SELECT workout_id INTO previous_id FROM public.workout_exercises WHERE id=OLD.workout_exercise_id; END IF;
   IF TG_OP<>'DELETE' THEN SELECT workout_id INTO next_id FROM public.workout_exercises WHERE id=NEW.workout_exercise_id; END IF;
 ELSE
   IF TG_OP<>'INSERT' THEN previous_id:=OLD.workout_id; END IF;
   IF TG_OP<>'DELETE' THEN next_id:=NEW.workout_id; END IF;
 END IF;
 IF TG_OP='DELETE' AND pg_trigger_depth()>1 AND (previous_id IS NULL OR NOT EXISTS(SELECT 1 FROM public.workouts WHERE id=previous_id)) THEN RETURN OLD; END IF;
 IF previous_id IS NOT NULL THEN PERFORM coachflow_private.assert_workout_write(previous_id); END IF;
 IF next_id IS NOT NULL THEN PERFORM coachflow_private.assert_workout_write(next_id); END IF;
 IF TG_OP='UPDATE' AND previous_id IS DISTINCT FROM next_id AND NOT (
   EXISTS(SELECT 1 FROM public.workouts WHERE id=previous_id AND coachflow_private.can_client(client_id))
   AND EXISTS(SELECT 1 FROM public.workouts WHERE id=next_id AND coachflow_private.can_client(client_id))) THEN
   RAISE EXCEPTION 'Workout child identity is immutable' USING ERRCODE='42501';
 END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; ELSE RETURN NEW; END IF;
END $$;
DO $$
DECLARE t text;
BEGIN
 FOREACH t IN ARRAY ARRAY['workout_exercises','workout_exercise_sets','workout_exercise_groups','workout_exercise_group_slots'] LOOP
   EXECUTE format('CREATE TRIGGER aa_entitlement_child_guard BEFORE INSERT OR UPDATE OR DELETE ON public.%I FOR EACH ROW EXECUTE FUNCTION coachflow_private.guard_workout_child()',t);
 END LOOP;
END $$;

CREATE FUNCTION public.list_my_clients() RETURNS SETOF jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE trainer uuid:=auth.uid();
BEGIN
 IF trainer IS NULL THEN RAISE EXCEPTION 'Authentication required' USING ERRCODE='42501'; END IF;
 PERFORM coachflow_private.ensure_free_access(trainer);
 RETURN QUERY SELECT
   CASE WHEN coachflow_private.can_client(c.id) THEN
     (to_jsonb(c) || jsonb_build_object('color_label',CASE WHEN coachflow_private.has_pro(trainer) THEN c.color_label ELSE NULL END,'access_locked',false))
   ELSE jsonb_build_object('id',c.id,'trainer_id',trainer,'first_name',c.first_name,'last_name',c.last_name,
     'is_active',c.is_active,'created_at',c.created_at,'access_locked',true,'color_label',NULL,
     'goal','','notes','','limitations','','weight',NULL,'measurement_notes','','photo_url',NULL)
   END
 FROM public.clients c WHERE c.trainer_id=trainer AND c.is_active ORDER BY c.created_at,c.id;
END $$;
CREATE FUNCTION public.get_my_client(p_client_id uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE result jsonb;
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authentication required' USING ERRCODE='42501'; END IF;
 PERFORM coachflow_private.ensure_free_access(auth.uid());
 IF NOT coachflow_private.can_client(p_client_id) THEN RETURN NULL; END IF;
 SELECT to_jsonb(c) || jsonb_build_object('color_label',CASE WHEN coachflow_private.my_pro() THEN c.color_label ELSE NULL END,'access_locked',false)
 INTO result FROM public.clients c WHERE c.id=p_client_id AND c.trainer_id=auth.uid();
 RETURN result;
END $$;
CREATE FUNCTION public.begin_workouts(p_workout_ids uuid[]) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE trainer uuid:=auth.uid(); wid uuid; w public.workouts; receipt public.workout_start_receipts; e public.trainer_entitlements; n timestamptz;
BEGIN
 IF trainer IS NULL THEN RAISE EXCEPTION 'Authentication required' USING ERRCODE='42501'; END IF;
 IF p_workout_ids IS NULL OR cardinality(p_workout_ids) NOT BETWEEN 1 AND 32 OR array_position(p_workout_ids,NULL) IS NOT NULL THEN RAISE EXCEPTION 'Invalid workout list' USING ERRCODE='23514'; END IF;
 PERFORM coachflow_private.ensure_free_access(trainer);
 SELECT * INTO STRICT e FROM public.trainer_entitlements WHERE trainer_id=trainer;
 FOR wid IN SELECT DISTINCT unnest(p_workout_ids) ORDER BY 1 LOOP
   SELECT * INTO w FROM public.workouts WHERE id=wid AND trainer_id=trainer FOR UPDATE;
   IF NOT FOUND THEN RAISE EXCEPTION 'Workout not found' USING ERRCODE='42501'; END IF;
   IF w.status='completed' THEN
     IF NOT coachflow_private.can_workout(wid) THEN RAISE EXCEPTION 'Workout unavailable' USING ERRCODE='42501'; END IF;
     CONTINUE;
   END IF;
   SELECT * INTO receipt FROM public.workout_start_receipts WHERE workout_id=wid;
   IF FOUND THEN
     IF NOT coachflow_private.can_workout(wid) THEN RAISE EXCEPTION 'Workout completion window expired' USING ERRCODE='42501'; END IF;
     CONTINUE;
   END IF;
   IF NOT coachflow_private.can_client(w.client_id) THEN RAISE EXCEPTION 'Cannot start workout for locked client' USING ERRCODE='42501'; END IF;
   n:=clock_timestamp();
   INSERT INTO public.workout_start_receipts(workout_id,trainer_id,client_id,started_at,trial_ends_at,completion_deadline)
   VALUES(wid,trainer,w.client_id,n,
     CASE WHEN n<e.trial_ends_at THEN e.trial_ends_at END,
     CASE WHEN n<e.trial_ends_at THEN e.trial_ends_at+interval '3 hours' END);
 END LOOP;
 RETURN jsonb_build_object('server_now',clock_timestamp(),'trial_ends_at',e.trial_ends_at,
   'completion_deadlines',(SELECT jsonb_object_agg(workout_id::text,completion_deadline)
    FROM public.workout_start_receipts WHERE trainer_id=trainer AND workout_id=ANY(p_workout_ids)));
END $$;

-- Preserve all historical atomic implementations and default parameters.
ALTER FUNCTION public.save_workout_plan_atomic(uuid,uuid,uuid,text,date,time without time zone,jsonb,timestamptz)
 RENAME TO save_workout_plan_atomic_m37_base;
ALTER FUNCTION public.reschedule_workout_atomic(uuid,date,time without time zone,boolean,text)
 RENAME TO reschedule_workout_atomic_m37_base;
ALTER FUNCTION public.replace_remaining_workout_sets_atomic(uuid,uuid,uuid[])
 RENAME TO replace_remaining_workout_sets_atomic_m37_base;
CREATE FUNCTION public.save_workout_plan_atomic(
 p_workout_id uuid,p_template_id uuid,p_client_id uuid,p_name text,p_scheduled_date date,
 p_scheduled_time time without time zone,p_entries jsonb,p_expected_updated_at timestamptz DEFAULT NULL)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authentication required' USING ERRCODE='42501'; END IF;
 PERFORM coachflow_private.ensure_free_access(auth.uid());
 IF p_workout_id IS NULL THEN
   IF NOT coachflow_private.can_client(p_client_id) THEN RAISE EXCEPTION 'Workout client is unavailable' USING ERRCODE='23514'; END IF;
 ELSE PERFORM coachflow_private.assert_workout_write(p_workout_id); END IF;
 IF p_template_id IS NOT NULL AND NOT coachflow_private.can_template(p_template_id) AND NOT (
   p_workout_id IS NOT NULL AND EXISTS(SELECT 1 FROM public.workouts WHERE id=p_workout_id AND trainer_id=auth.uid()
    AND template_id=p_template_id AND client_id=p_client_id AND coachflow_private.can_workout(id))) THEN
   RAISE EXCEPTION 'Workout template is unavailable' USING ERRCODE='23514';
 END IF;
 RETURN public.save_workout_plan_atomic_m37_base(p_workout_id,p_template_id,p_client_id,p_name,p_scheduled_date,p_scheduled_time,p_entries,p_expected_updated_at);
END $$;
CREATE FUNCTION public.reschedule_workout_atomic(
 p_workout_id uuid,p_scheduled_date date,p_scheduled_time time without time zone,
 p_update_time boolean DEFAULT true,p_name text DEFAULT NULL)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authentication required' USING ERRCODE='42501'; END IF;
 PERFORM coachflow_private.assert_workout_write(p_workout_id);
 IF NOT EXISTS(SELECT 1 FROM public.workouts WHERE id=p_workout_id AND coachflow_private.can_client(client_id)) THEN
   RAISE EXCEPTION 'Grace cannot reschedule workouts' USING ERRCODE='42501';
 END IF;
 RETURN public.reschedule_workout_atomic_m37_base(p_workout_id,p_scheduled_date,p_scheduled_time,p_update_time,p_name);
END $$;
CREATE FUNCTION public.replace_remaining_workout_sets_atomic(
 p_workout_exercise_id uuid,p_replacement_exercise_id uuid,p_ordered_workout_exercise_ids uuid[])
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE wid uuid;
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authentication required' USING ERRCODE='42501'; END IF;
 SELECT x.workout_id INTO wid FROM public.workout_exercises x JOIN public.workouts w ON w.id=x.workout_id
  WHERE x.id=p_workout_exercise_id AND w.trainer_id=auth.uid();
 IF NOT FOUND THEN RAISE EXCEPTION 'Workout exercise was not found or is unavailable' USING ERRCODE='P0001'; END IF;
 PERFORM coachflow_private.assert_workout_write(wid);
 RETURN public.replace_remaining_workout_sets_atomic_m37_base(p_workout_exercise_id,p_replacement_exercise_id,p_ordered_workout_exercise_ids);
END $$;
REVOKE ALL ON FUNCTION public.save_workout_plan_atomic_m37_base(uuid,uuid,uuid,text,date,time without time zone,jsonb,timestamptz),
 public.reschedule_workout_atomic_m37_base(uuid,date,time without time zone,boolean,text),
 public.replace_remaining_workout_sets_atomic_m37_base(uuid,uuid,uuid[]) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION coachflow_private.guard_client(),coachflow_private.guard_workout(),
 coachflow_private.guard_workout_child(),coachflow_private.assert_workout_write(uuid) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.list_my_clients(),public.get_my_client(uuid),public.begin_workouts(uuid[]),
 public.save_workout_plan_atomic(uuid,uuid,uuid,text,date,time without time zone,jsonb,timestamptz),
 public.reschedule_workout_atomic(uuid,date,time without time zone,boolean,text),
 public.replace_remaining_workout_sets_atomic(uuid,uuid,uuid[]) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.list_my_clients(),public.get_my_client(uuid),public.begin_workouts(uuid[]),
 public.save_workout_plan_atomic(uuid,uuid,uuid,text,date,time without time zone,jsonb,timestamptz),
 public.reschedule_workout_atomic(uuid,date,time without time zone,boolean,text),
 public.replace_remaining_workout_sets_atomic(uuid,uuid,uuid[]) TO authenticated;

CREATE FUNCTION public.archive_my_client(p_client_id uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authentication required' USING ERRCODE='42501'; END IF;
 PERFORM coachflow_private.ensure_free_access(auth.uid());
 IF NOT coachflow_private.can_client(p_client_id) THEN RAISE EXCEPTION 'Client locked' USING ERRCODE='42501'; END IF;
 UPDATE public.clients SET is_active=false WHERE id=p_client_id AND trainer_id=auth.uid();
END $$;
REVOKE ALL ON FUNCTION public.archive_my_client(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.archive_my_client(uuid) TO authenticated;

-- The old UPDATE policy resolves client ownership through visible client rows.
-- A workout-scoped grace receipt must not expose that client's profile.
-- Keep its canonical reference checks in a narrow definer helper instead.
CREATE FUNCTION coachflow_private.valid_workout_targets(p_workout uuid,p_client uuid,p_template uuid)
RETURNS boolean LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT EXISTS(SELECT 1 FROM public.clients WHERE id=p_client AND trainer_id=auth.uid())
 AND (p_template IS NULL OR EXISTS(
   SELECT 1 FROM public.workout_templates t WHERE t.id=p_template
   AND ((t.trainer_id=auth.uid() AND NOT t.is_global AND lower(btrim(t.category))<>'global')
     OR (t.trainer_id IS NULL AND t.is_global))
   AND (coachflow_private.can_template(t.id) OR EXISTS(
     SELECT 1 FROM public.workouts w WHERE w.id=p_workout AND w.trainer_id=auth.uid()
       AND w.client_id=p_client AND w.template_id=p_template AND coachflow_private.can_workout(w.id)
       AND NOT coachflow_private.can_client(w.client_id)))
 ));
$$;
REVOKE ALL ON FUNCTION coachflow_private.valid_workout_targets(uuid,uuid,uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION coachflow_private.valid_workout_targets(uuid,uuid,uuid) TO authenticated;
DROP POLICY "Trainers update own workouts" ON public.workouts;
CREATE POLICY "Trainers update own workouts" ON public.workouts FOR UPDATE TO authenticated
 USING(trainer_id=(SELECT auth.uid()))
 WITH CHECK(trainer_id=(SELECT auth.uid()) AND coachflow_private.valid_workout_targets(id,client_id,template_id));

-- ============================================================================
-- Migration: 20261024120000_referral_entitlements.sql
-- Position: 38/51
-- ============================================================================

-- M38: referral time is an entitlement source, never a separate plan.
-- Apply M38/M39 together, only after M37. No client write privileges.
ALTER TABLE public.trainer_entitlements DROP CONSTRAINT trainer_entitlements_policy_version_check;
ALTER TABLE public.trainer_entitlements ADD CONSTRAINT trainer_entitlements_policy_version_check
 CHECK(policy_version IN ('legacy','trial14','referral'));
CREATE TABLE public.trainer_referral_wallets(
 trainer_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
 remaining_seconds numeric NOT NULL DEFAULT 0 CHECK(remaining_seconds>=0),
 accounted_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
ALTER TABLE public.trainer_referral_wallets ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.trainer_referral_wallets FROM PUBLIC,anon,authenticated;
GRANT ALL ON public.trainer_referral_wallets TO service_role;

CREATE FUNCTION coachflow_private.uncovered_seconds(e public.trainer_entitlements,a timestamptz,b timestamptz)
RETURNS numeric LANGUAGE plpgsql IMMUTABLE SET search_path=pg_catalog AS $$
DECLARE t numeric:=0;p numeric:=0;o numeric:=0;
BEGIN
 IF b<=a THEN RETURN 0; END IF;
 IF e.trial_started_at IS NOT NULL THEN
  t:=GREATEST(0,extract(epoch FROM LEAST(b,e.trial_ends_at)-GREATEST(a,e.trial_started_at)));
 END IF;
 IF e.pro_source IS NOT NULL THEN
  p:=GREATEST(0,extract(epoch FROM LEAST(b,COALESCE(e.pro_valid_until,'infinity'::timestamptz))-GREATEST(a,e.pro_valid_from)));
  IF e.trial_started_at IS NOT NULL THEN
   o:=GREATEST(0,extract(epoch FROM LEAST(b,e.trial_ends_at,COALESCE(e.pro_valid_until,'infinity'::timestamptz))-GREATEST(a,e.trial_started_at,e.pro_valid_from)));
  END IF;
 END IF;
 RETURN GREATEST(0,extract(epoch FROM b-a)-t-p+o);
END $$;
CREATE FUNCTION coachflow_private.referral_seconds(p_trainer uuid,p_now timestamptz DEFAULT clock_timestamp())
RETURNS numeric LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT COALESCE((SELECT GREATEST(0,w.remaining_seconds-coachflow_private.uncovered_seconds(e,w.accounted_at,p_now))
 FROM public.trainer_referral_wallets w JOIN public.trainer_entitlements e USING(trainer_id) WHERE w.trainer_id=p_trainer),0);
$$;
CREATE FUNCTION coachflow_private.settle_referral_wallet(p_trainer uuid,p_now timestamptz,e public.trainer_entitlements)
RETURNS void LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path=pg_catalog AS $$
 UPDATE public.trainer_referral_wallets w SET remaining_seconds=GREATEST(0,w.remaining_seconds-coachflow_private.uncovered_seconds(e,w.accounted_at,p_now)),accounted_at=p_now
 WHERE trainer_id=p_trainer AND accounted_at<=p_now;
$$;
CREATE FUNCTION coachflow_private.referral_coverage_change() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE n timestamptz:=statement_timestamp(); balance numeric;
BEGIN
 SELECT remaining_seconds INTO balance FROM public.trainer_referral_wallets WHERE trainer_id=OLD.trainer_id FOR UPDATE;
 IF COALESCE(balance,0)>0 THEN
  IF (NEW.pro_source,NEW.pro_valid_from,NEW.pro_valid_until) IS DISTINCT FROM (OLD.pro_source,OLD.pro_valid_from,OLD.pro_valid_until)
   AND NEW.pro_source IS NOT NULL AND NEW.pro_valid_from<n AND
   (NEW.pro_source IS DISTINCT FROM OLD.pro_source OR NEW.pro_valid_from IS DISTINCT FROM OLD.pro_valid_from
    OR LEAST(COALESCE(OLD.pro_valid_until,'infinity'),COALESCE(NEW.pro_valid_until,'infinity'))<n) THEN
   RAISE EXCEPTION 'Backdated Pro coverage requires explicit bonus reconciliation' USING ERRCODE='22023';
  END IF;
  IF (NEW.trial_started_at,NEW.trial_ends_at) IS DISTINCT FROM (OLD.trial_started_at,OLD.trial_ends_at)
   AND NEW.trial_started_at<n AND LEAST(OLD.trial_ends_at,NEW.trial_ends_at)<n THEN
   RAISE EXCEPTION 'Backdated Trial coverage requires explicit bonus reconciliation' USING ERRCODE='22023';
  END IF;
 END IF;
 PERFORM coachflow_private.settle_referral_wallet(OLD.trainer_id,n,OLD);
 RETURN NEW;
END $$;
CREATE TRIGGER referral_coverage_before_change BEFORE UPDATE ON public.trainer_entitlements
 FOR EACH ROW EXECUTE FUNCTION coachflow_private.referral_coverage_change();
CREATE FUNCTION coachflow_private.has_pro_at(p_trainer uuid,p_now timestamptz) RETURNS boolean
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT COALESCE((SELECT (e.trial_started_at<=p_now AND p_now<e.trial_ends_at)
 OR (e.pro_source IS NOT NULL AND e.pro_valid_from<=p_now AND (e.pro_valid_until IS NULL OR p_now<e.pro_valid_until))
 FROM public.trainer_entitlements e WHERE trainer_id=p_trainer),false) OR coachflow_private.referral_seconds(p_trainer,p_now)>0;
$$;
CREATE OR REPLACE FUNCTION coachflow_private.has_pro(p_trainer uuid) RETURNS boolean
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT coachflow_private.has_pro_at(p_trainer,clock_timestamp());
$$;
-- Continuous coverage horizon: bonuses fill only gaps in Trial/external Pro.
CREATE FUNCTION coachflow_private.pro_access_until(p_trainer uuid,p_now timestamptz DEFAULT clock_timestamp())
RETURNS timestamptz LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE e public.trainer_entitlements; cursor_at timestamptz:=p_now; cover_end timestamptz; next_start timestamptz; bonus numeric; gap numeric;
BEGIN
 SELECT * INTO e FROM public.trainer_entitlements WHERE trainer_id=p_trainer;
 IF NOT FOUND THEN RETURN p_now; END IF;
 bonus:=coachflow_private.referral_seconds(p_trainer,p_now);
 LOOP
  IF e.pro_source IS NOT NULL AND e.pro_valid_from<=cursor_at AND e.pro_valid_until IS NULL THEN RETURN NULL; END IF;
  cover_end:=cursor_at;
  IF e.trial_started_at<=cursor_at AND cursor_at<e.trial_ends_at THEN cover_end:=e.trial_ends_at; END IF;
  IF e.pro_source IS NOT NULL AND e.pro_valid_from<=cursor_at AND cursor_at<e.pro_valid_until THEN cover_end:=GREATEST(cover_end,e.pro_valid_until); END IF;
  IF cover_end>cursor_at THEN cursor_at:=cover_end;CONTINUE; END IF;
  SELECT min(s) INTO next_start FROM (VALUES(e.trial_started_at),(CASE WHEN e.pro_source IS NOT NULL THEN e.pro_valid_from END)) v(s) WHERE s>cursor_at;
  IF bonus<=0 THEN RETURN cursor_at; END IF;
  IF next_start IS NULL THEN RETURN cursor_at+(bonus::text||' seconds')::interval; END IF;
  gap:=extract(epoch FROM next_start-cursor_at);
  IF bonus<gap THEN RETURN cursor_at+(bonus::text||' seconds')::interval; END IF;
  bonus:=bonus-gap;cursor_at:=next_start;
 END LOOP;
EXCEPTION WHEN datetime_field_overflow OR interval_field_overflow THEN
 -- Unbounded numeric balance remains authoritative; no representable finite timestamp.
 RETURN NULL;
END $$;
ALTER FUNCTION public.get_my_entitlement() RENAME TO get_my_entitlement_m38_base;
REVOKE ALL ON FUNCTION public.get_my_entitlement_m38_base() FROM PUBLIC,anon,authenticated;
CREATE FUNCTION public.get_my_entitlement() RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE result jsonb; e public.trainer_entitlements; n timestamptz:=clock_timestamp(); source text; amount numeric;
BEGIN
 result:=public.get_my_entitlement_m38_base();
 SELECT * INTO STRICT e FROM public.trainer_entitlements WHERE trainer_id=auth.uid();
 n:=clock_timestamp();amount:=coachflow_private.referral_seconds(auth.uid(),n);
 IF e.trial_started_at<=n AND n<e.trial_ends_at THEN source:='trial';
 ELSIF e.pro_source IS NOT NULL AND e.pro_valid_from<=n AND (e.pro_valid_until IS NULL OR n<e.pro_valid_until) THEN source:=e.pro_source;
 ELSIF amount>0 THEN source:='referral'; END IF;
 RETURN result||jsonb_build_object('plan',CASE WHEN source IS NULL THEN 'free' ELSE 'pro' END,'source',source,
 'server_now',n,'pro_access_ends_at',coachflow_private.pro_access_until(auth.uid(),n),
 'referral_remaining_seconds',amount::text,'referral_remaining_days',ceil(amount/86400)::text);
END $$;
ALTER FUNCTION public.begin_workouts(uuid[]) RENAME TO begin_workouts_m38_base;
REVOKE ALL ON FUNCTION public.begin_workouts_m38_base(uuid[]) FROM PUBLIC,anon,authenticated;
CREATE FUNCTION public.begin_workouts(p_workout_ids uuid[]) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE prior uuid[]; result jsonb; horizon timestamptz; receipt public.workout_start_receipts;
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authentication required' USING ERRCODE='42501'; END IF;
 PERFORM 1 FROM public.trainer_entitlements WHERE trainer_id=auth.uid() FOR UPDATE;
 SELECT array_agg(workout_id) INTO prior FROM public.workout_start_receipts WHERE trainer_id=auth.uid() AND workout_id=ANY(p_workout_ids);
 result:=public.begin_workouts_m38_base(p_workout_ids);
 FOR receipt IN SELECT * FROM public.workout_start_receipts WHERE trainer_id=auth.uid()
  AND workout_id=ANY(p_workout_ids) AND NOT(workout_id=ANY(COALESCE(prior,'{}'::uuid[]))) LOOP
  -- Use the authenticated receipt's start instant, never the later RPC response time.
  horizon:=NULL;
  IF coachflow_private.has_pro_at(auth.uid(),receipt.started_at) THEN
   horizon:=coachflow_private.pro_access_until(auth.uid(),receipt.started_at);
  END IF;
  UPDATE public.workout_start_receipts SET trial_ends_at=horizon,completion_deadline=horizon+interval '3 hours' WHERE workout_id=receipt.workout_id;
 END LOOP;
 RETURN result||jsonb_build_object('completion_deadlines',
 (SELECT jsonb_object_agg(workout_id::text,completion_deadline) FROM public.workout_start_receipts WHERE trainer_id=auth.uid() AND workout_id=ANY(p_workout_ids)));
END $$;
ALTER FUNCTION public.claim_trial_notice() RENAME TO claim_trial_notice_m38_base;
REVOKE ALL ON FUNCTION public.claim_trial_notice_m38_base() FROM PUBLIC,anon,authenticated;
CREATE FUNCTION public.claim_trial_notice() RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE e public.trainer_entitlements; horizon timestamptz;
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authentication required' USING ERRCODE='42501'; END IF;
 SELECT * INTO e FROM public.trainer_entitlements WHERE trainer_id=auth.uid();
 horizon:=coachflow_private.pro_access_until(auth.uid());
 IF coachflow_private.referral_seconds(auth.uid())>0 AND (horizon IS NULL OR horizon>e.trial_ends_at) THEN RETURN NULL; END IF;
 RETURN public.claim_trial_notice_m38_base();
END $$;
REVOKE ALL ON FUNCTION public.get_my_entitlement(),public.begin_workouts(uuid[]),public.claim_trial_notice() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.get_my_entitlement(),public.begin_workouts(uuid[]),public.claim_trial_notice() TO authenticated;
REVOKE ALL ON FUNCTION coachflow_private.uncovered_seconds(public.trainer_entitlements,timestamptz,timestamptz),
 coachflow_private.referral_seconds(uuid,timestamptz),coachflow_private.settle_referral_wallet(uuid,timestamptz,public.trainer_entitlements),
 coachflow_private.referral_coverage_change(),coachflow_private.pro_access_until(uuid,timestamptz),coachflow_private.has_pro_at(uuid,timestamptz) FROM PUBLIC,anon,authenticated;

-- ============================================================================
-- Migration: 20261024130000_referral_activity.sql
-- Position: 39/51
-- ============================================================================

-- M39: registration-only referral attribution and transactionally earned rewards.
LOCK TABLE auth.users IN SHARE ROW EXCLUSIVE MODE;
CREATE TABLE public.trainer_referral_codes(
 trainer_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
 code text NOT NULL UNIQUE CHECK(code ~ '^[A-F0-9]{12}$')
);
CREATE TABLE public.trainer_referrals(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 inviter_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
 invitee_id uuid UNIQUE REFERENCES auth.users(id) ON DELETE SET NULL,
 bound_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 rewarded_at timestamptz,
 CHECK(invitee_id IS NULL OR invitee_id<>inviter_id)
);
CREATE INDEX trainer_referrals_inviter_idx ON public.trainer_referrals(inviter_id,bound_at DESC,id DESC);
CREATE TABLE public.referral_client_events(
 referral_id uuid NOT NULL REFERENCES public.trainer_referrals(id) ON DELETE CASCADE,
 client_id uuid PRIMARY KEY,
 observed_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX referral_client_progress_idx ON public.referral_client_events(referral_id);
CREATE TABLE public.referral_workout_events(
 referral_id uuid NOT NULL REFERENCES public.trainer_referrals(id) ON DELETE CASCADE,
 workout_id uuid PRIMARY KEY,
 first_finished_at timestamptz NOT NULL,
 completed_on date NOT NULL,
 qualifying boolean NOT NULL
);
CREATE INDEX referral_workout_progress_idx ON public.referral_workout_events(referral_id,completed_on) WHERE qualifying;
CREATE TABLE public.referral_reward_ledger(
 operation_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 referral_id uuid NOT NULL UNIQUE REFERENCES public.trainer_referrals(id) ON DELETE CASCADE,
 trainer_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
 days numeric NOT NULL CHECK(days=10),
 granted_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX referral_reward_trainer_idx ON public.referral_reward_ledger(trainer_id);
DO $$ DECLARE name text; BEGIN
 FOREACH name IN ARRAY ARRAY['trainer_referral_codes','trainer_referrals','referral_client_events','referral_workout_events','referral_reward_ledger'] LOOP
  EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',name);
  EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC,anon,authenticated',name);
  EXECUTE format('GRANT ALL ON public.%I TO service_role',name);
 END LOOP;
END $$;
CREATE FUNCTION coachflow_private.referral_create_code(p_trainer uuid) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE result text;
BEGIN
 LOOP
  SELECT code INTO result FROM public.trainer_referral_codes WHERE trainer_id=p_trainer;
  IF FOUND THEN RETURN result; END IF;
  result:=upper(substr(replace(gen_random_uuid()::text,'-',''),1,12));
  BEGIN
   INSERT INTO public.trainer_referral_codes(trainer_id,code) VALUES(p_trainer,result);
   RETURN result;
  EXCEPTION WHEN unique_violation THEN NULL;
  END;
 END LOOP;
END $$;
-- Existing accounts receive only codes, not Trial or retroactive attribution.
DO $$ DECLARE trainer uuid; BEGIN
 FOR trainer IN SELECT id FROM auth.users LOOP PERFORM coachflow_private.referral_create_code(trainer); END LOOP;
END $$;
CREATE FUNCTION coachflow_private.referral_register() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE supplied text:=upper(btrim(COALESCE(NEW.raw_user_meta_data->>'referral_code',''))); inviter uuid;
BEGIN
 PERFORM coachflow_private.referral_create_code(NEW.id);
 IF supplied='' THEN RETURN NEW; END IF;
 SELECT trainer_id INTO inviter FROM public.trainer_referral_codes WHERE code=supplied;
 IF NOT FOUND OR inviter=NEW.id THEN RAISE EXCEPTION 'Invalid referral code' USING ERRCODE='23514'; END IF;
 INSERT INTO public.trainer_referrals(inviter_id,invitee_id) VALUES(inviter,NEW.id);
 RETURN NEW;
END $$;
CREATE TRIGGER referral_on_auth_registration AFTER INSERT ON auth.users FOR EACH ROW EXECUTE FUNCTION coachflow_private.referral_register();
CREATE FUNCTION public.validate_referral_code(p_code text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT length(p_code)<=12 AND EXISTS(SELECT 1 FROM public.trainer_referral_codes WHERE code=upper(btrim(p_code)));
$$;
CREATE FUNCTION coachflow_private.referral_progress(p_id uuid) RETURNS jsonb
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT jsonb_build_object('clients',LEAST(2,(SELECT count(*) FROM public.referral_client_events WHERE referral_id=p_id)),
 'workouts',LEAST(5,count(*)),'days',LEAST(3,count(DISTINCT x.completed_on)))
 FROM public.referral_workout_events x JOIN public.trainer_referrals r ON r.id=x.referral_id
 JOIN public.workouts w ON w.id=x.workout_id AND w.trainer_id=r.invitee_id AND w.status='completed'
 WHERE x.referral_id=p_id AND x.qualifying;
$$;
CREATE FUNCTION coachflow_private.referral_award(p_id uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE r public.trainer_referrals; e public.trainer_entitlements; progress jsonb; n timestamptz; operation uuid;
BEGIN
 SELECT * INTO r FROM public.trainer_referrals WHERE id=p_id FOR UPDATE;
 IF NOT FOUND OR r.rewarded_at IS NOT NULL OR r.invitee_id IS NULL THEN RETURN; END IF;
 progress:=coachflow_private.referral_progress(r.id);
 IF (progress->>'clients')::int<2 OR (progress->>'workouts')::int<5 OR (progress->>'days')::int<3 THEN RETURN; END IF;
 -- Lock order: invitee (existing M37 guard), relation, then older inviter and wallet.
 SELECT * INTO STRICT e FROM public.trainer_entitlements WHERE trainer_id=r.inviter_id FOR UPDATE;
 n:=clock_timestamp();
 INSERT INTO public.referral_reward_ledger(referral_id,trainer_id,days,granted_at) VALUES(r.id,r.inviter_id,10,n)
 ON CONFLICT(referral_id) DO NOTHING RETURNING operation_id INTO operation;
 IF operation IS NULL THEN RETURN; END IF;
 INSERT INTO public.trainer_referral_wallets(trainer_id,accounted_at) VALUES(r.inviter_id,n) ON CONFLICT DO NOTHING;
 PERFORM coachflow_private.settle_referral_wallet(r.inviter_id,n,e);
 UPDATE public.trainer_referral_wallets SET remaining_seconds=remaining_seconds+864000 WHERE trainer_id=r.inviter_id;
 IF e.policy_version='legacy' THEN UPDATE public.trainer_entitlements SET policy_version='referral' WHERE trainer_id=r.inviter_id; END IF;
 UPDATE public.trainer_referrals SET rewarded_at=n WHERE id=r.id;
END $$;
CREATE FUNCTION coachflow_private.referral_observe_client() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE relation uuid;
BEGIN
 IF auth.uid() IS DISTINCT FROM NEW.trainer_id THEN RETURN NEW; END IF;
 SELECT id INTO relation FROM public.trainer_referrals WHERE invitee_id=NEW.trainer_id AND rewarded_at IS NULL;
 IF relation IS NOT NULL THEN
  INSERT INTO public.referral_client_events(referral_id,client_id) VALUES(relation,NEW.id) ON CONFLICT DO NOTHING;
  PERFORM coachflow_private.referral_award(relation);
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER referral_client_created AFTER INSERT ON public.clients FOR EACH ROW EXECUTE FUNCTION coachflow_private.referral_observe_client();
CREATE FUNCTION coachflow_private.referral_observe_workout() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE relation uuid; n timestamptz:=clock_timestamp();
BEGIN
 IF TG_OP='DELETE' THEN
  UPDATE public.referral_workout_events SET qualifying=false WHERE workout_id=OLD.id;
  RETURN OLD;
 END IF;
 IF auth.uid() IS DISTINCT FROM NEW.trainer_id THEN RETURN NEW; END IF;
 SELECT id INTO relation FROM public.trainer_referrals WHERE invitee_id=NEW.trainer_id AND rewarded_at IS NULL;
 IF relation IS NULL THEN RETURN NEW; END IF;
 IF NEW.status='completed' AND OLD.status<>'completed' AND EXISTS(
  SELECT 1 FROM public.workout_start_receipts s JOIN public.trainer_referrals r ON r.id=relation
  JOIN public.referral_client_events c ON c.referral_id=r.id AND c.client_id=s.client_id
  WHERE s.workout_id=NEW.id AND s.trainer_id=NEW.trainer_id AND s.client_id=NEW.client_id
  AND s.started_at>=r.bound_at AND s.finished_at IS NOT NULL) THEN
  INSERT INTO public.referral_workout_events(referral_id,workout_id,first_finished_at,completed_on,qualifying)
  VALUES(relation,NEW.id,n,(n AT TIME ZONE 'Europe/Moscow')::date,true)
  ON CONFLICT(workout_id) DO UPDATE SET qualifying=true WHERE referral_workout_events.referral_id=relation;
 ELSIF NEW.status<>'completed' THEN
  UPDATE public.referral_workout_events SET qualifying=false WHERE workout_id=NEW.id;
 END IF;
 PERFORM coachflow_private.referral_award(relation);
 RETURN NEW;
END $$;
CREATE TRIGGER referral_workout_completed AFTER UPDATE OR DELETE ON public.workouts FOR EACH ROW EXECUTE FUNCTION coachflow_private.referral_observe_workout();
CREATE FUNCTION public.get_my_referrals(p_after uuid DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE trainer uuid:=auth.uid(); result jsonb; cursor_at timestamptz; code text; n timestamptz:=clock_timestamp();
BEGIN
 IF trainer IS NULL THEN RAISE EXCEPTION 'Authentication required' USING ERRCODE='42501'; END IF;
 SELECT c.code INTO STRICT code FROM public.trainer_referral_codes c WHERE trainer_id=trainer;
 IF p_after IS NOT NULL THEN
  SELECT bound_at INTO cursor_at FROM public.trainer_referrals WHERE id=p_after AND inviter_id=trainer;
  IF NOT FOUND THEN RAISE EXCEPTION 'Invalid referral cursor' USING ERRCODE='42501'; END IF;
 END IF;
 WITH page AS (
  SELECT r.id,r.bound_at,r.rewarded_at FROM public.trainer_referrals r WHERE r.inviter_id=trainer
  AND (p_after IS NULL OR (r.bound_at,r.id)<(cursor_at,p_after)) ORDER BY r.bound_at DESC,r.id DESC LIMIT 50
 ), items AS (
  SELECT id,bound_at,jsonb_build_object('id',id,'registered_at',bound_at,'rewarded',rewarded_at IS NOT NULL,
   'progress',CASE WHEN rewarded_at IS NOT NULL THEN jsonb_build_object('clients',2,'workouts',5,'days',3) ELSE coachflow_private.referral_progress(id) END) item FROM page
 ) SELECT jsonb_build_object('items',COALESCE(jsonb_agg(item ORDER BY bound_at DESC,id DESC),'[]'),
  'next_cursor',CASE WHEN count(*)=50 THEN (array_agg(id ORDER BY bound_at,id))[1] END) INTO result FROM items;
 RETURN result||jsonb_build_object('code',code,'server_now',n,'invited',(SELECT count(*)::text FROM public.trainer_referrals WHERE inviter_id=trainer),
  'qualified',(SELECT count(*)::text FROM public.referral_reward_ledger WHERE trainer_id=trainer),
  'earned_days',(SELECT COALESCE(sum(days),0)::text FROM public.referral_reward_ledger WHERE trainer_id=trainer),
  'remaining_days',ceil(coachflow_private.referral_seconds(trainer,n)/86400)::text,
  'remaining_seconds',coachflow_private.referral_seconds(trainer,n)::text);
END $$;
REVOKE ALL ON FUNCTION public.validate_referral_code(text),public.get_my_referrals(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.validate_referral_code(text) TO anon,authenticated;
GRANT EXECUTE ON FUNCTION public.get_my_referrals(uuid) TO authenticated;
REVOKE ALL ON FUNCTION coachflow_private.referral_create_code(uuid),coachflow_private.referral_register(),
 coachflow_private.referral_progress(uuid),coachflow_private.referral_award(uuid),
 coachflow_private.referral_observe_client(),coachflow_private.referral_observe_workout() FROM PUBLIC,anon,authenticated;

-- ============================================================================
-- Migration: 20261026120000_atomic_exercise_replacement.sql
-- Position: 40/51
-- ============================================================================

-- Atomic replacement, preserving the existing all/remaining set semantics.
-- No table, entitlement, or historical data changes.
CREATE FUNCTION public.replace_workout_exercise_atomic(
  p_workout_exercise_id uuid,
  p_replacement_exercise_id uuid,
  p_expected_exercise_id uuid,
  p_remaining_only boolean,
  p_ordered_workout_exercise_ids uuid[],
  p_expected_set_ids uuid[],
  p_expected_completed_set_ids uuid[]
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog
AS $replace_exercise$
DECLARE
  trainer uuid := auth.uid();
  workout_id_value uuid;
  source public.workout_exercises%ROWTYPE;
  replacement_id uuid;
  source_type text;
  replacement_type text;
  actual_sets uuid[];
  actual_completed uuid[];
BEGIN
  IF trainer IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;
  SELECT x.workout_id INTO workout_id_value
  FROM public.workout_exercises x WHERE x.id = p_workout_exercise_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Workout exercise was not found or is unavailable' USING ERRCODE = 'P0001';
  END IF;
  -- Same lock order as the existing grouped remaining-sets RPC.
  PERFORM 1 FROM public.workouts w WHERE w.id = workout_id_value AND w.trainer_id = trainer FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Workout access expired or unavailable' USING ERRCODE = '42501';
  END IF;
  PERFORM 1 FROM public.workout_exercises x WHERE x.workout_id = workout_id_value ORDER BY x.id FOR UPDATE;
  PERFORM 1 FROM public.workout_exercise_sets s JOIN public.workout_exercises x ON x.id = s.workout_exercise_id
    WHERE x.workout_id = workout_id_value ORDER BY s.id FOR UPDATE OF s;
  SELECT * INTO source FROM public.workout_exercises WHERE id = p_workout_exercise_id;
  IF NOT FOUND OR source.exercise_id IS DISTINCT FROM p_expected_exercise_id THEN
    RAISE EXCEPTION 'Workout exercise changed while replacing sets' USING ERRCODE = '40001';
  END IF;
  SELECT coalesce(array_agg(s.id ORDER BY s.id), ARRAY[]::uuid[]),
    coalesce(array_agg(s.id ORDER BY s.id) FILTER (WHERE s.completed), ARRAY[]::uuid[])
  INTO actual_sets, actual_completed
  FROM public.workout_exercise_sets s WHERE s.workout_exercise_id = source.id;
  IF p_expected_set_ids IS NULL OR p_expected_completed_set_ids IS NULL OR
    actual_sets IS DISTINCT FROM ARRAY(SELECT unnest(p_expected_set_ids) ORDER BY 1) OR
    actual_completed IS DISTINCT FROM ARRAY(SELECT unnest(p_expected_completed_set_ids) ORDER BY 1) THEN
    RAISE EXCEPTION 'Workout sets changed while replacing exercise' USING ERRCODE = '40001';
  END IF;
  SELECT CASE WHEN e.equipment = 'Гантели' AND e.muscle_group NOT IN
    ('Ноги','Ягодичные','Приводящие','Икры','Бицепс бедра','Квадрицепс') AND e.variation_type = 'grip_width'
    THEN 'none' ELSE coalesce(e.variation_type, 'none') END INTO source_type
  FROM public.exercise_library e WHERE e.id = source.exercise_id;
  SELECT CASE WHEN e.equipment = 'Гантели' AND e.muscle_group NOT IN
    ('Ноги','Ягодичные','Приводящие','Икры','Бицепс бедра','Квадрицепс') AND e.variation_type = 'grip_width'
    THEN 'none' ELSE coalesce(e.variation_type, 'none') END INTO replacement_type
  FROM public.exercise_library e WHERE e.id = p_replacement_exercise_id AND
    ((e.trainer_id = trainer AND e.is_custom) OR (e.trainer_id IS NULL AND NOT e.is_custom));
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Replacement exercise is unavailable' USING ERRCODE = '23514';
  END IF;
  IF p_remaining_only IS TRUE THEN
    replacement_id := public.replace_remaining_workout_sets_atomic(
      source.id, p_replacement_exercise_id, p_ordered_workout_exercise_ids);
  ELSIF p_remaining_only IS FALSE THEN
    UPDATE public.workout_exercises SET exercise_id = p_replacement_exercise_id,
      is_substitution = true, original_exercise_id = coalesce(source.original_exercise_id, source.exercise_id)
    WHERE id = source.id;
    replacement_id := source.id;
  ELSE
    RAISE EXCEPTION 'Replacement mode is required' USING ERRCODE = '22023';
  END IF;
  IF source_type IS DISTINCT FROM replacement_type THEN
    UPDATE public.workout_exercise_sets SET variation_value = NULL WHERE workout_exercise_id = replacement_id;
  END IF;
  RETURN replacement_id;
END
$replace_exercise$;
REVOKE ALL ON FUNCTION public.replace_workout_exercise_atomic(uuid,uuid,uuid,boolean,uuid[],uuid[],uuid[])
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.replace_workout_exercise_atomic(uuid,uuid,uuid,boolean,uuid[],uuid[],uuid[])
  TO authenticated;
COMMENT ON FUNCTION public.replace_workout_exercise_atomic(uuid,uuid,uuid,boolean,uuid[],uuid[],uuid[])
  IS 'RLS/entitlement guarded replacement; preserves set IDs and values; incompatible variations clear atomically.';

-- ============================================================================
-- Migration: 20261028130000_editor_conflict_http409.sql
-- Position: 41/51
-- ============================================================================

-- M41: deterministic editor conflicts must not request transaction retries.
-- Preserve runtime wrappers, signatures, metadata, ACL and RLS. PostgreSQL's
-- genuine serialization failures and their handlers are deliberately untouched.
DO $m41$
DECLARE
  f record;
  original_body text;
  updated_body text;
  definition text;
  before_metadata jsonb;
  after_metadata jsonb;
  match text[];
  message text;
  found_count integer;
  explicit_count integer;
  changed_functions integer := 0;
  changed_conflicts integer := 0;
  allowed_names constant text[] := ARRAY[
    'save_workout_plan_atomic','save_workout_plan_atomic_m32_base','save_workout_plan_atomic_m37_base',
    'reschedule_workout_atomic','reschedule_workout_atomic_m32_base','reschedule_workout_atomic_m37_base',
    'replace_remaining_workout_sets_atomic','replace_remaining_workout_sets_atomic_m32_base','replace_remaining_workout_sets_atomic_m37_base',
    'replace_workout_exercise_atomic'
  ];
  allowed_messages constant text[] := ARRAY[
    'Workout changed since it was loaded',
    'Workout exercise list changed since it was loaded',
    'Workout changed while rescheduling',
    'Workout exercise changed while replacing sets',
    'Workout exercise order changed since it was loaded',
    'Workout save target changed while moving exercise groups',
    'Workout merge target changed while moving exercise groups',
    'Workout sets changed while replacing exercise'
  ];
BEGIN
  IF to_regprocedure('public.replace_workout_exercise_atomic(uuid,uuid,uuid,boolean,uuid[],uuid[],uuid[])') IS NULL THEN
    RAISE EXCEPTION 'M41 requires M40; stop without replaying history';
  END IF;
  FOR f IN
    SELECT p.oid, p.proname, p.prosrc, pg_get_functiondef(p.oid) definition,
           to_jsonb(p)-'prosrc' metadata
    FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
    WHERE n.nspname='public' AND p.prokind='f' AND p.proname=ANY(allowed_names)
      AND p.prosrc ~* $code$ERRCODE\s*=\s*'40001'$code$
    ORDER BY p.proname, p.oid
  LOOP
    original_body := f.prosrc;
    updated_body := original_body;
    before_metadata := f.metadata;
    found_count := 0;
    SELECT count(*) INTO explicit_count FROM regexp_matches(original_body,
      $code$ERRCODE\s*=\s*'40001'$code$, 'gi');
    FOR match IN SELECT regexp_matches(original_body,
      $raise$(RAISE\s+EXCEPTION\s+(?:USING\s+ERRCODE\s*=\s*'40001'\s*,\s*MESSAGE\s*=\s*'([^']+)'|'([^']+)'\s+USING\s+ERRCODE\s*=\s*'40001'))$raise$, 'gi')
    LOOP
      message := coalesce(match[2],match[3]);
      IF NOT message=ANY(allowed_messages) THEN
        RAISE EXCEPTION 'Unreviewed conflict in %: %', f.proname, message;
      END IF;
      -- Replace only this exact reviewed RAISE, never an EXCEPTION handler,
      -- engine error, generic SQLSTATE or arbitrary literal elsewhere.
      updated_body := replace(updated_body,match[1],replace(match[1],'''40001''','''PT409'''));
      found_count := found_count+1;
    END LOOP;
    IF found_count<>explicit_count OR found_count=0 OR updated_body=original_body THEN
      RAISE EXCEPTION 'Unrecognised conflict syntax in %, refusing partial patch',f.proname;
    END IF;
    definition := replace(f.definition,original_body,updated_body);
    EXECUTE definition;
    SELECT to_jsonb(p)-'prosrc' INTO after_metadata FROM pg_proc p WHERE p.oid=f.oid;
    IF before_metadata IS DISTINCT FROM after_metadata THEN
      RAISE EXCEPTION 'Function metadata changed in %, aborting migration',f.proname;
    END IF;
    changed_functions := changed_functions+1;
    changed_conflicts := changed_conflicts+found_count;
  END LOOP;
  IF changed_functions<>6 OR changed_conflicts<>9 THEN
    RAISE EXCEPTION 'Unexpected editor conflict inventory: functions %, conflicts %; expected6/9',changed_functions,changed_conflicts;
  END IF;
END
$m41$;

-- ============================================================================
-- Migration: 20261029200000_versioned_atomic_workout_writes.sql
-- Position: 42/51
-- ============================================================================

-- M42: one versioned, idempotent write boundary for the workout aggregate.
-- Apply once, in one transaction, only after M41. Separate production approval.
DO $guard$ BEGIN
 IF to_regprocedure('public.replace_workout_exercise_atomic(uuid,uuid,uuid,boolean,uuid[],uuid[],uuid[])') IS NULL THEN
  RAISE EXCEPTION 'M42 requires M40/M41';
 END IF;
END $guard$;
ALTER TABLE public.workouts ADD COLUMN edit_revision uuid NOT NULL DEFAULT gen_random_uuid();
CREATE TABLE coachflow_private.workout_write_operations(
 trainer_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
 operation_id uuid NOT NULL,request jsonb NOT NULL,response jsonb NOT NULL,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),PRIMARY KEY(trainer_id,operation_id)
);
REVOKE ALL ON coachflow_private.workout_write_operations FROM PUBLIC,anon,authenticated;
CREATE INDEX workout_write_operations_created ON coachflow_private.workout_write_operations(created_at);
CREATE FUNCTION coachflow_private.revise_workout() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog AS $fn$
BEGIN NEW.edit_revision:=gen_random_uuid();RETURN NEW;END $fn$;
CREATE TRIGGER zz_workout_edit_revision BEFORE UPDATE ON public.workouts
FOR EACH ROW EXECUTE FUNCTION coachflow_private.revise_workout();
CREATE FUNCTION coachflow_private.touch_workout_revision() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $fn$
DECLARE a uuid;b uuid;
BEGIN
 IF TG_TABLE_NAME='workout_exercise_sets' THEN
  IF TG_OP<>'INSERT' THEN SELECT workout_id INTO a FROM public.workout_exercises WHERE id=OLD.workout_exercise_id;END IF;
  IF TG_OP<>'DELETE' THEN SELECT workout_id INTO b FROM public.workout_exercises WHERE id=NEW.workout_exercise_id;END IF;
 ELSE
  IF TG_OP<>'INSERT' THEN a:=OLD.workout_id;END IF;
  IF TG_OP<>'DELETE' THEN b:=NEW.workout_id;END IF;
 END IF;
 UPDATE public.workouts SET updated_at=clock_timestamp() WHERE id IN(a,b);
 IF TG_OP='DELETE' THEN RETURN OLD;END IF;RETURN NEW;
END $fn$;
DO $triggers$ DECLARE t text;BEGIN
 FOREACH t IN ARRAY ARRAY['workout_exercises','workout_exercise_sets','workout_exercise_groups','workout_exercise_group_slots'] LOOP
  EXECUTE format('CREATE TRIGGER zz_workout_revision AFTER INSERT OR UPDATE OR DELETE ON public.%I FOR EACH ROW EXECUTE FUNCTION coachflow_private.touch_workout_revision()',t);
 END LOOP;
END $triggers$;
REVOKE ALL ON FUNCTION coachflow_private.revise_workout(),coachflow_private.touch_workout_revision() FROM PUBLIC,anon,authenticated;

CREATE FUNCTION coachflow_private.workout_snapshot(p_workout uuid,p_trainer uuid) RETURNS jsonb
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path=pg_catalog AS $fn$
 SELECT to_jsonb(w)||jsonb_build_object('workout_exercises',COALESCE((
  SELECT jsonb_agg(to_jsonb(x)||jsonb_build_object(
   'exercise',(SELECT to_jsonb(l) FROM public.exercise_library l WHERE l.id=x.exercise_id AND
     (l.trainer_id=p_trainer OR (l.trainer_id IS NULL AND NOT l.is_custom))),
   'group_slot',(SELECT jsonb_build_object('id',s.id,'group_id',s.group_id,'position',s.position)
      FROM public.workout_exercise_group_slots s WHERE s.id=x.group_slot_id AND s.workout_id=w.id),
   'workout_exercise_sets',COALESCE((SELECT jsonb_agg(to_jsonb(s) ORDER BY s.set_number,s.id)
     FROM public.workout_exercise_sets s WHERE s.workout_exercise_id=x.id),'[]'::jsonb)) ORDER BY x.order_index,x.id)
  FROM public.workout_exercises x WHERE x.workout_id=w.id),'[]'::jsonb))
 FROM public.workouts w WHERE w.id=p_workout AND w.trainer_id=p_trainer;
$fn$;
REVOKE ALL ON FUNCTION coachflow_private.workout_snapshot(uuid,uuid) FROM PUBLIC,anon,authenticated;
CREATE FUNCTION public.get_workout_edit_snapshot(p_workout_id uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $fn$
DECLARE trainer uuid:=auth.uid();BEGIN
 IF trainer IS NULL OR NOT EXISTS(SELECT 1 FROM auth.users WHERE id=trainer) THEN RAISE EXCEPTION 'Authentication required' USING ERRCODE='42501';END IF;
 PERFORM coachflow_private.ensure_free_access(trainer);
 IF NOT coachflow_private.can_workout(p_workout_id) THEN RAISE EXCEPTION 'Workout access unavailable' USING ERRCODE='42501';END IF;
 RETURN coachflow_private.workout_snapshot(p_workout_id,trainer);
END $fn$;
REVOKE ALL ON FUNCTION public.get_workout_edit_snapshot(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.get_workout_edit_snapshot(uuid) TO authenticated;

CREATE FUNCTION public.mutate_workout_atomic(
 p_workout_id uuid,p_expected_revision uuid,p_operation_id uuid,p_command text,p_payload jsonb
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $fn$
DECLARE
 trainer uuid:=auth.uid(); w public.workouts; target public.workouts; existing record;
 req jsonb;receipt jsonb;result jsonb:='{}';snapshot jsonb;actual uuid[];wanted uuid[];
 destination uuid:=p_workout_id; ex public.workout_exercises; s public.workout_exercise_sets;
 patched public.workout_exercise_sets; r record; new_id uuid;n integer;i integer;field text;
BEGIN
 IF trainer IS NULL OR NOT EXISTS(SELECT 1 FROM auth.users WHERE id=trainer) THEN
  RAISE EXCEPTION 'Authentication required' USING ERRCODE='42501';END IF;
 IF p_operation_id IS NULL OR p_payload IS NULL OR jsonb_typeof(p_payload)<>'object'
  OR p_command IS NULL OR p_command NOT IN('plan','reschedule','unschedule','delete_workout','patch_set','patch_note','append_set','delete_set','append_exercise','delete_exercise','reorder','replace','snapshot') THEN
  RAISE EXCEPTION 'Invalid workout operation' USING ERRCODE='23514';END IF;
 -- Same lock as M36–M39: entitlement/account first, then parents, then children.
 -- Legacy client DML/RPC grants are revoked below, so no unversioned writer remains.
 PERFORM coachflow_private.ensure_free_access(trainer);
 req:=jsonb_build_object('workout_id',p_workout_id,'revision',p_expected_revision,'command',p_command,'payload',p_payload);
 SELECT * INTO existing FROM coachflow_private.workout_write_operations
  WHERE trainer_id=trainer AND operation_id=p_operation_id;
 IF FOUND THEN
  IF existing.request IS DISTINCT FROM req THEN RAISE EXCEPTION 'Operation identifier was reused with different content' USING ERRCODE='PT409';END IF;
  receipt:=existing.response;destination:=(receipt->>'workout_id')::uuid;
  IF COALESCE((receipt->>'deleted')::boolean,false) THEN RETURN receipt||jsonb_build_object('replayed',true);END IF;
  IF NOT coachflow_private.can_workout(destination) THEN RAISE EXCEPTION 'Workout access unavailable' USING ERRCODE='42501';END IF;
  RETURN receipt||jsonb_build_object('replayed',true,'snapshot',coachflow_private.workout_snapshot(destination,trainer));
 END IF;
 IF p_workout_id IS NULL THEN
  IF p_command<>'plan' OR p_expected_revision IS NOT NULL THEN RAISE EXCEPTION 'Workout identity required' USING ERRCODE='23514';END IF;
 ELSE
  IF NOT EXISTS(SELECT 1 FROM public.workouts WHERE id=p_workout_id AND trainer_id=trainer) THEN RAISE EXCEPTION 'Workout unavailable' USING ERRCODE='42501';END IF;
  PERFORM coachflow_private.assert_workout_write(p_workout_id);
  SELECT * INTO w FROM public.workouts WHERE id=p_workout_id AND trainer_id=trainer FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Workout unavailable' USING ERRCODE='42501';END IF;
  IF p_expected_revision IS NULL OR w.edit_revision<>p_expected_revision THEN
   RAISE EXCEPTION 'Workout changed since this editor confirmed its data' USING ERRCODE='PT409';END IF;
 END IF;
 IF p_command IN('plan','reschedule') AND p_payload->>'scheduled_date' IS NOT NULL THEN
  SELECT * INTO target FROM public.workouts q WHERE q.trainer_id=trainer
   AND q.client_id=COALESCE((p_payload->>'client_id')::uuid,w.client_id)
   AND q.scheduled_date=(p_payload->>'scheduled_date')::date
   AND q.scheduled_time=CASE WHEN p_command='reschedule' AND NOT COALESCE((p_payload->>'update_time')::boolean,true) THEN w.scheduled_time ELSE (p_payload->>'scheduled_time')::time END
   AND q.status<>'completed' AND q.id IS DISTINCT FROM p_workout_id ORDER BY q.id LIMIT 1 FOR UPDATE;
  IF FOUND AND p_workout_id IS NOT NULL AND (target.id IS DISTINCT FROM (p_payload->>'target_id')::uuid
    OR target.edit_revision IS DISTINCT FROM (p_payload->>'target_revision')::uuid) THEN
   RAISE EXCEPTION 'Target schedule changed; review before merging workouts' USING ERRCODE='PT409';END IF;
 END IF;
 CASE p_command
 WHEN 'plan' THEN
  destination:=public.save_workout_plan_atomic(p_workout_id,(p_payload->>'template_id')::uuid,
   (p_payload->>'client_id')::uuid,p_payload->>'name',(p_payload->>'scheduled_date')::date,
   (p_payload->>'scheduled_time')::time,p_payload->'entries',CASE WHEN p_workout_id IS NULL THEN NULL ELSE w.updated_at END);
 WHEN 'reschedule' THEN
  destination:=public.reschedule_workout_atomic(p_workout_id,(p_payload->>'scheduled_date')::date,
   (p_payload->>'scheduled_time')::time,COALESCE((p_payload->>'update_time')::boolean,true),p_payload->>'name');
 WHEN 'unschedule' THEN UPDATE public.workouts SET scheduled_date=NULL,scheduled_time=NULL WHERE id=w.id;
 WHEN 'delete_workout' THEN DELETE FROM public.workouts WHERE id=w.id;result:=jsonb_build_object('deleted',true);
 WHEN 'patch_set' THEN
  SELECT x.* INTO ex FROM public.workout_exercises x WHERE x.id=(p_payload->>'exercise_id')::uuid AND x.workout_id=w.id;
  SELECT * INTO s FROM public.workout_exercise_sets WHERE id=(p_payload->>'set_id')::uuid AND workout_exercise_id=ex.id;
  IF s.id IS NULL THEN RAISE EXCEPTION 'Workout set unavailable' USING ERRCODE='42501';END IF;
  field:=p_payload->>'field';
  IF field IS NULL OR field NOT IN('weight','reps','rpe','variation_value','completed') OR NOT p_payload?'value' THEN
   RAISE EXCEPTION 'Invalid set field' USING ERRCODE='23514';END IF;
  patched:=jsonb_populate_record(s,jsonb_build_object(field,p_payload->'value'));
  UPDATE public.workout_exercise_sets SET weight=patched.weight,reps=patched.reps,rpe=patched.rpe,
   variation_value=patched.variation_value,completed=patched.completed WHERE id=s.id;
 WHEN 'patch_note' THEN
  UPDATE public.workout_exercises SET notes=COALESCE(p_payload->>'notes','')
   WHERE id=(p_payload->>'exercise_id')::uuid AND workout_id=w.id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Workout exercise unavailable' USING ERRCODE='42501';END IF;
 WHEN 'append_set' THEN
  SELECT * INTO ex FROM public.workout_exercises WHERE id=(p_payload->>'exercise_id')::uuid AND workout_id=w.id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Workout exercise unavailable' USING ERRCODE='42501';END IF;
  new_id:=COALESCE((p_payload->>'set_id')::uuid,gen_random_uuid());
  INSERT INTO public.workout_exercise_sets(id,workout_exercise_id,set_number,weight,reps,rpe,variation_value,completed)
   SELECT new_id,ex.id,COALESCE(max(set_number),0)+1,0,0,NULL,NULL,false FROM public.workout_exercise_sets WHERE workout_exercise_id=ex.id
   RETURNING * INTO s;
  UPDATE public.workout_exercises SET prescribed_sets=(SELECT count(*) FROM public.workout_exercise_sets WHERE workout_exercise_id=ex.id) WHERE id=ex.id;
  result:=jsonb_build_object('set',to_jsonb(s));
 WHEN 'delete_set' THEN
  SELECT * INTO ex FROM public.workout_exercises WHERE id=(p_payload->>'exercise_id')::uuid AND workout_id=w.id;
  IF ex.id IS NULL THEN RAISE EXCEPTION 'Workout exercise unavailable' USING ERRCODE='42501';END IF;
  DELETE FROM public.workout_exercise_sets WHERE id=(p_payload->>'set_id')::uuid AND workout_exercise_id=ex.id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Workout set unavailable' USING ERRCODE='42501';END IF;
  i:=0;FOR r IN SELECT id FROM public.workout_exercise_sets WHERE workout_exercise_id=ex.id ORDER BY set_number,id LOOP
   i:=i+1;UPDATE public.workout_exercise_sets SET set_number=i WHERE id=r.id;
  END LOOP;
  UPDATE public.workout_exercises SET prescribed_sets=i WHERE id=ex.id;

 WHEN 'append_exercise' THEN
  PERFORM 1 FROM public.exercise_library WHERE id=(p_payload->>'exercise_id')::uuid
   AND ((trainer_id=trainer AND is_custom) OR (trainer_id IS NULL AND NOT is_custom));
  IF NOT FOUND THEN RAISE EXCEPTION 'Exercise unavailable' USING ERRCODE='42501';END IF;
  n:=COALESCE((p_payload->>'sets')::integer,3);
  IF n<0 THEN RAISE EXCEPTION 'Invalid set count' USING ERRCODE='23514';END IF;
  INSERT INTO public.workout_exercises(workout_id,exercise_id,order_index,prescribed_sets,prescribed_reps,prescribed_rpe,rest_seconds)
   SELECT w.id,(p_payload->>'exercise_id')::uuid,COALESCE(max(order_index),-1)+1,n,
    COALESCE((p_payload->>'reps')::integer,10),(p_payload->>'rpe')::numeric,COALESCE((p_payload->>'rest')::integer,90)
   FROM public.workout_exercises WHERE workout_id=w.id RETURNING * INTO ex;
  INSERT INTO public.workout_exercise_sets(workout_exercise_id,set_number,weight,reps,rpe,completed)
   SELECT ex.id,k,0,ex.prescribed_reps,ex.prescribed_rpe,false FROM generate_series(1,n) k;
  result:=jsonb_build_object('exercise_id',ex.id);
 WHEN 'delete_exercise' THEN
  DELETE FROM public.workout_exercises WHERE id=(p_payload->>'exercise_id')::uuid AND workout_id=w.id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Workout exercise unavailable' USING ERRCODE='42501';END IF;
 WHEN 'reorder' THEN
  IF jsonb_typeof(p_payload->'ids') IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'Invalid workout order' USING ERRCODE='23514';END IF;
  SELECT array_agg(id ORDER BY id) INTO actual FROM public.workout_exercises WHERE workout_id=w.id;
  SELECT array_agg(v::uuid ORDER BY v::uuid) INTO wanted FROM jsonb_array_elements_text(p_payload->'ids') v;
  IF COALESCE(actual,ARRAY[]::uuid[]) IS DISTINCT FROM COALESCE(wanted,ARRAY[]::uuid[]) THEN
   RAISE EXCEPTION 'Workout order changed' USING ERRCODE='PT409';END IF;
  SELECT LEAST(COALESCE(min(order_index),0),0)-count(*)::integer-1 INTO n FROM public.workout_exercises WHERE workout_id=w.id;
  FOR r IN SELECT value::uuid id,ordinality::integer ord FROM jsonb_array_elements_text(p_payload->'ids') WITH ORDINALITY LOOP
   UPDATE public.workout_exercises SET order_index=n-r.ord WHERE id=r.id;
  END LOOP;
  FOR r IN SELECT value::uuid id,ordinality::integer ord FROM jsonb_array_elements_text(p_payload->'ids') WITH ORDINALITY LOOP
   UPDATE public.workout_exercises SET order_index=r.ord-1 WHERE id=r.id;
  END LOOP;
  -- Reindex group slots through a collision-free positive temporary range.
  SELECT COALESCE(max(position),0)+count(*)::integer+1 INTO n FROM public.workout_exercise_group_slots WHERE workout_id=w.id;
  FOR r IN SELECT id,row_number() OVER(ORDER BY id)::integer ord FROM public.workout_exercise_group_slots WHERE workout_id=w.id AND group_id IS NOT NULL LOOP
   UPDATE public.workout_exercise_group_slots SET position=n+r.ord WHERE id=r.id;
  END LOOP;
  FOR r IN SELECT slot.id,(row_number() OVER(PARTITION BY slot.group_id ORDER BY min(x.order_index),slot.id)-1)::integer pos
   FROM public.workout_exercise_group_slots slot JOIN public.workout_exercises x ON x.group_slot_id=slot.id
   WHERE slot.workout_id=w.id AND slot.group_id IS NOT NULL GROUP BY slot.id,slot.group_id LOOP
   UPDATE public.workout_exercise_group_slots SET position=r.pos WHERE id=r.id;
  END LOOP;
 WHEN 'replace' THEN
  SELECT * INTO ex FROM public.workout_exercises WHERE id=(p_payload->>'exercise_id')::uuid AND workout_id=w.id;
  IF ex.id IS NULL THEN RAISE EXCEPTION 'Workout exercise unavailable' USING ERRCODE='42501';END IF;
  destination:=public.replace_workout_exercise_atomic(ex.id,(p_payload->>'replacement_id')::uuid,
   (p_payload->>'expected_exercise_id')::uuid,COALESCE((p_payload->>'remaining_only')::boolean,false),
   ARRAY(SELECT value::uuid FROM jsonb_array_elements_text(COALESCE(p_payload->'order','[]'::jsonb))),
   ARRAY(SELECT value::uuid FROM jsonb_array_elements_text(p_payload->'set_ids')),
   ARRAY(SELECT value::uuid FROM jsonb_array_elements_text(p_payload->'completed_ids')));
  result:=jsonb_build_object('exercise_id',destination);destination:=w.id;
 WHEN 'snapshot' THEN
  IF jsonb_typeof(p_payload->'sets') IS DISTINCT FROM 'array' OR jsonb_typeof(p_payload->'notes') IS DISTINCT FROM 'array' THEN
   RAISE EXCEPTION 'Complete workout snapshot required' USING ERRCODE='23514';END IF;
  SELECT array_agg(s0.id ORDER BY s0.id) INTO actual FROM public.workout_exercise_sets s0
   JOIN public.workout_exercises x ON x.id=s0.workout_exercise_id WHERE x.workout_id=w.id;
  SELECT array_agg((v->>'id')::uuid ORDER BY (v->>'id')::uuid) INTO wanted FROM jsonb_array_elements(p_payload->'sets') v;
  IF COALESCE(actual,ARRAY[]::uuid[]) IS DISTINCT FROM COALESCE(wanted,ARRAY[]::uuid[]) THEN
   RAISE EXCEPTION 'Workout set membership changed' USING ERRCODE='PT409';END IF;
  SELECT array_agg(id ORDER BY id) INTO actual FROM public.workout_exercises WHERE workout_id=w.id;
  SELECT array_agg((v->>'id')::uuid ORDER BY (v->>'id')::uuid) INTO wanted FROM jsonb_array_elements(p_payload->'notes') v;
  IF COALESCE(actual,ARRAY[]::uuid[]) IS DISTINCT FROM COALESCE(wanted,ARRAY[]::uuid[]) THEN
   RAISE EXCEPTION 'Workout exercise membership changed' USING ERRCODE='PT409';END IF;
  FOR r IN SELECT * FROM jsonb_to_recordset(p_payload->'sets') AS q(id uuid,weight numeric,reps integer,rpe numeric,variation_value text,completed boolean) ORDER BY id LOOP
   UPDATE public.workout_exercise_sets SET weight=r.weight,reps=r.reps,rpe=r.rpe,variation_value=r.variation_value,completed=r.completed WHERE id=r.id;
  END LOOP;
  FOR r IN SELECT * FROM jsonb_to_recordset(p_payload->'notes') AS q(id uuid,notes text) ORDER BY id LOOP
   UPDATE public.workout_exercises SET notes=COALESCE(r.notes,'') WHERE id=r.id;
  END LOOP;
  IF COALESCE((p_payload->>'finish')::boolean,false) AND w.status<>'completed' THEN
   UPDATE public.workouts SET status='completed',completed_at=clock_timestamp() WHERE id=w.id;
  END IF;
 ELSE RAISE EXCEPTION 'Unknown workout command' USING ERRCODE='23514';
 END CASE;
 IF COALESCE((result->>'deleted')::boolean,false) THEN
  receipt:=jsonb_build_object('workout_id',w.id,'operation_id',p_operation_id,'deleted',true,'result',result);
 ELSE
  snapshot:=coachflow_private.workout_snapshot(destination,trainer);
  IF snapshot IS NULL THEN RAISE EXCEPTION 'Workout result missing' USING ERRCODE='23514';END IF;
  receipt:=jsonb_build_object('workout_id',destination,'operation_id',p_operation_id,
    'applied_revision',snapshot->>'edit_revision','result',result);
 END IF;
 INSERT INTO coachflow_private.workout_write_operations(trainer_id,operation_id,request,response) VALUES(trainer,p_operation_id,req,receipt);
 RETURN receipt||jsonb_build_object('replayed',false,'snapshot',snapshot);
END $fn$;
REVOKE ALL ON FUNCTION public.mutate_workout_atomic(uuid,uuid,uuid,text,jsonb) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.mutate_workout_atomic(uuid,uuid,uuid,text,jsonb) TO authenticated;
-- No old build can bypass the CAS/idempotency boundary through table DML or old RPCs.
DO $acl$ DECLARE t text;f record;BEGIN
 FOREACH t IN ARRAY ARRAY['workouts','workout_exercises','workout_exercise_sets','workout_exercise_groups','workout_exercise_group_slots'] LOOP
  EXECUTE format('REVOKE INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER ON TABLE public.%I FROM PUBLIC,anon,authenticated',t);
 END LOOP;
 FOR f IN SELECT p.oid::regprocedure signature FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
  WHERE n.nspname='public' AND (p.proname LIKE 'save_workout_plan_atomic%' OR p.proname LIKE 'reschedule_workout_atomic%'
   OR p.proname LIKE 'replace_remaining_workout_sets_atomic%' OR p.proname='replace_workout_exercise_atomic') LOOP
  EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC,anon,authenticated',f.signature);
 END LOOP;
END $acl$;
NOTIFY pgrst,'reload schema';

-- ============================================================================
-- Migration: 20261030090000_restrict_finished_workout_grace.sql
-- Position: 43/51
-- ============================================================================

-- M43: grace reads apply only to workouts still unfinished when Pro expired.
-- Historical migrations remain unchanged. Production requires separate approval.
CREATE OR REPLACE FUNCTION coachflow_private.can_workout(p_workout uuid) RETURNS boolean
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path=pg_catalog AS $$
  SELECT EXISTS(SELECT 1 FROM public.workouts w WHERE w.id=p_workout AND w.trainer_id=auth.uid()
    AND (coachflow_private.can_client(w.client_id)
      OR EXISTS(SELECT 1 FROM public.workout_start_receipts r WHERE r.workout_id=w.id
        AND r.trainer_id=w.trainer_id AND r.client_id=w.client_id AND r.started_at<r.trial_ends_at
        AND clock_timestamp()<r.completion_deadline AND (r.finished_at IS NULL OR r.finished_at>=r.trial_ends_at))));
$$;
CREATE OR REPLACE FUNCTION coachflow_private.can_workout_row(p_trainer uuid,p_workout uuid,p_client uuid)
RETURNS boolean LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT p_trainer=auth.uid() AND (coachflow_private.can_client(p_client) OR EXISTS(
  SELECT 1 FROM public.workout_start_receipts r WHERE r.workout_id=p_workout AND r.trainer_id=p_trainer
   AND r.client_id=p_client AND r.started_at<r.trial_ends_at AND clock_timestamp()<r.completion_deadline AND (r.finished_at IS NULL OR r.finished_at>=r.trial_ends_at)));
$$;
NOTIFY pgrst,'reload schema';

-- ============================================================================
-- Migration: 20261119120000_exercise_measurements.sql
-- Position: 44/51
-- ============================================================================

-- PENDING M44. Local rehearsal only. Do not run in production without separate release approval.
-- Canonical weight stays kg; no historical results or catalog rows are rewritten.
DO $guard$ BEGIN
 IF to_regprocedure('public.mutate_workout_atomic(uuid,uuid,uuid,text,jsonb)') IS NULL OR
    to_regprocedure('coachflow_private.can_workout(uuid)') IS NULL OR
    to_regprocedure('coachflow_private.can_workout_row(uuid,uuid,uuid)') IS NULL THEN RAISE EXCEPTION 'M43 baseline required'; END IF;
 IF position('r.finished_at>=r.trial_ends_at' IN pg_get_functiondef('coachflow_private.can_workout(uuid)'::regprocedure))=0 OR
    position('r.finished_at>=r.trial_ends_at' IN pg_get_functiondef('coachflow_private.can_workout_row(uuid,uuid,uuid)'::regprocedure))=0 THEN
   RAISE EXCEPTION 'M43 restricted grace baseline required'; END IF;
END $guard$;
ALTER TABLE public.workout_exercises
 ADD COLUMN weight_unit text NOT NULL DEFAULT 'kg' CHECK(weight_unit IN('kg','lb')),
 ADD COLUMN measurement_type text NOT NULL DEFAULT 'reps' CHECK(measurement_type IN('reps','time')),
 ADD COLUMN prescribed_weight numeric,
 ADD COLUMN prescribed_duration_seconds numeric CHECK(prescribed_duration_seconds IS NULL OR (prescribed_duration_seconds>=0 AND prescribed_duration_seconds<'Infinity'::numeric));
ALTER TABLE public.workout_exercise_sets ALTER COLUMN weight DROP NOT NULL;
ALTER TABLE public.workout_exercise_sets ADD COLUMN duration_seconds numeric
 CHECK(duration_seconds IS NULL OR (duration_seconds>=0 AND duration_seconds<'Infinity'::numeric));
ALTER TABLE public.workout_template_exercises
 ADD COLUMN weight_unit text NOT NULL DEFAULT 'kg' CHECK(weight_unit IN('kg','lb')),
 ADD COLUMN measurement_type text NOT NULL DEFAULT 'reps' CHECK(measurement_type IN('reps','time')),
 ADD COLUMN target_weight numeric,
 ADD COLUMN target_duration_seconds numeric CHECK(target_duration_seconds IS NULL OR (target_duration_seconds>=0 AND target_duration_seconds<'Infinity'::numeric)),
 ADD CONSTRAINT template_measurement_values CHECK((measurement_type='reps' AND target_duration_seconds IS NULL) OR (measurement_type='time' AND target_reps=0));
CREATE FUNCTION public.workout_measurement_contract() RETURNS integer LANGUAGE plpgsql STABLE SET search_path=pg_catalog AS $f$
 BEGIN IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authentication required' USING ERRCODE='42501'; END IF; RETURN 44; END $f$;
REVOKE ALL ON FUNCTION public.workout_measurement_contract() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.workout_measurement_contract() TO authenticated;
CREATE FUNCTION coachflow_private.set_exercise_measurement(p_workout uuid,p_exercise uuid,p_unit text,p_type text,p_clear boolean)
 RETURNS void LANGUAGE plpgsql SET search_path=pg_catalog AS $f$
 DECLARE row public.workout_exercises; BEGIN
 SELECT * INTO row FROM public.workout_exercises WHERE id=p_exercise AND workout_id=p_workout;
 IF NOT FOUND THEN RAISE EXCEPTION 'Workout exercise unavailable' USING ERRCODE='42501'; END IF;
 IF p_unit IS NOT NULL AND p_unit NOT IN('kg','lb') OR p_type IS NOT NULL AND p_type NOT IN('reps','time') THEN
  RAISE EXCEPTION 'Invalid exercise measurement' USING ERRCODE='23514'; END IF;
 IF p_type IS NOT NULL AND (p_type<>row.measurement_type OR p_clear) THEN
  IF NOT p_clear AND EXISTS(SELECT 1 FROM public.workout_exercise_sets WHERE workout_exercise_id=row.id AND (reps<>0 OR duration_seconds IS NOT NULL)) THEN
   RAISE EXCEPTION 'Confirm clearing incompatible second values' USING ERRCODE='23514'; END IF;
  UPDATE public.workout_exercise_sets SET reps=0,duration_seconds=NULL WHERE workout_exercise_id=row.id;
  UPDATE public.workout_exercises SET prescribed_reps=0,prescribed_duration_seconds=NULL WHERE id=row.id;
 END IF;
 UPDATE public.workout_exercises SET weight_unit=COALESCE(p_unit,weight_unit),measurement_type=COALESCE(p_type,measurement_type)
  WHERE id=row.id AND (weight_unit IS DISTINCT FROM COALESCE(p_unit,weight_unit) OR measurement_type IS DISTINCT FROM COALESCE(p_type,measurement_type));
 END $f$;
REVOKE ALL ON FUNCTION coachflow_private.set_exercise_measurement(uuid,uuid,text,text,boolean) FROM PUBLIC,anon,authenticated;
CREATE OR REPLACE FUNCTION public.mutate_workout_atomic(
 p_workout_id uuid,p_expected_revision uuid,p_operation_id uuid,p_command text,p_payload jsonb
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $fn$
DECLARE
 trainer uuid:=auth.uid(); w public.workouts; target public.workouts; existing record;
 req jsonb;receipt jsonb;result jsonb:='{}';snapshot jsonb;actual uuid[];wanted uuid[];
 destination uuid:=p_workout_id; ex public.workout_exercises; s public.workout_exercise_sets;
 patched public.workout_exercise_sets; entry jsonb; old_sets uuid[]; r record; new_id uuid;n integer;i integer;field text;
BEGIN
 IF trainer IS NULL OR NOT EXISTS(SELECT 1 FROM auth.users WHERE id=trainer) THEN
  RAISE EXCEPTION 'Authentication required' USING ERRCODE='42501';END IF;
 IF p_operation_id IS NULL OR p_payload IS NULL OR jsonb_typeof(p_payload)<>'object'
  OR p_command IS NULL OR p_command NOT IN('plan','reschedule','unschedule','delete_workout','patch_set','patch_note','append_set','delete_set','append_exercise','delete_exercise','reorder','replace','snapshot','measurement') THEN
  RAISE EXCEPTION 'Invalid workout operation' USING ERRCODE='23514';END IF;
 -- Same lock as M36–M39: entitlement/account first, then parents, then children.
 -- Legacy client DML/RPC grants are revoked below, so no unversioned writer remains.
 PERFORM coachflow_private.ensure_free_access(trainer);
 req:=jsonb_build_object('workout_id',p_workout_id,'revision',p_expected_revision,'command',p_command,'payload',p_payload);
 SELECT * INTO existing FROM coachflow_private.workout_write_operations
  WHERE trainer_id=trainer AND operation_id=p_operation_id;
 IF FOUND THEN
  IF existing.request IS DISTINCT FROM req THEN RAISE EXCEPTION 'Operation identifier was reused with different content' USING ERRCODE='PT409';END IF;
  receipt:=existing.response;destination:=(receipt->>'workout_id')::uuid;
  IF COALESCE((receipt->>'deleted')::boolean,false) THEN RETURN receipt||jsonb_build_object('replayed',true);END IF;
  IF NOT coachflow_private.can_workout(destination) THEN RAISE EXCEPTION 'Workout access unavailable' USING ERRCODE='42501';END IF;
  RETURN receipt||jsonb_build_object('replayed',true,'snapshot',coachflow_private.workout_snapshot(destination,trainer));
 END IF;
 IF p_workout_id IS NULL THEN
  IF p_command<>'plan' OR p_expected_revision IS NOT NULL THEN RAISE EXCEPTION 'Workout identity required' USING ERRCODE='23514';END IF;
 ELSE
  IF NOT EXISTS(SELECT 1 FROM public.workouts WHERE id=p_workout_id AND trainer_id=trainer) THEN RAISE EXCEPTION 'Workout unavailable' USING ERRCODE='42501';END IF;
  PERFORM coachflow_private.assert_workout_write(p_workout_id);
  SELECT * INTO w FROM public.workouts WHERE id=p_workout_id AND trainer_id=trainer FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Workout unavailable' USING ERRCODE='42501';END IF;
  IF p_expected_revision IS NULL OR w.edit_revision<>p_expected_revision THEN
   RAISE EXCEPTION 'Workout changed since this editor confirmed its data' USING ERRCODE='PT409';END IF;
 END IF;
 IF p_command IN('plan','reschedule') AND p_payload->>'scheduled_date' IS NOT NULL THEN
  SELECT * INTO target FROM public.workouts q WHERE q.trainer_id=trainer
   AND q.client_id=COALESCE((p_payload->>'client_id')::uuid,w.client_id)
   AND q.scheduled_date=(p_payload->>'scheduled_date')::date
   AND q.scheduled_time=CASE WHEN p_command='reschedule' AND NOT COALESCE((p_payload->>'update_time')::boolean,true) THEN w.scheduled_time ELSE (p_payload->>'scheduled_time')::time END
   AND q.status<>'completed' AND q.id IS DISTINCT FROM p_workout_id ORDER BY q.id LIMIT 1 FOR UPDATE;
  IF FOUND AND p_workout_id IS NOT NULL AND (target.id IS DISTINCT FROM (p_payload->>'target_id')::uuid
    OR target.edit_revision IS DISTINCT FROM (p_payload->>'target_revision')::uuid) THEN
   RAISE EXCEPTION 'Target schedule changed; review before merging workouts' USING ERRCODE='PT409';END IF;
 END IF;
 IF p_command='measurement' AND p_payload->>'measurement_version' IS DISTINCT FROM '1' THEN
  RAISE EXCEPTION 'Measurement protocol required' USING ERRCODE='23514'; END IF;
 IF p_payload->>'measurement_version' IS DISTINCT FROM '1' AND EXISTS(
  SELECT 1 FROM public.workout_exercises x WHERE x.workout_id IN(w.id,target.id) AND
   (x.weight_unit<>'kg' OR x.measurement_type<>'reps' OR EXISTS(
    SELECT 1 FROM public.workout_exercise_sets s0 WHERE s0.workout_exercise_id=x.id AND s0.weight IS NULL))) THEN
  RAISE EXCEPTION 'Measurement-aware client required (M44)' USING ERRCODE='23514'; END IF;
 IF p_command='snapshot' AND EXISTS(SELECT 1 FROM jsonb_array_elements(p_payload->'sets') v JOIN public.workout_exercise_sets s0 ON s0.id=(v->>'id')::uuid
  JOIN public.workout_exercises x ON x.id=s0.workout_exercise_id WHERE x.workout_id=w.id AND x.measurement_type='time' AND NOT(v?'duration_seconds')) THEN
  RAISE EXCEPTION 'Complete seconds values required' USING ERRCODE='23514'; END IF;
 CASE p_command
 WHEN 'measurement' THEN
  PERFORM coachflow_private.set_exercise_measurement(w.id,(p_payload->>'exercise_id')::uuid,
    p_payload->>'weight_unit',p_payload->>'measurement_type',COALESCE((p_payload->>'clear_second')::boolean,false));
 WHEN 'plan' THEN
  SELECT array_agg(s0.id) INTO old_sets FROM public.workout_exercise_sets s0 JOIN public.workout_exercises x ON x.id=s0.workout_exercise_id WHERE x.workout_id=w.id;
  FOR entry IN SELECT value FROM jsonb_array_elements(p_payload->'entries') LOOP
   IF entry->'initial_sets' IS NOT NULL AND entry->'initial_sets'<>'null'::jsonb AND
     (jsonb_typeof(entry->'initial_sets')<>'array' OR jsonb_array_length(entry->'initial_sets')<>(entry->>'sets')::integer) THEN
    RAISE EXCEPTION 'Complete copied set values required' USING ERRCODE='23514'; END IF;
   IF jsonb_typeof(entry->'initial_sets')='array' AND EXISTS(
     SELECT 1 FROM jsonb_array_elements(entry->'initial_sets') seed WHERE
      (COALESCE(entry->>'measurement_type','reps')='time' AND COALESCE((seed->>'reps')::integer,0)<>0) OR
      (COALESCE(entry->>'measurement_type','reps')='reps' AND seed->>'duration_seconds' IS NOT NULL)) THEN
    RAISE EXCEPTION 'Copied repetitions and seconds are not interchangeable' USING ERRCODE='23514'; END IF;
   IF entry->>'workout_exercise_id' IS NOT NULL THEN
    PERFORM coachflow_private.set_exercise_measurement(w.id,(entry->>'workout_exercise_id')::uuid,
      entry->>'weight_unit',entry->>'measurement_type',COALESCE((entry->>'clear_second')::boolean,false));
   END IF;
  END LOOP;
  -- Our own metadata/clear writes touch updated_at. CAS was already checked
  -- while holding the parent lock; pass the refreshed timestamp to legacy plan.
  IF p_workout_id IS NOT NULL THEN SELECT updated_at INTO w.updated_at FROM public.workouts WHERE id=w.id; END IF;
  destination:=public.save_workout_plan_atomic(p_workout_id,(p_payload->>'template_id')::uuid,
   (p_payload->>'client_id')::uuid,p_payload->>'name',(p_payload->>'scheduled_date')::date,
   (p_payload->>'scheduled_time')::time,p_payload->'entries',CASE WHEN p_workout_id IS NULL THEN NULL ELSE w.updated_at END);
  FOR r IN SELECT value,ordinality-1 pos FROM jsonb_array_elements(p_payload->'entries') WITH ORDINALITY LOOP
   SELECT * INTO ex FROM public.workout_exercises WHERE workout_id=destination AND order_index=r.pos;
   PERFORM coachflow_private.set_exercise_measurement(destination,ex.id,r.value->>'weight_unit',r.value->>'measurement_type',false);
   UPDATE public.workout_exercises SET prescribed_weight=(r.value->>'weight')::numeric,
     prescribed_duration_seconds=(r.value->>'duration_seconds')::numeric WHERE id=ex.id;
   UPDATE public.workout_exercise_sets SET duration_seconds=CASE WHEN ex.measurement_type='time' OR r.value->>'measurement_type'='time' THEN (r.value->>'duration_seconds')::numeric ELSE NULL END,
     weight=CASE WHEN p_payload->>'measurement_version'='1' THEN (r.value->>'weight')::numeric ELSE COALESCE((r.value->>'weight')::numeric,0) END
    WHERE workout_exercise_id=ex.id AND NOT(id=ANY(COALESCE(old_sets,ARRAY[]::uuid[])));
   IF jsonb_typeof(r.value->'initial_sets')='array' THEN
    UPDATE public.workout_exercise_sets v SET weight=(seed.value->>'weight')::numeric,
      reps=CASE WHEN COALESCE(r.value->>'measurement_type','reps')='time' THEN 0 ELSE (seed.value->>'reps')::integer END,
      duration_seconds=CASE WHEN r.value->>'measurement_type'='time' THEN (seed.value->>'duration_seconds')::numeric ELSE NULL END,
      rpe=(seed.value->>'rpe')::numeric,variation_value=seed.value->>'variation_value'
     FROM jsonb_array_elements(r.value->'initial_sets') WITH ORDINALITY seed(value,ord)
     WHERE v.workout_exercise_id=ex.id AND v.set_number=seed.ord AND NOT(v.id=ANY(COALESCE(old_sets,ARRAY[]::uuid[])));
   END IF;
  END LOOP;
 WHEN 'reschedule' THEN
  destination:=public.reschedule_workout_atomic(p_workout_id,(p_payload->>'scheduled_date')::date,
   (p_payload->>'scheduled_time')::time,COALESCE((p_payload->>'update_time')::boolean,true),p_payload->>'name');
 WHEN 'unschedule' THEN UPDATE public.workouts SET scheduled_date=NULL,scheduled_time=NULL WHERE id=w.id;
 WHEN 'delete_workout' THEN DELETE FROM public.workouts WHERE id=w.id;result:=jsonb_build_object('deleted',true);
 WHEN 'patch_set' THEN
  SELECT x.* INTO ex FROM public.workout_exercises x WHERE x.id=(p_payload->>'exercise_id')::uuid AND x.workout_id=w.id;
  SELECT * INTO s FROM public.workout_exercise_sets WHERE id=(p_payload->>'set_id')::uuid AND workout_exercise_id=ex.id;
  IF s.id IS NULL THEN RAISE EXCEPTION 'Workout set unavailable' USING ERRCODE='42501';END IF;
  field:=p_payload->>'field';
  IF field IS NULL OR field NOT IN('weight','reps','duration_seconds','rpe','variation_value','completed') OR NOT p_payload?'value' THEN
   RAISE EXCEPTION 'Invalid set field' USING ERRCODE='23514';END IF;
  patched:=jsonb_populate_record(s,jsonb_build_object(field,p_payload->'value'));
  UPDATE public.workout_exercise_sets SET weight=patched.weight,reps=patched.reps,rpe=patched.rpe,
   variation_value=patched.variation_value,completed=patched.completed,duration_seconds=patched.duration_seconds WHERE id=s.id;
 WHEN 'patch_note' THEN
  UPDATE public.workout_exercises SET notes=COALESCE(p_payload->>'notes','')
   WHERE id=(p_payload->>'exercise_id')::uuid AND workout_id=w.id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Workout exercise unavailable' USING ERRCODE='42501';END IF;
 WHEN 'append_set' THEN
  SELECT * INTO ex FROM public.workout_exercises WHERE id=(p_payload->>'exercise_id')::uuid AND workout_id=w.id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Workout exercise unavailable' USING ERRCODE='42501';END IF;
  new_id:=COALESCE((p_payload->>'set_id')::uuid,gen_random_uuid());
  INSERT INTO public.workout_exercise_sets(id,workout_exercise_id,set_number,weight,reps,rpe,variation_value,completed)
   SELECT new_id,ex.id,COALESCE(max(set_number),0)+1,0,0,NULL,NULL,false FROM public.workout_exercise_sets WHERE workout_exercise_id=ex.id
   RETURNING * INTO s;
  UPDATE public.workout_exercises SET prescribed_sets=(SELECT count(*) FROM public.workout_exercise_sets WHERE workout_exercise_id=ex.id) WHERE id=ex.id;
  result:=jsonb_build_object('set',to_jsonb(s));
 WHEN 'delete_set' THEN
  SELECT * INTO ex FROM public.workout_exercises WHERE id=(p_payload->>'exercise_id')::uuid AND workout_id=w.id;
  IF ex.id IS NULL THEN RAISE EXCEPTION 'Workout exercise unavailable' USING ERRCODE='42501';END IF;
  DELETE FROM public.workout_exercise_sets WHERE id=(p_payload->>'set_id')::uuid AND workout_exercise_id=ex.id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Workout set unavailable' USING ERRCODE='42501';END IF;
  i:=0;FOR r IN SELECT id FROM public.workout_exercise_sets WHERE workout_exercise_id=ex.id ORDER BY set_number,id LOOP
   i:=i+1;UPDATE public.workout_exercise_sets SET set_number=i WHERE id=r.id;
  END LOOP;
  UPDATE public.workout_exercises SET prescribed_sets=i WHERE id=ex.id;

 WHEN 'append_exercise' THEN
  PERFORM 1 FROM public.exercise_library WHERE id=(p_payload->>'exercise_id')::uuid
   AND ((trainer_id=trainer AND is_custom) OR (trainer_id IS NULL AND NOT is_custom));
  IF NOT FOUND THEN RAISE EXCEPTION 'Exercise unavailable' USING ERRCODE='42501';END IF;
  n:=COALESCE((p_payload->>'sets')::integer,3);
  IF n<0 THEN RAISE EXCEPTION 'Invalid set count' USING ERRCODE='23514';END IF;
  INSERT INTO public.workout_exercises(workout_id,exercise_id,order_index,prescribed_sets,prescribed_reps,prescribed_rpe,rest_seconds)
   SELECT w.id,(p_payload->>'exercise_id')::uuid,COALESCE(max(order_index),-1)+1,n,
    COALESCE((p_payload->>'reps')::integer,10),(p_payload->>'rpe')::numeric,COALESCE((p_payload->>'rest')::integer,90)
   FROM public.workout_exercises WHERE workout_id=w.id RETURNING * INTO ex;
  INSERT INTO public.workout_exercise_sets(workout_exercise_id,set_number,weight,reps,rpe,completed)
   SELECT ex.id,k,0,ex.prescribed_reps,ex.prescribed_rpe,false FROM generate_series(1,n) k;
  PERFORM coachflow_private.set_exercise_measurement(w.id,ex.id,p_payload->>'weight_unit',p_payload->>'measurement_type',p_payload->>'measurement_type'='time');
  IF p_payload?'weight' THEN
   UPDATE public.workout_exercises SET prescribed_weight=(p_payload->>'weight')::numeric WHERE id=ex.id;
   UPDATE public.workout_exercise_sets SET weight=CASE WHEN p_payload->>'measurement_version'='1' THEN (p_payload->>'weight')::numeric ELSE COALESCE((p_payload->>'weight')::numeric,0) END WHERE workout_exercise_id=ex.id;
  END IF;
  IF p_payload->>'measurement_type'='time' THEN
   UPDATE public.workout_exercises SET prescribed_reps=0,prescribed_duration_seconds=(p_payload->>'duration_seconds')::numeric WHERE id=ex.id;
   UPDATE public.workout_exercise_sets SET reps=0,duration_seconds=(p_payload->>'duration_seconds')::numeric WHERE workout_exercise_id=ex.id;
  END IF;
  result:=jsonb_build_object('exercise_id',ex.id);
 WHEN 'delete_exercise' THEN
  DELETE FROM public.workout_exercises WHERE id=(p_payload->>'exercise_id')::uuid AND workout_id=w.id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Workout exercise unavailable' USING ERRCODE='42501';END IF;
 WHEN 'reorder' THEN
  IF jsonb_typeof(p_payload->'ids') IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'Invalid workout order' USING ERRCODE='23514';END IF;
  SELECT array_agg(id ORDER BY id) INTO actual FROM public.workout_exercises WHERE workout_id=w.id;
  SELECT array_agg(v::uuid ORDER BY v::uuid) INTO wanted FROM jsonb_array_elements_text(p_payload->'ids') v;
  IF COALESCE(actual,ARRAY[]::uuid[]) IS DISTINCT FROM COALESCE(wanted,ARRAY[]::uuid[]) THEN
   RAISE EXCEPTION 'Workout order changed' USING ERRCODE='PT409';END IF;
  SELECT LEAST(COALESCE(min(order_index),0),0)-count(*)::integer-1 INTO n FROM public.workout_exercises WHERE workout_id=w.id;
  FOR r IN SELECT value::uuid id,ordinality::integer ord FROM jsonb_array_elements_text(p_payload->'ids') WITH ORDINALITY LOOP
   UPDATE public.workout_exercises SET order_index=n-r.ord WHERE id=r.id;
  END LOOP;
  FOR r IN SELECT value::uuid id,ordinality::integer ord FROM jsonb_array_elements_text(p_payload->'ids') WITH ORDINALITY LOOP
   UPDATE public.workout_exercises SET order_index=r.ord-1 WHERE id=r.id;
  END LOOP;
  -- Reindex group slots through a collision-free positive temporary range.
  SELECT COALESCE(max(position),0)+count(*)::integer+1 INTO n FROM public.workout_exercise_group_slots WHERE workout_id=w.id;
  FOR r IN SELECT id,row_number() OVER(ORDER BY id)::integer ord FROM public.workout_exercise_group_slots WHERE workout_id=w.id AND group_id IS NOT NULL LOOP
   UPDATE public.workout_exercise_group_slots SET position=n+r.ord WHERE id=r.id;
  END LOOP;
  FOR r IN SELECT slot.id,(row_number() OVER(PARTITION BY slot.group_id ORDER BY min(x.order_index),slot.id)-1)::integer pos
   FROM public.workout_exercise_group_slots slot JOIN public.workout_exercises x ON x.group_slot_id=slot.id
   WHERE slot.workout_id=w.id AND slot.group_id IS NOT NULL GROUP BY slot.id,slot.group_id LOOP
   UPDATE public.workout_exercise_group_slots SET position=r.pos WHERE id=r.id;
  END LOOP;
 WHEN 'replace' THEN
  SELECT * INTO ex FROM public.workout_exercises WHERE id=(p_payload->>'exercise_id')::uuid AND workout_id=w.id;
  IF ex.id IS NULL THEN RAISE EXCEPTION 'Workout exercise unavailable' USING ERRCODE='42501';END IF;
  destination:=public.replace_workout_exercise_atomic(ex.id,(p_payload->>'replacement_id')::uuid,
   (p_payload->>'expected_exercise_id')::uuid,COALESCE((p_payload->>'remaining_only')::boolean,false),
   ARRAY(SELECT value::uuid FROM jsonb_array_elements_text(COALESCE(p_payload->'order','[]'::jsonb))),
   ARRAY(SELECT value::uuid FROM jsonb_array_elements_text(p_payload->'set_ids')),
   ARRAY(SELECT value::uuid FROM jsonb_array_elements_text(p_payload->'completed_ids')));
  UPDATE public.workout_exercises SET weight_unit=ex.weight_unit,measurement_type=ex.measurement_type,
    prescribed_duration_seconds=ex.prescribed_duration_seconds,prescribed_weight=ex.prescribed_weight WHERE id=destination;
  result:=jsonb_build_object('exercise_id',destination);destination:=w.id;
 WHEN 'snapshot' THEN
  IF jsonb_typeof(p_payload->'sets') IS DISTINCT FROM 'array' OR jsonb_typeof(p_payload->'notes') IS DISTINCT FROM 'array' THEN
   RAISE EXCEPTION 'Complete workout snapshot required' USING ERRCODE='23514';END IF;
  SELECT array_agg(s0.id ORDER BY s0.id) INTO actual FROM public.workout_exercise_sets s0
   JOIN public.workout_exercises x ON x.id=s0.workout_exercise_id WHERE x.workout_id=w.id;
  SELECT array_agg((v->>'id')::uuid ORDER BY (v->>'id')::uuid) INTO wanted FROM jsonb_array_elements(p_payload->'sets') v;
  IF COALESCE(actual,ARRAY[]::uuid[]) IS DISTINCT FROM COALESCE(wanted,ARRAY[]::uuid[]) THEN
   RAISE EXCEPTION 'Workout set membership changed' USING ERRCODE='PT409';END IF;
  SELECT array_agg(id ORDER BY id) INTO actual FROM public.workout_exercises WHERE workout_id=w.id;
  SELECT array_agg((v->>'id')::uuid ORDER BY (v->>'id')::uuid) INTO wanted FROM jsonb_array_elements(p_payload->'notes') v;
  IF COALESCE(actual,ARRAY[]::uuid[]) IS DISTINCT FROM COALESCE(wanted,ARRAY[]::uuid[]) THEN
   RAISE EXCEPTION 'Workout exercise membership changed' USING ERRCODE='PT409';END IF;
  FOR r IN SELECT * FROM jsonb_to_recordset(p_payload->'sets') AS q(id uuid,weight numeric,reps integer,duration_seconds numeric,rpe numeric,variation_value text,completed boolean) ORDER BY id LOOP
   UPDATE public.workout_exercise_sets SET weight=r.weight,reps=r.reps,duration_seconds=r.duration_seconds,rpe=r.rpe,variation_value=r.variation_value,completed=r.completed WHERE id=r.id;
  END LOOP;
  FOR r IN SELECT * FROM jsonb_to_recordset(p_payload->'notes') AS q(id uuid,notes text) ORDER BY id LOOP
   UPDATE public.workout_exercises SET notes=COALESCE(r.notes,'') WHERE id=r.id;
  END LOOP;
  IF COALESCE((p_payload->>'finish')::boolean,false) AND w.status<>'completed' THEN
   UPDATE public.workouts SET status='completed',completed_at=clock_timestamp() WHERE id=w.id;
  END IF;
 ELSE RAISE EXCEPTION 'Unknown workout command' USING ERRCODE='23514';
 END CASE;
 IF p_payload->>'measurement_version' IS DISTINCT FROM '1' AND EXISTS(
  SELECT 1 FROM public.workout_exercises x JOIN public.workout_exercise_sets s0 ON s0.workout_exercise_id=x.id
  WHERE x.workout_id=destination AND s0.weight IS NULL) THEN
  RAISE EXCEPTION 'Measurement-aware client required for absent weight (M44)' USING ERRCODE='23514'; END IF;
 IF EXISTS(SELECT 1 FROM public.workout_exercises x JOIN public.workout_exercise_sets v ON v.workout_exercise_id=x.id
   WHERE x.workout_id=destination AND ((x.measurement_type='time' AND v.reps<>0) OR (x.measurement_type='reps' AND v.duration_seconds IS NOT NULL)
    OR (v.weight IS NOT NULL AND NOT(v.weight>'-Infinity'::numeric AND v.weight<'Infinity'::numeric))
    OR (x.measurement_type='reps' AND x.prescribed_duration_seconds IS NOT NULL))) THEN
   RAISE EXCEPTION 'Repetitions and seconds are not interchangeable' USING ERRCODE='23514'; END IF;
 IF COALESCE((result->>'deleted')::boolean,false) THEN
  receipt:=jsonb_build_object('workout_id',w.id,'operation_id',p_operation_id,'deleted',true,'result',result);
 ELSE
  snapshot:=coachflow_private.workout_snapshot(destination,trainer);
  IF snapshot IS NULL THEN RAISE EXCEPTION 'Workout result missing' USING ERRCODE='23514';END IF;
  receipt:=jsonb_build_object('workout_id',destination,'operation_id',p_operation_id,
    'applied_revision',snapshot->>'edit_revision','result',result);
 END IF;
 INSERT INTO coachflow_private.workout_write_operations(trainer_id,operation_id,request,response) VALUES(trainer,p_operation_id,req,receipt);
 RETURN receipt||jsonb_build_object('replayed',false,'snapshot',snapshot);
END $fn$;

-- CREATE OR REPLACE retains M42 ACL. No raw DML/legacy RPC grants are added.
NOTIFY pgrst,'reload schema';

-- ============================================================================
-- Migration: 20261130120000_ai_beta_state.sql
-- Position: 45/51
-- ============================================================================

-- Owner-approved AI beta storage. Transaction is controlled by the migration runner.
-- Additive isolated synthetic beta storage; no changes to clients/workouts/M44/tariffs.

create table public.coachflow_ai_beta_state (
 trainer_id uuid primary key references auth.users(id) on delete cascade,
 revision bigint not null default 0 check (revision >= 0),
 payload jsonb,
 lease_token uuid,
 lease_until timestamptz,
 updated_at timestamptz not null default now(),
 constraint ai_beta_payload_version check (payload is null or payload->>'version'='1')
);
alter table public.coachflow_ai_beta_state enable row level security;
revoke all on public.coachflow_ai_beta_state from public,anon,authenticated;
grant select,insert,update on public.coachflow_ai_beta_state to service_role;
-- No browser grants or RLS policies: direct authenticated access is denied.
create function public.coachflow_ai_beta_acquire(p_trainer_id uuid,p_token uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare result jsonb;
begin
 insert into public.coachflow_ai_beta_state(trainer_id) values(p_trainer_id) on conflict do nothing;
 update public.coachflow_ai_beta_state set lease_token=p_token,lease_until=now()+interval '20 minutes'
 where trainer_id=p_trainer_id and (lease_until is null or lease_until<now()) returning to_jsonb(coachflow_ai_beta_state.*) into result;
 if result is null then raise exception 'AI beta operation in progress' using errcode='55P03'; end if;
 return result;
end $$;
create function public.coachflow_ai_beta_checkpoint(p_trainer_id uuid,p_token uuid,p_revision bigint,p_payload jsonb,p_release boolean default false)
returns bigint language plpgsql security definer set search_path='' as $$
declare result bigint;
begin
 if p_payload->>'version' is distinct from '1' or octet_length(p_payload::text)>16000000 then raise exception 'Invalid AI beta checkpoint'; end if;
 update public.coachflow_ai_beta_state set payload=p_payload,revision=revision+1,updated_at=now(),
 lease_token=case when p_release then null else p_token end,
 lease_until=case when p_release then null else now()+interval '20 minutes' end
 where trainer_id=p_trainer_id and lease_token=p_token and revision=p_revision and lease_until>now()
 returning revision into result;
 if result is null then raise exception 'AI beta lease/revision conflict' using errcode='40001'; end if;
 return result;
end $$;
revoke all on function public.coachflow_ai_beta_acquire(uuid,uuid) from public,anon,authenticated;
revoke all on function public.coachflow_ai_beta_checkpoint(uuid,uuid,bigint,jsonb,boolean) from public,anon,authenticated;
grant execute on function public.coachflow_ai_beta_acquire(uuid,uuid) to service_role;
grant execute on function public.coachflow_ai_beta_checkpoint(uuid,uuid,bigint,jsonb,boolean) to service_role;
comment on table public.coachflow_ai_beta_state is 'Private closed AI beta: synthetic data only, server-verified owner, durable operations/credits/usage/reservations; no browser access';

-- Rollback: first AI_BETA_ENABLED=false and drain the lease; export encrypted backup.
-- Keep the table and financial records. Do not DROP/TRUNCATE as a feature rollback.

-- ============================================================================
-- Migration: 20261203010000_ai_relational_store.sql
-- Position: 46/51
-- ============================================================================

-- AI operational records. Existing clients, workouts and their atomic RPCs are unchanged.
create table public.coachflow_ai_accounts (
 trainer_id uuid primary key references auth.users(id), metadata jsonb not null,
 ceiling_micros bigint not null check(ceiling_micros>0), max_calls integer not null check(max_calls>0),
 mode text not null default 'preparing' check(mode in('preparing','relational','paused')),
 legacy_checksum text, manifest jsonb, updated_at timestamptz not null default now()
);
create table public.coachflow_ai_locks (
 trainer_id uuid not null references public.coachflow_ai_accounts(trainer_id), entity_key text not null,
 token uuid not null, operation_id text not null, until_at timestamptz not null,
 primary key(trainer_id,entity_key)
);
do $$ declare name text; begin
 foreach name in array array['conversations','messages','operations','steps','drafts','usage','reservations','credit_lots','credit_ledger','diagnostics','versions','context','workout_links'] loop
  execute format('create table public.coachflow_ai_%I (trainer_id uuid not null references public.coachflow_ai_accounts(trainer_id), record_key text not null, conversation_id text, operation_id text, value jsonb not null, revision bigint not null default 1, updated_at timestamptz not null default now(), primary key(trainer_id,record_key))',name);
  execute format('create index on public.coachflow_ai_%I (trainer_id,conversation_id)',name);
  execute format('create index on public.coachflow_ai_%I (trainer_id,operation_id)',name);
 end loop;
end $$;

-- Service-only writers, owner-only readers for product data. Diagnostics and finances never
-- become a browser-writable API. Every server endpoint independently verifies Auth and beta owner.
do $$ declare name text; begin
 foreach name in array array['accounts','locks','conversations','messages','operations','steps','drafts','usage','reservations','credit_lots','credit_ledger','diagnostics','versions','context','workout_links'] loop
  execute format('alter table public.coachflow_ai_%I enable row level security',name);
  execute format('revoke all on public.coachflow_ai_%I from public,anon,authenticated',name);
  execute format('grant select,insert,update on public.coachflow_ai_%I to service_role',name);
  if name in('conversations','messages','operations','drafts') then
   execute format('grant select on public.coachflow_ai_%I to authenticated',name);
   execute format('create policy own_ai_records on public.coachflow_ai_%I for select to authenticated using (trainer_id=(select auth.uid()))',name);
  end if;
 end loop;
end $$;

create function public.coachflow_ai_lock(p_owner uuid,p_token uuid,p_operation text,p_entities text[])
returns void language plpgsql security definer set search_path='' as $$
declare k text; begin
 if not exists(select 1 from public.coachflow_ai_accounts where trainer_id=p_owner and mode='relational') then raise exception 'AI relational storage inactive';end if;
 if cardinality(p_entities)>110 or length(p_operation)>180 then raise exception 'Invalid AI lock scope';end if;
 foreach k in array (select array_agg(distinct v order by v) from unnest(p_entities) v) loop
  if exists(select 1 from public.coachflow_ai_steps s where s.trainer_id=p_owner and s.operation_id is distinct from p_operation and s.value->>'kind'='domain' and s.value->'data'->>'status' in('pending','uncertain') and (k='client:'||(s.value->'data'->'resource'->>'clientId') or k='workout:'||(s.value->'data'->'resource'->>'workoutId')) and not exists(select 1 from public.coachflow_ai_locks l where l.trainer_id=p_owner and l.operation_id=s.operation_id and l.until_at>now())) then raise exception 'Previous domain write is not yet confirmed' using errcode='55P03';end if;
  insert into public.coachflow_ai_locks(trainer_id,entity_key,token,operation_id,until_at)
   values(p_owner,k,p_token,p_operation,now()+interval '10 minutes') on conflict do nothing;
  update public.coachflow_ai_locks set token=p_token,operation_id=p_operation,until_at=now()+interval '10 minutes'
   where trainer_id=p_owner and entity_key=k and (token=p_token or until_at<now());
  if not found then raise exception 'Conflicting AI operation is still running' using errcode='55P03';end if;
 end loop;
end $$;

create function public.coachflow_ai_read(p_owner uuid,p_conversation text default null,p_operation text default null,p_status boolean default false,p_step_keys text[] default '{}')
returns jsonb language plpgsql security definer set search_path='' as $$
declare result jsonb; rows jsonb:='[]'; t text; v jsonb;begin
 select jsonb_build_object('metadata',metadata,'ceiling',ceiling_micros,'mode',mode) into result from public.coachflow_ai_accounts where trainer_id=p_owner;
 if result is null then raise exception 'AI account not migrated';end if;
 if p_status then
  select coalesce(jsonb_agg(jsonb_build_object('kind','operations','key',record_key,'value',value,'revision',revision,'conversation',conversation_id,'operation',operation_id)),'[]') into rows
   from public.coachflow_ai_operations where trainer_id=p_owner and operation_id=p_operation;
  select coalesce(jsonb_agg(jsonb_build_object('kind','steps','key',record_key,'value',value,'revision',revision,'conversation',conversation_id,'operation',operation_id)),'[]') into v from public.coachflow_ai_steps where trainer_id=p_owner and (record_key='field:planning:'||p_operation or operation_id=p_operation and value->>'kind'='domain');rows:=rows||v;
 else
  foreach t in array array['conversations','messages','operations','steps','drafts','usage','credit_lots','credit_ledger','context','workout_links'] loop
   execute format($q$select coalesce(jsonb_agg(jsonb_build_object('kind',%L,'key',record_key,'value',value,'revision',revision,'conversation',conversation_id,'operation',operation_id)),'[]') from public.coachflow_ai_%I
    where trainer_id=$1 and case
     when %L='conversations' then record_key=$2
     when %L in('messages','drafts','workout_links') then conversation_id=$2
     when %L='operations' then operation_id=$3 or record_key=(select record_key from public.coachflow_ai_operations where trainer_id=$1 and conversation_id=$2 and value->>'status'='completed' order by updated_at desc limit 1)
     when %L='steps' then operation_id=$3 or record_key=any($4) or record_key=(select record_key from public.coachflow_ai_steps where trainer_id=$1 and conversation_id=$2 and value->>'kind'='quote' order by updated_at desc limit 1) or (conversation_id=$2 and (value->>'kind'='quote' and (value->'data'->>'expiresAt')::numeric>extract(epoch from now())*1000 or value->>'kind'='domain' and value->'data'->>'status' in('pending','uncertain')))
     when %L='usage' then operation_id=$3
     when %L='credit_ledger' then record_key=$3 or value->>'status'='held'
     else true end$q$,t,t,t,t,t,t,t,t) into v using p_owner,p_conversation,p_operation,p_step_keys;
   rows:=rows||v;
  end loop;
 end if;
 -- Reservation summaries are small; raw prompts, responses, SSE events and versions are excluded.
 if not p_status or p_operation='__finance__' then select coalesce(jsonb_agg(jsonb_build_object('kind','reservations','key',r.record_key,'revision',r.revision,'operation',r.operation_id,'conversation',r.conversation_id,'value',r.value||jsonb_build_object('active',r.value->>'status'='reserved' and exists(select 1 from public.coachflow_ai_locks l where l.trainer_id=p_owner and l.operation_id=r.operation_id and l.until_at>now())))),'[]') into v from public.coachflow_ai_reservations r where trainer_id=p_owner;else v:='[]';end if;
 rows:=rows||v;
 select coalesce(jsonb_agg(case when x->>'kind'='operations' then x||jsonb_build_object('active',exists(select 1 from public.coachflow_ai_locks l where l.trainer_id=p_owner and l.operation_id=x->>'operation' and l.until_at>now())) else x end),'[]') into rows from jsonb_array_elements(rows) x;
 return result||jsonb_build_object('records',rows,'conversations',case when p_status then '[]'::jsonb else (select coalesce(jsonb_agg(jsonb_build_object('id',value->'chat'->>'id','title',value->'chat'->>'title') order by updated_at desc),'[]') from public.coachflow_ai_conversations where trainer_id=p_owner and record_key like 'field:%') end);
end $$;

create function public.coachflow_ai_open(p_owner uuid,p_token uuid,p_operation text,p_conversation text,p_action text,p_write boolean,p_input_hash text,p_step_keys text[] default '{}')
returns jsonb language plpgsql security definer set search_path='' as $$
declare c text:=p_conversation;old_value jsonb;result jsonb;begin
 if exists(select 1 from public.coachflow_ai_accounts where trainer_id=p_owner and (mode in('preparing','paused') or metadata->>'featureDisabled'='true')) then return (select jsonb_build_object('metadata',metadata||jsonb_build_object('featureDisabled',true),'ceiling',ceiling_micros,'mode',mode,'records','[]'::jsonb,'conversations','[]'::jsonb) from public.coachflow_ai_accounts where trainer_id=p_owner);end if;
 if not exists(select 1 from public.coachflow_ai_accounts where trainer_id=p_owner and mode='relational') then raise exception 'AI relational storage unavailable';end if;
 select value,coalesce(c,conversation_id) into old_value,c from public.coachflow_ai_operations where trainer_id=p_owner and record_key='field:'||p_operation;
 if c is null then select conversation_id into c from public.coachflow_ai_steps where trainer_id=p_owner and record_key=any(p_step_keys) limit 1;end if;
 if c is null then select record_key into c from public.coachflow_ai_conversations where trainer_id=p_owner and record_key like 'field:%' order by updated_at desc limit 1;end if;
 if p_conversation is not null then c:=p_conversation;end if;
 if c is not null and not exists(select 1 from public.coachflow_ai_conversations where trainer_id=p_owner and record_key=c) then raise exception 'AI conversation not owned';end if;
 if p_write then
  if p_action in('submit','quote') and old_value->>'submissionHash' is not null and old_value->>'submissionHash'<>p_input_hash then raise exception 'AI operation identifier reused' using errcode='40001';end if;
  if not coalesce(p_action='submit' and old_value->>'status' in('completed','confirmation_required','failed') or p_action<>'submit' and old_value->>'status' in('completed','failed') and p_action<>'performance',false) then
   perform public.coachflow_ai_lock(p_owner,p_token,p_operation,array[case when p_action in('performance','conversations') then 'operation:'||p_operation else coalesce('conversation:'||c,'operation:'||p_operation) end]);
   insert into public.coachflow_ai_operations(trainer_id,record_key,conversation_id,operation_id,value) values(p_owner,'field:'||p_operation,c,p_operation,jsonb_build_object('owner',p_owner,'status','pending','phase','Анализирую запрос','submissionHash',p_input_hash)) on conflict do nothing;
   if p_action='execute' and old_value->>'status'='confirmation_required' then update public.coachflow_ai_operations set value=(value-'result')||jsonb_build_object('status','pending'),revision=revision+1 where trainer_id=p_owner and record_key='field:'||p_operation;end if;
  end if;
 end if;
 result:=public.coachflow_ai_read(p_owner,c,case when p_action='status' then '__finance__' else p_operation end,p_action in('status','performance') or p_action like 'operations/%' or p_action like 'planning/%' or coalesce(p_action='submit' and old_value->>'status' in('completed','confirmation_required','failed'),false),p_step_keys);
 return result||jsonb_build_object('conversation',c,'lease_until',(select max(until_at) from public.coachflow_ai_locks where trainer_id=p_owner and operation_id=p_operation));
end $$;

create function public.coachflow_ai_write(p_owner uuid,p_token uuid,p_operation text,p_changes jsonb,p_metadata jsonb default null,p_release boolean default false)
returns jsonb language plpgsql security definer set search_path='' as $$
declare r jsonb; t text; current_value jsonb; current_revision bigint; expected bigint; a public.coachflow_ai_accounts%rowtype;
 held bigint; calls integer; lot jsonb; allocation jsonb; amount bigint; needed bigint; charged bigint; previous_charge bigint;result jsonb:='{}';begin
 if not exists(select 1 from public.coachflow_ai_locks where trainer_id=p_owner and token=p_token and operation_id=p_operation and until_at>now()) then raise exception 'AI operation fence expired' using errcode='40001';end if;
 if jsonb_typeof(p_changes)<>'array' or jsonb_array_length(p_changes)>1000 or octet_length(p_changes::text)>4000000 then raise exception 'Invalid AI record batch';end if;
 -- Only a short SQL transaction locks the shared financial account, never the external call.
 select * into a from public.coachflow_ai_accounts where trainer_id=p_owner for update;
 if a.mode<>'relational' then raise exception 'AI writers paused';end if;
 for r in select * from jsonb_array_elements(p_changes) loop
  t:=r->>'kind';if t not in('conversations','messages','operations','steps','drafts','usage','reservations','credit_lots','credit_ledger','diagnostics','versions','context','workout_links') then raise exception 'Unknown AI record kind';end if;
  expected:=(r->>'expected')::bigint;current_value:=null;current_revision:=null;
  execute format('select value,revision from public.coachflow_ai_%I where trainer_id=$1 and record_key=$2 for update',t) into current_value,current_revision using p_owner,r->>'key';
  if expected is distinct from current_revision then raise exception 'AI record revision conflict' using errcode='40001';end if;
  if t in('diagnostics','versions','drafts') and current_value is not null and current_value is distinct from r->'value' then raise exception 'Immutable AI record changed';end if;
  if t='usage' and current_value is not null and exists(select 1 from unnest(array['inputTokens','outputTokens','reasoningTokens','cacheReadTokens','cacheWriteTokens','estimatedCost','currency','model','provider','elapsedMs','financialKnown']) field where current_value->'data'->field is distinct from r->'value'->'data'->field) then raise exception 'Immutable AI usage/cost';end if;
  if t='reservations' then
   if current_value is null then
    amount:=(r->'value'->>'reservedMicros')::bigint;
    select coalesce(sum((value->>'reservedMicros')::bigint),0),count(*) filter(where record_key not like '%:overage') into held,calls from public.coachflow_ai_reservations where trainer_id=p_owner;
    if amount<=0 or held+amount>a.ceiling_micros or (r->>'key' not like '%:overage' and (calls>=a.max_calls or exists(select 1 from public.coachflow_ai_reservations z where z.trainer_id=p_owner and (z.value->>'status'='uncertain' or z.value->>'status'='reserved' and not exists(select 1 from public.coachflow_ai_locks l where l.trainer_id=p_owner and l.operation_id=z.operation_id and l.until_at>now()))))) then raise exception 'AI financial limit or uncertain charge';end if;
    if r->>'key' like '%:overage' and not exists(select 1 from public.coachflow_ai_reservations z where z.trainer_id=p_owner and z.record_key=left(r->>'key',length(r->>'key')-8) and z.value->>'status'='reserved') then raise exception 'Invalid overage parent';end if;
   elsif current_value->>'reservedMicros' is distinct from r->'value'->>'reservedMicros' or current_value->>'at' is distinct from r->'value'->>'at' or current_value->>'status' in('completed','uncertain') and current_value->>'status' is distinct from r->'value'->>'status' then raise exception 'Immutable AI financial history';end if;
   if r->'value'->>'status' not in('reserved','completed','uncertain') then raise exception 'Invalid reservation status';end if;
  end if;
  if t='credit_lots' then
   -- Existing balances are changed ONLY by credit settlement below, never by stale snapshots.
   if current_value is not null then continue;end if;
   if r->'value'->>'kind'<>'monthly' or (r->'value'->>'remaining')::integer<>1500 or r->>'key'<>'monthly:'||to_char(now() at time zone 'UTC','YYYY-MM') then raise exception 'Unapproved credit grant';end if;
  end if;
  if t='credit_ledger' then
   if current_value is null then
    if r->'value'->>'status'<>'held' then raise exception 'Credit hold must precede settlement';end if;
    if jsonb_typeof(r->'value'->'allocations')<>'array' or (select count(distinct x->>'lotId') from jsonb_array_elements(r->'value'->'allocations') x)<>jsonb_array_length(r->'value'->'allocations') then raise exception 'Invalid credit allocations';end if;
    needed:=0;
    for allocation in select * from jsonb_array_elements(r->'value'->'allocations') loop
     select value into lot from public.coachflow_ai_credit_lots where trainer_id=p_owner and record_key=allocation->>'lotId' for update;
     select coalesce(sum((x->>'credits')::bigint),0) into held from public.coachflow_ai_credit_ledger h cross join lateral jsonb_array_elements(h.value->'allocations') x where trainer_id=p_owner and h.value->>'status'='held' and x->>'lotId'=allocation->>'lotId';
     amount:=(allocation->>'credits')::bigint;
     if lot is null or (lot->>'expiresAt')::numeric<=extract(epoch from now())*1000 or amount<0 or (lot->>'remaining')::bigint-held<amount then raise exception 'Insufficient AI credits';end if;needed:=needed+amount;
    end loop;
    if needed<>(r->'value'->>'credits')::bigint then raise exception 'Credit allocation mismatch';end if;
   elsif current_value->>'status'='held' and r->'value'->>'status' in('charged','released') then
    if current_value->'allocations' is distinct from r->'value'->'allocations' or current_value->>'credits' is distinct from r->'value'->>'credits' then raise exception 'Credit hold changed';end if;
    charged:=(r->'value'->>'settledCredits')::bigint;
    if charged is null or charged<0 or charged>(current_value->>'credits')::bigint or r->'value'->>'status'='released' and charged<>0 or r->'value'->>'status'='charged' and charged=0 then raise exception 'Invalid credit charge';end if;
    needed:=charged;
    for allocation in select * from jsonb_array_elements(current_value->'allocations') loop
     amount:=least(needed,(allocation->>'credits')::bigint);needed:=needed-amount;
     update public.coachflow_ai_credit_lots set value=jsonb_set(value,'{remaining}',to_jsonb((value->>'remaining')::bigint-amount)),revision=revision+1,updated_at=now() where trainer_id=p_owner and record_key=allocation->>'lotId' and (value->>'remaining')::bigint>=amount;
     if not found then raise exception 'AI credit settlement conflict';end if;
    end loop;
   elsif current_value is distinct from r->'value' then raise exception 'AI credit operation already settled';end if;
  end if;
  if t='operations' and current_value ? 'submissionHash' then r:=jsonb_set(r,'{value}',(r->'value')||jsonb_build_object('submissionHash',current_value->'submissionHash'));end if;
  execute format('insert into public.coachflow_ai_%I(trainer_id,record_key,conversation_id,operation_id,value,revision) values($1,$2,$3,$4,$5,1) on conflict(trainer_id,record_key) do update set value=excluded.value,conversation_id=coalesce(excluded.conversation_id,coachflow_ai_%I.conversation_id),operation_id=coalesce(excluded.operation_id,coachflow_ai_%I.operation_id),revision=coachflow_ai_%I.revision+1,updated_at=now() returning revision',t,t,t,t) into current_revision using p_owner,r->>'key',r->>'conversation',r->>'operation',r->'value';
  result:=result||jsonb_build_object(t||':'||(r->>'key'),current_revision);
 end loop;
 -- Metadata is small and contains configuration/session IDs only, never accumulated history.
 if p_metadata is not null then
  if a.metadata->'authorization' is distinct from p_metadata->'authorization' then raise exception 'Financial authorization cannot change via runtime';end if;
  update public.coachflow_ai_accounts set metadata=p_metadata,updated_at=now() where trainer_id=p_owner;
 end if;
 if p_release then update public.coachflow_ai_locks set until_at=now() where trainer_id=p_owner and token=p_token;
 else update public.coachflow_ai_locks set until_at=now()+interval '10 minutes' where trainer_id=p_owner and token=p_token;end if;
 return result;
end $$;

-- A migration inserts individually verifiable records while runtime writers are disabled.
create function public.coachflow_ai_recover(p_owner uuid,p_operation text,p_token uuid,p_receipts jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare job public.coachflow_ai_operations%rowtype;s public.coachflow_ai_steps%rowtype;q jsonb;receipt jsonb;item jsonb;result jsonb;results jsonb:='[]';refs jsonb:='[]';draft record;convo public.coachflow_ai_conversations%rowtype;next_sequence bigint;unknown_steps boolean:=false;original_message text;mid text;rid text;begin
 select * into job from public.coachflow_ai_operations where trainer_id=p_owner and record_key='field:'||p_operation;
 if job.trainer_id is null then return jsonb_build_object('status','not_received');end if;
 if job.value->>'status'<>'pending' then return job.value;end if;
 if exists(select 1 from public.coachflow_ai_locks where trainer_id=p_owner and operation_id=p_operation and until_at>now()) then return jsonb_build_object('status','pending','phase',job.value->>'phase');end if;
 perform public.coachflow_ai_lock(p_owner,p_token,p_operation,array[coalesce('conversation:'||job.conversation_id,'operation:'||p_operation)]);
 select * into job from public.coachflow_ai_operations where trainer_id=p_owner and record_key='field:'||p_operation for update;
 if job.value->>'status'<>'pending' then update public.coachflow_ai_locks set until_at=now() where trainer_id=p_owner and token=p_token;return job.value;end if;
 for s in select * from public.coachflow_ai_steps where trainer_id=p_owner and operation_id=p_operation and value->>'kind'='domain' loop
  if s.value->'data'->>'status' in('pending','uncertain') then
   select x into item from jsonb_array_elements(p_receipts) x where x->>'key'=s.record_key;
   receipt:=null;
   if s.value->'data'->'resource'->>'kind'='workout' then
    select response into receipt from coachflow_private.workout_write_operations where trainer_id=p_owner and operation_id=(item->>'id')::uuid;
    if receipt->'snapshot'->>'trainer_id' is distinct from p_owner::text then receipt:=null;end if;
   elsif s.value->'data'->'resource'->>'kind'='client' then
    select jsonb_build_object('id',id,'row',to_jsonb(c)) into receipt from public.clients c where trainer_id=p_owner and id=(item->>'id')::uuid;
   end if;
   if receipt is not null then
    s.value:=jsonb_set(s.value,'{data}',((s.value->'data')-'error')||jsonb_build_object('status','completed','result',receipt));
    update public.coachflow_ai_steps set value=s.value,revision=revision+1,updated_at=now() where trainer_id=p_owner and record_key=s.record_key;
   else unknown_steps:=true;end if;
  end if;
  if s.value->'data'->>'status'='completed' then
   receipt:=s.value->'data'->'result';
   if receipt->'snapshot' is not null then
    results:=results||jsonb_build_array(jsonb_build_object('action','save_training','success',true,'clientId',receipt->'snapshot'->>'client_id','savedId',receipt->>'workout_id','message',case when receipt->'snapshot'->>'status'='completed' then 'Завершённая тренировка подтверждена базой.' else 'Сохранение тренировки подтверждено базой.' end));
    for draft in select * from public.coachflow_ai_drafts where trainer_id=p_owner and operation_id=p_operation and value->>'clientId'=receipt->'snapshot'->>'client_id' order by (value->>'revision')::bigint desc limit 1 loop
     refs:=refs||jsonb_build_array(draft.record_key);
     insert into public.coachflow_ai_workout_links(trainer_id,record_key,conversation_id,operation_id,value) values(p_owner,'field:'||(receipt->>'workout_id'),job.conversation_id,p_operation,jsonb_build_object('key','recovered:'||p_operation,'draftId',draft.value->>'id','draftRevision',draft.value->'revision','draftRef',draft.record_key,'snapshot',((receipt->'snapshot')-'workout_exercises')||jsonb_build_object('workout_exercises','[]'::jsonb))) on conflict do nothing;
    end loop;
   elsif receipt->>'id' is not null then results:=results||jsonb_build_array(jsonb_build_object('action','create_client','success',true,'savedId',receipt->>'id','clientId',receipt->>'id','message','Создание клиента подтверждено базой.'));end if;
  end if;
 end loop;
 -- No external request is repeated. Expired in-flight reservations remain held and become uncertain.
 perform 1 from public.coachflow_ai_accounts where trainer_id=p_owner for update;
 update public.coachflow_ai_reservations set value=jsonb_set(value,'{status}','"uncertain"'),revision=revision+1 where trainer_id=p_owner and operation_id=p_operation and value->>'status'='reserved';
 -- An interrupted technical operation does not debit user credits. Settled charges are immutable.
 update public.coachflow_ai_credit_ledger set value=value||jsonb_build_object('status','released','settledCredits',0),revision=revision+1 where trainer_id=p_owner and record_key=p_operation and value->>'status'='held';
 if jsonb_array_length(results)>0 and job.conversation_id is not null then
  results:=results||jsonb_build_array(jsonb_build_object('action','recovery','success',false,'message',case when unknown_steps then 'Остальные действия не подтверждены. Их запись и обращение к модели автоматически не повторялись.' else 'Выполнение было прервано. Подтверждены только перечисленные действия; остальные не запускались повторно.' end));
  select * into convo from public.coachflow_ai_conversations where trainer_id=p_owner and record_key=job.conversation_id for update;
  select coalesce(max((value->>'sequence')::bigint),-1)+1 into next_sequence from public.coachflow_ai_messages where trainer_id=p_owner and conversation_id=job.conversation_id and value->>'channel'='chat';
  select value->'data'->'intent'->>'message' into original_message from public.coachflow_ai_steps where trainer_id=p_owner and operation_id=p_operation and value->>'kind'='quote' limit 1;
  if original_message is not null then
   mid:='recovered-user-'||p_operation;
   insert into public.coachflow_ai_messages(trainer_id,record_key,conversation_id,operation_id,value) values(p_owner,job.conversation_id||':chat:'||mid,job.conversation_id,p_operation,jsonb_build_object('channel','chat','sequence',next_sequence,'message',jsonb_build_object('id',mid,'role','user','text',original_message))) on conflict do nothing;next_sequence:=next_sequence+1;
  end if;
  mid:='recovered-result-'||p_operation;
  insert into public.coachflow_ai_messages(trainer_id,record_key,conversation_id,operation_id,value) values(p_owner,job.conversation_id||':chat:'||mid,job.conversation_id,p_operation,jsonb_build_object('channel','chat','sequence',next_sequence,'message',jsonb_build_object('id',mid,'role','assistant','text','Восстановлен подтверждённый результат запроса.','results',results),'draftRefs',refs)) on conflict do nothing;
  update public.coachflow_ai_conversations set value=jsonb_set(value,'{chat,revision}',to_jsonb((value->'chat'->>'revision')::bigint+1)),revision=revision+1 where trainer_id=p_owner and record_key=job.conversation_id;
  result:=jsonb_build_object('status','completed','result',jsonb_build_object('kind','reload-conversation','conversationId',substring(job.conversation_id from 7)),'progress',results);
 else result:=jsonb_build_object('status','failed','error','Выполнение прервано; сохранение новых данных не подтверждено. Повторных обращений к модели и списания AI-кредитов не было.','progress',results);end if;
 update public.coachflow_ai_operations set value=value||result,revision=revision+1,updated_at=now() where trainer_id=p_owner and record_key=job.record_key;
 insert into public.coachflow_ai_diagnostics(trainer_id,record_key,operation_id,value) values(p_owner,'recovery:'||p_operation,p_operation,jsonb_build_object('name','recovery/'||p_operation,'data',jsonb_build_object('at',now(),'result',result,'automaticProviderRetry',false,'userCredits',0))) on conflict do nothing;
 update public.coachflow_ai_locks set until_at=now() where trainer_id=p_owner and token=p_token;
 return result;
end $$;

create function public.coachflow_ai_import(p_owner uuid,p_metadata jsonb,p_rows jsonb,p_expected_legacy text)
returns void language plpgsql security definer set search_path='' as $$
declare r jsonb; t text; legacy jsonb;begin
 select payload into legacy from public.coachflow_ai_beta_state where trainer_id=p_owner and (lease_until is null or lease_until<now()) for update;
 if legacy is null or md5(legacy::text)<>p_expected_legacy then raise exception 'Legacy changed or writer still active';end if;
 insert into public.coachflow_ai_accounts(trainer_id,metadata,ceiling_micros,max_calls,legacy_checksum) values(p_owner,p_metadata,(legacy->'budget'->>'ceilingMicros')::bigint,(legacy->'authorization'->'policy'->>'maxRequests')::integer,p_expected_legacy);
 for r in select * from jsonb_array_elements(p_rows) loop
  t:=r->>'kind';if t not in('conversations','messages','operations','steps','drafts','usage','reservations','credit_lots','credit_ledger','diagnostics','versions','context','workout_links') then raise exception 'Invalid import kind';end if;
  execute format('insert into public.coachflow_ai_%I(trainer_id,record_key,conversation_id,operation_id,value) values($1,$2,$3,$4,$5)',t) using p_owner,r->>'key',r->>'conversation',r->>'operation',r->'value';
 end loop;
end $$;
create function public.coachflow_ai_activate(p_owner uuid,p_manifest jsonb,p_expected_legacy text)
returns void language plpgsql security definer set search_path='' as $$
declare t text;n bigint;begin
 perform 1 from public.coachflow_ai_beta_state where trainer_id=p_owner and md5(payload::text)=p_expected_legacy and (lease_until is null or lease_until<now()) for update;
 if not found then raise exception 'Legacy changed before activation';end if;
 for t in select jsonb_object_keys(p_manifest->'counts') loop
  if t not in('conversations','messages','operations','steps','drafts','usage','reservations','credit_lots','credit_ledger','diagnostics','versions','context','workout_links') then raise exception 'Invalid manifest table';end if;
  execute format('select count(*) from public.coachflow_ai_%I where trainer_id=$1',t) into n using p_owner;
  if n<>(p_manifest->'counts'->>t)::bigint then raise exception 'AI migration count mismatch: %',t;end if;
 end loop;
 update public.coachflow_ai_accounts set mode='relational',manifest=p_manifest where trainer_id=p_owner and mode='preparing' and legacy_checksum=p_expected_legacy;
 if not found then raise exception 'AI migration not prepared';end if;
end $$;
create function public.coachflow_ai_legacy_frozen() returns trigger language plpgsql security definer set search_path='' as $$begin
 if exists(select 1 from public.coachflow_ai_accounts where trainer_id=old.trainer_id) then raise exception 'Legacy AI archive is immutable; use relational operations';end if;if tg_op='UPDATE' then return new;else return old;end if;end $$;
create trigger coachflow_ai_legacy_immutable before update or delete on public.coachflow_ai_beta_state for each row execute function public.coachflow_ai_legacy_frozen();
revoke all on function public.coachflow_ai_legacy_frozen() from public,anon,authenticated;
do $$ declare f record;begin
 for f in select p.oid::regprocedure as signature from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname in('coachflow_ai_lock','coachflow_ai_read','coachflow_ai_open','coachflow_ai_write','coachflow_ai_recover','coachflow_ai_import','coachflow_ai_activate') loop
  execute 'revoke all on function '||f.signature||' from public,anon,authenticated';
  execute 'grant execute on function '||f.signature||' to service_role';
 end loop;
end $$;
comment on table public.coachflow_ai_accounts is 'Closed beta AI relational switch; immutable original state retained. Pause AI to rollback code; never resume legacy writers after cutover.';

-- ============================================================================
-- Migration: 20261208110000_subscription_payment_referrals.sql
-- Position: 47/51
-- ============================================================================

-- M47. Commercial policy and payment-qualified referrals. Real payments stay off.
-- No existing entitlement, referral award or activity history is reset.
CREATE SCHEMA coachmode_billing;
REVOKE ALL ON SCHEMA coachmode_billing FROM PUBLIC,anon,authenticated;
GRANT USAGE ON SCHEMA coachmode_billing TO service_role;
CREATE TABLE coachmode_billing.policy(
 id boolean PRIMARY KEY DEFAULT true CHECK(id), version text NOT NULL,
 currency text NOT NULL CHECK(currency='RUB'), monthly_kopecks int NOT NULL CHECK(monthly_kopecks>0),
 first_monthly_kopecks int NOT NULL CHECK(first_monthly_kopecks>0 AND first_monthly_kopecks<=monthly_kopecks),
 semiannual_kopecks int NOT NULL CHECK(semiannual_kopecks>0),
 monthly_discount_percent int NOT NULL, semiannual_discount_percent int NOT NULL,
 referral_days int NOT NULL CHECK(referral_days=10), payments_enabled boolean NOT NULL DEFAULT false CHECK(NOT payments_enabled)
);
-- Canonical seed: src/lib/subscription-policy.json; checked by billing.test.mjs.
INSERT INTO coachmode_billing.policy VALUES(true,'2026-12-08','RUB',19900,13900,59700,30,50,10,false);
CREATE TABLE coachmode_billing.orders(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), trainer_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
 request_id uuid NOT NULL, period text NOT NULL CHECK(period IN('monthly','semiannual')),
 months int NOT NULL CHECK(months IN(1,6)), amount_kopecks int NOT NULL CHECK(amount_kopecks>0),
 baseline_kopecks int NOT NULL CHECK(baseline_kopecks>=amount_kopecks), discount_percent int NOT NULL,
 currency text NOT NULL CHECK(currency='RUB'), policy_version text NOT NULL, welcome boolean NOT NULL,
 status text NOT NULL DEFAULT 'creating' CHECK(status IN('creating','pending','uncertain','succeeded','canceled')),
 provider_payment_id text UNIQUE, created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 paid_at timestamptz, access_until timestamptz, UNIQUE(trainer_id,request_id)
);
CREATE UNIQUE INDEX one_open_purchase ON coachmode_billing.orders(trainer_id) WHERE status IN('creating','pending','uncertain');
CREATE TABLE coachmode_billing.purchase_history(
 trainer_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
 first_paid_at timestamptz NOT NULL, first_order_id uuid REFERENCES coachmode_billing.orders(id) ON DELETE SET NULL,
 origin text NOT NULL CHECK(origin IN('verified_payment','legacy_billing'))
);
-- Do not infer a new buyer from missing provider history when legacy billing says otherwise.
INSERT INTO coachmode_billing.purchase_history(trainer_id,first_paid_at,origin)
 SELECT trainer_id,COALESCE(pro_valid_from,clock_timestamp()),'legacy_billing'
 FROM public.trainer_entitlements WHERE pro_source='billing';
CREATE TABLE coachmode_billing.refunds(
 provider_refund_id text PRIMARY KEY, order_id uuid NOT NULL REFERENCES coachmode_billing.orders(id) ON DELETE CASCADE,
 amount_kopecks int NOT NULL CHECK(amount_kopecks>0), status text NOT NULL CHECK(status IN('pending','succeeded','canceled')),
 entitlement_review_required boolean NOT NULL DEFAULT true,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE TABLE coachmode_billing.renewals(
 trainer_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
 enabled boolean NOT NULL DEFAULT false CHECK(NOT enabled), consent_at timestamptz, terms_version text
);
DO $$DECLARE t text;BEGIN
 FOREACH t IN ARRAY ARRAY['policy','orders','purchase_history','refunds','renewals'] LOOP
  EXECUTE format('ALTER TABLE coachmode_billing.%I ENABLE ROW LEVEL SECURITY',t);
  EXECUTE format('REVOKE ALL ON coachmode_billing.%I FROM PUBLIC,anon,authenticated',t);
  EXECUTE format('GRANT ALL ON coachmode_billing.%I TO service_role',t);
 END LOOP;
END$$;
ALTER TABLE public.referral_reward_ledger
 ADD COLUMN payment_order_id uuid UNIQUE REFERENCES coachmode_billing.orders(id) ON DELETE SET NULL,
 ADD COLUMN reversed_at timestamptz,
 ADD COLUMN reversed_seconds numeric NOT NULL DEFAULT 0 CHECK(reversed_seconds BETWEEN 0 AND 864000);

-- Disable activity awards; retain events and all previously granted bonus time.
DROP TRIGGER referral_client_created ON public.clients;
DROP TRIGGER referral_workout_completed ON public.workouts;
CREATE OR REPLACE FUNCTION coachflow_private.referral_award(p_id uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$BEGIN
 -- Historical callers cannot grant new activity-based rewards after M47.
 RETURN;
END$$;

CREATE FUNCTION public.get_my_billing_quote() RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE p coachmode_billing.policy; eligible boolean; monthly int;BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authentication required' USING ERRCODE='42501';END IF;
 SELECT * INTO STRICT p FROM coachmode_billing.policy WHERE id;
 eligible:=NOT EXISTS(SELECT 1 FROM coachmode_billing.purchase_history WHERE trainer_id=auth.uid());
 monthly:=CASE WHEN eligible THEN p.first_monthly_kopecks ELSE p.monthly_kopecks END;
 RETURN jsonb_build_object('policy_version',p.version,'currency',p.currency,'welcome_eligible',eligible,'payments_enabled',p.payments_enabled,
 'paid_active',EXISTS(SELECT 1 FROM public.trainer_entitlements WHERE trainer_id=auth.uid() AND pro_source='billing' AND pro_valid_from<=clock_timestamp() AND pro_valid_until>clock_timestamp()),
 'paid_access_until',(SELECT pro_valid_until FROM public.trainer_entitlements WHERE trainer_id=auth.uid() AND pro_source='billing'),
 'monthly_kopecks',monthly,'semiannual_kopecks',p.semiannual_kopecks,
 'offers',jsonb_build_object(
 'monthly',jsonb_build_object('amount_kopecks',monthly,'baseline_kopecks',p.monthly_kopecks,'savings_kopecks',p.monthly_kopecks-monthly,'discount_percent',CASE WHEN eligible THEN p.monthly_discount_percent ELSE 0 END,'months',1),
 'semiannual',jsonb_build_object('amount_kopecks',p.semiannual_kopecks,'baseline_kopecks',p.monthly_kopecks*6,'savings_kopecks',p.monthly_kopecks*6-p.semiannual_kopecks,'discount_percent',p.semiannual_discount_percent,'months',6)));
END$$;
REVOKE ALL ON FUNCTION public.get_my_billing_quote() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.get_my_billing_quote() TO authenticated;

CREATE FUNCTION coachmode_billing.reserve_order(p_trainer uuid,p_request uuid,p_period text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE o coachmode_billing.orders;e public.trainer_entitlements;p coachmode_billing.policy;eligible boolean;BEGIN
 IF p_period IS NULL OR p_period NOT IN('monthly','semiannual') OR p_request IS NULL THEN RAISE EXCEPTION 'Invalid purchase' USING ERRCODE='23514';END IF;
 SELECT * INTO e FROM public.trainer_entitlements WHERE trainer_id=p_trainer FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Unknown trainer' USING ERRCODE='42501';END IF;
 SELECT * INTO o FROM coachmode_billing.orders WHERE trainer_id=p_trainer AND request_id=p_request;
 IF FOUND THEN
  IF o.period<>p_period THEN RAISE EXCEPTION 'Idempotency payload mismatch' USING ERRCODE='23514';END IF;
  RETURN to_jsonb(o);
 END IF;
 IF e.pro_source IS NOT NULL AND e.pro_valid_until IS NULL THEN RAISE EXCEPTION 'Unlimited entitlement requires manual reconciliation' USING ERRCODE='PT409';END IF;
 IF EXISTS(SELECT 1 FROM coachmode_billing.orders WHERE trainer_id=p_trainer AND status IN('creating','pending','uncertain')) THEN
  RAISE EXCEPTION 'Purchase already in progress; reconcile provider state' USING ERRCODE='PT409';END IF;
 SELECT * INTO STRICT p FROM coachmode_billing.policy WHERE id;
 eligible:=NOT EXISTS(SELECT 1 FROM coachmode_billing.purchase_history WHERE trainer_id=p_trainer);
 INSERT INTO coachmode_billing.orders(trainer_id,request_id,period,months,amount_kopecks,baseline_kopecks,discount_percent,currency,policy_version,welcome)
 VALUES(p_trainer,p_request,p_period,CASE WHEN p_period='monthly' THEN 1 ELSE 6 END,
 CASE WHEN p_period='monthly' THEN CASE WHEN eligible THEN p.first_monthly_kopecks ELSE p.monthly_kopecks END ELSE p.semiannual_kopecks END,
 p.monthly_kopecks*CASE WHEN p_period='monthly' THEN 1 ELSE 6 END,
 CASE WHEN p_period='semiannual' THEN p.semiannual_discount_percent WHEN eligible THEN p.monthly_discount_percent ELSE 0 END,
 p.currency,p.version,eligible AND p_period='monthly') RETURNING * INTO o;
 RETURN to_jsonb(o);
END$$;
CREATE FUNCTION coachmode_billing.immutable_order_terms() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$BEGIN
 IF (NEW.id,NEW.created_at,NEW.trainer_id,NEW.request_id,NEW.period,NEW.months,NEW.amount_kopecks,NEW.baseline_kopecks,NEW.discount_percent,NEW.currency,NEW.policy_version,NEW.welcome)
 IS DISTINCT FROM (OLD.id,OLD.created_at,OLD.trainer_id,OLD.request_id,OLD.period,OLD.months,OLD.amount_kopecks,OLD.baseline_kopecks,OLD.discount_percent,OLD.currency,OLD.policy_version,OLD.welcome)
 OR (OLD.provider_payment_id IS NOT NULL AND NEW.provider_payment_id IS DISTINCT FROM OLD.provider_payment_id)
 OR (OLD.status='succeeded' AND (NEW.status,NEW.paid_at,NEW.access_until) IS DISTINCT FROM (OLD.status,OLD.paid_at,OLD.access_until)) THEN
  RAISE EXCEPTION 'Purchased terms are immutable' USING ERRCODE='23514';END IF;
 RETURN NEW;
END$$;
CREATE TRIGGER billing_order_terms BEFORE UPDATE ON coachmode_billing.orders FOR EACH ROW EXECUTE FUNCTION coachmode_billing.immutable_order_terms();

CREATE FUNCTION coachmode_billing.award_paid_referral(p_order uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE o coachmode_billing.orders;r public.trainer_referrals;e public.trainer_entitlements;operation uuid;n timestamptz:=clock_timestamp();BEGIN
 SELECT * INTO STRICT o FROM coachmode_billing.orders WHERE id=p_order;
 IF o.status<>'succeeded' THEN RETURN;END IF;
 SELECT * INTO r FROM public.trainer_referrals WHERE invitee_id=o.trainer_id FOR UPDATE;
 IF NOT FOUND OR r.rewarded_at IS NOT NULL OR r.inviter_id=o.trainer_id THEN RETURN;END IF;
 -- Only the actual first purchase qualifies; canceled/pending orders never enter history.
 IF NOT EXISTS(SELECT 1 FROM coachmode_billing.purchase_history WHERE trainer_id=o.trainer_id AND first_order_id=o.id) THEN RETURN;END IF;
 SELECT * INTO STRICT e FROM public.trainer_entitlements WHERE trainer_id=r.inviter_id FOR UPDATE;
 n:=clock_timestamp();
 INSERT INTO public.referral_reward_ledger(referral_id,trainer_id,days,granted_at,payment_order_id)
 VALUES(r.id,r.inviter_id,10,n,o.id) ON CONFLICT(referral_id) DO NOTHING RETURNING operation_id INTO operation;
 IF operation IS NULL THEN RETURN;END IF;
 INSERT INTO public.trainer_referral_wallets(trainer_id,accounted_at) VALUES(r.inviter_id,n) ON CONFLICT DO NOTHING;
 PERFORM coachflow_private.settle_referral_wallet(r.inviter_id,n,e);
 UPDATE public.trainer_referral_wallets SET remaining_seconds=remaining_seconds+864000 WHERE trainer_id=r.inviter_id;
 UPDATE public.trainer_referrals SET rewarded_at=n WHERE id=r.id;
END$$;
CREATE FUNCTION coachmode_billing.apply_verified_payment(p_order uuid,p_payment text,p_status text,p_amount integer,p_currency text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE o coachmode_billing.orders;owner_id uuid;e public.trainer_entitlements;starts timestamptz;ends timestamptz;n timestamptz:=clock_timestamp();BEGIN
 SELECT trainer_id INTO owner_id FROM coachmode_billing.orders WHERE id=p_order;
 IF owner_id IS NULL THEN RAISE EXCEPTION 'Unknown order' USING ERRCODE='23514';END IF;
 SELECT * INTO STRICT e FROM public.trainer_entitlements WHERE trainer_id=owner_id FOR UPDATE;
 SELECT * INTO STRICT o FROM coachmode_billing.orders WHERE id=p_order FOR UPDATE;
 n:=clock_timestamp();
 IF p_payment IS NULL OR length(p_payment)<1 OR p_amount IS DISTINCT FROM o.amount_kopecks OR p_currency IS DISTINCT FROM o.currency
 OR p_status IS NULL OR p_status NOT IN('pending','succeeded','canceled')
 OR (o.provider_payment_id IS NOT NULL AND o.provider_payment_id<>p_payment) THEN
  RAISE EXCEPTION 'Payment verification mismatch' USING ERRCODE='23514';END IF;
 IF o.status='succeeded' THEN RETURN to_jsonb(o);END IF;
 IF o.status='canceled' AND p_status<>'canceled' THEN RAISE EXCEPTION 'Terminal state conflict' USING ERRCODE='PT409';END IF;
 IF p_status='succeeded' THEN
  IF e.pro_source IS NOT NULL AND e.pro_valid_until IS NULL THEN RAISE EXCEPTION 'Unlimited entitlement requires manual reconciliation' USING ERRCODE='PT409';END IF;
  starts:=GREATEST(n,COALESCE(e.pro_valid_until,n),COALESCE(e.trial_ends_at,n));
  ends:=((starts AT TIME ZONE 'Europe/Moscow')+make_interval(months=>o.months)) AT TIME ZONE 'Europe/Moscow';
  UPDATE public.trainer_entitlements SET pro_source='billing',pro_valid_from=n,pro_valid_until=ends WHERE trainer_id=owner_id;
  UPDATE coachmode_billing.orders SET status=p_status,provider_payment_id=p_payment,paid_at=n,access_until=ends WHERE id=p_order RETURNING * INTO o;
  INSERT INTO coachmode_billing.purchase_history(trainer_id,first_paid_at,first_order_id,origin) VALUES(owner_id,n,o.id,'verified_payment') ON CONFLICT DO NOTHING;
  PERFORM coachmode_billing.award_paid_referral(o.id);
 ELSE
  UPDATE coachmode_billing.orders SET status=p_status,provider_payment_id=p_payment WHERE id=p_order RETURNING * INTO o;
 END IF;
 RETURN to_jsonb(o);
END$$;

-- Refund verification is service-only and follows a provider GET, not a notification body.
-- Revoke only unspent referral seconds, never paid/Trial coverage. Already consumed
-- bonus is recorded for review, not recovered by shortening another paid period.
CREATE FUNCTION coachmode_billing.apply_verified_refund(p_order uuid,p_refund text,p_payment text,p_status text,p_amount int,p_currency text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE o coachmode_billing.orders;f coachmode_billing.refunds;l public.referral_reward_ledger;
 e public.trainer_entitlements;removed numeric;later_credits numeric;n timestamptz:=clock_timestamp();owner_id uuid;BEGIN
 SELECT trainer_id INTO owner_id FROM coachmode_billing.orders WHERE id=p_order;
 IF owner_id IS NULL THEN RAISE EXCEPTION 'Unknown order' USING ERRCODE='23514';END IF;
 PERFORM 1 FROM public.trainer_entitlements WHERE trainer_id=owner_id FOR UPDATE;
 SELECT * INTO STRICT o FROM coachmode_billing.orders WHERE id=p_order FOR UPDATE;
 IF o.status='canceled' OR p_payment IS DISTINCT FROM o.provider_payment_id OR p_refund IS NULL OR length(p_refund)<1
 OR p_status IS NULL OR p_status NOT IN('pending','succeeded','canceled') OR p_amount IS NULL OR p_amount<=0
 OR p_amount>o.amount_kopecks OR p_currency IS DISTINCT FROM o.currency THEN RAISE EXCEPTION 'Refund verification mismatch' USING ERRCODE='23514';END IF;
 -- The backend verified both provider objects. If refund delivery beats the
 -- payment notification, atomically reconcile that confirmed parent first.
 IF o.status<>'succeeded' THEN
  PERFORM coachmode_billing.apply_verified_payment(o.id,p_payment,'succeeded',o.amount_kopecks,o.currency);
  SELECT * INTO STRICT o FROM coachmode_billing.orders WHERE id=p_order;
 END IF;
 SELECT * INTO f FROM coachmode_billing.refunds WHERE provider_refund_id=p_refund FOR UPDATE;
 IF FOUND AND (f.order_id,f.amount_kopecks) IS DISTINCT FROM (p_order,p_amount) THEN RAISE EXCEPTION 'Refund idempotency mismatch' USING ERRCODE='23514';END IF;
 IF f.status='succeeded' THEN RETURN to_jsonb(f);END IF;
 IF f.status='canceled' AND p_status<>'canceled' THEN RAISE EXCEPTION 'Terminal refund conflict' USING ERRCODE='PT409';END IF;
 IF p_status='succeeded' AND p_amount+(SELECT COALESCE(sum(amount_kopecks),0) FROM coachmode_billing.refunds WHERE order_id=p_order AND status='succeeded' AND provider_refund_id<>p_refund)>o.amount_kopecks THEN
  RAISE EXCEPTION 'Refund total exceeds purchase' USING ERRCODE='23514';END IF;
 INSERT INTO coachmode_billing.refunds(provider_refund_id,order_id,amount_kopecks,status) VALUES(p_refund,p_order,p_amount,p_status)
 ON CONFLICT(provider_refund_id) DO UPDATE SET status=EXCLUDED.status RETURNING * INTO f;
 IF p_status='succeeded' THEN
  SELECT * INTO l FROM public.referral_reward_ledger WHERE payment_order_id=p_order FOR UPDATE;
  IF FOUND AND l.reversed_at IS NULL THEN
   SELECT * INTO STRICT e FROM public.trainer_entitlements WHERE trainer_id=l.trainer_id FOR UPDATE;
   n:=clock_timestamp();
   PERFORM coachflow_private.settle_referral_wallet(l.trainer_id,n,e);
   -- Existing wallet spends oldest bonus first. Do not recover a consumed award
   -- from newer grants: exclude all later credits before attributing this balance.
   SELECT COALESCE(sum(days*86400-reversed_seconds),0) INTO later_credits FROM public.referral_reward_ledger
    WHERE trainer_id=l.trainer_id AND (granted_at,operation_id)>(l.granted_at,l.operation_id);
   SELECT LEAST(864000,GREATEST(0,remaining_seconds-later_credits)) INTO removed FROM public.trainer_referral_wallets WHERE trainer_id=l.trainer_id FOR UPDATE;
   UPDATE public.trainer_referral_wallets SET remaining_seconds=remaining_seconds-COALESCE(removed,0) WHERE trainer_id=l.trainer_id;
   UPDATE public.referral_reward_ledger SET reversed_at=n,reversed_seconds=COALESCE(removed,0) WHERE operation_id=l.operation_id;
  END IF;
 END IF;
 RETURN to_jsonb(f);
END$$;

CREATE OR REPLACE FUNCTION public.get_my_referrals(p_after uuid DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE trainer uuid:=auth.uid();result jsonb;cursor_at timestamptz;code text;n timestamptz:=clock_timestamp();BEGIN
 IF trainer IS NULL THEN RAISE EXCEPTION 'Authentication required' USING ERRCODE='42501';END IF;
 SELECT c.code INTO STRICT code FROM public.trainer_referral_codes c WHERE trainer_id=trainer;
 IF p_after IS NOT NULL THEN
  SELECT bound_at INTO cursor_at FROM public.trainer_referrals WHERE id=p_after AND inviter_id=trainer;
  IF NOT FOUND THEN RAISE EXCEPTION 'Invalid referral cursor' USING ERRCODE='42501';END IF;
 END IF;
 WITH page AS (
  SELECT r.id,r.bound_at,r.rewarded_at,l.reversed_at FROM public.trainer_referrals r
  LEFT JOIN public.referral_reward_ledger l ON l.referral_id=r.id
  WHERE r.inviter_id=trainer AND (p_after IS NULL OR (r.bound_at,r.id)<(cursor_at,p_after))
  ORDER BY r.bound_at DESC,r.id DESC LIMIT 50
 ),items AS (
  SELECT id,bound_at,jsonb_build_object('id',id,'registered_at',bound_at,'rewarded',rewarded_at IS NOT NULL,
  'reversed',reversed_at IS NOT NULL,'stage',CASE WHEN reversed_at IS NOT NULL THEN 'refunded' WHEN rewarded_at IS NOT NULL THEN 'rewarded' ELSE 'awaiting_payment' END) item FROM page
 ) SELECT jsonb_build_object('items',COALESCE(jsonb_agg(item ORDER BY bound_at DESC,id DESC),'[]'),
 'next_cursor',CASE WHEN count(*)=50 THEN (array_agg(id ORDER BY bound_at,id))[1] END) INTO result FROM items;
 RETURN result||jsonb_build_object('code',code,'server_now',n,'invited',(SELECT count(*)::text FROM public.trainer_referrals WHERE inviter_id=trainer),
 'qualified',(SELECT count(*)::text FROM public.referral_reward_ledger WHERE trainer_id=trainer),
 'earned_days',(SELECT COALESCE(sum(days),0)::text FROM public.referral_reward_ledger WHERE trainer_id=trainer),
 'remaining_days',ceil(coachflow_private.referral_seconds(trainer,n)/86400)::text,
 'remaining_seconds',coachflow_private.referral_seconds(trainer,n)::text);
END$$;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA coachmode_billing FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA coachmode_billing TO service_role;
-- Service-only PostgREST entry points for the existing backend. No browser grants.
CREATE FUNCTION public.billing_reserve_order(p_trainer uuid,p_request uuid,p_period text) RETURNS jsonb
LANGUAGE sql SECURITY INVOKER SET search_path=pg_catalog AS $$SELECT coachmode_billing.reserve_order(p_trainer,p_request,p_period)$$;
CREATE FUNCTION public.billing_apply_verified_payment(p_order uuid,p_payment text,p_status text,p_amount int,p_currency text) RETURNS jsonb
LANGUAGE sql SECURITY INVOKER SET search_path=pg_catalog AS $$SELECT coachmode_billing.apply_verified_payment(p_order,p_payment,p_status,p_amount,p_currency)$$;
CREATE FUNCTION public.billing_apply_verified_refund(p_order uuid,p_refund text,p_payment text,p_status text,p_amount int,p_currency text) RETURNS jsonb
LANGUAGE sql SECURITY INVOKER SET search_path=pg_catalog AS $$SELECT coachmode_billing.apply_verified_refund(p_order,p_refund,p_payment,p_status,p_amount,p_currency)$$;
REVOKE ALL ON FUNCTION public.billing_reserve_order(uuid,uuid,text),public.billing_apply_verified_payment(uuid,text,text,int,text),public.billing_apply_verified_refund(uuid,text,text,text,int,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.billing_reserve_order(uuid,uuid,text),public.billing_apply_verified_payment(uuid,text,text,int,text),public.billing_apply_verified_refund(uuid,text,text,text,int,text) TO service_role;
COMMENT ON SCHEMA coachmode_billing IS 'M47: immutable priced purchases and service-verified payments; no live payment endpoint/recurring charges enabled';
NOTIFY pgrst,'reload schema';

-- ============================================================================
-- Migration: 20261217120000_repeat_workout_planned_sets.sql
-- Position: 48/51
-- ============================================================================

-- M48. Allow explicit per-set plan edits on uncompleted rows inside the
-- existing revisioned, idempotent workout transaction. No data rewrite.
DO $migration$
DECLARE definition text;
        old_guard text := 'WHERE v.workout_exercise_id=ex.id AND v.set_number=seed.ord AND NOT(v.id=ANY(COALESCE(old_sets,ARRAY[]::uuid[])))';
        new_guard text := 'WHERE v.workout_exercise_id=ex.id AND v.set_number=seed.ord AND (NOT(v.id=ANY(COALESCE(old_sets,ARRAY[]::uuid[]))) OR v.completed=false)';
BEGIN
  definition := pg_get_functiondef('public.mutate_workout_atomic(uuid,uuid,uuid,text,jsonb)'::regprocedure);
  IF position(old_guard IN definition)=0 THEN
    RAISE EXCEPTION 'Unexpected workout command baseline. Migration stopped.';
  END IF;
  EXECUTE replace(definition, old_guard, new_guard);
END $migration$;

CREATE FUNCTION public.workout_repeat_contract() RETURNS integer
LANGUAGE plpgsql STABLE SET search_path=pg_catalog AS $function$
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authentication required' USING ERRCODE='42501'; END IF;
  RETURN 1;
END $function$;
REVOKE ALL ON FUNCTION public.workout_repeat_contract() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.workout_repeat_contract() TO authenticated;

-- ============================================================================
-- Migration: 20261231010000_coachmode_exercise_catalog.sql
-- Position: 49/51
-- ============================================================================

-- CoachMode stage 6C. Only system exercise rows; no historical rows modified.
ALTER TABLE public.exercise_library ADD COLUMN IF NOT EXISTS catalog_meta jsonb;
-- Verify audited identities/current names, reject drift and conflicts; keep old UUIDs intact.
DO $guard$
BEGIN
 IF EXISTS (
 SELECT 1 FROM (VALUES
('44444444-4444-4444-8444-000000000050'::uuid,'W-подъёмы лёжа','W-подъёмы лёжа','{"aliases":["Prone W Raise"],"tags":[],"equipmentKeys":["Собственный вес"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000048'::uuid,'Y-подъёмы лёжа на наклонной скамье','Y-подъёмы лёжа на наклонной скамье','{"aliases":[],"tags":["Наклонная скамья"],"equipmentKeys":["Гантели"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000027'::uuid,'Австралийские подтягивания','Австралийские подтягивания','{"aliases":["австралийская тяга","inverted row"],"tags":["Низкая перекладина"],"equipmentKeys":["Турник","Собственный вес"],"measurementType":"reps"}'::jsonb),
('22222222-2222-2222-2222-222222222204'::uuid,'Армейский жим','Армейский жим со штангой','{"aliases":["Армейский жим","военный жим","military press"],"tags":[],"equipmentKeys":["Штанга"],"measurementType":"reps","previousName":"Армейский жим"}'::jsonb),
('44444444-4444-4444-8444-000000000054'::uuid,'Байесовские сгибания рук на блоке','Байесовские сгибания рук на блоке','{"aliases":["Bayesian Cable Curl","байесовские сгибания","bayesian curl"],"tags":[],"equipmentKeys":["Блочный тренажёр"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000133'::uuid,'Берд-дог','Берд-дог','{"aliases":["bird dog","птица собака"],"tags":[],"equipmentKeys":["Собственный вес"],"measurementType":"reps"}'::jsonb),
('44444444-4444-4444-8444-000000000095'::uuid,'Бёрпи','Бёрпи','{"aliases":["Burpee","бурпи"],"tags":[],"equipmentKeys":["Собственный вес"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000130'::uuid,'Боковая планка','Боковая планка','{"aliases":["боковой мост","side plank"],"tags":[],"equipmentKeys":["Собственный вес"],"measurementType":"time"}'::jsonb),
('33333333-3333-4333-8333-000000000127'::uuid,'Боковая планка Копенгаген','Боковая планка Копенгаген','{"aliases":["копенгагенская планка"],"tags":["Опора для ноги"],"equipmentKeys":["Собственный вес"],"measurementType":"time"}'::jsonb),
('33333333-3333-4333-8333-000000000131'::uuid,'Боковая планка с колен','Боковая планка с колен','{"aliases":[],"tags":[],"equipmentKeys":["Собственный вес"],"measurementType":"time"}'::jsonb),
('44444444-4444-4444-8444-000000000021'::uuid,'Боковая планка с отведением ноги','Боковая планка с отведением ноги','{"aliases":["Side Plank Hip Abduction"],"tags":[],"equipmentKeys":["Собственный вес"],"measurementType":"time"}'::jsonb),
('44444444-4444-4444-8444-000000000018'::uuid,'Боковая ходьба с резинкой','Боковая ходьба с резинкой','{"aliases":["Lateral Band Walk"],"tags":[],"equipmentKeys":["Резинка"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000124'::uuid,'Боковые выпады','Боковые выпады с гантелями','{"aliases":["Боковые выпады"],"tags":[],"equipmentKeys":["Гантели"],"measurementType":"reps","previousName":"Боковые выпады"}'::jsonb),
('22222222-2222-2222-2222-222222222231'::uuid,'Болгарские выпады','Болгарские выпады с гантелями','{"aliases":["Болгарские выпады","болгарка","болгарские приседания","болгарские сплит приседы","болгарские"],"tags":[],"equipmentKeys":["Гантели"],"measurementType":"reps","previousName":"Болгарские выпады"}'::jsonb),
('33333333-3333-4333-8333-000000000153'::uuid,'Велотренажёр','Велотренажёр','{"aliases":["вело","велосипед тренажер"],"tags":[],"equipmentKeys":["Тренажёр"],"measurementType":"reps"}'::jsonb),
('22222222-2222-2222-2222-222222222218'::uuid,'Вертикальная тяга','Вертикальная тяга верхнего блока','{"aliases":["Вертикальная тяга","верхний блок","lat pulldown","вертикальная тяга","тяга вертикальная"],"tags":[],"equipmentKeys":["Блочный тренажёр"],"measurementType":"reps","previousName":"Вертикальная тяга","groupKey":"16-246","groupTitle":"Вертикальная тяга верхнего блока"}'::jsonb),
('44444444-4444-4444-8444-000000000085'::uuid,'Взятие гири на грудь','Взятие гири на грудь','{"aliases":["Kettlebell Clean"],"tags":[],"equipmentKeys":["Гиря"],"measurementType":"reps"}'::jsonb),
('44444444-4444-4444-8444-000000000068'::uuid,'Вис на перекладине','Вис на перекладине','{"aliases":["Dead Hang","вис на турнике"],"tags":["Турник"],"equipmentKeys":["Собственный вес"],"measurementType":"reps"}'::jsonb),
('44444444-4444-4444-8444-000000000069'::uuid,'Вис на полотенце','Вис на полотенце','{"aliases":["Towel Hang"],"tags":["Турник / полотенце"],"equipmentKeys":["Собственный вес"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000050'::uuid,'Внешняя ротация плеча лёжа с гантелью','Внешняя ротация плеча лёжа с гантелью','{"aliases":[],"tags":[],"equipmentKeys":["Гантели"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000049'::uuid,'Внешняя ротация плеча на блоке','Внешняя ротация плеча на блоке','{"aliases":[],"tags":[],"equipmentKeys":["Блочный тренажёр"],"measurementType":"reps"}'::jsonb),
('44444444-4444-4444-8444-000000000052'::uuid,'Внутренняя ротация плеча на блоке','Внутренняя ротация плеча на блоке','{"aliases":["Cable Shoulder Internal Rotation"],"tags":[],"equipmentKeys":["Блочный тренажёр"],"measurementType":"reps"}'::jsonb),
('44444444-4444-4444-8444-000000000091'::uuid,'Волны с канатами','Волны с канатами','{"aliases":["Battle Ropes","Rope Waves"],"tags":[],"equipmentKeys":["Прочее оборудование"],"measurementType":"reps"}'::jsonb),
('44444444-4444-4444-8444-000000000066'::uuid,'Вращение кистевого роллера','Вращение кистевого роллера','{"aliases":["Wrist Roller"],"tags":[],"equipmentKeys":["Тренажёр"],"measurementType":"reps"}'::jsonb),
('44444444-4444-4444-8444-000000000080'::uuid,'Вращение лэндмайн','Вращения корпуса со штангой в лэндмайне','{"aliases":["Вращение лэндмайн","Landmine Rotation","Landmine 180"],"tags":[],"equipmentKeys":["Штанга"],"measurementType":"reps","previousName":"Вращение лэндмайн"}'::jsonb),
('44444444-4444-4444-8444-000000000074'::uuid,'Выкатывание на фитболе','Выкатывание на фитболе','{"aliases":["Stability Ball Rollout"],"tags":["Фитбол"],"equipmentKeys":["Собственный вес"],"measurementType":"reps"}'::jsonb),
('44444444-4444-4444-8444-000000000073'::uuid,'Выкатывание ролика','Выкатывание ролика','{"aliases":["Ab Wheel Rollout","ролик для пресса","ab wheel"],"tags":["Ролик для пресса"],"equipmentKeys":["Собственный вес"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000081'::uuid,'Выпады в ходьбе','Выпады в ходьбе с гантелями','{"aliases":["Выпады в ходьбе"],"tags":[],"equipmentKeys":["Гантели"],"measurementType":"reps","previousName":"Выпады в ходьбе"}'::jsonb),
('33333333-3333-4333-8333-000000000079'::uuid,'Выпады вперёд','Выпады вперёд с гантелями','{"aliases":["Выпады вперёд"],"tags":[],"equipmentKeys":["Гантели"],"measurementType":"reps","previousName":"Выпады вперёд"}'::jsonb),
('33333333-3333-4333-8333-000000000080'::uuid,'Выпады назад','Выпады назад с гантелями','{"aliases":["Выпады назад"],"tags":[],"equipmentKeys":["Гантели"],"measurementType":"reps","previousName":"Выпады назад"}'::jsonb),
('44444444-4444-4444-8444-000000000088'::uuid,'Выпады назад с гирями у груди','Выпады назад с гирями у груди','{"aliases":["Kettlebell Front Rack Reverse Lunge"],"tags":[],"equipmentKeys":["Гиря"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000109'::uuid,'Выпады реверанс','Выпады реверанс с гантелями','{"aliases":["Выпады реверанс"],"tags":[],"equipmentKeys":["Гантели"],"measurementType":"reps","previousName":"Выпады реверанс"}'::jsonb),
('33333333-3333-4333-8333-000000000030'::uuid,'Высокая тяга в тренажёре','Высокая тяга в тренажёре','{"aliases":[],"tags":[],"equipmentKeys":["Тренажёр"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000071'::uuid,'Гакк-приседания','Гакк-приседания','{"aliases":["гакк","гак присед","hack squat","гаккеншмидт","гакк машина"],"tags":[],"equipmentKeys":["Тренажёр"],"measurementType":"reps"}'::jsonb),
('44444444-4444-4444-8444-000000000012'::uuid,'Гиперэкстензия под углом 45°','Гиперэкстензия под углом 45°','{"aliases":["45 Degree Back Extension","45 Degree Hyperextension","гиперэкстензия 45","гипер 45"],"tags":[],"equipmentKeys":["Тренажёр"],"measurementType":"reps"}'::jsonb),
('22222222-2222-2222-2222-222222222219'::uuid,'Горизонтальная тяга','Горизонтальная тяга блока к поясу','{"aliases":["Горизонтальная тяга","нижний блок к поясу","горизонтальная тяга","тяга горизонтальная"],"tags":[],"equipmentKeys":["Блочный тренажёр"],"measurementType":"reps","previousName":"Горизонтальная тяга","groupKey":"36-242","groupTitle":"Горизонтальная тяга блока"}'::jsonb),
('44444444-4444-4444-8444-000000000043'::uuid,'Горизонтальная тяга в петлях TRX','Горизонтальная тяга в петлях TRX','{"aliases":["TRX Row","Suspension Row","тяга трх","горизонтальная тяга","тяга горизонтальная"],"tags":[],"equipmentKeys":["Прочее оборудование"],"measurementType":"reps"}'::jsonb),
('44444444-4444-4444-8444-000000000041'::uuid,'Горизонтальная тяга с резинкой','Горизонтальная тяга с резинкой','{"aliases":["Resistance Band Row","Standing Tubing Row","горизонтальная тяга","тяга горизонтальная"],"tags":[],"equipmentKeys":["Резинка"],"measurementType":"reps"}'::jsonb),
('44444444-4444-4444-8444-000000000079'::uuid,'Горизонтальное вращение корпуса на блоке','Горизонтальное вращение корпуса на блоке','{"aliases":["Cable Core Rotation","Horizontal Cable Rotation"],"tags":[],"equipmentKeys":["Блочный тренажёр"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000156'::uuid,'Гребной тренажёр','Гребной тренажёр','{"aliases":[],"tags":[],"equipmentKeys":["Тренажёр"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000093'::uuid,'Гудморнинг в Смите','Гудморнинг в Смите','{"aliases":["доброе утро смит","наклоны в смите"],"tags":[],"equipmentKeys":["Машина Смита"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000092'::uuid,'Гудморнинг со штангой','Гудморнинг со штангой','{"aliases":["доброе утро","good morning","наклоны со штангой"],"tags":[],"equipmentKeys":["Штанга"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000148'::uuid,'Диафрагмальное дыхание лёжа','Диафрагмальное дыхание лёжа','{"aliases":[],"tags":[],"equipmentKeys":["Собственный вес"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000145'::uuid,'Дровосек на верхнем блоке','Дровосек на верхнем блоке','{"aliases":[],"tags":[],"equipmentKeys":["Блочный тренажёр"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000146'::uuid,'Дровосек на нижнем блоке','Дровосек на нижнем блоке','{"aliases":[],"tags":[],"equipmentKeys":["Блочный тренажёр"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000038'::uuid,'Жим Арнольда сидя','Жим Арнольда сидя','{"aliases":[],"tags":[],"equipmentKeys":["Гантели"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000001'::uuid,'Жим в тренажёре на грудь','Жим от груди в тренажёре','{"aliases":["Жим в тренажёре на грудь"],"tags":[],"equipmentKeys":["Тренажёр"],"measurementType":"reps","previousName":"Жим в тренажёре на грудь"}'::jsonb),
('33333333-3333-4333-8333-000000000037'::uuid,'Жим в тренажёре на плечи','Жим в тренажёре на плечи','{"aliases":["жим плечи тренажер"],"tags":[],"equipmentKeys":["Тренажёр"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000002'::uuid,'Жим в хаммере на грудь','Жим в хаммере на грудь','{"aliases":["хаммер грудь"],"tags":[],"equipmentKeys":["Тренажёр"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000003'::uuid,'Жим в хаммере на наклонной скамье','Жим в хаммере на наклонной скамье','{"aliases":["хаммер наклонный"],"tags":[],"equipmentKeys":["Тренажёр"],"measurementType":"reps"}'::jsonb),
('22222222-2222-2222-2222-222222222203'::uuid,'Жим гантелей лёжа','Жим гантелей лёжа','{"aliases":["жим гантелей горизонтально","dumbbell bench press"],"tags":[],"equipmentKeys":["Гантели"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000006'::uuid,'Жим гантелей лёжа на полу','Жим гантелей лёжа на полу','{"aliases":[],"tags":[],"equipmentKeys":["Гантели"],"measurementType":"reps"}'::jsonb),
('22222222-2222-2222-2222-222222222227'::uuid,'Жим гантелей на наклонной скамье','Жим гантелей на наклонной скамье','{"aliases":["наклонный жим гантелей"],"tags":[],"equipmentKeys":["Гантели"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000005'::uuid,'Жим гантелей на скамье с отрицательным наклоном','Жим гантелей на скамье с отрицательным наклоном','{"aliases":[],"tags":[],"equipmentKeys":["Гантели"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000014'::uuid,'Жим гантелей с прижатием друг к другу','Жим гантелей с прижатием друг к другу','{"aliases":["жим гантелей вместе","squeeze press"],"tags":[],"equipmentKeys":["Гантели"],"measurementType":"reps"}'::jsonb),
('22222222-2222-2222-2222-222222222205'::uuid,'Жим гантелей сидя','Жим гантелей над головой сидя','{"aliases":["Жим гантелей сидя","жим сидя гантели"],"tags":[],"equipmentKeys":["Гантели"],"measurementType":"reps","previousName":"Жим гантелей сидя"}'::jsonb),
('33333333-3333-4333-8333-000000000036'::uuid,'Жим гантелей сидя нейтральным хватом','Жим гантелей сидя нейтральным хватом','{"aliases":["параллельный жим гантелей сидя"],"tags":[],"equipmentKeys":["Гантели"],"measurementType":"reps"}'::jsonb),
('44444444-4444-4444-8444-000000000033'::uuid,'Жим гантели лёжа одной рукой','Жим гантели лёжа одной рукой','{"aliases":["Single Arm Dumbbell Bench Press"],"tags":[],"equipmentKeys":["Гантели"],"measurementType":"reps"}'::jsonb),
('44444444-4444-4444-8444-000000000053'::uuid,'Жим гири над головой','Жим гири над головой','{"aliases":["Kettlebell Overhead Press"],"tags":[],"equipmentKeys":["Гиря"],"measurementType":"reps"}'::jsonb),
('22222222-2222-2222-2222-222222222201'::uuid,'Жим лёжа','Жим штанги лёжа','{"aliases":["Жим лёжа","жим лежа штанга","bench press"],"tags":[],"equipmentKeys":["Штанга"],"measurementType":"reps","previousName":"Жим лёжа","groupKey":"60-74","groupTitle":"Жим штанги лёжа"}'::jsonb),
('44444444-4444-4444-8444-000000000045'::uuid,'Жим лэндмайн одной рукой','Жим лэндмайн одной рукой','{"aliases":["Single Arm Landmine Press"],"tags":[],"equipmentKeys":["Штанга"],"measurementType":"reps"}'::jsonb),
('22222222-2222-2222-2222-222222222202'::uuid,'Жим на наклонной скамье','Жим штанги на наклонной скамье','{"aliases":["Жим на наклонной скамье","наклонный жим штанги"],"tags":[],"equipmentKeys":["Штанга"],"measurementType":"reps","previousName":"Жим на наклонной скамье"}'::jsonb),
('33333333-3333-4333-8333-000000000082'::uuid,'Жим ногами горизонтальный','Жим ногами горизонтальный','{"aliases":["жим ногами сидя горизонтально","Жим ногами"],"tags":[],"equipmentKeys":["Тренажёр"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000083'::uuid,'Жим ногами одной ногой','Жим ногами одной ногой','{"aliases":["жим одной ногой","Жим ногами"],"tags":[],"equipmentKeys":["Тренажёр"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000009'::uuid,'Жим одной рукой в кроссовере','Жим одной рукой в кроссовере','{"aliases":[],"tags":[],"equipmentKeys":["Блочный тренажёр"],"measurementType":"reps"}'::jsonb),
('44444444-4444-4444-8444-000000000034'::uuid,'Жим одной рукой в тренажёре на грудь','Жим одной рукой в тренажёре на грудь','{"aliases":["Single Arm Machine Chest Press"],"tags":[],"equipmentKeys":["Тренажёр"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000039'::uuid,'Жим одной рукой на блоке вверх','Жим одной рукой на блоке вверх','{"aliases":[],"tags":[],"equipmentKeys":["Блочный тренажёр"],"measurementType":"reps"}'::jsonb),
('44444444-4444-4444-8444-000000000035'::uuid,'Жим от груди в петлях TRX','Жим от груди в петлях TRX','{"aliases":["TRX Chest Press","Suspension Chest Press"],"tags":[],"equipmentKeys":["Прочее оборудование"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000135'::uuid,'Жим Паллофа на коленях','Жим Паллофа на коленях','{"aliases":[],"tags":[],"equipmentKeys":["Блочный тренажёр"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000134'::uuid,'Жим Паллофа стоя','Жим Паллофа стоя','{"aliases":[],"tags":[],"equipmentKeys":["Блочный тренажёр"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000068'::uuid,'Жим узким хватом в Смите','Жим лёжа узким хватом в Смите','{"aliases":["Жим узким хватом в Смите","узкий жим смит"],"tags":[],"equipmentKeys":["Машина Смита"],"measurementType":"reps","previousName":"Жим узким хватом в Смите"}'::jsonb),
('33333333-3333-4333-8333-000000000007'::uuid,'Жим штанги лёжа в Смите','Жим штанги лёжа в Смите','{"aliases":["жим смита лежа"],"tags":[],"equipmentKeys":["Машина Смита"],"measurementType":"reps"}'::jsonb),
('44444444-4444-4444-8444-000000000059'::uuid,'Жим штанги лёжа узким хватом','Жим штанги лёжа узким хватом','{"aliases":["Close Grip Barbell Bench Press","узкий жим","жим на трицепс"],"tags":[],"equipmentKeys":["Штанга"],"measurementType":"reps","groupKey":"60-74","groupTitle":"Жим штанги лёжа"}'::jsonb),
('33333333-3333-4333-8333-000000000008'::uuid,'Жим штанги на наклонной скамье в Смите','Жим штанги на наклонной скамье в Смите','{"aliases":["наклонный жим смит"],"tags":[],"equipmentKeys":["Машина Смита"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000004'::uuid,'Жим штанги на скамье с отрицательным наклоном','Жим штанги на скамье с отрицательным наклоном','{"aliases":[],"tags":[],"equipmentKeys":["Штанга"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000108'::uuid,'Зашагивания на низкую платформу','Зашагивания на низкую платформу с гантелями','{"aliases":["Зашагивания на низкую платформу"],"tags":[],"equipmentKeys":["Гантели"],"measurementType":"reps","previousName":"Зашагивания на низкую платформу"}'::jsonb),
('22222222-2222-2222-2222-222222222232'::uuid,'Зашагивания на платформу','Зашагивания на платформу','{"aliases":["подъемы на тумбу","степ ап"],"tags":[],"equipmentKeys":["Собственный вес"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000120'::uuid,'Инверсия стопы на нижнем блоке','Инверсия стопы на нижнем блоке','{"aliases":[],"tags":[],"equipmentKeys":["Блочный тренажёр"],"measurementType":"reps"}'::jsonb),
('44444444-4444-4444-8444-000000000004'::uuid,'Испанские приседания с резинкой','Испанские приседания с резинкой','{"aliases":["Spanish Squat"],"tags":[],"equipmentKeys":["Резинка"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000125'::uuid,'Казачьи приседания','Казачьи приседания','{"aliases":[],"tags":[],"equipmentKeys":["Собственный вес"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000056'::uuid,'Концентрированные сгибания с гантелью','Концентрированные сгибания с гантелью','{"aliases":[],"tags":[],"equipmentKeys":["Гантели"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000012'::uuid,'Кроссовер сверху вниз','Сведение рук в кроссовере сверху вниз','{"aliases":["Кроссовер сверху вниз","кроссовер верхние блоки","кроссовер сверху","кроссовер"],"tags":[],"equipmentKeys":["Блочный тренажёр"],"measurementType":"reps","previousName":"Кроссовер сверху вниз"}'::jsonb),
('33333333-3333-4333-8333-000000000011'::uuid,'Кроссовер снизу вверх','Сведение рук в кроссовере снизу вверх','{"aliases":["Кроссовер снизу вверх","кроссовер нижние блоки","кроссовер снизу","кроссовер"],"tags":[],"equipmentKeys":["Блочный тренажёр"],"measurementType":"reps","previousName":"Кроссовер снизу вверх"}'::jsonb),
('33333333-3333-4333-8333-000000000010'::uuid,'Кроссовер стоя','Сведение рук в кроссовере стоя','{"aliases":["Кроссовер стоя","кроссовер","сведения в кроссовере"],"tags":[],"equipmentKeys":["Блочный тренажёр"],"measurementType":"reps","previousName":"Кроссовер стоя"}'::jsonb),
('33333333-3333-4333-8333-000000000074'::uuid,'Кубковые приседания','Кубковые приседания с гантелью','{"aliases":["Кубковые приседания","гоблет присед","goblet squat","гоблет"],"tags":[],"equipmentKeys":["Гантели"],"measurementType":"reps","previousName":"Кубковые приседания"}'::jsonb),
('33333333-3333-4333-8333-000000000151'::uuid,'Лёгкий бег на дорожке','Лёгкий бег на дорожке','{"aliases":[],"tags":[],"equipmentKeys":["Тренажёр"],"measurementType":"reps"}'::jsonb),
('44444444-4444-4444-8444-000000000051'::uuid,'Лопаточные отжимания','Лопаточные отжимания','{"aliases":["Scapular Push Up"],"tags":[],"equipmentKeys":["Собственный вес"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000035'::uuid,'Лопаточные подтягивания','Лопаточные подтягивания','{"aliases":[],"tags":[],"equipmentKeys":["Турник","Собственный вес"],"measurementType":"reps"}'::jsonb),
('44444444-4444-4444-8444-000000000023'::uuid,'Марш с резинкой на сгибатели бедра','Марш с резинкой на сгибатели бедра','{"aliases":["Banded Psoas March","Banded Hip Flexor March"],"tags":[],"equipmentKeys":["Резинка"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000042'::uuid,'Махи в стороны в тренажёре','Разведение рук в стороны в тренажёре','{"aliases":["Махи в стороны в тренажёре","махи тренажер"],"tags":[],"equipmentKeys":["Тренажёр"],"measurementType":"reps","previousName":"Махи в стороны в тренажёре"}'::jsonb),
('22222222-2222-2222-2222-222222222206'::uuid,'Махи гантелей в стороны','Махи гантелей в стороны','{"aliases":["махи на среднюю дельту","разведение гантелей в стороны"],"tags":[],"equipmentKeys":["Гантели"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000040'::uuid,'Махи гантелей в стороны сидя','Махи гантелей в стороны сидя','{"aliases":["махи сидя"],"tags":[],"equipmentKeys":["Гантели"],"measurementType":"reps"}'::jsonb),
('44444444-4444-4444-8444-000000000084'::uuid,'Махи гирей','Махи гирей','{"aliases":["Kettlebell Swing","свинг","свинги","свинги гирей","махи гири","кб свинг"],"tags":[],"equipmentKeys":["Гиря"],"measurementType":"reps"}'::jsonb),
('44444444-4444-4444-8444-000000000047'::uuid,'Махи на блоке из-за корпуса','Махи на блоке из-за корпуса','{"aliases":["Behind The Back Cable Lateral Raise"],"tags":[],"equipmentKeys":["Блочный тренажёр"],"measurementType":"reps"}'::jsonb),
('22222222-2222-2222-2222-222222222229'::uuid,'Махи на заднюю дельту','Разведение гантелей в наклоне на заднюю дельту','{"aliases":["Махи на заднюю дельту","махи в наклоне","разводка задняя дельта"],"tags":[],"equipmentKeys":["Гантели"],"measurementType":"reps","previousName":"Махи на заднюю дельту"}'::jsonb),
('33333333-3333-4333-8333-000000000041'::uuid,'Махи одной рукой на нижнем блоке','Махи одной рукой на нижнем блоке','{"aliases":["махи в кроссовере"],"tags":[],"equipmentKeys":["Блочный тренажёр"],"measurementType":"reps"}'::jsonb),
('44444444-4444-4444-8444-000000000002'::uuid,'Маятниковые приседания','Маятниковые приседания','{"aliases":["Pendulum Squat","маятник"],"tags":[],"equipmentKeys":["Тренажёр"],"measurementType":"reps"}'::jsonb),
('44444444-4444-4444-8444-000000000071'::uuid,'Медвежья планка','Медвежья планка','{"aliases":["Bear Plank"],"tags":[],"equipmentKeys":["Собственный вес"],"measurementType":"time"}'::jsonb),
('44444444-4444-4444-8444-000000000082'::uuid,'Медвежья ходьба','Медвежья ходьба','{"aliases":["Bear Crawl"],"tags":[],"equipmentKeys":["Собственный вес"],"measurementType":"reps"}'::jsonb),
('22222222-2222-2222-2222-222222222225'::uuid,'Мёртвая тяга','Тяга штанги на прямых ногах','{"aliases":["Мёртвая тяга","тяга прямые ноги","stiff leg deadlift"],"tags":[],"equipmentKeys":["Штанга"],"measurementType":"reps","previousName":"Мёртвая тяга"}'::jsonb),
('33333333-3333-4333-8333-000000000132'::uuid,'Мёртвый жук','Мёртвый жук','{"aliases":["dead bug"],"tags":[],"equipmentKeys":["Собственный вес"],"measurementType":"reps"}'::jsonb),
('22222222-2222-2222-2222-222222222222'::uuid,'Молотки','Молотковые сгибания рук с гантелями','{"aliases":["Молотки","молот","hammer curl"],"tags":[],"equipmentKeys":["Гантели"],"measurementType":"reps","previousName":"Молотки"}'::jsonb),
('44444444-4444-4444-8444-000000000055'::uuid,'Молотковые сгибания к противоположному плечу','Молотковые сгибания с гантелями к противоположному плечу','{"aliases":["Молотковые сгибания к противоположному плечу","Cross Body Hammer Curl"],"tags":[],"equipmentKeys":["Гантели"],"measurementType":"reps","previousName":"Молотковые сгибания к противоположному плечу"}'::jsonb),
('33333333-3333-4333-8333-000000000031'::uuid,'Низкая тяга в тренажёре','Низкая тяга в тренажёре','{"aliases":["low row"],"tags":[],"equipmentKeys":["Тренажёр"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000094'::uuid,'Нордические сгибания','Нордические сгибания','{"aliases":["нордик","скандинавские сгибания"],"tags":["Фиксатор стоп"],"equipmentKeys":["Собственный вес"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000043'::uuid,'Обратная бабочка','Обратная бабочка на заднюю дельту','{"aliases":["Обратная бабочка","реверс пек дек"],"tags":[],"equipmentKeys":["Тренажёр"],"measurementType":"reps","previousName":"Обратная бабочка"}'::jsonb),
('33333333-3333-4333-8333-000000000097'::uuid,'Обратная гиперэкстензия','Обратная гиперэкстензия','{"aliases":[],"tags":[],"equipmentKeys":["Тренажёр"],"measurementType":"reps"}'::jsonb),
('44444444-4444-4444-8444-000000000008'::uuid,'Обратные нордические разгибания','Обратные нордические разгибания','{"aliases":["Reverse Nordic Curl"],"tags":[],"equipmentKeys":["Собственный вес"],"measurementType":"reps"}'::jsonb),
('44444444-4444-4444-8444-000000000060'::uuid,'Обратные отжимания от скамьи','Обратные отжимания от скамьи','{"aliases":["Bench Dips"],"tags":["Скамья"],"equipmentKeys":["Собственный вес"],"measurementType":"reps"}'::jsonb),
('44444444-4444-4444-8444-000000000058'::uuid,'Обратные сгибания рук на блоке','Обратные сгибания рук на блоке','{"aliases":["Reverse Cable Curl"],"tags":[],"equipmentKeys":["Блочный тренажёр"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000059'::uuid,'Обратные сгибания рук со штангой','Обратные сгибания рук со штангой','{"aliases":["обратный подъем на бицепс"],"tags":[],"equipmentKeys":["Штанга"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000140'::uuid,'Обратные скручивания','Обратные скручивания','{"aliases":[],"tags":[],"equipmentKeys":["Собственный вес"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000117'::uuid,'Ослиные подъёмы на носки','Ослиные подъёмы на носки','{"aliases":["Подъёмы на носки"],"tags":[],"equipmentKeys":["Тренажёр"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000103'::uuid,'Отведение ног сидя в тренажёре','Отведение ног сидя в тренажёре','{"aliases":["разведение ног сидя","отведение бедер сидя"],"tags":[],"equipmentKeys":["Тренажёр"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000105'::uuid,'Отведение ноги в сторону в кроссовере','Отведение ноги в сторону в кроссовере','{"aliases":[],"tags":[],"equipmentKeys":["Блочный тренажёр"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000106'::uuid,'Отведение ноги лёжа на боку','Отведение ноги лёжа на боку','{"aliases":[],"tags":[],"equipmentKeys":["Собственный вес"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000104'::uuid,'Отведение ноги назад в кроссовере','Отведение ноги назад в кроссовере','{"aliases":["кикбэк на ягодицы","мах назад блок"],"tags":[],"equipmentKeys":["Блочный тренажёр"],"measurementType":"reps"}'::jsonb),
('44444444-4444-4444-8444-000000000020'::uuid,'Отведение ноги стоя с резинкой','Отведение ноги стоя с резинкой','{"aliases":["Standing Band Hip Abduction"],"tags":[],"equipmentKeys":["Резинка"],"measurementType":"reps"}'::jsonb),
('22222222-2222-2222-2222-222222222226'::uuid,'Отжимания на брусьях','Отжимания на брусьях','{"aliases":["брусья","dips"],"tags":[],"equipmentKeys":["Брусья"],"measurementType":"reps"}'::jsonb),
('22222222-2222-2222-2222-222222222235'::uuid,'Отжимания на брусьях в гравитроне','Отжимания на брусьях в гравитроне','{"aliases":["брусья с противовесом"],"tags":[],"equipmentKeys":["Тренажёр","Брусья"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000015'::uuid,'Отжимания от возвышения','Отжимания от возвышения','{"aliases":[],"tags":["Возвышение"],"equipmentKeys":["Собственный вес"],"measurementType":"reps"}'::jsonb),
('44444444-4444-4444-8444-000000000028'::uuid,'Отжимания от пола','Отжимания от пола','{"aliases":["Push Up","Push-Up"],"tags":[],"equipmentKeys":["Собственный вес"],"measurementType":"reps"}'::jsonb),
('44444444-4444-4444-8444-000000000029'::uuid,'Отжимания с колен','Отжимания с колен','{"aliases":["Knee Push Up","Modified Push Up"],"tags":[],"equipmentKeys":["Собственный вес"],"measurementType":"reps"}'::jsonb),
('44444444-4444-4444-8444-000000000030'::uuid,'Отжимания с ногами на возвышении','Отжимания с ногами на возвышении','{"aliases":["Decline Push Up","Feet Elevated Push Up"],"tags":["Возвышение"],"equipmentKeys":["Собственный вес"],"measurementType":"reps"}'::jsonb),
('44444444-4444-4444-8444-000000000046'::uuid,'Отжимания уголком','Отжимания уголком','{"aliases":["Pike Push Up"],"tags":[],"equipmentKeys":["Собственный вес"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000069'::uuid,'Отжимания узким хватом от возвышения','Отжимания узким хватом от возвышения','{"aliases":[],"tags":["Возвышение"],"equipmentKeys":["Собственный вес"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000058'::uuid,'Паучьи сгибания с гантелями','Паучьи сгибания с гантелями','{"aliases":[],"tags":[],"equipmentKeys":["Гантели"],"measurementType":"reps"}'::jsonb),
('44444444-4444-4444-8444-000000000056'::uuid,'Паучьи сгибания со штангой','Паучьи сгибания со штангой','{"aliases":["Barbell Spider Curl"],"tags":[],"equipmentKeys":["Штанга"],"measurementType":"reps"}'::jsonb),
('44444444-4444-4444-8444-000000000076'::uuid,'Переноска гантели над головой','Переноска гантели над головой','{"aliases":["Dumbbell Overhead Carry","Waiter Carry"],"tags":[],"equipmentKeys":["Гантели"],"measurementType":"reps"}'::jsonb),
('44444444-4444-4444-8444-000000000077'::uuid,'Переноска гири у груди','Переноска гири у груди','{"aliases":["Kettlebell Front Rack Carry"],"tags":[],"equipmentKeys":["Гиря"],"measurementType":"reps"}'::jsonb),
('44444444-4444-4444-8444-000000000075'::uuid,'Переноска чемодана','Переноска чемодана','{"aliases":["Suitcase Carry"],"tags":[],"equipmentKeys":["Гантели"],"measurementType":"reps"}'::jsonb),
('44444444-4444-4444-8444-000000000070'::uuid,'Планка на локтях','Планка на локтях','{"aliases":["Forearm Plank","Elbow Plank","планка на предплечьях"],"tags":[],"equipmentKeys":["Собственный вес"],"measurementType":"time"}'::jsonb),
('33333333-3333-4333-8333-000000000129'::uuid,'Планка на прямых руках','Планка на прямых руках','{"aliases":[],"tags":[],"equipmentKeys":["Собственный вес"],"measurementType":"time"}'::jsonb),
('44444444-4444-4444-8444-000000000072'::uuid,'Планка с движением корпуса назад','Планка с движением корпуса назад','{"aliases":["Body Saw Plank","Body Saw"],"tags":[],"equipmentKeys":["Собственный вес"],"measurementType":"reps"}'::jsonb),
('22222222-2222-2222-2222-222222222220'::uuid,'Подтягивания','Подтягивания','{"aliases":["подтягивания турник","pull up"],"tags":["Турник"],"equipmentKeys":["Турник","Собственный вес"],"measurementType":"reps"}'::jsonb),
('22222222-2222-2222-2222-222222222234'::uuid,'Подтягивания в гравитроне','Подтягивания в гравитроне','{"aliases":["подтягивания с противовесом"],"tags":[],"equipmentKeys":["Тренажёр"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000025'::uuid,'Подтягивания нейтральным хватом','Подтягивания нейтральным хватом','{"aliases":["подтягивания параллельный хват"],"tags":["Турник"],"equipmentKeys":["Турник","Собственный вес"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000026'::uuid,'Подтягивания обратным хватом','Подтягивания обратным хватом','{"aliases":["подтягивания снизу","chin up"],"tags":["Турник"],"equipmentKeys":["Турник","Собственный вес"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000047'::uuid,'Подъём гантелей перед собой поочерёдно','Подъём гантелей перед собой поочерёдно','{"aliases":[],"tags":[],"equipmentKeys":["Гантели"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000046'::uuid,'Подъём гантелей перед собой сидя','Подъём гантелей перед собой сидя','{"aliases":[],"tags":[],"equipmentKeys":["Гантели"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000143'::uuid,'Подъём коленей в висе','Подъём коленей в висе','{"aliases":[],"tags":["Турник"],"equipmentKeys":["Собственный вес"],"measurementType":"reps"}'::jsonb),
('44444444-4444-4444-8444-000000000026'::uuid,'Подъём на носок сидя одной ногой с гантелью','Подъём на носок сидя одной ногой с гантелью','{"aliases":["Single Leg Seated Calf Raise","Подъёмы на носки"],"tags":[],"equipmentKeys":["Гантели"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000164'::uuid,'Подъём плеч лёжа грудью на скамье','Подъём плеч лёжа грудью на скамье','{"aliases":[],"tags":[],"equipmentKeys":["Гантели"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000144'::uuid,'Подъём прямых ног в висе','Подъём прямых ног в висе','{"aliases":[],"tags":["Турник"],"equipmentKeys":["Собственный вес"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000142'::uuid,'Подъём прямых ног лёжа','Подъём прямых ног лёжа','{"aliases":[],"tags":[],"equipmentKeys":["Собственный вес"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000141'::uuid,'Подъём согнутых ног лёжа','Подъём согнутых ног лёжа','{"aliases":[],"tags":[],"equipmentKeys":["Собственный вес"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000115'::uuid,'Подъёмы на носки в жиме ногами','Подъёмы на носки в жиме ногами','{"aliases":["икры в жиме ногами","Подъёмы на носки"],"tags":[],"equipmentKeys":["Тренажёр"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000114'::uuid,'Подъёмы на носки в Смите','Подъёмы на носки в Смите','{"aliases":["икры смит","Подъёмы на носки"],"tags":[],"equipmentKeys":["Машина Смита"],"measurementType":"reps"}'::jsonb),
('22222222-2222-2222-2222-222222222228'::uuid,'Подъёмы на носки сидя','Подъёмы на носки сидя в тренажёре','{"aliases":["Подъёмы на носки сидя","икры сидя","Подъёмы на носки"],"tags":[],"equipmentKeys":["Тренажёр"],"measurementType":"reps","previousName":"Подъёмы на носки сидя"}'::jsonb),
('44444444-4444-4444-8444-000000000025'::uuid,'Подъёмы на носки сидя в Смите','Подъёмы на носки сидя в Смите','{"aliases":["Smith Seated Calf Raise","Подъёмы на носки"],"tags":[],"equipmentKeys":["Машина Смита"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000113'::uuid,'Подъёмы на носки стоя в тренажёре','Подъёмы на носки стоя в тренажёре','{"aliases":["икры стоя","Подъёмы на носки"],"tags":[],"equipmentKeys":["Тренажёр"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000116'::uuid,'Подъёмы на носок одной ногой','Подъёмы на носок одной ногой','{"aliases":["Подъёмы на носки"],"tags":[],"equipmentKeys":["Собственный вес"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000118'::uuid,'Подъёмы носков сидя','Подъёмы носков сидя','{"aliases":[],"tags":[],"equipmentKeys":["Собственный вес"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000119'::uuid,'Подъёмы носков у стены','Подъёмы носков у стены','{"aliases":[],"tags":[],"equipmentKeys":["Собственный вес"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000075'::uuid,'Полуприседы с собственным весом','Полуприседы с собственным весом','{"aliases":[],"tags":[],"equipmentKeys":["Собственный вес"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000121'::uuid,'Приведение ног сидя в тренажёре','Приведение ног сидя в тренажёре','{"aliases":["сведение ног сидя"],"tags":[],"equipmentKeys":["Тренажёр"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000122'::uuid,'Приведение ноги в кроссовере','Приведение ноги в кроссовере','{"aliases":[],"tags":[],"equipmentKeys":["Блочный тренажёр"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000123'::uuid,'Приведение ноги лёжа на боку','Приведение ноги лёжа на боку','{"aliases":[],"tags":[],"equipmentKeys":["Собственный вес"],"measurementType":"reps"}'::jsonb),
('44444444-4444-4444-8444-000000000005'::uuid,'Приседания «пистолет»','Приседания «пистолет»','{"aliases":["Pistol Squat","Single Leg Squat"],"tags":[],"equipmentKeys":["Собственный вес"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000076'::uuid,'Приседания на стул','Приседания на стул','{"aliases":[],"tags":["Стул"],"equipmentKeys":["Собственный вес"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000073'::uuid,'Приседания на ящик','Приседания со штангой на ящик','{"aliases":["Приседания на ящик"],"tags":[],"equipmentKeys":["Штанга"],"measurementType":"reps","previousName":"Приседания на ящик"}'::jsonb),
('44444444-4444-4444-8444-000000000001'::uuid,'Приседания с поясом','Приседания с поясом','{"aliases":["Belt Squat","белт скват"],"tags":[],"equipmentKeys":["Тренажёр"],"measurementType":"reps"}'::jsonb),
('22222222-2222-2222-2222-222222222209'::uuid,'Приседания со штангой','Приседания со штангой','{"aliases":["присед штанга"],"tags":[],"equipmentKeys":["Штанга"],"measurementType":"reps"}'::jsonb),
('44444444-4444-4444-8444-000000000065'::uuid,'Пронация и супинация предплечья с гантелью','Пронация и супинация предплечья с гантелью','{"aliases":["Dumbbell Forearm Pronation Supination"],"tags":[],"equipmentKeys":["Гантели"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000158'::uuid,'Прыжки на скакалке','Прыжки на скакалке','{"aliases":[],"tags":["Скакалка"],"equipmentKeys":["Собственный вес"],"measurementType":"reps"}'::jsonb),
('44444444-4444-4444-8444-000000000096'::uuid,'Прыжки на тумбу','Прыжки на тумбу','{"aliases":["Box Jump"],"tags":["Тумба"],"equipmentKeys":["Собственный вес"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000024'::uuid,'Пуловер в тренажёре','Пуловер в тренажёре','{"aliases":["пулловер тренажер"],"tags":[],"equipmentKeys":["Тренажёр"],"measurementType":"reps"}'::jsonb),
('44444444-4444-4444-8444-000000000040'::uuid,'Пуловер с гантелью','Пуловер с гантелью','{"aliases":["Dumbbell Pullover","пулловер гантель"],"tags":[],"equipmentKeys":["Гантели"],"measurementType":"reps"}'::jsonb),
('44444444-4444-4444-8444-000000000031'::uuid,'Разведение гантелей лёжа','Разведение гантелей лёжа','{"aliases":["Dumbbell Fly","Dumbbell Chest Fly","разводка лёжа"],"tags":[],"equipmentKeys":["Гантели"],"measurementType":"reps"}'::jsonb),
('44444444-4444-4444-8444-000000000049'::uuid,'Разведение резинки перед собой','Разведение резинки перед собой','{"aliases":["Band Pull Apart"],"tags":[],"equipmentKeys":["Резинка"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000044'::uuid,'Разведение рук на блоках на заднюю дельту','Разведение рук на блоках на заднюю дельту','{"aliases":[],"tags":[],"equipmentKeys":["Блочный тренажёр"],"measurementType":"reps"}'::jsonb),
('44444444-4444-4444-8444-000000000017'::uuid,'Разгибание бедра на четвереньках с резинкой','Разгибание бедра на четвереньках с резинкой','{"aliases":["Banded Donkey Kick"],"tags":[],"equipmentKeys":["Резинка"],"measurementType":"reps"}'::jsonb),
('44444444-4444-4444-8444-000000000062'::uuid,'Разгибание гантели из-за головы двумя руками','Разгибание гантели из-за головы двумя руками','{"aliases":["Two Hand Dumbbell Overhead Triceps Extension","французский жим гантель двумя руками"],"tags":[],"equipmentKeys":["Гантели"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000063'::uuid,'Разгибание руки на блоке одной рукой','Разгибание одной руки на блоке на трицепс','{"aliases":["Разгибание руки на блоке одной рукой","трицепс одной рукой на блоке","Разгибания на блоке","разгибание на трицепс","трицепс на блоке"],"tags":[],"equipmentKeys":["Блочный тренажёр"],"measurementType":"reps","previousName":"Разгибание руки на блоке одной рукой"}'::jsonb),
('44444444-4444-4444-8444-000000000061'::uuid,'Разгибание руки с гантелью в наклоне','Разгибание руки с гантелью в наклоне','{"aliases":["Dumbbell Triceps Kickback"],"tags":[],"equipmentKeys":["Гантели"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000067'::uuid,'Разгибание руки с гантелью из-за головы сидя','Разгибание руки с гантелью из-за головы сидя','{"aliases":[],"tags":[],"equipmentKeys":["Гантели"],"measurementType":"reps"}'::jsonb),
('44444444-4444-4444-8444-000000000064'::uuid,'Разгибания кистей со штангой','Разгибания кистей со штангой','{"aliases":["Reverse Barbell Wrist Curl","Barbell Wrist Extension"],"tags":[],"equipmentKeys":["Штанга"],"measurementType":"reps"}'::jsonb),
('22222222-2222-2222-2222-222222222214'::uuid,'Разгибания ног','Разгибания ног в тренажёре','{"aliases":["Разгибания ног","разгибание ног сидя"],"tags":[],"equipmentKeys":["Тренажёр"],"measurementType":"reps","previousName":"Разгибания ног"}'::jsonb),
('33333333-3333-4333-8333-000000000084'::uuid,'Разгибания ног поочерёдно','Поочерёдные разгибания ног в тренажёре','{"aliases":["Разгибания ног поочерёдно"],"tags":[],"equipmentKeys":["Тренажёр"],"measurementType":"reps","previousName":"Разгибания ног поочерёдно"}'::jsonb),
('44444444-4444-4444-8444-000000000093'::uuid,'Разгибания рук в петлях TRX','Разгибания рук в петлях TRX','{"aliases":["TRX Triceps Extension","Suspension Triceps Extension"],"tags":[],"equipmentKeys":["Прочее оборудование"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000070'::uuid,'Разгибания рук в тренажёре','Разгибания рук в тренажёре','{"aliases":[],"tags":[],"equipmentKeys":["Тренажёр"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000064'::uuid,'Разгибания рук из-за головы с канатом','Разгибания рук из-за головы с канатом','{"aliases":["трицепс канат из-за головы","французский жим канат","разгибание на трицепс"],"tags":[],"equipmentKeys":["Блочный тренажёр"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000062'::uuid,'Разгибания рук на блоке обратным хватом','Разгибания рук на блоке обратным хватом','{"aliases":["трицепс обратный хват","Разгибания на блоке","разгибание на трицепс","трицепс на блоке"],"tags":[],"equipmentKeys":["Блочный тренажёр"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000061'::uuid,'Разгибания рук на блоке с канатом','Разгибание рук на блоке с канатной рукоятью','{"aliases":["Разгибания рук на блоке с канатом","трицепс канат вниз","трицепс канат","разгибание на трицепс с канатом","разгибание с веревкой","Разгибания на блоке","разгибание на трицепс","трицепс на блоке"],"tags":[],"equipmentKeys":["Блочный тренажёр"],"measurementType":"reps","previousName":"Разгибания рук на блоке с канатом"}'::jsonb),
('33333333-3333-4333-8333-000000000107'::uuid,'Ракушка лёжа на боку','Ракушка лёжа на боку','{"aliases":[],"tags":[],"equipmentKeys":["Собственный вес"],"measurementType":"reps"}'::jsonb),
('22222222-2222-2222-2222-222222222212'::uuid,'Румынская тяга','Румынская тяга со штангой','{"aliases":["Румынская тяга","румынка штанга","rdl штанга","barbell rdl","rdl","румынка","romanian deadlift","румынская штанга"],"tags":[],"equipmentKeys":["Штанга"],"measurementType":"reps","previousName":"Румынская тяга"}'::jsonb),
('33333333-3333-4333-8333-000000000091'::uuid,'Румынская тяга в Смите','Румынская тяга в Смите','{"aliases":["румынка смит","rdl смит","rdl","румынка","romanian deadlift"],"tags":[],"equipmentKeys":["Машина Смита"],"measurementType":"reps"}'::jsonb),
('44444444-4444-4444-8444-000000000011'::uuid,'Румынская тяга на нижнем блоке','Румынская тяга на нижнем блоке','{"aliases":["Cable Romanian Deadlift","Cable RDL","румынка блок","rdl блок","rdl","румынка","romanian deadlift"],"tags":[],"equipmentKeys":["Блочный тренажёр"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000090'::uuid,'Румынская тяга на одной ноге','Румынская тяга на одной ноге с гантелями','{"aliases":["Румынская тяга на одной ноге","румынка одна нога","single leg rdl","rdl","румынка","romanian deadlift"],"tags":[],"equipmentKeys":["Гантели"],"measurementType":"reps","previousName":"Румынская тяга на одной ноге"}'::jsonb),
('33333333-3333-4333-8333-000000000089'::uuid,'Румынская тяга с гантелями','Румынская тяга с гантелями','{"aliases":["румынка гантели","rdl гантели","rdl","румынка","romanian deadlift"],"tags":[],"equipmentKeys":["Гантели"],"measurementType":"reps"}'::jsonb),
('44444444-4444-4444-8444-000000000078'::uuid,'Русские скручивания','Русские скручивания','{"aliases":["Russian Twist"],"tags":[],"equipmentKeys":["Собственный вес"],"measurementType":"reps"}'::jsonb),
('44444444-4444-4444-8444-000000000086'::uuid,'Рывок гири','Рывок гири','{"aliases":["Kettlebell Snatch"],"tags":[],"equipmentKeys":["Гиря"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000154'::uuid,'Сайклинг с низким сопротивлением','Сайклинг с низким сопротивлением','{"aliases":[],"tags":[],"equipmentKeys":["Тренажёр"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000165'::uuid,'Сведение лопаток в тренажёре','Сведение лопаток в тренажёре','{"aliases":[],"tags":[],"equipmentKeys":["Тренажёр"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000128'::uuid,'Сведение ног с мячом лёжа','Сведение ног с мячом лёжа','{"aliases":[],"tags":["Мяч"],"equipmentKeys":["Собственный вес"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000013'::uuid,'Сведение рук в тренажёре бабочка','Сведение рук в тренажёре «Бабочка»','{"aliases":["Сведение рук в тренажёре бабочка","бабочка","пек дек","pec deck"],"tags":[],"equipmentKeys":["Тренажёр"],"measurementType":"reps","previousName":"Сведение рук в тренажёре бабочка"}'::jsonb),
('44444444-4444-4444-8444-000000000032'::uuid,'Сведение рук на блоках лёжа','Сведение рук на блоках лёжа','{"aliases":["Lying Cable Fly"],"tags":[],"equipmentKeys":["Блочный тренажёр"],"measurementType":"reps"}'::jsonb),
('44444444-4444-4444-8444-000000000022'::uuid,'Сгибание бедра на нижнем блоке','Сгибание бедра на нижнем блоке','{"aliases":["Cable Hip Flexion"],"tags":[],"equipmentKeys":["Блочный тренажёр"],"measurementType":"reps"}'::jsonb),
('44444444-4444-4444-8444-000000000014'::uuid,'Сгибание ног лёжа с резинкой','Сгибание ног лёжа с резинкой','{"aliases":["Banded Lying Leg Curl"],"tags":[],"equipmentKeys":["Резинка"],"measurementType":"reps"}'::jsonb),
('44444444-4444-4444-8444-000000000013'::uuid,'Сгибание ноги на нижнем блоке лёжа','Сгибание ноги на нижнем блоке лёжа','{"aliases":["Lying Cable Leg Curl"],"tags":[],"equipmentKeys":["Блочный тренажёр"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000088'::uuid,'Сгибание ноги стоя в тренажёре','Сгибание ноги стоя в тренажёре','{"aliases":["сгибание ног стоя","Сгибания ног"],"tags":[],"equipmentKeys":["Тренажёр"],"measurementType":"reps"}'::jsonb),
('22222222-2222-2222-2222-222222222223'::uuid,'Сгибание рук с гантелями (супинация)','Сгибание рук с гантелями (супинация)','{"aliases":["бицепс гантели супинация"],"tags":[],"equipmentKeys":["Гантели"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000060'::uuid,'Сгибания Зоттмана','Сгибания Зоттмана','{"aliases":[],"tags":[],"equipmentKeys":["Гантели"],"measurementType":"reps"}'::jsonb),
('44444444-4444-4444-8444-000000000063'::uuid,'Сгибания кистей со штангой','Сгибания кистей со штангой','{"aliases":["Barbell Wrist Curl"],"tags":[],"equipmentKeys":["Штанга"],"measurementType":"reps"}'::jsonb),
('44444444-4444-4444-8444-000000000094'::uuid,'Сгибания ног в петлях TRX','Сгибания ног в петлях TRX','{"aliases":["TRX Hamstring Curl","Suspension Leg Curl"],"tags":[],"equipmentKeys":["Прочее оборудование"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000086'::uuid,'Сгибания ног лёжа','Сгибание ног лёжа в тренажёре','{"aliases":["Сгибания ног лёжа","сгибание ног лёжа","сгибание голени лежа","lying leg curl","Сгибания ног"],"tags":[],"equipmentKeys":["Тренажёр"],"measurementType":"reps","previousName":"Сгибания ног лёжа"}'::jsonb),
('33333333-3333-4333-8333-000000000096'::uuid,'Сгибания ног на скользящей опоре','Сгибания ног на скользящей опоре','{"aliases":[],"tags":["Скользящая опора"],"equipmentKeys":["Собственный вес"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000095'::uuid,'Сгибания ног с фитболом','Сгибания ног с фитболом','{"aliases":[],"tags":["Фитбол"],"equipmentKeys":["Собственный вес"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000087'::uuid,'Сгибания ног сидя','Сгибание ног сидя в тренажёре','{"aliases":["Сгибания ног сидя","сгибание ног сидя","сгибание голени сидя","seated leg curl","Сгибания ног"],"tags":[],"equipmentKeys":["Тренажёр"],"measurementType":"reps","previousName":"Сгибания ног сидя"}'::jsonb),
('44444444-4444-4444-8444-000000000092'::uuid,'Сгибания рук в петлях TRX','Сгибания рук в петлях TRX','{"aliases":["TRX Biceps Curl","Suspension Biceps Curl"],"tags":[],"equipmentKeys":["Прочее оборудование"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000053'::uuid,'Сгибания рук в тренажёре','Сгибания рук в тренажёре','{"aliases":["бицепс машина"],"tags":[],"equipmentKeys":["Тренажёр"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000057'::uuid,'Сгибания рук на наклонной скамье','Сгибания рук с гантелями на наклонной скамье','{"aliases":["Сгибания рук на наклонной скамье"],"tags":[],"equipmentKeys":["Гантели"],"measurementType":"reps","previousName":"Сгибания рук на наклонной скамье"}'::jsonb),
('33333333-3333-4333-8333-000000000054'::uuid,'Сгибания рук на нижнем блоке','Сгибания рук на нижнем блоке','{"aliases":["бицепс блок"],"tags":[],"equipmentKeys":["Блочный тренажёр"],"measurementType":"reps"}'::jsonb),
('44444444-4444-4444-8444-000000000057'::uuid,'Сгибания рук на скамье Скотта с блоком','Сгибания рук на скамье Скотта с блоком','{"aliases":["Cable Preacher Curl","скотт блок","скотт","preacher curl"],"tags":[],"equipmentKeys":["Блочный тренажёр"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000052'::uuid,'Сгибания рук на скамье Скотта с гантелью','Сгибания рук на скамье Скотта с гантелью','{"aliases":["скотт гантель","скотт","preacher curl"],"tags":[],"equipmentKeys":["Гантели"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000051'::uuid,'Сгибания рук на скамье Скотта со штангой','Сгибания рук на скамье Скотта со штангой','{"aliases":["скотт штанга","скотт","preacher curl"],"tags":[],"equipmentKeys":["Штанга"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000055'::uuid,'Сгибания рук с канатом на блоке','Сгибания рук с канатом на блоке','{"aliases":["молотки канат"],"tags":[],"equipmentKeys":["Блочный тренажёр"],"measurementType":"reps"}'::jsonb),
('22222222-2222-2222-2222-222222222221'::uuid,'Сгибания рук со штангой','Сгибания рук со штангой','{"aliases":["подъем штанги на бицепс"],"tags":[],"equipmentKeys":["Штанга"],"measurementType":"reps"}'::jsonb),
('44444444-4444-4444-8444-000000000003'::uuid,'Сисси-приседания','Сисси-приседания','{"aliases":["Sissy Squat"],"tags":[],"equipmentKeys":["Собственный вес"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000138'::uuid,'Скручивания в тренажёре','Скручивания в тренажёре','{"aliases":[],"tags":[],"equipmentKeys":["Тренажёр"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000139'::uuid,'Скручивания на верхнем блоке','Скручивания на верхнем блоке','{"aliases":["молитва на блоке"],"tags":[],"equipmentKeys":["Блочный тренажёр"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000137'::uuid,'Скручивания на полу','Скручивания на полу','{"aliases":[],"tags":[],"equipmentKeys":["Собственный вес"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000078'::uuid,'Сплит-приседания в Смите','Сплит-приседания в Смите','{"aliases":[],"tags":[],"equipmentKeys":["Машина Смита"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000077'::uuid,'Сплит-приседания на месте','Сплит-приседания с гантелями на месте','{"aliases":["Сплит-приседания на месте"],"tags":[],"equipmentKeys":["Гантели"],"measurementType":"reps","previousName":"Сплит-приседания на месте"}'::jsonb),
('44444444-4444-4444-8444-000000000007'::uuid,'Сплит-приседания с передней ногой на возвышении','Сплит-приседания с гантелями с передней ногой на возвышении','{"aliases":["Сплит-приседания с передней ногой на возвышении","Front Foot Elevated Split Squat"],"tags":[],"equipmentKeys":["Гантели"],"measurementType":"reps","previousName":"Сплит-приседания с передней ногой на возвышении"}'::jsonb),
('33333333-3333-4333-8333-000000000152'::uuid,'Спринт на дорожке','Спринт на дорожке','{"aliases":[],"tags":[],"equipmentKeys":["Тренажёр"],"measurementType":"reps"}'::jsonb),
('44444444-4444-4444-8444-000000000006'::uuid,'Спуск с платформы одной ногой','Спуск с платформы одной ногой','{"aliases":["Step Down","Single Leg Step Down"],"tags":[],"equipmentKeys":["Собственный вес"],"measurementType":"reps"}'::jsonb),
('22222222-2222-2222-2222-222222222216'::uuid,'Становая тяга','Становая тяга со штангой','{"aliases":["Становая тяга","становая","deadlift"],"tags":[],"equipmentKeys":["Штанга"],"measurementType":"reps","previousName":"Становая тяга"}'::jsonb),
('44444444-4444-4444-8444-000000000010'::uuid,'Становая тяга с гирей','Становая тяга с гирей','{"aliases":["Kettlebell Deadlift"],"tags":[],"equipmentKeys":["Гиря"],"measurementType":"reps"}'::jsonb),
('44444444-4444-4444-8444-000000000009'::uuid,'Становая тяга с трэп-грифом','Становая тяга с трэп-грифом','{"aliases":["Trap Bar Deadlift","Hex Bar Deadlift","трап гриф","гекс гриф"],"tags":[],"equipmentKeys":["Штанга"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000111'::uuid,'Становая тяга сумо','Становая тяга сумо со штангой','{"aliases":["Становая тяга сумо","становая сумо"],"tags":[],"equipmentKeys":["Штанга"],"measurementType":"reps","previousName":"Становая тяга сумо"}'::jsonb),
('33333333-3333-4333-8333-000000000157'::uuid,'Степпер','Степпер','{"aliases":[],"tags":[],"equipmentKeys":["Тренажёр"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000126'::uuid,'Сумо-приседания в Смите','Сумо-приседания в Смите','{"aliases":[],"tags":[],"equipmentKeys":["Машина Смита"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000110'::uuid,'Сумо-приседания с гантелью','Приседания сумо с гантелью','{"aliases":["Сумо-приседания с гантелью"],"tags":[],"equipmentKeys":["Гантели"],"measurementType":"reps","previousName":"Сумо-приседания с гантелью"}'::jsonb),
('44444444-4444-4444-8444-000000000089'::uuid,'Толкание саней','Толкание саней','{"aliases":["Sled Push","Prowler Push"],"tags":[],"equipmentKeys":["Прочее оборудование"],"measurementType":"reps"}'::jsonb),
('44444444-4444-4444-8444-000000000083'::uuid,'Турецкий подъём','Турецкий подъём','{"aliases":["Turkish Get Up"],"tags":[],"equipmentKeys":["Гиря"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000033'::uuid,'Тяга блока к поясу узким параллельным хватом','Тяга блока к поясу узким параллельным хватом','{"aliases":["тяга нижнего блока узкий хват"],"tags":[],"equipmentKeys":["Блочный тренажёр"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000034'::uuid,'Тяга блока к поясу широким хватом','Тяга блока к поясу широким хватом','{"aliases":["тяга нижнего блока широкий хват"],"tags":[],"equipmentKeys":["Блочный тренажёр"],"measurementType":"reps","groupKey":"36-242","groupTitle":"Горизонтальная тяга блока"}'::jsonb),
('33333333-3333-4333-8333-000000000020'::uuid,'Тяга верхнего блока нейтральным хватом','Тяга верхнего блока нейтральным хватом','{"aliases":["верхний блок параллельный хват","вертикальная тяга","тяга вертикальная"],"tags":[],"equipmentKeys":["Блочный тренажёр"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000021'::uuid,'Тяга верхнего блока обратным хватом','Тяга верхнего блока обратным хватом','{"aliases":["верхний блок обратный хват","вертикальная тяга","тяга вертикальная"],"tags":[],"equipmentKeys":["Блочный тренажёр"],"measurementType":"reps"}'::jsonb),
('44444444-4444-4444-8444-000000000036'::uuid,'Тяга верхнего блока одной рукой','Тяга верхнего блока одной рукой','{"aliases":["Single Arm Lat Pulldown","вертикальная тяга","тяга вертикальная"],"tags":[],"equipmentKeys":["Блочный тренажёр"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000022'::uuid,'Тяга верхнего блока широким хватом к груди','Тяга верхнего блока широким хватом к груди','{"aliases":["верхний блок широкий хват","вертикальная тяга","тяга вертикальная"],"tags":[],"equipmentKeys":["Блочный тренажёр"],"measurementType":"reps","groupKey":"16-246","groupTitle":"Вертикальная тяга верхнего блока"}'::jsonb),
('22222222-2222-2222-2222-222222222230'::uuid,'Тяга гантелей в наклоне на спину','Тяга гантели одной рукой с опорой на скамью','{"aliases":["Тяга гантелей в наклоне на спину","тяга одной гантели к поясу"],"tags":[],"equipmentKeys":["Гантели"],"measurementType":"reps","previousName":"Тяга гантелей в наклоне на спину"}'::jsonb),
('33333333-3333-4333-8333-000000000017'::uuid,'Тяга гантелей лёжа грудью на наклонной скамье','Тяга гантелей лёжа грудью на наклонной скамье','{"aliases":[],"tags":[],"equipmentKeys":["Гантели"],"measurementType":"reps"}'::jsonb),
('44444444-4444-4444-8444-000000000048'::uuid,'Тяга гантелей на заднюю дельту','Тяга гантелей на заднюю дельту','{"aliases":["Dumbbell Rear Delt Row"],"tags":[],"equipmentKeys":["Гантели"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000019'::uuid,'Тяга горизонтального блока одной рукой','Тяга горизонтального блока одной рукой','{"aliases":["горизонтальная тяга","тяга горизонтальная"],"tags":[],"equipmentKeys":["Блочный тренажёр"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000018'::uuid,'Тяга горизонтального блока с упором грудью','Тяга горизонтального блока с упором грудью','{"aliases":["горизонтальная тяга","тяга горизонтальная"],"tags":[],"equipmentKeys":["Блочный тренажёр"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000032'::uuid,'Тяга каната к груди сидя','Тяга каната к груди сидя','{"aliases":["тяга веревки сидя"],"tags":[],"equipmentKeys":["Блочный тренажёр"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000045'::uuid,'Тяга каната к лицу','Тяга каната к лицу','{"aliases":["фейс пул","face pull","тяга к лицу"],"tags":[],"equipmentKeys":["Блочный тренажёр"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000112'::uuid,'Тяга каната между ног','Тяга каната между ног','{"aliases":["пул тру","pull through"],"tags":[],"equipmentKeys":["Блочный тренажёр"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000029'::uuid,'Тяга лэндмайн одной рукой','Тяга лэндмайн одной рукой','{"aliases":[],"tags":[],"equipmentKeys":["Штанга"],"measurementType":"reps"}'::jsonb),
('44444444-4444-4444-8444-000000000039'::uuid,'Тяга одной рукой в тренажёре','Тяга одной рукой в тренажёре','{"aliases":["Single Arm Machine Row"],"tags":[],"equipmentKeys":["Тренажёр"],"measurementType":"reps"}'::jsonb),
('44444444-4444-4444-8444-000000000037'::uuid,'Тяга Пендли','Тяга Пендли','{"aliases":["Pendlay Row"],"tags":[],"equipmentKeys":["Штанга"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000023'::uuid,'Тяга прямыми руками на блоке','Тяга прямыми руками на блоке','{"aliases":["пуловер на блоке","тяга блока прямыми руками"],"tags":[],"equipmentKeys":["Блочный тренажёр"],"measurementType":"reps"}'::jsonb),
('44444444-4444-4444-8444-000000000044'::uuid,'Тяга прямыми руками с резинкой','Тяга прямыми руками с резинкой','{"aliases":["Band Straight Arm Pulldown"],"tags":[],"equipmentKeys":["Резинка"],"measurementType":"reps"}'::jsonb),
('44444444-4444-4444-8444-000000000090'::uuid,'Тяга саней','Тяга саней','{"aliases":["Sled Pull","Sled Drag"],"tags":[],"equipmentKeys":["Прочее оборудование"],"measurementType":"reps"}'::jsonb),
('44444444-4444-4444-8444-000000000042'::uuid,'Тяга сверху с резинкой','Тяга сверху с резинкой','{"aliases":["Band Lat Pulldown","Resistance Band Pulldown"],"tags":[],"equipmentKeys":["Резинка"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000016'::uuid,'Тяга Т-грифа с упором грудью','Тяга Т-грифа с упором грудью','{"aliases":["т гриф с опорой"],"tags":[],"equipmentKeys":["Тренажёр"],"measurementType":"reps"}'::jsonb),
('22222222-2222-2222-2222-222222222217'::uuid,'Тяга штанги в наклоне','Тяга штанги в наклоне','{"aliases":["тяга штанги к поясу"],"tags":[],"equipmentKeys":["Штанга"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000028'::uuid,'Тяга штанги к поясу в Смите','Тяга штанги к поясу в Смите','{"aliases":[],"tags":[],"equipmentKeys":["Машина Смита"],"measurementType":"reps"}'::jsonb),
('44444444-4444-4444-8444-000000000038'::uuid,'Тяга штанги лёжа на скамье','Тяга штанги лёжа на скамье','{"aliases":["Seal Row","Prone Barbell Row"],"tags":[],"equipmentKeys":["Штанга"],"measurementType":"reps"}'::jsonb),
('44444444-4444-4444-8444-000000000067'::uuid,'Удержание дисков пальцами','Удержание дисков пальцами','{"aliases":["Plate Pinch Hold"],"tags":["Диски"],"equipmentKeys":["Штанга"],"measurementType":"time"}'::jsonb),
('33333333-3333-4333-8333-000000000136'::uuid,'Удержание корпуса hollow body','Удержание корпуса hollow body','{"aliases":[],"tags":[],"equipmentKeys":["Собственный вес"],"measurementType":"time"}'::jsonb),
('33333333-3333-4333-8333-000000000085'::uuid,'Удержание стульчика у стены','Удержание стульчика у стены','{"aliases":[],"tags":[],"equipmentKeys":["Собственный вес"],"measurementType":"time"}'::jsonb),
('33333333-3333-4333-8333-000000000147'::uuid,'Фермерская прогулка','Фермерская прогулка с гантелями','{"aliases":["Фермерская прогулка"],"tags":[],"equipmentKeys":["Гантели"],"measurementType":"reps","previousName":"Фермерская прогулка"}'::jsonb),
('22222222-2222-2222-2222-222222222208'::uuid,'Французский жим лёжа','Французский жим со штангой лёжа','{"aliases":["Французский жим лёжа","французский со штангой","французский"],"tags":[],"equipmentKeys":["Штанга"],"measurementType":"reps","previousName":"Французский жим лёжа"}'::jsonb),
('33333333-3333-4333-8333-000000000065'::uuid,'Французский жим с EZ-грифом лёжа','Французский жим с EZ-грифом лёжа','{"aliases":["французский изогнутый гриф","французский"],"tags":[],"equipmentKeys":["Штанга"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000066'::uuid,'Французский жим с гантелями нейтральным хватом','Французский жим с гантелями нейтральным хватом','{"aliases":["французский"],"tags":[],"equipmentKeys":["Гантели"],"measurementType":"reps"}'::jsonb),
('22222222-2222-2222-2222-222222222210'::uuid,'Фронтальные приседания','Фронтальные приседания со штангой','{"aliases":["Фронтальные приседания"],"tags":[],"equipmentKeys":["Штанга"],"measurementType":"reps","previousName":"Фронтальные приседания"}'::jsonb),
('44444444-4444-4444-8444-000000000087'::uuid,'Фронтальные приседания с двумя гирями','Фронтальные приседания с двумя гирями','{"aliases":["Double Kettlebell Front Squat"],"tags":[],"equipmentKeys":["Гиря"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000099'::uuid,'Хип-траст в Смите','Хип-траст в Смите','{"aliases":["ягодичный мост в смите","hip thrust","хип траст","ягодичный мост","мостик"],"tags":[],"equipmentKeys":["Машина Смита"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000100'::uuid,'Хип-траст в тренажёре','Хип-траст в тренажёре','{"aliases":["ягодичный мост в тренажёре","hip thrust","хип траст","ягодичный мост","мостик"],"tags":[],"equipmentKeys":["Тренажёр"],"measurementType":"reps"}'::jsonb),
('44444444-4444-4444-8444-000000000016'::uuid,'Хип-траст на одной ноге','Хип-траст на одной ноге','{"aliases":["Single Leg Hip Thrust","hip thrust","хип траст","ягодичный мост одна нога с опорой","ягодичный мост","мостик"],"tags":[],"equipmentKeys":["Собственный вес"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000098'::uuid,'Хип-траст со штангой','Хип-траст со штангой','{"aliases":["ягодичный мост со штангой","hip thrust barbell","hip thrust","хип траст","ягодичный мост","мостик"],"tags":[],"equipmentKeys":["Штанга"],"measurementType":"reps"}'::jsonb),
('44444444-4444-4444-8444-000000000019'::uuid,'Ходьба «монстр» с резинкой','Ходьба «монстр» с резинкой','{"aliases":["Monster Walk"],"tags":[],"equipmentKeys":["Резинка"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000149'::uuid,'Ходьба на беговой дорожке','Ходьба на беговой дорожке','{"aliases":[],"tags":[],"equipmentKeys":["Тренажёр"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000150'::uuid,'Ходьба на дорожке под уклоном','Ходьба на дорожке под уклоном','{"aliases":[],"tags":[],"equipmentKeys":["Тренажёр"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000161'::uuid,'Шраги в Смите','Шраги в Смите','{"aliases":[],"tags":[],"equipmentKeys":["Машина Смита"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000163'::uuid,'Шраги в тренажёре','Шраги в тренажёре','{"aliases":[],"tags":[],"equipmentKeys":["Тренажёр"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000162'::uuid,'Шраги на нижнем блоке','Шраги на нижнем блоке','{"aliases":[],"tags":[],"equipmentKeys":["Блочный тренажёр"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000159'::uuid,'Шраги с гантелями','Шраги с гантелями','{"aliases":[],"tags":[],"equipmentKeys":["Гантели"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000160'::uuid,'Шраги со штангой','Шраги со штангой','{"aliases":[],"tags":[],"equipmentKeys":["Штанга"],"measurementType":"reps"}'::jsonb),
('44444444-4444-4444-8444-000000000027'::uuid,'Эверсия стопы на нижнем блоке','Эверсия стопы на нижнем блоке','{"aliases":["Cable Foot Eversion","Cable Ankle Eversion"],"tags":[],"equipmentKeys":["Блочный тренажёр"],"measurementType":"reps"}'::jsonb),
('22222222-2222-2222-2222-222222222224'::uuid,'Экстензия на бицепс бедра','Разгибание корпуса на скамье с акцентом на заднюю поверхность бедра','{"aliases":["Экстензия на бицепс бедра"],"tags":[],"equipmentKeys":["Собственный вес"],"measurementType":"reps","previousName":"Экстензия на бицепс бедра"}'::jsonb),
('33333333-3333-4333-8333-000000000155'::uuid,'Эллиптический тренажёр','Эллиптический тренажёр','{"aliases":[],"tags":[],"equipmentKeys":["Тренажёр"],"measurementType":"reps"}'::jsonb),
('44444444-4444-4444-8444-000000000015'::uuid,'Ягодичный мост «лягушка»','Ягодичный мост «лягушка»','{"aliases":["Frog Pump","Frog Bridge","ягодичный мост","мостик"],"tags":[],"equipmentKeys":["Собственный вес"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000102'::uuid,'Ягодичный мост на одной ноге','Ягодичный мост на одной ноге','{"aliases":["ягодичный мост","мостик"],"tags":[],"equipmentKeys":["Собственный вес"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000101'::uuid,'Ягодичный мост с гантелью','Ягодичный мост с гантелью','{"aliases":["ягодичный мост","мостик"],"tags":[],"equipmentKeys":["Гантели"],"measurementType":"reps"}'::jsonb),
('22222222-2222-2222-2222-222222222233'::uuid,'Ягодичный мостик','Ягодичный мост с опорой спиной на скамью','{"aliases":["Ягодичный мостик","хип траст на скамье","ягодичный мост на лавке","ягодичный мост","мостик","hip thrust","хип траст"],"tags":["Скамья"],"equipmentKeys":["Собственный вес"],"measurementType":"reps","previousName":"Ягодичный мостик"}'::jsonb),
('22222222-2222-2222-2222-222222222211'::uuid,'Жим ногами','Жим ногами','{"hidden":true,"aliases":["Жим ногами"],"previousName":"Жим ногами","replacementIds":["c779dd31-2f3b-5246-856e-4f2b3d133dfa","33333333-3333-4333-8333-000000000082","33333333-3333-4333-8333-000000000083"]}'::jsonb),
('22222222-2222-2222-2222-222222222215'::uuid,'Подъёмы на носки','Подъёмы на носки','{"hidden":true,"aliases":["Подъёмы на носки"],"previousName":"Подъёмы на носки","replacementIds":["33333333-3333-4333-8333-000000000113","22222222-2222-2222-2222-222222222228","33333333-3333-4333-8333-000000000114","44444444-4444-4444-8444-000000000025","33333333-3333-4333-8333-000000000115","33333333-3333-4333-8333-000000000116","33333333-3333-4333-8333-000000000117","44444444-4444-4444-8444-000000000026","b9052ace-d853-525d-80bd-106b336ff6c1"]}'::jsonb),
('22222222-2222-2222-2222-222222222207'::uuid,'Разгибания на блоке','Разгибания на блоке','{"hidden":true,"aliases":["Разгибания на блоке","разгибание на трицепс","трицепс на блоке"],"previousName":"Разгибания на блоке","replacementIds":["af36784a-d6f8-5092-84c7-ea26c4c1f8ca","2ce46f6b-af27-5523-8a19-3b48693f1819","33333333-3333-4333-8333-000000000061","33333333-3333-4333-8333-000000000062","33333333-3333-4333-8333-000000000063","e161b689-1ec1-5195-8452-200534489ebb"]}'::jsonb),
('22222222-2222-2222-2222-222222222213'::uuid,'Сгибания ног','Сгибания ног','{"hidden":true,"aliases":["Сгибания ног"],"previousName":"Сгибания ног","replacementIds":["33333333-3333-4333-8333-000000000086","33333333-3333-4333-8333-000000000087","33333333-3333-4333-8333-000000000088","9dafc11e-e80a-5444-875d-cb30cbbde16f","951b8579-8236-5b1b-874e-98157b47c259","9fe56026-6ddf-590d-8304-d04cb68cb45c"]}'::jsonb)
 ) v(id,old_name,new_name,meta)
 LEFT JOIN public.exercise_library e ON e.id=v.id
 WHERE e.id IS NULL OR e.trainer_id IS NOT NULL OR e.is_custom OR e.is_archived OR e.name NOT IN (v.old_name,v.new_name)
 ) THEN RAISE EXCEPTION 'Stage 6C baseline mismatch: system catalog changed'; END IF;
 IF EXISTS (
 SELECT 1 FROM (VALUES
('af36784a-d6f8-5092-84c7-ea26c4c1f8ca'::uuid,NULL,'Разгибание рук на верхнем блоке с прямой рукоятью','Трицепс','Силовое','Блок','разгибание','','','none',false,false,'{"aliases":["трицепс прямая ручка","Разгибания на блоке","разгибание на трицепс","трицепс на блоке"],"tags":["Блок"],"equipmentKeys":["Блочный тренажёр"],"measurementType":"reps"}'::jsonb),
('2ce46f6b-af27-5523-8a19-3b48693f1819'::uuid,NULL,'Разгибание рук на верхнем блоке с V-рукоятью','Трицепс','Силовое','Блок','разгибание','','','none',false,false,'{"aliases":["трицепс уголок","Разгибания на блоке","разгибание на трицепс","трицепс на блоке"],"tags":["Блок"],"equipmentKeys":["Блочный тренажёр"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000072'::uuid,NULL,'Приседания в Смите','Квадрицепс','Силовое','Тренажёр','приседание','','','stance_width',false,false,'{"aliases":["присед смит","Приседания в Смите с обычной постановкой ног","smith squat"],"tags":["Смит"],"equipmentKeys":["Машина Смита"],"measurementType":"reps"}'::jsonb),
('7155c964-ae02-5b77-82f2-bbfe4309273e'::uuid,NULL,'Приседания с собственным весом','Квадрицепс','Силовое','Без оборудования','приседание','','','none',false,false,'{"aliases":["воздушные приседания"],"tags":["Собственный вес"],"equipmentKeys":["Собственный вес"],"measurementType":"reps"}'::jsonb),
('851947d2-c51c-5775-8463-c203b9156c9d'::uuid,NULL,'Болгарские выпады в Смите','Ягодичные','Силовое','Тренажёр','выпад','','','none',false,false,'{"aliases":["болгарка смит","болгарка","болгарские"],"tags":["Смит, скамья"],"equipmentKeys":["Машина Смита"],"measurementType":"reps"}'::jsonb),
('3494174f-3bdd-573c-822c-9fd9b5cc225f'::uuid,NULL,'Ягодичный мост на полу двумя ногами','Ягодичные','Силовое','Без оборудования','мост','','','none',false,false,'{"aliases":["мост лёжа на полу","ягодичный мост","мостик"],"tags":["Собственный вес"],"equipmentKeys":["Собственный вес"],"measurementType":"reps"}'::jsonb),
('ec1b4aa7-893d-52cf-8198-32f832126ad7'::uuid,NULL,'Ягодичный мост со штангой на полу','Ягодичные','Силовое','Штанга','мост','','','none',false,false,'{"aliases":["barbell floor bridge","ягодичный мост","мостик"],"tags":["Штанга"],"equipmentKeys":["Штанга"],"measurementType":"reps"}'::jsonb),
('58bce8a0-d602-5182-8ae9-9a7e9c791838'::uuid,NULL,'Отведение ноги назад в тренажёре','Ягодичные','Силовое','Тренажёр','отведение','','','none',false,false,'{"aliases":["глют машина"],"tags":["Тренажёр"],"equipmentKeys":["Тренажёр"],"measurementType":"reps"}'::jsonb),
('2d34f4e8-0006-5f73-8605-5759d44fe758'::uuid,NULL,'Тяга Т-грифа без упора грудью в тренажёре','Спина','Силовое','Штанга','тяга','','','none',false,false,'{"aliases":["тяга т грифа в наклоне"],"tags":["Т-гриф"],"equipmentKeys":["Штанга"],"measurementType":"reps"}'::jsonb),
('46ccf59f-2f96-5ab2-8316-f1518c2d3c0f'::uuid,NULL,'Тяга двух гантелей в наклоне без опоры','Спина','Силовое','Гантели','тяга','','','none',false,false,'{"aliases":["тяга гантелей стоя в наклоне"],"tags":["Гантели"],"equipmentKeys":["Гантели"],"measurementType":"reps"}'::jsonb),
('ad150597-459d-5b21-817a-4edbfd7bc060'::uuid,NULL,'Подтягивания с резинкой','Спина','Силовое','Резинка','тяга','','','none',false,false,'{"aliases":["подтягивания с петлей"],"tags":["Резинка, турник"],"equipmentKeys":["Резинка","Турник"],"measurementType":"reps"}'::jsonb),
('5d61b25e-2fe1-596d-83bd-a8e73d8a5d5f'::uuid,NULL,'Разведение гантелей на наклонной скамье головой вверх','Грудь','Силовое','Гантели','разведение','','','none',false,false,'{"aliases":["наклонная разводка"],"tags":["Гантели, скамья"],"equipmentKeys":["Гантели"],"measurementType":"reps"}'::jsonb),
('7a06949e-01dc-5cdb-885d-b03792d58a88'::uuid,NULL,'Жим гантелей над головой стоя','Плечи','Силовое','Гантели','жим','','','none',false,false,'{"aliases":["жим гантелей стоя"],"tags":["Гантели"],"equipmentKeys":["Гантели"],"measurementType":"reps"}'::jsonb),
('65bee26a-2ba1-5873-84cf-c3ddff9a0d6e'::uuid,NULL,'Тяга штанги к подбородку','Плечи','Силовое','Штанга','тяга','','','none',false,false,'{"aliases":["протяжка со штангой"],"tags":["Штанга"],"equipmentKeys":["Штанга"],"measurementType":"reps"}'::jsonb),
('c8c634f2-6918-5f17-8ac2-05eeadd842dd'::uuid,NULL,'Сгибание рук с EZ-грифом стоя','Бицепс','Силовое','Штанга','сгибание','','','none',false,false,'{"aliases":["бицепс кривой гриф"],"tags":["EZ-гриф"],"equipmentKeys":["Штанга"],"measurementType":"reps"}'::jsonb),
('9dafc11e-e80a-5444-875d-cb30cbbde16f'::uuid,NULL,'Сгибание одной ноги лёжа в тренажёре','Бицепс бедра','Силовое','Тренажёр','сгибание','','','none',false,false,'{"aliases":["сгибание лёжа по одной","Сгибания ног"],"tags":["Тренажёр"],"equipmentKeys":["Тренажёр"],"measurementType":"reps"}'::jsonb),
('951b8579-8236-5b1b-874e-98157b47c259'::uuid,NULL,'Сгибание одной ноги сидя в тренажёре','Бицепс бедра','Силовое','Тренажёр','сгибание','','','none',false,false,'{"aliases":["сгибание сидя по одной","Сгибания ног"],"tags":["Тренажёр"],"equipmentKeys":["Тренажёр"],"measurementType":"reps"}'::jsonb),
('87d57dc5-aeda-5e0e-854c-ee7274aec42f'::uuid,NULL,'Разгибание одной ноги в тренажёре','Квадрицепс','Силовое','Тренажёр','разгибание','','','none',false,false,'{"aliases":["разгибание по одной"],"tags":["Тренажёр"],"equipmentKeys":["Тренажёр"],"measurementType":"reps"}'::jsonb),
('c779dd31-2f3b-5246-856e-4f2b3d133dfa'::uuid,NULL,'Жим ногами под углом 45°','Квадрицепс','Силовое','Тренажёр','приседание','','','none',false,false,'{"aliases":["наклонный жим ногами","Жим ногами"],"tags":["Тренажёр"],"equipmentKeys":["Тренажёр"],"measurementType":"reps"}'::jsonb),
('7f431ae3-f8dd-511c-859e-955f801627c5'::uuid,NULL,'Обратные выпады со штангой','Ягодичные','Силовое','Штанга','выпад','','','none',false,false,'{"aliases":["выпады назад штанга"],"tags":["Штанга"],"equipmentKeys":["Штанга"],"measurementType":"reps"}'::jsonb),
('d8945801-d49b-58c2-8f16-d25ca56159d8'::uuid,NULL,'Выпады назад в Смите','Ягодичные','Силовое','Тренажёр','выпад','','','none',false,false,'{"aliases":["обратные выпады смит"],"tags":["Смит"],"equipmentKeys":["Машина Смита"],"measurementType":"reps"}'::jsonb),
('2c063430-6db5-5c92-82f5-6febbc47108b'::uuid,NULL,'Отведение ноги назад стоя с резинкой','Ягодичные','Силовое','Резинка','отведение','','','none',false,false,'{"aliases":["кикбэк стоя резинка"],"tags":["Резинка"],"equipmentKeys":["Резинка"],"measurementType":"reps"}'::jsonb),
('99a8e817-4f25-5319-803b-d7488c1d0fe9'::uuid,NULL,'Жим штанги лёжа на полу','Грудь','Силовое','Штанга','жим','','','none',false,false,'{"aliases":["floor press"],"tags":["Штанга"],"equipmentKeys":["Штанга"],"measurementType":"reps"}'::jsonb),
('1a8f635d-1be2-53dd-8fb4-2798ef4b7d1f'::uuid,NULL,'Узкие отжимания от пола','Грудь','Силовое','Без оборудования','жим','','','none',false,false,'{"aliases":["отжимания узкая постановка"],"tags":["Собственный вес"],"equipmentKeys":["Собственный вес"],"measurementType":"reps"}'::jsonb),
('7c881102-0511-5a61-862d-26d2a600b1e4'::uuid,NULL,'Тяга гири одной рукой в наклоне','Спина','Силовое','Гиря','тяга','','','none',false,false,'{"aliases":["тяга гири к поясу"],"tags":["Гиря"],"equipmentKeys":["Гиря"],"measurementType":"reps"}'::jsonb),
('a6ab0791-c9cf-5961-8a55-72443ca682b3'::uuid,NULL,'Жим над головой сидя в Смите','Плечи','Силовое','Тренажёр','жим','','','none',false,false,'{"aliases":["жим смит плечи"],"tags":["Смит"],"equipmentKeys":["Машина Смита"],"measurementType":"reps"}'::jsonb),
('3ad22338-dde4-5875-8c8a-b05c33c563e9'::uuid,NULL,'Тяга нижнего блока к подбородку','Плечи','Силовое','Блок','тяга','','','none',false,false,'{"aliases":["протяжка в кроссовере"],"tags":["Блок"],"equipmentKeys":["Блочный тренажёр"],"measurementType":"reps"}'::jsonb),
('9f720653-ace3-5adb-8c4b-548e53ff395f'::uuid,NULL,'Молотковые сгибания на наклонной скамье','Бицепс','Силовое','Гантели','сгибание','','','none',false,false,'{"aliases":["молотки на наклонной"],"tags":["Гантели"],"equipmentKeys":["Гантели"],"measurementType":"reps"}'::jsonb),
('ebb5884e-6b6e-568b-8358-6b45b8042500'::uuid,NULL,'Разгибание руки в наклоне на нижнем блоке','Трицепс','Силовое','Блок','разгибание','','','none',false,false,'{"aliases":["кикбэк на трицепс","разгибание на трицепс"],"tags":["Блок"],"equipmentKeys":["Блочный тренажёр"],"measurementType":"reps"}'::jsonb),
('c11d0d00-6665-57e4-8760-e0fbd68b388f'::uuid,NULL,'Подъём коленей в упоре на предплечьях','Пресс','Силовое','Без оборудования','подъём','','','none',false,false,'{"aliases":["пресс на локтях в тренажёре"],"tags":["Брусья с упорами"],"equipmentKeys":["Брусья"],"measurementType":"reps"}'::jsonb),
('70d432fe-bf62-5e5c-8f4c-79c00d5d6752'::uuid,NULL,'Скручивания на наклонной скамье','Пресс','Силовое','Без оборудования','скручивание','','','none',false,false,'{"aliases":["пресс на наклонной"],"tags":["Наклонная скамья"],"equipmentKeys":["Собственный вес"],"measurementType":"reps"}'::jsonb),
('fb949a1b-7dc8-50d5-8864-4310d6325727'::uuid,NULL,'Складка лёжа','Пресс','Силовое','Без оборудования','скручивание','','','none',false,false,'{"aliases":["v ups"],"tags":["Собственный вес"],"equipmentKeys":["Собственный вес"],"measurementType":"reps"}'::jsonb),
('b9052ace-d853-525d-80bd-106b336ff6c1'::uuid,NULL,'Подъёмы на носки стоя с гантелями','Икры','Силовое','Гантели','подъём','','','none',false,false,'{"aliases":["икры стоя с гантелями","Подъёмы на носки"],"tags":["Гантели"],"equipmentKeys":["Гантели"],"measurementType":"reps"}'::jsonb),
('cd03f1bb-2ffb-54cb-8fd1-4e21ee685057'::uuid,NULL,'Велотренажёр с воздушным сопротивлением','Кардио','Кардио','Тренажёр','кардио','','','none',false,false,'{"aliases":["эйрбайк"],"tags":["Тренажёр"],"equipmentKeys":["Тренажёр"],"measurementType":"time"}'::jsonb),
('fc297a8e-6028-51f1-8195-f3023200df4d'::uuid,NULL,'Лыжный эргометр','Кардио','Кардио','Тренажёр','кардио','','','none',false,false,'{"aliases":["skierg"],"tags":["Тренажёр"],"equipmentKeys":["Тренажёр"],"measurementType":"time"}'::jsonb),
('24436730-915e-5b15-80aa-b7119c0ba15e'::uuid,NULL,'Прыжки с разведением рук и ног','Кардио','Кардио','Без оборудования','разведение','','','none',false,false,'{"aliases":["джампинг джек"],"tags":["Собственный вес"],"equipmentKeys":["Собственный вес"],"measurementType":"time"}'::jsonb),
('0454796d-2787-5793-846a-715dda09b591'::uuid,NULL,'Шраги с гирями','Трапеция','Силовое','Гиря','подъём','','','none',false,false,'{"aliases":["трапеция гири"],"tags":["Гири"],"equipmentKeys":["Гиря"],"measurementType":"reps"}'::jsonb),
('17f3d030-e1fb-51fc-8f5c-5b2f66bd0568'::uuid,NULL,'Сгибания кистей с гантелями','Предплечья','Силовое','Гантели','сгибание','','','none',false,false,'{"aliases":["кисти гантели"],"tags":["Гантели"],"equipmentKeys":["Гантели"],"measurementType":"reps"}'::jsonb),
('6c9f96b3-1763-5781-8b7d-285aebfb8e03'::uuid,NULL,'Приведение ноги стоя с резинкой','Приводящие','Силовое','Резинка','приведение','','','none',false,false,'{"aliases":["приведение бедра резинка"],"tags":["Резинка"],"equipmentKeys":["Резинка"],"measurementType":"reps"}'::jsonb),
('c79c6b9b-b3f3-54bd-8893-4de3a827b1b6'::uuid,NULL,'Разведение коленей сидя с резинкой','Отводящие','Силовое','Резинка','разведение','','','none',false,false,'{"aliases":["разведение ног петля"],"tags":["Резинка"],"equipmentKeys":["Резинка"],"measurementType":"reps"}'::jsonb),
('32b9bd55-d87b-544e-8302-97acd5f3e5ba'::uuid,NULL,'Сгибание бедра лёжа с резинкой','Сгибатели бедра','Силовое','Резинка','сгибание','','','none',false,false,'{"aliases":["марш лёжа резинка"],"tags":["Резинка"],"equipmentKeys":["Резинка"],"measurementType":"reps"}'::jsonb),
('08b6c116-dad0-5d9b-81ac-3844994f2460'::uuid,NULL,'Кубковые приседания с гирей','Квадрицепс','Силовое','Гиря','приседание','','','none',false,false,'{"aliases":["гоблет гиря","гоблет","goblet squat"],"tags":["Гиря"],"equipmentKeys":["Гиря"],"measurementType":"reps"}'::jsonb),
('da43f1eb-55f3-5908-8d87-dbba95cdb925'::uuid,NULL,'Болгарские выпады со штангой','Ягодичные','Силовое','Штанга','выпад','','','none',false,false,'{"aliases":["болгарка штанга","болгарка","болгарские"],"tags":["Штанга, скамья"],"equipmentKeys":["Штанга"],"measurementType":"reps"}'::jsonb),
('aba0c4fa-5dfe-54ca-884f-8e4bc0d12571'::uuid,NULL,'Болгарские выпады без отягощения','Ягодичные','Силовое','Без оборудования','выпад','','','none',false,false,'{"aliases":["болгарка свой вес","болгарка","болгарские"],"tags":["Скамья"],"equipmentKeys":["Собственный вес"],"measurementType":"reps"}'::jsonb),
('66c8dcfd-eaef-5f34-89ee-bcf2a02a8570'::uuid,NULL,'Зашагивания на тумбу с гантелями','Ягодичные','Силовое','Гантели','выпад','','','none',false,false,'{"aliases":["степ ап гантели"],"tags":["Гантели, тумба"],"equipmentKeys":["Гантели"],"measurementType":"reps"}'::jsonb),
('e610d570-014b-5931-89c0-836d5c7694b0'::uuid,NULL,'Обратные гакк-приседания лицом к спинке','Квадрицепс','Силовое','Тренажёр','приседание','','','none',false,false,'{"aliases":["обратный гакк","гакк","hack squat"],"tags":["Тренажёр"],"equipmentKeys":["Тренажёр"],"measurementType":"reps"}'::jsonb),
('6fe78582-6ae2-55d3-8059-bba0f4064997'::uuid,NULL,'Фронтальные приседания в Смите','Квадрицепс','Силовое','Тренажёр','приседание','','','none',false,false,'{"aliases":["фронтальный присед смит"],"tags":["Смит"],"equipmentKeys":["Машина Смита"],"measurementType":"reps"}'::jsonb),
('248421ef-c262-5cfd-80aa-2be6844bb7ba'::uuid,NULL,'Тяга Т-грифа со штангой и V-рукоятью','Спина','Силовое','Штанга','тяга','','','none',false,false,'{"aliases":["тяга штанги в углу двумя руками"],"tags":["Штанга, лэндмайн"],"equipmentKeys":["Штанга"],"measurementType":"reps"}'::jsonb),
('b461d020-a89e-58b9-89b0-73be90182e36'::uuid,NULL,'Тяга штанги в наклоне обратным хватом','Спина','Силовое','Штанга','тяга','','','none',false,false,'{"aliases":["тяга штанги к поясу обратным хватом"],"tags":["Штанга"],"equipmentKeys":["Штанга"],"measurementType":"reps"}'::jsonb),
('a62dc30d-4ec3-5455-8a6a-1cd92d5e479f'::uuid,NULL,'Тяга верхнего блока прямыми руками с канатом','Спина','Силовое','Блок','тяга','','','none',false,false,'{"aliases":["пуловер с канатом","вертикальная тяга","тяга вертикальная"],"tags":["Блок"],"equipmentKeys":["Блочный тренажёр"],"measurementType":"reps"}'::jsonb),
('2389c3ac-c811-52db-8842-a4639e161e55'::uuid,NULL,'Тяга одной гантели с упором грудью на наклонной скамье','Спина','Силовое','Гантели','тяга','','','none',false,false,'{"aliases":["тяга одной рукой грудью на скамье"],"tags":["Гантели, скамья"],"equipmentKeys":["Гантели"],"measurementType":"reps"}'::jsonb),
('f80225ec-7dc4-5a48-85b3-30c60a730d0b'::uuid,NULL,'Подтягивания с дополнительным весом','Спина','Силовое','Без оборудования','тяга','','','none',false,false,'{"aliases":["подтягивания с блином"],"tags":["Турник, пояс"],"equipmentKeys":["Турник"],"measurementType":"reps"}'::jsonb),
('5eef01cf-23ce-5b52-8d62-4b231f12054c'::uuid,NULL,'Отжимания на брусьях с дополнительным весом','Грудь','Силовое','Без оборудования','жим','','','none',false,false,'{"aliases":["брусья с блином"],"tags":["Брусья, пояс"],"equipmentKeys":["Брусья"],"measurementType":"reps"}'::jsonb),
('35fba20a-fb54-5b11-8bd3-5200755bbba9'::uuid,NULL,'Жим от груди двумя руками в кроссовере стоя','Грудь','Силовое','Блок','жим','','','none',false,false,'{"aliases":["жим в кроссовере"],"tags":["Блок"],"equipmentKeys":["Блочный тренажёр"],"measurementType":"reps"}'::jsonb),
('576cf60d-c020-51de-8d0b-b95821af007f'::uuid,NULL,'Разведение гантелей на скамье с отрицательным наклоном','Грудь','Силовое','Гантели','разведение','','','none',false,false,'{"aliases":["разводка вниз головой"],"tags":["Гантели, скамья"],"equipmentKeys":["Гантели"],"measurementType":"reps"}'::jsonb),
('cb9d1815-a28e-53ef-8b90-3efc8389ef92'::uuid,NULL,'Подъём прямых рук перед собой на нижнем блоке','Плечи','Силовое','Блок','подъём','','','none',false,false,'{"aliases":["фронтальный подъем на блоке"],"tags":["Блок"],"equipmentKeys":["Блочный тренажёр"],"measurementType":"reps"}'::jsonb),
('d24f68b1-38f1-5f9a-8688-3ff55388ef26'::uuid,NULL,'Разведение гантелей на заднюю дельту с упором грудью','Плечи','Силовое','Гантели','разведение','','','none',false,false,'{"aliases":["махи на заднюю дельту на скамье"],"tags":["Гантели, скамья"],"equipmentKeys":["Гантели"],"measurementType":"reps"}'::jsonb),
('ec582848-a1e0-57f8-8416-b59957650334'::uuid,NULL,'Подъём диска перед собой','Плечи','Силовое','Без оборудования','подъём','','','none',false,false,'{"aliases":["подъем блина"],"tags":["Диск"],"equipmentKeys":["Прочее оборудование"],"measurementType":"reps"}'::jsonb),
('78393a6a-8fd7-5fc8-8ca6-8e42ca4cbdc6'::uuid,NULL,'Жим штанги над головой сидя','Плечи','Силовое','Штанга','жим','','','none',false,false,'{"aliases":["жим сидя штанга"],"tags":["Штанга"],"equipmentKeys":["Штанга"],"measurementType":"reps"}'::jsonb),
('b2147548-ccd4-5999-8f1a-77c0c61e91cf'::uuid,NULL,'Сгибание рук с EZ-грифом на скамье Скотта','Бицепс','Силовое','Штанга','сгибание','','','none',false,false,'{"aliases":["скотт изогнутый гриф","скотт","preacher curl"],"tags":["Штанга EZ, скамья"],"equipmentKeys":["Штанга"],"measurementType":"reps"}'::jsonb),
('317f86d6-2ca0-59a3-8297-923ab10d297d'::uuid,NULL,'Разгибание одной руки с гантелью лёжа','Трицепс','Силовое','Гантели','разгибание','','','none',false,false,'{"aliases":["французский жим одной гантелью лежа"],"tags":["Гантели, скамья"],"equipmentKeys":["Гантели"],"measurementType":"reps"}'::jsonb),
('ade650bd-869a-5205-8a6d-7c4a26bc81e5'::uuid,NULL,'Разгибание одной руки из-за головы на блоке','Трицепс','Силовое','Блок','разгибание','','','none',false,false,'{"aliases":["трицепс одной рукой из за головы","разгибание на трицепс"],"tags":["Блок"],"equipmentKeys":["Блочный тренажёр"],"measurementType":"reps"}'::jsonb),
('e161b689-1ec1-5195-8452-200534489ebb'::uuid,NULL,'Разгибание рук на верхнем блоке с двумя отдельными рукоятями','Трицепс','Силовое','Блок','разгибание','','','none',false,false,'{"aliases":["трицепс две ручки","Разгибания на блоке","разгибание на трицепс","трицепс на блоке"],"tags":["Блок"],"equipmentKeys":["Блочный тренажёр"],"measurementType":"reps"}'::jsonb),
('fb3646df-a774-59b5-8fd7-7d264f71178a'::uuid,NULL,'Скручивания на фитболе','Пресс','Силовое','Без оборудования','скручивание','','','none',false,false,'{"aliases":["пресс на мяче"],"tags":["Фитбол"],"equipmentKeys":["Прочее оборудование"],"measurementType":"reps"}'::jsonb),
('a9002700-faf4-5e49-89ac-9ac15bf8fb04'::uuid,NULL,'Подъём прямых ног в упоре на предплечьях','Пресс','Силовое','Без оборудования','подъём','','','none',false,false,'{"aliases":["прямые ноги в капитанском кресле"],"tags":["Брусья с упорами"],"equipmentKeys":["Брусья"],"measurementType":"reps"}'::jsonb),
('9fe56026-6ddf-590d-8304-d04cb68cb45c'::uuid,NULL,'Сгибание ноги стоя на нижнем блоке','Бицепс бедра','Силовое','Блок','сгибание','','','none',false,false,'{"aliases":["сгибание голени стоя в кроссовере","Сгибания ног"],"tags":["Блок"],"equipmentKeys":["Блочный тренажёр"],"measurementType":"reps"}'::jsonb),
('f957e210-6010-50f1-86ef-88454697b440'::uuid,NULL,'Румынская тяга с гирей','Бицепс бедра','Силовое','Гиря','наклон','','','none',false,false,'{"aliases":["румынка гиря","rdl гиря","rdl","румынка","kettlebell rdl"],"tags":["Гиря"],"equipmentKeys":["Гиря"],"measurementType":"reps"}'::jsonb),
('d6810d06-d386-5ae5-8494-a28f83eee85a'::uuid,NULL,'Разгибание бедра на четвереньках без отягощения','Ягодичные','Силовое','Без оборудования','мост','','','none',false,false,'{"aliases":["мах назад на четвереньках"],"tags":["Собственный вес"],"equipmentKeys":["Собственный вес"],"measurementType":"reps"}'::jsonb),
('7d0a8852-6bc9-5175-895c-05a1d99b0957'::uuid,NULL,'Выпады назад без отягощения','Квадрицепс','Силовое','Без оборудования','выпад','','','none',false,false,'{"aliases":["обратный выпад свой вес"],"tags":["Собственный вес"],"equipmentKeys":["Собственный вес"],"measurementType":"reps"}'::jsonb),
('ce1bbab7-a69e-58d3-8c85-4d8eec443928'::uuid,NULL,'Скалолаз','Кардио','Кардио','Без оборудования','кардио','','','none',false,false,'{"aliases":["mountain climber"],"tags":["Собственный вес"],"equipmentKeys":["Собственный вес"],"measurementType":"time"}'::jsonb),
('66ea2810-3b64-563c-8f26-8b41ff78af49'::uuid,NULL,'Бег на месте с высоким подниманием коленей','Кардио','Кардио','Без оборудования','кардио','','','none',false,false,'{"aliases":["высокие колени"],"tags":["Собственный вес"],"equipmentKeys":["Собственный вес"],"measurementType":"time"}'::jsonb)
 ) a(id,trainer_id,name,muscle_group,category,equipment,pattern,goal,notes,variation_type,is_custom,is_archived,catalog_meta)
 JOIN public.exercise_library e ON e.id=a.id OR (
 e.trainer_id IS NULL AND NOT e.is_custom AND lower(replace(e.name,'ё','е'))=lower(replace(a.name,'ё','е')))
 WHERE e.id<>a.id OR e.trainer_id IS NOT NULL OR e.is_custom OR (e.is_archived AND e.id<>'33333333-3333-4333-8333-000000000072'::uuid) OR e.name<>a.name
 ) THEN RAISE EXCEPTION 'Stage 6C new UUID or system-name collision'; END IF;
END $guard$;
UPDATE public.exercise_library e SET name=v.new_name,catalog_meta=v.meta
FROM (VALUES
('44444444-4444-4444-8444-000000000050'::uuid,'W-подъёмы лёжа','W-подъёмы лёжа','{"aliases":["Prone W Raise"],"tags":[],"equipmentKeys":["Собственный вес"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000048'::uuid,'Y-подъёмы лёжа на наклонной скамье','Y-подъёмы лёжа на наклонной скамье','{"aliases":[],"tags":["Наклонная скамья"],"equipmentKeys":["Гантели"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000027'::uuid,'Австралийские подтягивания','Австралийские подтягивания','{"aliases":["австралийская тяга","inverted row"],"tags":["Низкая перекладина"],"equipmentKeys":["Турник","Собственный вес"],"measurementType":"reps"}'::jsonb),
('22222222-2222-2222-2222-222222222204'::uuid,'Армейский жим','Армейский жим со штангой','{"aliases":["Армейский жим","военный жим","military press"],"tags":[],"equipmentKeys":["Штанга"],"measurementType":"reps","previousName":"Армейский жим"}'::jsonb),
('44444444-4444-4444-8444-000000000054'::uuid,'Байесовские сгибания рук на блоке','Байесовские сгибания рук на блоке','{"aliases":["Bayesian Cable Curl","байесовские сгибания","bayesian curl"],"tags":[],"equipmentKeys":["Блочный тренажёр"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000133'::uuid,'Берд-дог','Берд-дог','{"aliases":["bird dog","птица собака"],"tags":[],"equipmentKeys":["Собственный вес"],"measurementType":"reps"}'::jsonb),
('44444444-4444-4444-8444-000000000095'::uuid,'Бёрпи','Бёрпи','{"aliases":["Burpee","бурпи"],"tags":[],"equipmentKeys":["Собственный вес"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000130'::uuid,'Боковая планка','Боковая планка','{"aliases":["боковой мост","side plank"],"tags":[],"equipmentKeys":["Собственный вес"],"measurementType":"time"}'::jsonb),
('33333333-3333-4333-8333-000000000127'::uuid,'Боковая планка Копенгаген','Боковая планка Копенгаген','{"aliases":["копенгагенская планка"],"tags":["Опора для ноги"],"equipmentKeys":["Собственный вес"],"measurementType":"time"}'::jsonb),
('33333333-3333-4333-8333-000000000131'::uuid,'Боковая планка с колен','Боковая планка с колен','{"aliases":[],"tags":[],"equipmentKeys":["Собственный вес"],"measurementType":"time"}'::jsonb),
('44444444-4444-4444-8444-000000000021'::uuid,'Боковая планка с отведением ноги','Боковая планка с отведением ноги','{"aliases":["Side Plank Hip Abduction"],"tags":[],"equipmentKeys":["Собственный вес"],"measurementType":"time"}'::jsonb),
('44444444-4444-4444-8444-000000000018'::uuid,'Боковая ходьба с резинкой','Боковая ходьба с резинкой','{"aliases":["Lateral Band Walk"],"tags":[],"equipmentKeys":["Резинка"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000124'::uuid,'Боковые выпады','Боковые выпады с гантелями','{"aliases":["Боковые выпады"],"tags":[],"equipmentKeys":["Гантели"],"measurementType":"reps","previousName":"Боковые выпады"}'::jsonb),
('22222222-2222-2222-2222-222222222231'::uuid,'Болгарские выпады','Болгарские выпады с гантелями','{"aliases":["Болгарские выпады","болгарка","болгарские приседания","болгарские сплит приседы","болгарские"],"tags":[],"equipmentKeys":["Гантели"],"measurementType":"reps","previousName":"Болгарские выпады"}'::jsonb),
('33333333-3333-4333-8333-000000000153'::uuid,'Велотренажёр','Велотренажёр','{"aliases":["вело","велосипед тренажер"],"tags":[],"equipmentKeys":["Тренажёр"],"measurementType":"reps"}'::jsonb),
('22222222-2222-2222-2222-222222222218'::uuid,'Вертикальная тяга','Вертикальная тяга верхнего блока','{"aliases":["Вертикальная тяга","верхний блок","lat pulldown","вертикальная тяга","тяга вертикальная"],"tags":[],"equipmentKeys":["Блочный тренажёр"],"measurementType":"reps","previousName":"Вертикальная тяга","groupKey":"16-246","groupTitle":"Вертикальная тяга верхнего блока"}'::jsonb),
('44444444-4444-4444-8444-000000000085'::uuid,'Взятие гири на грудь','Взятие гири на грудь','{"aliases":["Kettlebell Clean"],"tags":[],"equipmentKeys":["Гиря"],"measurementType":"reps"}'::jsonb),
('44444444-4444-4444-8444-000000000068'::uuid,'Вис на перекладине','Вис на перекладине','{"aliases":["Dead Hang","вис на турнике"],"tags":["Турник"],"equipmentKeys":["Собственный вес"],"measurementType":"reps"}'::jsonb),
('44444444-4444-4444-8444-000000000069'::uuid,'Вис на полотенце','Вис на полотенце','{"aliases":["Towel Hang"],"tags":["Турник / полотенце"],"equipmentKeys":["Собственный вес"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000050'::uuid,'Внешняя ротация плеча лёжа с гантелью','Внешняя ротация плеча лёжа с гантелью','{"aliases":[],"tags":[],"equipmentKeys":["Гантели"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000049'::uuid,'Внешняя ротация плеча на блоке','Внешняя ротация плеча на блоке','{"aliases":[],"tags":[],"equipmentKeys":["Блочный тренажёр"],"measurementType":"reps"}'::jsonb),
('44444444-4444-4444-8444-000000000052'::uuid,'Внутренняя ротация плеча на блоке','Внутренняя ротация плеча на блоке','{"aliases":["Cable Shoulder Internal Rotation"],"tags":[],"equipmentKeys":["Блочный тренажёр"],"measurementType":"reps"}'::jsonb),
('44444444-4444-4444-8444-000000000091'::uuid,'Волны с канатами','Волны с канатами','{"aliases":["Battle Ropes","Rope Waves"],"tags":[],"equipmentKeys":["Прочее оборудование"],"measurementType":"reps"}'::jsonb),
('44444444-4444-4444-8444-000000000066'::uuid,'Вращение кистевого роллера','Вращение кистевого роллера','{"aliases":["Wrist Roller"],"tags":[],"equipmentKeys":["Тренажёр"],"measurementType":"reps"}'::jsonb),
('44444444-4444-4444-8444-000000000080'::uuid,'Вращение лэндмайн','Вращения корпуса со штангой в лэндмайне','{"aliases":["Вращение лэндмайн","Landmine Rotation","Landmine 180"],"tags":[],"equipmentKeys":["Штанга"],"measurementType":"reps","previousName":"Вращение лэндмайн"}'::jsonb),
('44444444-4444-4444-8444-000000000074'::uuid,'Выкатывание на фитболе','Выкатывание на фитболе','{"aliases":["Stability Ball Rollout"],"tags":["Фитбол"],"equipmentKeys":["Собственный вес"],"measurementType":"reps"}'::jsonb),
('44444444-4444-4444-8444-000000000073'::uuid,'Выкатывание ролика','Выкатывание ролика','{"aliases":["Ab Wheel Rollout","ролик для пресса","ab wheel"],"tags":["Ролик для пресса"],"equipmentKeys":["Собственный вес"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000081'::uuid,'Выпады в ходьбе','Выпады в ходьбе с гантелями','{"aliases":["Выпады в ходьбе"],"tags":[],"equipmentKeys":["Гантели"],"measurementType":"reps","previousName":"Выпады в ходьбе"}'::jsonb),
('33333333-3333-4333-8333-000000000079'::uuid,'Выпады вперёд','Выпады вперёд с гантелями','{"aliases":["Выпады вперёд"],"tags":[],"equipmentKeys":["Гантели"],"measurementType":"reps","previousName":"Выпады вперёд"}'::jsonb),
('33333333-3333-4333-8333-000000000080'::uuid,'Выпады назад','Выпады назад с гантелями','{"aliases":["Выпады назад"],"tags":[],"equipmentKeys":["Гантели"],"measurementType":"reps","previousName":"Выпады назад"}'::jsonb),
('44444444-4444-4444-8444-000000000088'::uuid,'Выпады назад с гирями у груди','Выпады назад с гирями у груди','{"aliases":["Kettlebell Front Rack Reverse Lunge"],"tags":[],"equipmentKeys":["Гиря"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000109'::uuid,'Выпады реверанс','Выпады реверанс с гантелями','{"aliases":["Выпады реверанс"],"tags":[],"equipmentKeys":["Гантели"],"measurementType":"reps","previousName":"Выпады реверанс"}'::jsonb),
('33333333-3333-4333-8333-000000000030'::uuid,'Высокая тяга в тренажёре','Высокая тяга в тренажёре','{"aliases":[],"tags":[],"equipmentKeys":["Тренажёр"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000071'::uuid,'Гакк-приседания','Гакк-приседания','{"aliases":["гакк","гак присед","hack squat","гаккеншмидт","гакк машина"],"tags":[],"equipmentKeys":["Тренажёр"],"measurementType":"reps"}'::jsonb),
('44444444-4444-4444-8444-000000000012'::uuid,'Гиперэкстензия под углом 45°','Гиперэкстензия под углом 45°','{"aliases":["45 Degree Back Extension","45 Degree Hyperextension","гиперэкстензия 45","гипер 45"],"tags":[],"equipmentKeys":["Тренажёр"],"measurementType":"reps"}'::jsonb),
('22222222-2222-2222-2222-222222222219'::uuid,'Горизонтальная тяга','Горизонтальная тяга блока к поясу','{"aliases":["Горизонтальная тяга","нижний блок к поясу","горизонтальная тяга","тяга горизонтальная"],"tags":[],"equipmentKeys":["Блочный тренажёр"],"measurementType":"reps","previousName":"Горизонтальная тяга","groupKey":"36-242","groupTitle":"Горизонтальная тяга блока"}'::jsonb),
('44444444-4444-4444-8444-000000000043'::uuid,'Горизонтальная тяга в петлях TRX','Горизонтальная тяга в петлях TRX','{"aliases":["TRX Row","Suspension Row","тяга трх","горизонтальная тяга","тяга горизонтальная"],"tags":[],"equipmentKeys":["Прочее оборудование"],"measurementType":"reps"}'::jsonb),
('44444444-4444-4444-8444-000000000041'::uuid,'Горизонтальная тяга с резинкой','Горизонтальная тяга с резинкой','{"aliases":["Resistance Band Row","Standing Tubing Row","горизонтальная тяга","тяга горизонтальная"],"tags":[],"equipmentKeys":["Резинка"],"measurementType":"reps"}'::jsonb),
('44444444-4444-4444-8444-000000000079'::uuid,'Горизонтальное вращение корпуса на блоке','Горизонтальное вращение корпуса на блоке','{"aliases":["Cable Core Rotation","Horizontal Cable Rotation"],"tags":[],"equipmentKeys":["Блочный тренажёр"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000156'::uuid,'Гребной тренажёр','Гребной тренажёр','{"aliases":[],"tags":[],"equipmentKeys":["Тренажёр"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000093'::uuid,'Гудморнинг в Смите','Гудморнинг в Смите','{"aliases":["доброе утро смит","наклоны в смите"],"tags":[],"equipmentKeys":["Машина Смита"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000092'::uuid,'Гудморнинг со штангой','Гудморнинг со штангой','{"aliases":["доброе утро","good morning","наклоны со штангой"],"tags":[],"equipmentKeys":["Штанга"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000148'::uuid,'Диафрагмальное дыхание лёжа','Диафрагмальное дыхание лёжа','{"aliases":[],"tags":[],"equipmentKeys":["Собственный вес"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000145'::uuid,'Дровосек на верхнем блоке','Дровосек на верхнем блоке','{"aliases":[],"tags":[],"equipmentKeys":["Блочный тренажёр"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000146'::uuid,'Дровосек на нижнем блоке','Дровосек на нижнем блоке','{"aliases":[],"tags":[],"equipmentKeys":["Блочный тренажёр"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000038'::uuid,'Жим Арнольда сидя','Жим Арнольда сидя','{"aliases":[],"tags":[],"equipmentKeys":["Гантели"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000001'::uuid,'Жим в тренажёре на грудь','Жим от груди в тренажёре','{"aliases":["Жим в тренажёре на грудь"],"tags":[],"equipmentKeys":["Тренажёр"],"measurementType":"reps","previousName":"Жим в тренажёре на грудь"}'::jsonb),
('33333333-3333-4333-8333-000000000037'::uuid,'Жим в тренажёре на плечи','Жим в тренажёре на плечи','{"aliases":["жим плечи тренажер"],"tags":[],"equipmentKeys":["Тренажёр"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000002'::uuid,'Жим в хаммере на грудь','Жим в хаммере на грудь','{"aliases":["хаммер грудь"],"tags":[],"equipmentKeys":["Тренажёр"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000003'::uuid,'Жим в хаммере на наклонной скамье','Жим в хаммере на наклонной скамье','{"aliases":["хаммер наклонный"],"tags":[],"equipmentKeys":["Тренажёр"],"measurementType":"reps"}'::jsonb),
('22222222-2222-2222-2222-222222222203'::uuid,'Жим гантелей лёжа','Жим гантелей лёжа','{"aliases":["жим гантелей горизонтально","dumbbell bench press"],"tags":[],"equipmentKeys":["Гантели"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000006'::uuid,'Жим гантелей лёжа на полу','Жим гантелей лёжа на полу','{"aliases":[],"tags":[],"equipmentKeys":["Гантели"],"measurementType":"reps"}'::jsonb),
('22222222-2222-2222-2222-222222222227'::uuid,'Жим гантелей на наклонной скамье','Жим гантелей на наклонной скамье','{"aliases":["наклонный жим гантелей"],"tags":[],"equipmentKeys":["Гантели"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000005'::uuid,'Жим гантелей на скамье с отрицательным наклоном','Жим гантелей на скамье с отрицательным наклоном','{"aliases":[],"tags":[],"equipmentKeys":["Гантели"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000014'::uuid,'Жим гантелей с прижатием друг к другу','Жим гантелей с прижатием друг к другу','{"aliases":["жим гантелей вместе","squeeze press"],"tags":[],"equipmentKeys":["Гантели"],"measurementType":"reps"}'::jsonb),
('22222222-2222-2222-2222-222222222205'::uuid,'Жим гантелей сидя','Жим гантелей над головой сидя','{"aliases":["Жим гантелей сидя","жим сидя гантели"],"tags":[],"equipmentKeys":["Гантели"],"measurementType":"reps","previousName":"Жим гантелей сидя"}'::jsonb),
('33333333-3333-4333-8333-000000000036'::uuid,'Жим гантелей сидя нейтральным хватом','Жим гантелей сидя нейтральным хватом','{"aliases":["параллельный жим гантелей сидя"],"tags":[],"equipmentKeys":["Гантели"],"measurementType":"reps"}'::jsonb),
('44444444-4444-4444-8444-000000000033'::uuid,'Жим гантели лёжа одной рукой','Жим гантели лёжа одной рукой','{"aliases":["Single Arm Dumbbell Bench Press"],"tags":[],"equipmentKeys":["Гантели"],"measurementType":"reps"}'::jsonb),
('44444444-4444-4444-8444-000000000053'::uuid,'Жим гири над головой','Жим гири над головой','{"aliases":["Kettlebell Overhead Press"],"tags":[],"equipmentKeys":["Гиря"],"measurementType":"reps"}'::jsonb),
('22222222-2222-2222-2222-222222222201'::uuid,'Жим лёжа','Жим штанги лёжа','{"aliases":["Жим лёжа","жим лежа штанга","bench press"],"tags":[],"equipmentKeys":["Штанга"],"measurementType":"reps","previousName":"Жим лёжа","groupKey":"60-74","groupTitle":"Жим штанги лёжа"}'::jsonb),
('44444444-4444-4444-8444-000000000045'::uuid,'Жим лэндмайн одной рукой','Жим лэндмайн одной рукой','{"aliases":["Single Arm Landmine Press"],"tags":[],"equipmentKeys":["Штанга"],"measurementType":"reps"}'::jsonb),
('22222222-2222-2222-2222-222222222202'::uuid,'Жим на наклонной скамье','Жим штанги на наклонной скамье','{"aliases":["Жим на наклонной скамье","наклонный жим штанги"],"tags":[],"equipmentKeys":["Штанга"],"measurementType":"reps","previousName":"Жим на наклонной скамье"}'::jsonb),
('33333333-3333-4333-8333-000000000082'::uuid,'Жим ногами горизонтальный','Жим ногами горизонтальный','{"aliases":["жим ногами сидя горизонтально","Жим ногами"],"tags":[],"equipmentKeys":["Тренажёр"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000083'::uuid,'Жим ногами одной ногой','Жим ногами одной ногой','{"aliases":["жим одной ногой","Жим ногами"],"tags":[],"equipmentKeys":["Тренажёр"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000009'::uuid,'Жим одной рукой в кроссовере','Жим одной рукой в кроссовере','{"aliases":[],"tags":[],"equipmentKeys":["Блочный тренажёр"],"measurementType":"reps"}'::jsonb),
('44444444-4444-4444-8444-000000000034'::uuid,'Жим одной рукой в тренажёре на грудь','Жим одной рукой в тренажёре на грудь','{"aliases":["Single Arm Machine Chest Press"],"tags":[],"equipmentKeys":["Тренажёр"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000039'::uuid,'Жим одной рукой на блоке вверх','Жим одной рукой на блоке вверх','{"aliases":[],"tags":[],"equipmentKeys":["Блочный тренажёр"],"measurementType":"reps"}'::jsonb),
('44444444-4444-4444-8444-000000000035'::uuid,'Жим от груди в петлях TRX','Жим от груди в петлях TRX','{"aliases":["TRX Chest Press","Suspension Chest Press"],"tags":[],"equipmentKeys":["Прочее оборудование"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000135'::uuid,'Жим Паллофа на коленях','Жим Паллофа на коленях','{"aliases":[],"tags":[],"equipmentKeys":["Блочный тренажёр"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000134'::uuid,'Жим Паллофа стоя','Жим Паллофа стоя','{"aliases":[],"tags":[],"equipmentKeys":["Блочный тренажёр"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000068'::uuid,'Жим узким хватом в Смите','Жим лёжа узким хватом в Смите','{"aliases":["Жим узким хватом в Смите","узкий жим смит"],"tags":[],"equipmentKeys":["Машина Смита"],"measurementType":"reps","previousName":"Жим узким хватом в Смите"}'::jsonb),
('33333333-3333-4333-8333-000000000007'::uuid,'Жим штанги лёжа в Смите','Жим штанги лёжа в Смите','{"aliases":["жим смита лежа"],"tags":[],"equipmentKeys":["Машина Смита"],"measurementType":"reps"}'::jsonb),
('44444444-4444-4444-8444-000000000059'::uuid,'Жим штанги лёжа узким хватом','Жим штанги лёжа узким хватом','{"aliases":["Close Grip Barbell Bench Press","узкий жим","жим на трицепс"],"tags":[],"equipmentKeys":["Штанга"],"measurementType":"reps","groupKey":"60-74","groupTitle":"Жим штанги лёжа"}'::jsonb),
('33333333-3333-4333-8333-000000000008'::uuid,'Жим штанги на наклонной скамье в Смите','Жим штанги на наклонной скамье в Смите','{"aliases":["наклонный жим смит"],"tags":[],"equipmentKeys":["Машина Смита"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000004'::uuid,'Жим штанги на скамье с отрицательным наклоном','Жим штанги на скамье с отрицательным наклоном','{"aliases":[],"tags":[],"equipmentKeys":["Штанга"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000108'::uuid,'Зашагивания на низкую платформу','Зашагивания на низкую платформу с гантелями','{"aliases":["Зашагивания на низкую платформу"],"tags":[],"equipmentKeys":["Гантели"],"measurementType":"reps","previousName":"Зашагивания на низкую платформу"}'::jsonb),
('22222222-2222-2222-2222-222222222232'::uuid,'Зашагивания на платформу','Зашагивания на платформу','{"aliases":["подъемы на тумбу","степ ап"],"tags":[],"equipmentKeys":["Собственный вес"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000120'::uuid,'Инверсия стопы на нижнем блоке','Инверсия стопы на нижнем блоке','{"aliases":[],"tags":[],"equipmentKeys":["Блочный тренажёр"],"measurementType":"reps"}'::jsonb),
('44444444-4444-4444-8444-000000000004'::uuid,'Испанские приседания с резинкой','Испанские приседания с резинкой','{"aliases":["Spanish Squat"],"tags":[],"equipmentKeys":["Резинка"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000125'::uuid,'Казачьи приседания','Казачьи приседания','{"aliases":[],"tags":[],"equipmentKeys":["Собственный вес"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000056'::uuid,'Концентрированные сгибания с гантелью','Концентрированные сгибания с гантелью','{"aliases":[],"tags":[],"equipmentKeys":["Гантели"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000012'::uuid,'Кроссовер сверху вниз','Сведение рук в кроссовере сверху вниз','{"aliases":["Кроссовер сверху вниз","кроссовер верхние блоки","кроссовер сверху","кроссовер"],"tags":[],"equipmentKeys":["Блочный тренажёр"],"measurementType":"reps","previousName":"Кроссовер сверху вниз"}'::jsonb),
('33333333-3333-4333-8333-000000000011'::uuid,'Кроссовер снизу вверх','Сведение рук в кроссовере снизу вверх','{"aliases":["Кроссовер снизу вверх","кроссовер нижние блоки","кроссовер снизу","кроссовер"],"tags":[],"equipmentKeys":["Блочный тренажёр"],"measurementType":"reps","previousName":"Кроссовер снизу вверх"}'::jsonb),
('33333333-3333-4333-8333-000000000010'::uuid,'Кроссовер стоя','Сведение рук в кроссовере стоя','{"aliases":["Кроссовер стоя","кроссовер","сведения в кроссовере"],"tags":[],"equipmentKeys":["Блочный тренажёр"],"measurementType":"reps","previousName":"Кроссовер стоя"}'::jsonb),
('33333333-3333-4333-8333-000000000074'::uuid,'Кубковые приседания','Кубковые приседания с гантелью','{"aliases":["Кубковые приседания","гоблет присед","goblet squat","гоблет"],"tags":[],"equipmentKeys":["Гантели"],"measurementType":"reps","previousName":"Кубковые приседания"}'::jsonb),
('33333333-3333-4333-8333-000000000151'::uuid,'Лёгкий бег на дорожке','Лёгкий бег на дорожке','{"aliases":[],"tags":[],"equipmentKeys":["Тренажёр"],"measurementType":"reps"}'::jsonb),
('44444444-4444-4444-8444-000000000051'::uuid,'Лопаточные отжимания','Лопаточные отжимания','{"aliases":["Scapular Push Up"],"tags":[],"equipmentKeys":["Собственный вес"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000035'::uuid,'Лопаточные подтягивания','Лопаточные подтягивания','{"aliases":[],"tags":[],"equipmentKeys":["Турник","Собственный вес"],"measurementType":"reps"}'::jsonb),
('44444444-4444-4444-8444-000000000023'::uuid,'Марш с резинкой на сгибатели бедра','Марш с резинкой на сгибатели бедра','{"aliases":["Banded Psoas March","Banded Hip Flexor March"],"tags":[],"equipmentKeys":["Резинка"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000042'::uuid,'Махи в стороны в тренажёре','Разведение рук в стороны в тренажёре','{"aliases":["Махи в стороны в тренажёре","махи тренажер"],"tags":[],"equipmentKeys":["Тренажёр"],"measurementType":"reps","previousName":"Махи в стороны в тренажёре"}'::jsonb),
('22222222-2222-2222-2222-222222222206'::uuid,'Махи гантелей в стороны','Махи гантелей в стороны','{"aliases":["махи на среднюю дельту","разведение гантелей в стороны"],"tags":[],"equipmentKeys":["Гантели"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000040'::uuid,'Махи гантелей в стороны сидя','Махи гантелей в стороны сидя','{"aliases":["махи сидя"],"tags":[],"equipmentKeys":["Гантели"],"measurementType":"reps"}'::jsonb),
('44444444-4444-4444-8444-000000000084'::uuid,'Махи гирей','Махи гирей','{"aliases":["Kettlebell Swing","свинг","свинги","свинги гирей","махи гири","кб свинг"],"tags":[],"equipmentKeys":["Гиря"],"measurementType":"reps"}'::jsonb),
('44444444-4444-4444-8444-000000000047'::uuid,'Махи на блоке из-за корпуса','Махи на блоке из-за корпуса','{"aliases":["Behind The Back Cable Lateral Raise"],"tags":[],"equipmentKeys":["Блочный тренажёр"],"measurementType":"reps"}'::jsonb),
('22222222-2222-2222-2222-222222222229'::uuid,'Махи на заднюю дельту','Разведение гантелей в наклоне на заднюю дельту','{"aliases":["Махи на заднюю дельту","махи в наклоне","разводка задняя дельта"],"tags":[],"equipmentKeys":["Гантели"],"measurementType":"reps","previousName":"Махи на заднюю дельту"}'::jsonb),
('33333333-3333-4333-8333-000000000041'::uuid,'Махи одной рукой на нижнем блоке','Махи одной рукой на нижнем блоке','{"aliases":["махи в кроссовере"],"tags":[],"equipmentKeys":["Блочный тренажёр"],"measurementType":"reps"}'::jsonb),
('44444444-4444-4444-8444-000000000002'::uuid,'Маятниковые приседания','Маятниковые приседания','{"aliases":["Pendulum Squat","маятник"],"tags":[],"equipmentKeys":["Тренажёр"],"measurementType":"reps"}'::jsonb),
('44444444-4444-4444-8444-000000000071'::uuid,'Медвежья планка','Медвежья планка','{"aliases":["Bear Plank"],"tags":[],"equipmentKeys":["Собственный вес"],"measurementType":"time"}'::jsonb),
('44444444-4444-4444-8444-000000000082'::uuid,'Медвежья ходьба','Медвежья ходьба','{"aliases":["Bear Crawl"],"tags":[],"equipmentKeys":["Собственный вес"],"measurementType":"reps"}'::jsonb),
('22222222-2222-2222-2222-222222222225'::uuid,'Мёртвая тяга','Тяга штанги на прямых ногах','{"aliases":["Мёртвая тяга","тяга прямые ноги","stiff leg deadlift"],"tags":[],"equipmentKeys":["Штанга"],"measurementType":"reps","previousName":"Мёртвая тяга"}'::jsonb),
('33333333-3333-4333-8333-000000000132'::uuid,'Мёртвый жук','Мёртвый жук','{"aliases":["dead bug"],"tags":[],"equipmentKeys":["Собственный вес"],"measurementType":"reps"}'::jsonb),
('22222222-2222-2222-2222-222222222222'::uuid,'Молотки','Молотковые сгибания рук с гантелями','{"aliases":["Молотки","молот","hammer curl"],"tags":[],"equipmentKeys":["Гантели"],"measurementType":"reps","previousName":"Молотки"}'::jsonb),
('44444444-4444-4444-8444-000000000055'::uuid,'Молотковые сгибания к противоположному плечу','Молотковые сгибания с гантелями к противоположному плечу','{"aliases":["Молотковые сгибания к противоположному плечу","Cross Body Hammer Curl"],"tags":[],"equipmentKeys":["Гантели"],"measurementType":"reps","previousName":"Молотковые сгибания к противоположному плечу"}'::jsonb),
('33333333-3333-4333-8333-000000000031'::uuid,'Низкая тяга в тренажёре','Низкая тяга в тренажёре','{"aliases":["low row"],"tags":[],"equipmentKeys":["Тренажёр"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000094'::uuid,'Нордические сгибания','Нордические сгибания','{"aliases":["нордик","скандинавские сгибания"],"tags":["Фиксатор стоп"],"equipmentKeys":["Собственный вес"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000043'::uuid,'Обратная бабочка','Обратная бабочка на заднюю дельту','{"aliases":["Обратная бабочка","реверс пек дек"],"tags":[],"equipmentKeys":["Тренажёр"],"measurementType":"reps","previousName":"Обратная бабочка"}'::jsonb),
('33333333-3333-4333-8333-000000000097'::uuid,'Обратная гиперэкстензия','Обратная гиперэкстензия','{"aliases":[],"tags":[],"equipmentKeys":["Тренажёр"],"measurementType":"reps"}'::jsonb),
('44444444-4444-4444-8444-000000000008'::uuid,'Обратные нордические разгибания','Обратные нордические разгибания','{"aliases":["Reverse Nordic Curl"],"tags":[],"equipmentKeys":["Собственный вес"],"measurementType":"reps"}'::jsonb),
('44444444-4444-4444-8444-000000000060'::uuid,'Обратные отжимания от скамьи','Обратные отжимания от скамьи','{"aliases":["Bench Dips"],"tags":["Скамья"],"equipmentKeys":["Собственный вес"],"measurementType":"reps"}'::jsonb),
('44444444-4444-4444-8444-000000000058'::uuid,'Обратные сгибания рук на блоке','Обратные сгибания рук на блоке','{"aliases":["Reverse Cable Curl"],"tags":[],"equipmentKeys":["Блочный тренажёр"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000059'::uuid,'Обратные сгибания рук со штангой','Обратные сгибания рук со штангой','{"aliases":["обратный подъем на бицепс"],"tags":[],"equipmentKeys":["Штанга"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000140'::uuid,'Обратные скручивания','Обратные скручивания','{"aliases":[],"tags":[],"equipmentKeys":["Собственный вес"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000117'::uuid,'Ослиные подъёмы на носки','Ослиные подъёмы на носки','{"aliases":["Подъёмы на носки"],"tags":[],"equipmentKeys":["Тренажёр"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000103'::uuid,'Отведение ног сидя в тренажёре','Отведение ног сидя в тренажёре','{"aliases":["разведение ног сидя","отведение бедер сидя"],"tags":[],"equipmentKeys":["Тренажёр"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000105'::uuid,'Отведение ноги в сторону в кроссовере','Отведение ноги в сторону в кроссовере','{"aliases":[],"tags":[],"equipmentKeys":["Блочный тренажёр"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000106'::uuid,'Отведение ноги лёжа на боку','Отведение ноги лёжа на боку','{"aliases":[],"tags":[],"equipmentKeys":["Собственный вес"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000104'::uuid,'Отведение ноги назад в кроссовере','Отведение ноги назад в кроссовере','{"aliases":["кикбэк на ягодицы","мах назад блок"],"tags":[],"equipmentKeys":["Блочный тренажёр"],"measurementType":"reps"}'::jsonb),
('44444444-4444-4444-8444-000000000020'::uuid,'Отведение ноги стоя с резинкой','Отведение ноги стоя с резинкой','{"aliases":["Standing Band Hip Abduction"],"tags":[],"equipmentKeys":["Резинка"],"measurementType":"reps"}'::jsonb),
('22222222-2222-2222-2222-222222222226'::uuid,'Отжимания на брусьях','Отжимания на брусьях','{"aliases":["брусья","dips"],"tags":[],"equipmentKeys":["Брусья"],"measurementType":"reps"}'::jsonb),
('22222222-2222-2222-2222-222222222235'::uuid,'Отжимания на брусьях в гравитроне','Отжимания на брусьях в гравитроне','{"aliases":["брусья с противовесом"],"tags":[],"equipmentKeys":["Тренажёр","Брусья"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000015'::uuid,'Отжимания от возвышения','Отжимания от возвышения','{"aliases":[],"tags":["Возвышение"],"equipmentKeys":["Собственный вес"],"measurementType":"reps"}'::jsonb),
('44444444-4444-4444-8444-000000000028'::uuid,'Отжимания от пола','Отжимания от пола','{"aliases":["Push Up","Push-Up"],"tags":[],"equipmentKeys":["Собственный вес"],"measurementType":"reps"}'::jsonb),
('44444444-4444-4444-8444-000000000029'::uuid,'Отжимания с колен','Отжимания с колен','{"aliases":["Knee Push Up","Modified Push Up"],"tags":[],"equipmentKeys":["Собственный вес"],"measurementType":"reps"}'::jsonb),
('44444444-4444-4444-8444-000000000030'::uuid,'Отжимания с ногами на возвышении','Отжимания с ногами на возвышении','{"aliases":["Decline Push Up","Feet Elevated Push Up"],"tags":["Возвышение"],"equipmentKeys":["Собственный вес"],"measurementType":"reps"}'::jsonb),
('44444444-4444-4444-8444-000000000046'::uuid,'Отжимания уголком','Отжимания уголком','{"aliases":["Pike Push Up"],"tags":[],"equipmentKeys":["Собственный вес"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000069'::uuid,'Отжимания узким хватом от возвышения','Отжимания узким хватом от возвышения','{"aliases":[],"tags":["Возвышение"],"equipmentKeys":["Собственный вес"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000058'::uuid,'Паучьи сгибания с гантелями','Паучьи сгибания с гантелями','{"aliases":[],"tags":[],"equipmentKeys":["Гантели"],"measurementType":"reps"}'::jsonb),
('44444444-4444-4444-8444-000000000056'::uuid,'Паучьи сгибания со штангой','Паучьи сгибания со штангой','{"aliases":["Barbell Spider Curl"],"tags":[],"equipmentKeys":["Штанга"],"measurementType":"reps"}'::jsonb),
('44444444-4444-4444-8444-000000000076'::uuid,'Переноска гантели над головой','Переноска гантели над головой','{"aliases":["Dumbbell Overhead Carry","Waiter Carry"],"tags":[],"equipmentKeys":["Гантели"],"measurementType":"reps"}'::jsonb),
('44444444-4444-4444-8444-000000000077'::uuid,'Переноска гири у груди','Переноска гири у груди','{"aliases":["Kettlebell Front Rack Carry"],"tags":[],"equipmentKeys":["Гиря"],"measurementType":"reps"}'::jsonb),
('44444444-4444-4444-8444-000000000075'::uuid,'Переноска чемодана','Переноска чемодана','{"aliases":["Suitcase Carry"],"tags":[],"equipmentKeys":["Гантели"],"measurementType":"reps"}'::jsonb),
('44444444-4444-4444-8444-000000000070'::uuid,'Планка на локтях','Планка на локтях','{"aliases":["Forearm Plank","Elbow Plank","планка на предплечьях"],"tags":[],"equipmentKeys":["Собственный вес"],"measurementType":"time"}'::jsonb),
('33333333-3333-4333-8333-000000000129'::uuid,'Планка на прямых руках','Планка на прямых руках','{"aliases":[],"tags":[],"equipmentKeys":["Собственный вес"],"measurementType":"time"}'::jsonb),
('44444444-4444-4444-8444-000000000072'::uuid,'Планка с движением корпуса назад','Планка с движением корпуса назад','{"aliases":["Body Saw Plank","Body Saw"],"tags":[],"equipmentKeys":["Собственный вес"],"measurementType":"reps"}'::jsonb),
('22222222-2222-2222-2222-222222222220'::uuid,'Подтягивания','Подтягивания','{"aliases":["подтягивания турник","pull up"],"tags":["Турник"],"equipmentKeys":["Турник","Собственный вес"],"measurementType":"reps"}'::jsonb),
('22222222-2222-2222-2222-222222222234'::uuid,'Подтягивания в гравитроне','Подтягивания в гравитроне','{"aliases":["подтягивания с противовесом"],"tags":[],"equipmentKeys":["Тренажёр"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000025'::uuid,'Подтягивания нейтральным хватом','Подтягивания нейтральным хватом','{"aliases":["подтягивания параллельный хват"],"tags":["Турник"],"equipmentKeys":["Турник","Собственный вес"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000026'::uuid,'Подтягивания обратным хватом','Подтягивания обратным хватом','{"aliases":["подтягивания снизу","chin up"],"tags":["Турник"],"equipmentKeys":["Турник","Собственный вес"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000047'::uuid,'Подъём гантелей перед собой поочерёдно','Подъём гантелей перед собой поочерёдно','{"aliases":[],"tags":[],"equipmentKeys":["Гантели"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000046'::uuid,'Подъём гантелей перед собой сидя','Подъём гантелей перед собой сидя','{"aliases":[],"tags":[],"equipmentKeys":["Гантели"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000143'::uuid,'Подъём коленей в висе','Подъём коленей в висе','{"aliases":[],"tags":["Турник"],"equipmentKeys":["Собственный вес"],"measurementType":"reps"}'::jsonb),
('44444444-4444-4444-8444-000000000026'::uuid,'Подъём на носок сидя одной ногой с гантелью','Подъём на носок сидя одной ногой с гантелью','{"aliases":["Single Leg Seated Calf Raise","Подъёмы на носки"],"tags":[],"equipmentKeys":["Гантели"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000164'::uuid,'Подъём плеч лёжа грудью на скамье','Подъём плеч лёжа грудью на скамье','{"aliases":[],"tags":[],"equipmentKeys":["Гантели"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000144'::uuid,'Подъём прямых ног в висе','Подъём прямых ног в висе','{"aliases":[],"tags":["Турник"],"equipmentKeys":["Собственный вес"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000142'::uuid,'Подъём прямых ног лёжа','Подъём прямых ног лёжа','{"aliases":[],"tags":[],"equipmentKeys":["Собственный вес"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000141'::uuid,'Подъём согнутых ног лёжа','Подъём согнутых ног лёжа','{"aliases":[],"tags":[],"equipmentKeys":["Собственный вес"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000115'::uuid,'Подъёмы на носки в жиме ногами','Подъёмы на носки в жиме ногами','{"aliases":["икры в жиме ногами","Подъёмы на носки"],"tags":[],"equipmentKeys":["Тренажёр"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000114'::uuid,'Подъёмы на носки в Смите','Подъёмы на носки в Смите','{"aliases":["икры смит","Подъёмы на носки"],"tags":[],"equipmentKeys":["Машина Смита"],"measurementType":"reps"}'::jsonb),
('22222222-2222-2222-2222-222222222228'::uuid,'Подъёмы на носки сидя','Подъёмы на носки сидя в тренажёре','{"aliases":["Подъёмы на носки сидя","икры сидя","Подъёмы на носки"],"tags":[],"equipmentKeys":["Тренажёр"],"measurementType":"reps","previousName":"Подъёмы на носки сидя"}'::jsonb),
('44444444-4444-4444-8444-000000000025'::uuid,'Подъёмы на носки сидя в Смите','Подъёмы на носки сидя в Смите','{"aliases":["Smith Seated Calf Raise","Подъёмы на носки"],"tags":[],"equipmentKeys":["Машина Смита"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000113'::uuid,'Подъёмы на носки стоя в тренажёре','Подъёмы на носки стоя в тренажёре','{"aliases":["икры стоя","Подъёмы на носки"],"tags":[],"equipmentKeys":["Тренажёр"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000116'::uuid,'Подъёмы на носок одной ногой','Подъёмы на носок одной ногой','{"aliases":["Подъёмы на носки"],"tags":[],"equipmentKeys":["Собственный вес"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000118'::uuid,'Подъёмы носков сидя','Подъёмы носков сидя','{"aliases":[],"tags":[],"equipmentKeys":["Собственный вес"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000119'::uuid,'Подъёмы носков у стены','Подъёмы носков у стены','{"aliases":[],"tags":[],"equipmentKeys":["Собственный вес"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000075'::uuid,'Полуприседы с собственным весом','Полуприседы с собственным весом','{"aliases":[],"tags":[],"equipmentKeys":["Собственный вес"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000121'::uuid,'Приведение ног сидя в тренажёре','Приведение ног сидя в тренажёре','{"aliases":["сведение ног сидя"],"tags":[],"equipmentKeys":["Тренажёр"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000122'::uuid,'Приведение ноги в кроссовере','Приведение ноги в кроссовере','{"aliases":[],"tags":[],"equipmentKeys":["Блочный тренажёр"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000123'::uuid,'Приведение ноги лёжа на боку','Приведение ноги лёжа на боку','{"aliases":[],"tags":[],"equipmentKeys":["Собственный вес"],"measurementType":"reps"}'::jsonb),
('44444444-4444-4444-8444-000000000005'::uuid,'Приседания «пистолет»','Приседания «пистолет»','{"aliases":["Pistol Squat","Single Leg Squat"],"tags":[],"equipmentKeys":["Собственный вес"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000076'::uuid,'Приседания на стул','Приседания на стул','{"aliases":[],"tags":["Стул"],"equipmentKeys":["Собственный вес"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000073'::uuid,'Приседания на ящик','Приседания со штангой на ящик','{"aliases":["Приседания на ящик"],"tags":[],"equipmentKeys":["Штанга"],"measurementType":"reps","previousName":"Приседания на ящик"}'::jsonb),
('44444444-4444-4444-8444-000000000001'::uuid,'Приседания с поясом','Приседания с поясом','{"aliases":["Belt Squat","белт скват"],"tags":[],"equipmentKeys":["Тренажёр"],"measurementType":"reps"}'::jsonb),
('22222222-2222-2222-2222-222222222209'::uuid,'Приседания со штангой','Приседания со штангой','{"aliases":["присед штанга"],"tags":[],"equipmentKeys":["Штанга"],"measurementType":"reps"}'::jsonb),
('44444444-4444-4444-8444-000000000065'::uuid,'Пронация и супинация предплечья с гантелью','Пронация и супинация предплечья с гантелью','{"aliases":["Dumbbell Forearm Pronation Supination"],"tags":[],"equipmentKeys":["Гантели"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000158'::uuid,'Прыжки на скакалке','Прыжки на скакалке','{"aliases":[],"tags":["Скакалка"],"equipmentKeys":["Собственный вес"],"measurementType":"reps"}'::jsonb),
('44444444-4444-4444-8444-000000000096'::uuid,'Прыжки на тумбу','Прыжки на тумбу','{"aliases":["Box Jump"],"tags":["Тумба"],"equipmentKeys":["Собственный вес"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000024'::uuid,'Пуловер в тренажёре','Пуловер в тренажёре','{"aliases":["пулловер тренажер"],"tags":[],"equipmentKeys":["Тренажёр"],"measurementType":"reps"}'::jsonb),
('44444444-4444-4444-8444-000000000040'::uuid,'Пуловер с гантелью','Пуловер с гантелью','{"aliases":["Dumbbell Pullover","пулловер гантель"],"tags":[],"equipmentKeys":["Гантели"],"measurementType":"reps"}'::jsonb),
('44444444-4444-4444-8444-000000000031'::uuid,'Разведение гантелей лёжа','Разведение гантелей лёжа','{"aliases":["Dumbbell Fly","Dumbbell Chest Fly","разводка лёжа"],"tags":[],"equipmentKeys":["Гантели"],"measurementType":"reps"}'::jsonb),
('44444444-4444-4444-8444-000000000049'::uuid,'Разведение резинки перед собой','Разведение резинки перед собой','{"aliases":["Band Pull Apart"],"tags":[],"equipmentKeys":["Резинка"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000044'::uuid,'Разведение рук на блоках на заднюю дельту','Разведение рук на блоках на заднюю дельту','{"aliases":[],"tags":[],"equipmentKeys":["Блочный тренажёр"],"measurementType":"reps"}'::jsonb),
('44444444-4444-4444-8444-000000000017'::uuid,'Разгибание бедра на четвереньках с резинкой','Разгибание бедра на четвереньках с резинкой','{"aliases":["Banded Donkey Kick"],"tags":[],"equipmentKeys":["Резинка"],"measurementType":"reps"}'::jsonb),
('44444444-4444-4444-8444-000000000062'::uuid,'Разгибание гантели из-за головы двумя руками','Разгибание гантели из-за головы двумя руками','{"aliases":["Two Hand Dumbbell Overhead Triceps Extension","французский жим гантель двумя руками"],"tags":[],"equipmentKeys":["Гантели"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000063'::uuid,'Разгибание руки на блоке одной рукой','Разгибание одной руки на блоке на трицепс','{"aliases":["Разгибание руки на блоке одной рукой","трицепс одной рукой на блоке","Разгибания на блоке","разгибание на трицепс","трицепс на блоке"],"tags":[],"equipmentKeys":["Блочный тренажёр"],"measurementType":"reps","previousName":"Разгибание руки на блоке одной рукой"}'::jsonb),
('44444444-4444-4444-8444-000000000061'::uuid,'Разгибание руки с гантелью в наклоне','Разгибание руки с гантелью в наклоне','{"aliases":["Dumbbell Triceps Kickback"],"tags":[],"equipmentKeys":["Гантели"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000067'::uuid,'Разгибание руки с гантелью из-за головы сидя','Разгибание руки с гантелью из-за головы сидя','{"aliases":[],"tags":[],"equipmentKeys":["Гантели"],"measurementType":"reps"}'::jsonb),
('44444444-4444-4444-8444-000000000064'::uuid,'Разгибания кистей со штангой','Разгибания кистей со штангой','{"aliases":["Reverse Barbell Wrist Curl","Barbell Wrist Extension"],"tags":[],"equipmentKeys":["Штанга"],"measurementType":"reps"}'::jsonb),
('22222222-2222-2222-2222-222222222214'::uuid,'Разгибания ног','Разгибания ног в тренажёре','{"aliases":["Разгибания ног","разгибание ног сидя"],"tags":[],"equipmentKeys":["Тренажёр"],"measurementType":"reps","previousName":"Разгибания ног"}'::jsonb),
('33333333-3333-4333-8333-000000000084'::uuid,'Разгибания ног поочерёдно','Поочерёдные разгибания ног в тренажёре','{"aliases":["Разгибания ног поочерёдно"],"tags":[],"equipmentKeys":["Тренажёр"],"measurementType":"reps","previousName":"Разгибания ног поочерёдно"}'::jsonb),
('44444444-4444-4444-8444-000000000093'::uuid,'Разгибания рук в петлях TRX','Разгибания рук в петлях TRX','{"aliases":["TRX Triceps Extension","Suspension Triceps Extension"],"tags":[],"equipmentKeys":["Прочее оборудование"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000070'::uuid,'Разгибания рук в тренажёре','Разгибания рук в тренажёре','{"aliases":[],"tags":[],"equipmentKeys":["Тренажёр"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000064'::uuid,'Разгибания рук из-за головы с канатом','Разгибания рук из-за головы с канатом','{"aliases":["трицепс канат из-за головы","французский жим канат","разгибание на трицепс"],"tags":[],"equipmentKeys":["Блочный тренажёр"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000062'::uuid,'Разгибания рук на блоке обратным хватом','Разгибания рук на блоке обратным хватом','{"aliases":["трицепс обратный хват","Разгибания на блоке","разгибание на трицепс","трицепс на блоке"],"tags":[],"equipmentKeys":["Блочный тренажёр"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000061'::uuid,'Разгибания рук на блоке с канатом','Разгибание рук на блоке с канатной рукоятью','{"aliases":["Разгибания рук на блоке с канатом","трицепс канат вниз","трицепс канат","разгибание на трицепс с канатом","разгибание с веревкой","Разгибания на блоке","разгибание на трицепс","трицепс на блоке"],"tags":[],"equipmentKeys":["Блочный тренажёр"],"measurementType":"reps","previousName":"Разгибания рук на блоке с канатом"}'::jsonb),
('33333333-3333-4333-8333-000000000107'::uuid,'Ракушка лёжа на боку','Ракушка лёжа на боку','{"aliases":[],"tags":[],"equipmentKeys":["Собственный вес"],"measurementType":"reps"}'::jsonb),
('22222222-2222-2222-2222-222222222212'::uuid,'Румынская тяга','Румынская тяга со штангой','{"aliases":["Румынская тяга","румынка штанга","rdl штанга","barbell rdl","rdl","румынка","romanian deadlift","румынская штанга"],"tags":[],"equipmentKeys":["Штанга"],"measurementType":"reps","previousName":"Румынская тяга"}'::jsonb),
('33333333-3333-4333-8333-000000000091'::uuid,'Румынская тяга в Смите','Румынская тяга в Смите','{"aliases":["румынка смит","rdl смит","rdl","румынка","romanian deadlift"],"tags":[],"equipmentKeys":["Машина Смита"],"measurementType":"reps"}'::jsonb),
('44444444-4444-4444-8444-000000000011'::uuid,'Румынская тяга на нижнем блоке','Румынская тяга на нижнем блоке','{"aliases":["Cable Romanian Deadlift","Cable RDL","румынка блок","rdl блок","rdl","румынка","romanian deadlift"],"tags":[],"equipmentKeys":["Блочный тренажёр"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000090'::uuid,'Румынская тяга на одной ноге','Румынская тяга на одной ноге с гантелями','{"aliases":["Румынская тяга на одной ноге","румынка одна нога","single leg rdl","rdl","румынка","romanian deadlift"],"tags":[],"equipmentKeys":["Гантели"],"measurementType":"reps","previousName":"Румынская тяга на одной ноге"}'::jsonb),
('33333333-3333-4333-8333-000000000089'::uuid,'Румынская тяга с гантелями','Румынская тяга с гантелями','{"aliases":["румынка гантели","rdl гантели","rdl","румынка","romanian deadlift"],"tags":[],"equipmentKeys":["Гантели"],"measurementType":"reps"}'::jsonb),
('44444444-4444-4444-8444-000000000078'::uuid,'Русские скручивания','Русские скручивания','{"aliases":["Russian Twist"],"tags":[],"equipmentKeys":["Собственный вес"],"measurementType":"reps"}'::jsonb),
('44444444-4444-4444-8444-000000000086'::uuid,'Рывок гири','Рывок гири','{"aliases":["Kettlebell Snatch"],"tags":[],"equipmentKeys":["Гиря"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000154'::uuid,'Сайклинг с низким сопротивлением','Сайклинг с низким сопротивлением','{"aliases":[],"tags":[],"equipmentKeys":["Тренажёр"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000165'::uuid,'Сведение лопаток в тренажёре','Сведение лопаток в тренажёре','{"aliases":[],"tags":[],"equipmentKeys":["Тренажёр"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000128'::uuid,'Сведение ног с мячом лёжа','Сведение ног с мячом лёжа','{"aliases":[],"tags":["Мяч"],"equipmentKeys":["Собственный вес"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000013'::uuid,'Сведение рук в тренажёре бабочка','Сведение рук в тренажёре «Бабочка»','{"aliases":["Сведение рук в тренажёре бабочка","бабочка","пек дек","pec deck"],"tags":[],"equipmentKeys":["Тренажёр"],"measurementType":"reps","previousName":"Сведение рук в тренажёре бабочка"}'::jsonb),
('44444444-4444-4444-8444-000000000032'::uuid,'Сведение рук на блоках лёжа','Сведение рук на блоках лёжа','{"aliases":["Lying Cable Fly"],"tags":[],"equipmentKeys":["Блочный тренажёр"],"measurementType":"reps"}'::jsonb),
('44444444-4444-4444-8444-000000000022'::uuid,'Сгибание бедра на нижнем блоке','Сгибание бедра на нижнем блоке','{"aliases":["Cable Hip Flexion"],"tags":[],"equipmentKeys":["Блочный тренажёр"],"measurementType":"reps"}'::jsonb),
('44444444-4444-4444-8444-000000000014'::uuid,'Сгибание ног лёжа с резинкой','Сгибание ног лёжа с резинкой','{"aliases":["Banded Lying Leg Curl"],"tags":[],"equipmentKeys":["Резинка"],"measurementType":"reps"}'::jsonb),
('44444444-4444-4444-8444-000000000013'::uuid,'Сгибание ноги на нижнем блоке лёжа','Сгибание ноги на нижнем блоке лёжа','{"aliases":["Lying Cable Leg Curl"],"tags":[],"equipmentKeys":["Блочный тренажёр"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000088'::uuid,'Сгибание ноги стоя в тренажёре','Сгибание ноги стоя в тренажёре','{"aliases":["сгибание ног стоя","Сгибания ног"],"tags":[],"equipmentKeys":["Тренажёр"],"measurementType":"reps"}'::jsonb),
('22222222-2222-2222-2222-222222222223'::uuid,'Сгибание рук с гантелями (супинация)','Сгибание рук с гантелями (супинация)','{"aliases":["бицепс гантели супинация"],"tags":[],"equipmentKeys":["Гантели"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000060'::uuid,'Сгибания Зоттмана','Сгибания Зоттмана','{"aliases":[],"tags":[],"equipmentKeys":["Гантели"],"measurementType":"reps"}'::jsonb),
('44444444-4444-4444-8444-000000000063'::uuid,'Сгибания кистей со штангой','Сгибания кистей со штангой','{"aliases":["Barbell Wrist Curl"],"tags":[],"equipmentKeys":["Штанга"],"measurementType":"reps"}'::jsonb),
('44444444-4444-4444-8444-000000000094'::uuid,'Сгибания ног в петлях TRX','Сгибания ног в петлях TRX','{"aliases":["TRX Hamstring Curl","Suspension Leg Curl"],"tags":[],"equipmentKeys":["Прочее оборудование"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000086'::uuid,'Сгибания ног лёжа','Сгибание ног лёжа в тренажёре','{"aliases":["Сгибания ног лёжа","сгибание ног лёжа","сгибание голени лежа","lying leg curl","Сгибания ног"],"tags":[],"equipmentKeys":["Тренажёр"],"measurementType":"reps","previousName":"Сгибания ног лёжа"}'::jsonb),
('33333333-3333-4333-8333-000000000096'::uuid,'Сгибания ног на скользящей опоре','Сгибания ног на скользящей опоре','{"aliases":[],"tags":["Скользящая опора"],"equipmentKeys":["Собственный вес"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000095'::uuid,'Сгибания ног с фитболом','Сгибания ног с фитболом','{"aliases":[],"tags":["Фитбол"],"equipmentKeys":["Собственный вес"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000087'::uuid,'Сгибания ног сидя','Сгибание ног сидя в тренажёре','{"aliases":["Сгибания ног сидя","сгибание ног сидя","сгибание голени сидя","seated leg curl","Сгибания ног"],"tags":[],"equipmentKeys":["Тренажёр"],"measurementType":"reps","previousName":"Сгибания ног сидя"}'::jsonb),
('44444444-4444-4444-8444-000000000092'::uuid,'Сгибания рук в петлях TRX','Сгибания рук в петлях TRX','{"aliases":["TRX Biceps Curl","Suspension Biceps Curl"],"tags":[],"equipmentKeys":["Прочее оборудование"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000053'::uuid,'Сгибания рук в тренажёре','Сгибания рук в тренажёре','{"aliases":["бицепс машина"],"tags":[],"equipmentKeys":["Тренажёр"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000057'::uuid,'Сгибания рук на наклонной скамье','Сгибания рук с гантелями на наклонной скамье','{"aliases":["Сгибания рук на наклонной скамье"],"tags":[],"equipmentKeys":["Гантели"],"measurementType":"reps","previousName":"Сгибания рук на наклонной скамье"}'::jsonb),
('33333333-3333-4333-8333-000000000054'::uuid,'Сгибания рук на нижнем блоке','Сгибания рук на нижнем блоке','{"aliases":["бицепс блок"],"tags":[],"equipmentKeys":["Блочный тренажёр"],"measurementType":"reps"}'::jsonb),
('44444444-4444-4444-8444-000000000057'::uuid,'Сгибания рук на скамье Скотта с блоком','Сгибания рук на скамье Скотта с блоком','{"aliases":["Cable Preacher Curl","скотт блок","скотт","preacher curl"],"tags":[],"equipmentKeys":["Блочный тренажёр"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000052'::uuid,'Сгибания рук на скамье Скотта с гантелью','Сгибания рук на скамье Скотта с гантелью','{"aliases":["скотт гантель","скотт","preacher curl"],"tags":[],"equipmentKeys":["Гантели"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000051'::uuid,'Сгибания рук на скамье Скотта со штангой','Сгибания рук на скамье Скотта со штангой','{"aliases":["скотт штанга","скотт","preacher curl"],"tags":[],"equipmentKeys":["Штанга"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000055'::uuid,'Сгибания рук с канатом на блоке','Сгибания рук с канатом на блоке','{"aliases":["молотки канат"],"tags":[],"equipmentKeys":["Блочный тренажёр"],"measurementType":"reps"}'::jsonb),
('22222222-2222-2222-2222-222222222221'::uuid,'Сгибания рук со штангой','Сгибания рук со штангой','{"aliases":["подъем штанги на бицепс"],"tags":[],"equipmentKeys":["Штанга"],"measurementType":"reps"}'::jsonb),
('44444444-4444-4444-8444-000000000003'::uuid,'Сисси-приседания','Сисси-приседания','{"aliases":["Sissy Squat"],"tags":[],"equipmentKeys":["Собственный вес"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000138'::uuid,'Скручивания в тренажёре','Скручивания в тренажёре','{"aliases":[],"tags":[],"equipmentKeys":["Тренажёр"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000139'::uuid,'Скручивания на верхнем блоке','Скручивания на верхнем блоке','{"aliases":["молитва на блоке"],"tags":[],"equipmentKeys":["Блочный тренажёр"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000137'::uuid,'Скручивания на полу','Скручивания на полу','{"aliases":[],"tags":[],"equipmentKeys":["Собственный вес"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000078'::uuid,'Сплит-приседания в Смите','Сплит-приседания в Смите','{"aliases":[],"tags":[],"equipmentKeys":["Машина Смита"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000077'::uuid,'Сплит-приседания на месте','Сплит-приседания с гантелями на месте','{"aliases":["Сплит-приседания на месте"],"tags":[],"equipmentKeys":["Гантели"],"measurementType":"reps","previousName":"Сплит-приседания на месте"}'::jsonb),
('44444444-4444-4444-8444-000000000007'::uuid,'Сплит-приседания с передней ногой на возвышении','Сплит-приседания с гантелями с передней ногой на возвышении','{"aliases":["Сплит-приседания с передней ногой на возвышении","Front Foot Elevated Split Squat"],"tags":[],"equipmentKeys":["Гантели"],"measurementType":"reps","previousName":"Сплит-приседания с передней ногой на возвышении"}'::jsonb),
('33333333-3333-4333-8333-000000000152'::uuid,'Спринт на дорожке','Спринт на дорожке','{"aliases":[],"tags":[],"equipmentKeys":["Тренажёр"],"measurementType":"reps"}'::jsonb),
('44444444-4444-4444-8444-000000000006'::uuid,'Спуск с платформы одной ногой','Спуск с платформы одной ногой','{"aliases":["Step Down","Single Leg Step Down"],"tags":[],"equipmentKeys":["Собственный вес"],"measurementType":"reps"}'::jsonb),
('22222222-2222-2222-2222-222222222216'::uuid,'Становая тяга','Становая тяга со штангой','{"aliases":["Становая тяга","становая","deadlift"],"tags":[],"equipmentKeys":["Штанга"],"measurementType":"reps","previousName":"Становая тяга"}'::jsonb),
('44444444-4444-4444-8444-000000000010'::uuid,'Становая тяга с гирей','Становая тяга с гирей','{"aliases":["Kettlebell Deadlift"],"tags":[],"equipmentKeys":["Гиря"],"measurementType":"reps"}'::jsonb),
('44444444-4444-4444-8444-000000000009'::uuid,'Становая тяга с трэп-грифом','Становая тяга с трэп-грифом','{"aliases":["Trap Bar Deadlift","Hex Bar Deadlift","трап гриф","гекс гриф"],"tags":[],"equipmentKeys":["Штанга"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000111'::uuid,'Становая тяга сумо','Становая тяга сумо со штангой','{"aliases":["Становая тяга сумо","становая сумо"],"tags":[],"equipmentKeys":["Штанга"],"measurementType":"reps","previousName":"Становая тяга сумо"}'::jsonb),
('33333333-3333-4333-8333-000000000157'::uuid,'Степпер','Степпер','{"aliases":[],"tags":[],"equipmentKeys":["Тренажёр"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000126'::uuid,'Сумо-приседания в Смите','Сумо-приседания в Смите','{"aliases":[],"tags":[],"equipmentKeys":["Машина Смита"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000110'::uuid,'Сумо-приседания с гантелью','Приседания сумо с гантелью','{"aliases":["Сумо-приседания с гантелью"],"tags":[],"equipmentKeys":["Гантели"],"measurementType":"reps","previousName":"Сумо-приседания с гантелью"}'::jsonb),
('44444444-4444-4444-8444-000000000089'::uuid,'Толкание саней','Толкание саней','{"aliases":["Sled Push","Prowler Push"],"tags":[],"equipmentKeys":["Прочее оборудование"],"measurementType":"reps"}'::jsonb),
('44444444-4444-4444-8444-000000000083'::uuid,'Турецкий подъём','Турецкий подъём','{"aliases":["Turkish Get Up"],"tags":[],"equipmentKeys":["Гиря"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000033'::uuid,'Тяга блока к поясу узким параллельным хватом','Тяга блока к поясу узким параллельным хватом','{"aliases":["тяга нижнего блока узкий хват"],"tags":[],"equipmentKeys":["Блочный тренажёр"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000034'::uuid,'Тяга блока к поясу широким хватом','Тяга блока к поясу широким хватом','{"aliases":["тяга нижнего блока широкий хват"],"tags":[],"equipmentKeys":["Блочный тренажёр"],"measurementType":"reps","groupKey":"36-242","groupTitle":"Горизонтальная тяга блока"}'::jsonb),
('33333333-3333-4333-8333-000000000020'::uuid,'Тяга верхнего блока нейтральным хватом','Тяга верхнего блока нейтральным хватом','{"aliases":["верхний блок параллельный хват","вертикальная тяга","тяга вертикальная"],"tags":[],"equipmentKeys":["Блочный тренажёр"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000021'::uuid,'Тяга верхнего блока обратным хватом','Тяга верхнего блока обратным хватом','{"aliases":["верхний блок обратный хват","вертикальная тяга","тяга вертикальная"],"tags":[],"equipmentKeys":["Блочный тренажёр"],"measurementType":"reps"}'::jsonb),
('44444444-4444-4444-8444-000000000036'::uuid,'Тяга верхнего блока одной рукой','Тяга верхнего блока одной рукой','{"aliases":["Single Arm Lat Pulldown","вертикальная тяга","тяга вертикальная"],"tags":[],"equipmentKeys":["Блочный тренажёр"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000022'::uuid,'Тяга верхнего блока широким хватом к груди','Тяга верхнего блока широким хватом к груди','{"aliases":["верхний блок широкий хват","вертикальная тяга","тяга вертикальная"],"tags":[],"equipmentKeys":["Блочный тренажёр"],"measurementType":"reps","groupKey":"16-246","groupTitle":"Вертикальная тяга верхнего блока"}'::jsonb),
('22222222-2222-2222-2222-222222222230'::uuid,'Тяга гантелей в наклоне на спину','Тяга гантели одной рукой с опорой на скамью','{"aliases":["Тяга гантелей в наклоне на спину","тяга одной гантели к поясу"],"tags":[],"equipmentKeys":["Гантели"],"measurementType":"reps","previousName":"Тяга гантелей в наклоне на спину"}'::jsonb),
('33333333-3333-4333-8333-000000000017'::uuid,'Тяга гантелей лёжа грудью на наклонной скамье','Тяга гантелей лёжа грудью на наклонной скамье','{"aliases":[],"tags":[],"equipmentKeys":["Гантели"],"measurementType":"reps"}'::jsonb),
('44444444-4444-4444-8444-000000000048'::uuid,'Тяга гантелей на заднюю дельту','Тяга гантелей на заднюю дельту','{"aliases":["Dumbbell Rear Delt Row"],"tags":[],"equipmentKeys":["Гантели"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000019'::uuid,'Тяга горизонтального блока одной рукой','Тяга горизонтального блока одной рукой','{"aliases":["горизонтальная тяга","тяга горизонтальная"],"tags":[],"equipmentKeys":["Блочный тренажёр"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000018'::uuid,'Тяга горизонтального блока с упором грудью','Тяга горизонтального блока с упором грудью','{"aliases":["горизонтальная тяга","тяга горизонтальная"],"tags":[],"equipmentKeys":["Блочный тренажёр"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000032'::uuid,'Тяга каната к груди сидя','Тяга каната к груди сидя','{"aliases":["тяга веревки сидя"],"tags":[],"equipmentKeys":["Блочный тренажёр"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000045'::uuid,'Тяга каната к лицу','Тяга каната к лицу','{"aliases":["фейс пул","face pull","тяга к лицу"],"tags":[],"equipmentKeys":["Блочный тренажёр"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000112'::uuid,'Тяга каната между ног','Тяга каната между ног','{"aliases":["пул тру","pull through"],"tags":[],"equipmentKeys":["Блочный тренажёр"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000029'::uuid,'Тяга лэндмайн одной рукой','Тяга лэндмайн одной рукой','{"aliases":[],"tags":[],"equipmentKeys":["Штанга"],"measurementType":"reps"}'::jsonb),
('44444444-4444-4444-8444-000000000039'::uuid,'Тяга одной рукой в тренажёре','Тяга одной рукой в тренажёре','{"aliases":["Single Arm Machine Row"],"tags":[],"equipmentKeys":["Тренажёр"],"measurementType":"reps"}'::jsonb),
('44444444-4444-4444-8444-000000000037'::uuid,'Тяга Пендли','Тяга Пендли','{"aliases":["Pendlay Row"],"tags":[],"equipmentKeys":["Штанга"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000023'::uuid,'Тяга прямыми руками на блоке','Тяга прямыми руками на блоке','{"aliases":["пуловер на блоке","тяга блока прямыми руками"],"tags":[],"equipmentKeys":["Блочный тренажёр"],"measurementType":"reps"}'::jsonb),
('44444444-4444-4444-8444-000000000044'::uuid,'Тяга прямыми руками с резинкой','Тяга прямыми руками с резинкой','{"aliases":["Band Straight Arm Pulldown"],"tags":[],"equipmentKeys":["Резинка"],"measurementType":"reps"}'::jsonb),
('44444444-4444-4444-8444-000000000090'::uuid,'Тяга саней','Тяга саней','{"aliases":["Sled Pull","Sled Drag"],"tags":[],"equipmentKeys":["Прочее оборудование"],"measurementType":"reps"}'::jsonb),
('44444444-4444-4444-8444-000000000042'::uuid,'Тяга сверху с резинкой','Тяга сверху с резинкой','{"aliases":["Band Lat Pulldown","Resistance Band Pulldown"],"tags":[],"equipmentKeys":["Резинка"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000016'::uuid,'Тяга Т-грифа с упором грудью','Тяга Т-грифа с упором грудью','{"aliases":["т гриф с опорой"],"tags":[],"equipmentKeys":["Тренажёр"],"measurementType":"reps"}'::jsonb),
('22222222-2222-2222-2222-222222222217'::uuid,'Тяга штанги в наклоне','Тяга штанги в наклоне','{"aliases":["тяга штанги к поясу"],"tags":[],"equipmentKeys":["Штанга"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000028'::uuid,'Тяга штанги к поясу в Смите','Тяга штанги к поясу в Смите','{"aliases":[],"tags":[],"equipmentKeys":["Машина Смита"],"measurementType":"reps"}'::jsonb),
('44444444-4444-4444-8444-000000000038'::uuid,'Тяга штанги лёжа на скамье','Тяга штанги лёжа на скамье','{"aliases":["Seal Row","Prone Barbell Row"],"tags":[],"equipmentKeys":["Штанга"],"measurementType":"reps"}'::jsonb),
('44444444-4444-4444-8444-000000000067'::uuid,'Удержание дисков пальцами','Удержание дисков пальцами','{"aliases":["Plate Pinch Hold"],"tags":["Диски"],"equipmentKeys":["Штанга"],"measurementType":"time"}'::jsonb),
('33333333-3333-4333-8333-000000000136'::uuid,'Удержание корпуса hollow body','Удержание корпуса hollow body','{"aliases":[],"tags":[],"equipmentKeys":["Собственный вес"],"measurementType":"time"}'::jsonb),
('33333333-3333-4333-8333-000000000085'::uuid,'Удержание стульчика у стены','Удержание стульчика у стены','{"aliases":[],"tags":[],"equipmentKeys":["Собственный вес"],"measurementType":"time"}'::jsonb),
('33333333-3333-4333-8333-000000000147'::uuid,'Фермерская прогулка','Фермерская прогулка с гантелями','{"aliases":["Фермерская прогулка"],"tags":[],"equipmentKeys":["Гантели"],"measurementType":"reps","previousName":"Фермерская прогулка"}'::jsonb),
('22222222-2222-2222-2222-222222222208'::uuid,'Французский жим лёжа','Французский жим со штангой лёжа','{"aliases":["Французский жим лёжа","французский со штангой","французский"],"tags":[],"equipmentKeys":["Штанга"],"measurementType":"reps","previousName":"Французский жим лёжа"}'::jsonb),
('33333333-3333-4333-8333-000000000065'::uuid,'Французский жим с EZ-грифом лёжа','Французский жим с EZ-грифом лёжа','{"aliases":["французский изогнутый гриф","французский"],"tags":[],"equipmentKeys":["Штанга"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000066'::uuid,'Французский жим с гантелями нейтральным хватом','Французский жим с гантелями нейтральным хватом','{"aliases":["французский"],"tags":[],"equipmentKeys":["Гантели"],"measurementType":"reps"}'::jsonb),
('22222222-2222-2222-2222-222222222210'::uuid,'Фронтальные приседания','Фронтальные приседания со штангой','{"aliases":["Фронтальные приседания"],"tags":[],"equipmentKeys":["Штанга"],"measurementType":"reps","previousName":"Фронтальные приседания"}'::jsonb),
('44444444-4444-4444-8444-000000000087'::uuid,'Фронтальные приседания с двумя гирями','Фронтальные приседания с двумя гирями','{"aliases":["Double Kettlebell Front Squat"],"tags":[],"equipmentKeys":["Гиря"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000099'::uuid,'Хип-траст в Смите','Хип-траст в Смите','{"aliases":["ягодичный мост в смите","hip thrust","хип траст","ягодичный мост","мостик"],"tags":[],"equipmentKeys":["Машина Смита"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000100'::uuid,'Хип-траст в тренажёре','Хип-траст в тренажёре','{"aliases":["ягодичный мост в тренажёре","hip thrust","хип траст","ягодичный мост","мостик"],"tags":[],"equipmentKeys":["Тренажёр"],"measurementType":"reps"}'::jsonb),
('44444444-4444-4444-8444-000000000016'::uuid,'Хип-траст на одной ноге','Хип-траст на одной ноге','{"aliases":["Single Leg Hip Thrust","hip thrust","хип траст","ягодичный мост одна нога с опорой","ягодичный мост","мостик"],"tags":[],"equipmentKeys":["Собственный вес"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000098'::uuid,'Хип-траст со штангой','Хип-траст со штангой','{"aliases":["ягодичный мост со штангой","hip thrust barbell","hip thrust","хип траст","ягодичный мост","мостик"],"tags":[],"equipmentKeys":["Штанга"],"measurementType":"reps"}'::jsonb),
('44444444-4444-4444-8444-000000000019'::uuid,'Ходьба «монстр» с резинкой','Ходьба «монстр» с резинкой','{"aliases":["Monster Walk"],"tags":[],"equipmentKeys":["Резинка"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000149'::uuid,'Ходьба на беговой дорожке','Ходьба на беговой дорожке','{"aliases":[],"tags":[],"equipmentKeys":["Тренажёр"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000150'::uuid,'Ходьба на дорожке под уклоном','Ходьба на дорожке под уклоном','{"aliases":[],"tags":[],"equipmentKeys":["Тренажёр"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000161'::uuid,'Шраги в Смите','Шраги в Смите','{"aliases":[],"tags":[],"equipmentKeys":["Машина Смита"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000163'::uuid,'Шраги в тренажёре','Шраги в тренажёре','{"aliases":[],"tags":[],"equipmentKeys":["Тренажёр"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000162'::uuid,'Шраги на нижнем блоке','Шраги на нижнем блоке','{"aliases":[],"tags":[],"equipmentKeys":["Блочный тренажёр"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000159'::uuid,'Шраги с гантелями','Шраги с гантелями','{"aliases":[],"tags":[],"equipmentKeys":["Гантели"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000160'::uuid,'Шраги со штангой','Шраги со штангой','{"aliases":[],"tags":[],"equipmentKeys":["Штанга"],"measurementType":"reps"}'::jsonb),
('44444444-4444-4444-8444-000000000027'::uuid,'Эверсия стопы на нижнем блоке','Эверсия стопы на нижнем блоке','{"aliases":["Cable Foot Eversion","Cable Ankle Eversion"],"tags":[],"equipmentKeys":["Блочный тренажёр"],"measurementType":"reps"}'::jsonb),
('22222222-2222-2222-2222-222222222224'::uuid,'Экстензия на бицепс бедра','Разгибание корпуса на скамье с акцентом на заднюю поверхность бедра','{"aliases":["Экстензия на бицепс бедра"],"tags":[],"equipmentKeys":["Собственный вес"],"measurementType":"reps","previousName":"Экстензия на бицепс бедра"}'::jsonb),
('33333333-3333-4333-8333-000000000155'::uuid,'Эллиптический тренажёр','Эллиптический тренажёр','{"aliases":[],"tags":[],"equipmentKeys":["Тренажёр"],"measurementType":"reps"}'::jsonb),
('44444444-4444-4444-8444-000000000015'::uuid,'Ягодичный мост «лягушка»','Ягодичный мост «лягушка»','{"aliases":["Frog Pump","Frog Bridge","ягодичный мост","мостик"],"tags":[],"equipmentKeys":["Собственный вес"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000102'::uuid,'Ягодичный мост на одной ноге','Ягодичный мост на одной ноге','{"aliases":["ягодичный мост","мостик"],"tags":[],"equipmentKeys":["Собственный вес"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000101'::uuid,'Ягодичный мост с гантелью','Ягодичный мост с гантелью','{"aliases":["ягодичный мост","мостик"],"tags":[],"equipmentKeys":["Гантели"],"measurementType":"reps"}'::jsonb),
('22222222-2222-2222-2222-222222222233'::uuid,'Ягодичный мостик','Ягодичный мост с опорой спиной на скамью','{"aliases":["Ягодичный мостик","хип траст на скамье","ягодичный мост на лавке","ягодичный мост","мостик","hip thrust","хип траст"],"tags":["Скамья"],"equipmentKeys":["Собственный вес"],"measurementType":"reps","previousName":"Ягодичный мостик"}'::jsonb),
('22222222-2222-2222-2222-222222222211'::uuid,'Жим ногами','Жим ногами','{"hidden":true,"aliases":["Жим ногами"],"previousName":"Жим ногами","replacementIds":["c779dd31-2f3b-5246-856e-4f2b3d133dfa","33333333-3333-4333-8333-000000000082","33333333-3333-4333-8333-000000000083"]}'::jsonb),
('22222222-2222-2222-2222-222222222215'::uuid,'Подъёмы на носки','Подъёмы на носки','{"hidden":true,"aliases":["Подъёмы на носки"],"previousName":"Подъёмы на носки","replacementIds":["33333333-3333-4333-8333-000000000113","22222222-2222-2222-2222-222222222228","33333333-3333-4333-8333-000000000114","44444444-4444-4444-8444-000000000025","33333333-3333-4333-8333-000000000115","33333333-3333-4333-8333-000000000116","33333333-3333-4333-8333-000000000117","44444444-4444-4444-8444-000000000026","b9052ace-d853-525d-80bd-106b336ff6c1"]}'::jsonb),
('22222222-2222-2222-2222-222222222207'::uuid,'Разгибания на блоке','Разгибания на блоке','{"hidden":true,"aliases":["Разгибания на блоке","разгибание на трицепс","трицепс на блоке"],"previousName":"Разгибания на блоке","replacementIds":["af36784a-d6f8-5092-84c7-ea26c4c1f8ca","2ce46f6b-af27-5523-8a19-3b48693f1819","33333333-3333-4333-8333-000000000061","33333333-3333-4333-8333-000000000062","33333333-3333-4333-8333-000000000063","e161b689-1ec1-5195-8452-200534489ebb"]}'::jsonb),
('22222222-2222-2222-2222-222222222213'::uuid,'Сгибания ног','Сгибания ног','{"hidden":true,"aliases":["Сгибания ног"],"previousName":"Сгибания ног","replacementIds":["33333333-3333-4333-8333-000000000086","33333333-3333-4333-8333-000000000087","33333333-3333-4333-8333-000000000088","9dafc11e-e80a-5444-875d-cb30cbbde16f","951b8579-8236-5b1b-874e-98157b47c259","9fe56026-6ddf-590d-8304-d04cb68cb45c"]}'::jsonb)
) v(id,old_name,new_name,meta)
WHERE e.id=v.id AND e.trainer_id IS NULL AND NOT e.is_custom AND NOT e.is_archived
AND (e.name IS DISTINCT FROM v.new_name OR e.catalog_meta IS DISTINCT FROM v.meta);
INSERT INTO public.exercise_library(id,trainer_id,name,muscle_group,category,equipment,pattern,goal,notes,variation_type,is_custom,is_archived,catalog_meta)
VALUES
('af36784a-d6f8-5092-84c7-ea26c4c1f8ca'::uuid,NULL,'Разгибание рук на верхнем блоке с прямой рукоятью','Трицепс','Силовое','Блок','разгибание','','','none',false,false,'{"aliases":["трицепс прямая ручка","Разгибания на блоке","разгибание на трицепс","трицепс на блоке"],"tags":["Блок"],"equipmentKeys":["Блочный тренажёр"],"measurementType":"reps"}'::jsonb),
('2ce46f6b-af27-5523-8a19-3b48693f1819'::uuid,NULL,'Разгибание рук на верхнем блоке с V-рукоятью','Трицепс','Силовое','Блок','разгибание','','','none',false,false,'{"aliases":["трицепс уголок","Разгибания на блоке","разгибание на трицепс","трицепс на блоке"],"tags":["Блок"],"equipmentKeys":["Блочный тренажёр"],"measurementType":"reps"}'::jsonb),
('33333333-3333-4333-8333-000000000072'::uuid,NULL,'Приседания в Смите','Квадрицепс','Силовое','Тренажёр','приседание','','','stance_width',false,false,'{"aliases":["присед смит","Приседания в Смите с обычной постановкой ног","smith squat"],"tags":["Смит"],"equipmentKeys":["Машина Смита"],"measurementType":"reps"}'::jsonb),
('7155c964-ae02-5b77-82f2-bbfe4309273e'::uuid,NULL,'Приседания с собственным весом','Квадрицепс','Силовое','Без оборудования','приседание','','','none',false,false,'{"aliases":["воздушные приседания"],"tags":["Собственный вес"],"equipmentKeys":["Собственный вес"],"measurementType":"reps"}'::jsonb),
('851947d2-c51c-5775-8463-c203b9156c9d'::uuid,NULL,'Болгарские выпады в Смите','Ягодичные','Силовое','Тренажёр','выпад','','','none',false,false,'{"aliases":["болгарка смит","болгарка","болгарские"],"tags":["Смит, скамья"],"equipmentKeys":["Машина Смита"],"measurementType":"reps"}'::jsonb),
('3494174f-3bdd-573c-822c-9fd9b5cc225f'::uuid,NULL,'Ягодичный мост на полу двумя ногами','Ягодичные','Силовое','Без оборудования','мост','','','none',false,false,'{"aliases":["мост лёжа на полу","ягодичный мост","мостик"],"tags":["Собственный вес"],"equipmentKeys":["Собственный вес"],"measurementType":"reps"}'::jsonb),
('ec1b4aa7-893d-52cf-8198-32f832126ad7'::uuid,NULL,'Ягодичный мост со штангой на полу','Ягодичные','Силовое','Штанга','мост','','','none',false,false,'{"aliases":["barbell floor bridge","ягодичный мост","мостик"],"tags":["Штанга"],"equipmentKeys":["Штанга"],"measurementType":"reps"}'::jsonb),
('58bce8a0-d602-5182-8ae9-9a7e9c791838'::uuid,NULL,'Отведение ноги назад в тренажёре','Ягодичные','Силовое','Тренажёр','отведение','','','none',false,false,'{"aliases":["глют машина"],"tags":["Тренажёр"],"equipmentKeys":["Тренажёр"],"measurementType":"reps"}'::jsonb),
('2d34f4e8-0006-5f73-8605-5759d44fe758'::uuid,NULL,'Тяга Т-грифа без упора грудью в тренажёре','Спина','Силовое','Штанга','тяга','','','none',false,false,'{"aliases":["тяга т грифа в наклоне"],"tags":["Т-гриф"],"equipmentKeys":["Штанга"],"measurementType":"reps"}'::jsonb),
('46ccf59f-2f96-5ab2-8316-f1518c2d3c0f'::uuid,NULL,'Тяга двух гантелей в наклоне без опоры','Спина','Силовое','Гантели','тяга','','','none',false,false,'{"aliases":["тяга гантелей стоя в наклоне"],"tags":["Гантели"],"equipmentKeys":["Гантели"],"measurementType":"reps"}'::jsonb),
('ad150597-459d-5b21-817a-4edbfd7bc060'::uuid,NULL,'Подтягивания с резинкой','Спина','Силовое','Резинка','тяга','','','none',false,false,'{"aliases":["подтягивания с петлей"],"tags":["Резинка, турник"],"equipmentKeys":["Резинка","Турник"],"measurementType":"reps"}'::jsonb),
('5d61b25e-2fe1-596d-83bd-a8e73d8a5d5f'::uuid,NULL,'Разведение гантелей на наклонной скамье головой вверх','Грудь','Силовое','Гантели','разведение','','','none',false,false,'{"aliases":["наклонная разводка"],"tags":["Гантели, скамья"],"equipmentKeys":["Гантели"],"measurementType":"reps"}'::jsonb),
('7a06949e-01dc-5cdb-885d-b03792d58a88'::uuid,NULL,'Жим гантелей над головой стоя','Плечи','Силовое','Гантели','жим','','','none',false,false,'{"aliases":["жим гантелей стоя"],"tags":["Гантели"],"equipmentKeys":["Гантели"],"measurementType":"reps"}'::jsonb),
('65bee26a-2ba1-5873-84cf-c3ddff9a0d6e'::uuid,NULL,'Тяга штанги к подбородку','Плечи','Силовое','Штанга','тяга','','','none',false,false,'{"aliases":["протяжка со штангой"],"tags":["Штанга"],"equipmentKeys":["Штанга"],"measurementType":"reps"}'::jsonb),
('c8c634f2-6918-5f17-8ac2-05eeadd842dd'::uuid,NULL,'Сгибание рук с EZ-грифом стоя','Бицепс','Силовое','Штанга','сгибание','','','none',false,false,'{"aliases":["бицепс кривой гриф"],"tags":["EZ-гриф"],"equipmentKeys":["Штанга"],"measurementType":"reps"}'::jsonb),
('9dafc11e-e80a-5444-875d-cb30cbbde16f'::uuid,NULL,'Сгибание одной ноги лёжа в тренажёре','Бицепс бедра','Силовое','Тренажёр','сгибание','','','none',false,false,'{"aliases":["сгибание лёжа по одной","Сгибания ног"],"tags":["Тренажёр"],"equipmentKeys":["Тренажёр"],"measurementType":"reps"}'::jsonb),
('951b8579-8236-5b1b-874e-98157b47c259'::uuid,NULL,'Сгибание одной ноги сидя в тренажёре','Бицепс бедра','Силовое','Тренажёр','сгибание','','','none',false,false,'{"aliases":["сгибание сидя по одной","Сгибания ног"],"tags":["Тренажёр"],"equipmentKeys":["Тренажёр"],"measurementType":"reps"}'::jsonb),
('87d57dc5-aeda-5e0e-854c-ee7274aec42f'::uuid,NULL,'Разгибание одной ноги в тренажёре','Квадрицепс','Силовое','Тренажёр','разгибание','','','none',false,false,'{"aliases":["разгибание по одной"],"tags":["Тренажёр"],"equipmentKeys":["Тренажёр"],"measurementType":"reps"}'::jsonb),
('c779dd31-2f3b-5246-856e-4f2b3d133dfa'::uuid,NULL,'Жим ногами под углом 45°','Квадрицепс','Силовое','Тренажёр','приседание','','','none',false,false,'{"aliases":["наклонный жим ногами","Жим ногами"],"tags":["Тренажёр"],"equipmentKeys":["Тренажёр"],"measurementType":"reps"}'::jsonb),
('7f431ae3-f8dd-511c-859e-955f801627c5'::uuid,NULL,'Обратные выпады со штангой','Ягодичные','Силовое','Штанга','выпад','','','none',false,false,'{"aliases":["выпады назад штанга"],"tags":["Штанга"],"equipmentKeys":["Штанга"],"measurementType":"reps"}'::jsonb),
('d8945801-d49b-58c2-8f16-d25ca56159d8'::uuid,NULL,'Выпады назад в Смите','Ягодичные','Силовое','Тренажёр','выпад','','','none',false,false,'{"aliases":["обратные выпады смит"],"tags":["Смит"],"equipmentKeys":["Машина Смита"],"measurementType":"reps"}'::jsonb),
('2c063430-6db5-5c92-82f5-6febbc47108b'::uuid,NULL,'Отведение ноги назад стоя с резинкой','Ягодичные','Силовое','Резинка','отведение','','','none',false,false,'{"aliases":["кикбэк стоя резинка"],"tags":["Резинка"],"equipmentKeys":["Резинка"],"measurementType":"reps"}'::jsonb),
('99a8e817-4f25-5319-803b-d7488c1d0fe9'::uuid,NULL,'Жим штанги лёжа на полу','Грудь','Силовое','Штанга','жим','','','none',false,false,'{"aliases":["floor press"],"tags":["Штанга"],"equipmentKeys":["Штанга"],"measurementType":"reps"}'::jsonb),
('1a8f635d-1be2-53dd-8fb4-2798ef4b7d1f'::uuid,NULL,'Узкие отжимания от пола','Грудь','Силовое','Без оборудования','жим','','','none',false,false,'{"aliases":["отжимания узкая постановка"],"tags":["Собственный вес"],"equipmentKeys":["Собственный вес"],"measurementType":"reps"}'::jsonb),
('7c881102-0511-5a61-862d-26d2a600b1e4'::uuid,NULL,'Тяга гири одной рукой в наклоне','Спина','Силовое','Гиря','тяга','','','none',false,false,'{"aliases":["тяга гири к поясу"],"tags":["Гиря"],"equipmentKeys":["Гиря"],"measurementType":"reps"}'::jsonb),
('a6ab0791-c9cf-5961-8a55-72443ca682b3'::uuid,NULL,'Жим над головой сидя в Смите','Плечи','Силовое','Тренажёр','жим','','','none',false,false,'{"aliases":["жим смит плечи"],"tags":["Смит"],"equipmentKeys":["Машина Смита"],"measurementType":"reps"}'::jsonb),
('3ad22338-dde4-5875-8c8a-b05c33c563e9'::uuid,NULL,'Тяга нижнего блока к подбородку','Плечи','Силовое','Блок','тяга','','','none',false,false,'{"aliases":["протяжка в кроссовере"],"tags":["Блок"],"equipmentKeys":["Блочный тренажёр"],"measurementType":"reps"}'::jsonb),
('9f720653-ace3-5adb-8c4b-548e53ff395f'::uuid,NULL,'Молотковые сгибания на наклонной скамье','Бицепс','Силовое','Гантели','сгибание','','','none',false,false,'{"aliases":["молотки на наклонной"],"tags":["Гантели"],"equipmentKeys":["Гантели"],"measurementType":"reps"}'::jsonb),
('ebb5884e-6b6e-568b-8358-6b45b8042500'::uuid,NULL,'Разгибание руки в наклоне на нижнем блоке','Трицепс','Силовое','Блок','разгибание','','','none',false,false,'{"aliases":["кикбэк на трицепс","разгибание на трицепс"],"tags":["Блок"],"equipmentKeys":["Блочный тренажёр"],"measurementType":"reps"}'::jsonb),
('c11d0d00-6665-57e4-8760-e0fbd68b388f'::uuid,NULL,'Подъём коленей в упоре на предплечьях','Пресс','Силовое','Без оборудования','подъём','','','none',false,false,'{"aliases":["пресс на локтях в тренажёре"],"tags":["Брусья с упорами"],"equipmentKeys":["Брусья"],"measurementType":"reps"}'::jsonb),
('70d432fe-bf62-5e5c-8f4c-79c00d5d6752'::uuid,NULL,'Скручивания на наклонной скамье','Пресс','Силовое','Без оборудования','скручивание','','','none',false,false,'{"aliases":["пресс на наклонной"],"tags":["Наклонная скамья"],"equipmentKeys":["Собственный вес"],"measurementType":"reps"}'::jsonb),
('fb949a1b-7dc8-50d5-8864-4310d6325727'::uuid,NULL,'Складка лёжа','Пресс','Силовое','Без оборудования','скручивание','','','none',false,false,'{"aliases":["v ups"],"tags":["Собственный вес"],"equipmentKeys":["Собственный вес"],"measurementType":"reps"}'::jsonb),
('b9052ace-d853-525d-80bd-106b336ff6c1'::uuid,NULL,'Подъёмы на носки стоя с гантелями','Икры','Силовое','Гантели','подъём','','','none',false,false,'{"aliases":["икры стоя с гантелями","Подъёмы на носки"],"tags":["Гантели"],"equipmentKeys":["Гантели"],"measurementType":"reps"}'::jsonb),
('cd03f1bb-2ffb-54cb-8fd1-4e21ee685057'::uuid,NULL,'Велотренажёр с воздушным сопротивлением','Кардио','Кардио','Тренажёр','кардио','','','none',false,false,'{"aliases":["эйрбайк"],"tags":["Тренажёр"],"equipmentKeys":["Тренажёр"],"measurementType":"time"}'::jsonb),
('fc297a8e-6028-51f1-8195-f3023200df4d'::uuid,NULL,'Лыжный эргометр','Кардио','Кардио','Тренажёр','кардио','','','none',false,false,'{"aliases":["skierg"],"tags":["Тренажёр"],"equipmentKeys":["Тренажёр"],"measurementType":"time"}'::jsonb),
('24436730-915e-5b15-80aa-b7119c0ba15e'::uuid,NULL,'Прыжки с разведением рук и ног','Кардио','Кардио','Без оборудования','разведение','','','none',false,false,'{"aliases":["джампинг джек"],"tags":["Собственный вес"],"equipmentKeys":["Собственный вес"],"measurementType":"time"}'::jsonb),
('0454796d-2787-5793-846a-715dda09b591'::uuid,NULL,'Шраги с гирями','Трапеция','Силовое','Гиря','подъём','','','none',false,false,'{"aliases":["трапеция гири"],"tags":["Гири"],"equipmentKeys":["Гиря"],"measurementType":"reps"}'::jsonb),
('17f3d030-e1fb-51fc-8f5c-5b2f66bd0568'::uuid,NULL,'Сгибания кистей с гантелями','Предплечья','Силовое','Гантели','сгибание','','','none',false,false,'{"aliases":["кисти гантели"],"tags":["Гантели"],"equipmentKeys":["Гантели"],"measurementType":"reps"}'::jsonb),
('6c9f96b3-1763-5781-8b7d-285aebfb8e03'::uuid,NULL,'Приведение ноги стоя с резинкой','Приводящие','Силовое','Резинка','приведение','','','none',false,false,'{"aliases":["приведение бедра резинка"],"tags":["Резинка"],"equipmentKeys":["Резинка"],"measurementType":"reps"}'::jsonb),
('c79c6b9b-b3f3-54bd-8893-4de3a827b1b6'::uuid,NULL,'Разведение коленей сидя с резинкой','Отводящие','Силовое','Резинка','разведение','','','none',false,false,'{"aliases":["разведение ног петля"],"tags":["Резинка"],"equipmentKeys":["Резинка"],"measurementType":"reps"}'::jsonb),
('32b9bd55-d87b-544e-8302-97acd5f3e5ba'::uuid,NULL,'Сгибание бедра лёжа с резинкой','Сгибатели бедра','Силовое','Резинка','сгибание','','','none',false,false,'{"aliases":["марш лёжа резинка"],"tags":["Резинка"],"equipmentKeys":["Резинка"],"measurementType":"reps"}'::jsonb),
('08b6c116-dad0-5d9b-81ac-3844994f2460'::uuid,NULL,'Кубковые приседания с гирей','Квадрицепс','Силовое','Гиря','приседание','','','none',false,false,'{"aliases":["гоблет гиря","гоблет","goblet squat"],"tags":["Гиря"],"equipmentKeys":["Гиря"],"measurementType":"reps"}'::jsonb),
('da43f1eb-55f3-5908-8d87-dbba95cdb925'::uuid,NULL,'Болгарские выпады со штангой','Ягодичные','Силовое','Штанга','выпад','','','none',false,false,'{"aliases":["болгарка штанга","болгарка","болгарские"],"tags":["Штанга, скамья"],"equipmentKeys":["Штанга"],"measurementType":"reps"}'::jsonb),
('aba0c4fa-5dfe-54ca-884f-8e4bc0d12571'::uuid,NULL,'Болгарские выпады без отягощения','Ягодичные','Силовое','Без оборудования','выпад','','','none',false,false,'{"aliases":["болгарка свой вес","болгарка","болгарские"],"tags":["Скамья"],"equipmentKeys":["Собственный вес"],"measurementType":"reps"}'::jsonb),
('66c8dcfd-eaef-5f34-89ee-bcf2a02a8570'::uuid,NULL,'Зашагивания на тумбу с гантелями','Ягодичные','Силовое','Гантели','выпад','','','none',false,false,'{"aliases":["степ ап гантели"],"tags":["Гантели, тумба"],"equipmentKeys":["Гантели"],"measurementType":"reps"}'::jsonb),
('e610d570-014b-5931-89c0-836d5c7694b0'::uuid,NULL,'Обратные гакк-приседания лицом к спинке','Квадрицепс','Силовое','Тренажёр','приседание','','','none',false,false,'{"aliases":["обратный гакк","гакк","hack squat"],"tags":["Тренажёр"],"equipmentKeys":["Тренажёр"],"measurementType":"reps"}'::jsonb),
('6fe78582-6ae2-55d3-8059-bba0f4064997'::uuid,NULL,'Фронтальные приседания в Смите','Квадрицепс','Силовое','Тренажёр','приседание','','','none',false,false,'{"aliases":["фронтальный присед смит"],"tags":["Смит"],"equipmentKeys":["Машина Смита"],"measurementType":"reps"}'::jsonb),
('248421ef-c262-5cfd-80aa-2be6844bb7ba'::uuid,NULL,'Тяга Т-грифа со штангой и V-рукоятью','Спина','Силовое','Штанга','тяга','','','none',false,false,'{"aliases":["тяга штанги в углу двумя руками"],"tags":["Штанга, лэндмайн"],"equipmentKeys":["Штанга"],"measurementType":"reps"}'::jsonb),
('b461d020-a89e-58b9-89b0-73be90182e36'::uuid,NULL,'Тяга штанги в наклоне обратным хватом','Спина','Силовое','Штанга','тяга','','','none',false,false,'{"aliases":["тяга штанги к поясу обратным хватом"],"tags":["Штанга"],"equipmentKeys":["Штанга"],"measurementType":"reps"}'::jsonb),
('a62dc30d-4ec3-5455-8a6a-1cd92d5e479f'::uuid,NULL,'Тяга верхнего блока прямыми руками с канатом','Спина','Силовое','Блок','тяга','','','none',false,false,'{"aliases":["пуловер с канатом","вертикальная тяга","тяга вертикальная"],"tags":["Блок"],"equipmentKeys":["Блочный тренажёр"],"measurementType":"reps"}'::jsonb),
('2389c3ac-c811-52db-8842-a4639e161e55'::uuid,NULL,'Тяга одной гантели с упором грудью на наклонной скамье','Спина','Силовое','Гантели','тяга','','','none',false,false,'{"aliases":["тяга одной рукой грудью на скамье"],"tags":["Гантели, скамья"],"equipmentKeys":["Гантели"],"measurementType":"reps"}'::jsonb),
('f80225ec-7dc4-5a48-85b3-30c60a730d0b'::uuid,NULL,'Подтягивания с дополнительным весом','Спина','Силовое','Без оборудования','тяга','','','none',false,false,'{"aliases":["подтягивания с блином"],"tags":["Турник, пояс"],"equipmentKeys":["Турник"],"measurementType":"reps"}'::jsonb),
('5eef01cf-23ce-5b52-8d62-4b231f12054c'::uuid,NULL,'Отжимания на брусьях с дополнительным весом','Грудь','Силовое','Без оборудования','жим','','','none',false,false,'{"aliases":["брусья с блином"],"tags":["Брусья, пояс"],"equipmentKeys":["Брусья"],"measurementType":"reps"}'::jsonb),
('35fba20a-fb54-5b11-8bd3-5200755bbba9'::uuid,NULL,'Жим от груди двумя руками в кроссовере стоя','Грудь','Силовое','Блок','жим','','','none',false,false,'{"aliases":["жим в кроссовере"],"tags":["Блок"],"equipmentKeys":["Блочный тренажёр"],"measurementType":"reps"}'::jsonb),
('576cf60d-c020-51de-8d0b-b95821af007f'::uuid,NULL,'Разведение гантелей на скамье с отрицательным наклоном','Грудь','Силовое','Гантели','разведение','','','none',false,false,'{"aliases":["разводка вниз головой"],"tags":["Гантели, скамья"],"equipmentKeys":["Гантели"],"measurementType":"reps"}'::jsonb),
('cb9d1815-a28e-53ef-8b90-3efc8389ef92'::uuid,NULL,'Подъём прямых рук перед собой на нижнем блоке','Плечи','Силовое','Блок','подъём','','','none',false,false,'{"aliases":["фронтальный подъем на блоке"],"tags":["Блок"],"equipmentKeys":["Блочный тренажёр"],"measurementType":"reps"}'::jsonb),
('d24f68b1-38f1-5f9a-8688-3ff55388ef26'::uuid,NULL,'Разведение гантелей на заднюю дельту с упором грудью','Плечи','Силовое','Гантели','разведение','','','none',false,false,'{"aliases":["махи на заднюю дельту на скамье"],"tags":["Гантели, скамья"],"equipmentKeys":["Гантели"],"measurementType":"reps"}'::jsonb),
('ec582848-a1e0-57f8-8416-b59957650334'::uuid,NULL,'Подъём диска перед собой','Плечи','Силовое','Без оборудования','подъём','','','none',false,false,'{"aliases":["подъем блина"],"tags":["Диск"],"equipmentKeys":["Прочее оборудование"],"measurementType":"reps"}'::jsonb),
('78393a6a-8fd7-5fc8-8ca6-8e42ca4cbdc6'::uuid,NULL,'Жим штанги над головой сидя','Плечи','Силовое','Штанга','жим','','','none',false,false,'{"aliases":["жим сидя штанга"],"tags":["Штанга"],"equipmentKeys":["Штанга"],"measurementType":"reps"}'::jsonb),
('b2147548-ccd4-5999-8f1a-77c0c61e91cf'::uuid,NULL,'Сгибание рук с EZ-грифом на скамье Скотта','Бицепс','Силовое','Штанга','сгибание','','','none',false,false,'{"aliases":["скотт изогнутый гриф","скотт","preacher curl"],"tags":["Штанга EZ, скамья"],"equipmentKeys":["Штанга"],"measurementType":"reps"}'::jsonb),
('317f86d6-2ca0-59a3-8297-923ab10d297d'::uuid,NULL,'Разгибание одной руки с гантелью лёжа','Трицепс','Силовое','Гантели','разгибание','','','none',false,false,'{"aliases":["французский жим одной гантелью лежа"],"tags":["Гантели, скамья"],"equipmentKeys":["Гантели"],"measurementType":"reps"}'::jsonb),
('ade650bd-869a-5205-8a6d-7c4a26bc81e5'::uuid,NULL,'Разгибание одной руки из-за головы на блоке','Трицепс','Силовое','Блок','разгибание','','','none',false,false,'{"aliases":["трицепс одной рукой из за головы","разгибание на трицепс"],"tags":["Блок"],"equipmentKeys":["Блочный тренажёр"],"measurementType":"reps"}'::jsonb),
('e161b689-1ec1-5195-8452-200534489ebb'::uuid,NULL,'Разгибание рук на верхнем блоке с двумя отдельными рукоятями','Трицепс','Силовое','Блок','разгибание','','','none',false,false,'{"aliases":["трицепс две ручки","Разгибания на блоке","разгибание на трицепс","трицепс на блоке"],"tags":["Блок"],"equipmentKeys":["Блочный тренажёр"],"measurementType":"reps"}'::jsonb),
('fb3646df-a774-59b5-8fd7-7d264f71178a'::uuid,NULL,'Скручивания на фитболе','Пресс','Силовое','Без оборудования','скручивание','','','none',false,false,'{"aliases":["пресс на мяче"],"tags":["Фитбол"],"equipmentKeys":["Прочее оборудование"],"measurementType":"reps"}'::jsonb),
('a9002700-faf4-5e49-89ac-9ac15bf8fb04'::uuid,NULL,'Подъём прямых ног в упоре на предплечьях','Пресс','Силовое','Без оборудования','подъём','','','none',false,false,'{"aliases":["прямые ноги в капитанском кресле"],"tags":["Брусья с упорами"],"equipmentKeys":["Брусья"],"measurementType":"reps"}'::jsonb),
('9fe56026-6ddf-590d-8304-d04cb68cb45c'::uuid,NULL,'Сгибание ноги стоя на нижнем блоке','Бицепс бедра','Силовое','Блок','сгибание','','','none',false,false,'{"aliases":["сгибание голени стоя в кроссовере","Сгибания ног"],"tags":["Блок"],"equipmentKeys":["Блочный тренажёр"],"measurementType":"reps"}'::jsonb),
('f957e210-6010-50f1-86ef-88454697b440'::uuid,NULL,'Румынская тяга с гирей','Бицепс бедра','Силовое','Гиря','наклон','','','none',false,false,'{"aliases":["румынка гиря","rdl гиря","rdl","румынка","kettlebell rdl"],"tags":["Гиря"],"equipmentKeys":["Гиря"],"measurementType":"reps"}'::jsonb),
('d6810d06-d386-5ae5-8494-a28f83eee85a'::uuid,NULL,'Разгибание бедра на четвереньках без отягощения','Ягодичные','Силовое','Без оборудования','мост','','','none',false,false,'{"aliases":["мах назад на четвереньках"],"tags":["Собственный вес"],"equipmentKeys":["Собственный вес"],"measurementType":"reps"}'::jsonb),
('7d0a8852-6bc9-5175-895c-05a1d99b0957'::uuid,NULL,'Выпады назад без отягощения','Квадрицепс','Силовое','Без оборудования','выпад','','','none',false,false,'{"aliases":["обратный выпад свой вес"],"tags":["Собственный вес"],"equipmentKeys":["Собственный вес"],"measurementType":"reps"}'::jsonb),
('ce1bbab7-a69e-58d3-8c85-4d8eec443928'::uuid,NULL,'Скалолаз','Кардио','Кардио','Без оборудования','кардио','','','none',false,false,'{"aliases":["mountain climber"],"tags":["Собственный вес"],"equipmentKeys":["Собственный вес"],"measurementType":"time"}'::jsonb),
('66ea2810-3b64-563c-8f26-8b41ff78af49'::uuid,NULL,'Бег на месте с высоким подниманием коленей','Кардио','Кардио','Без оборудования','кардио','','','none',false,false,'{"aliases":["высокие колени"],"tags":["Собственный вес"],"equipmentKeys":["Собственный вес"],"measurementType":"time"}'::jsonb)
ON CONFLICT(id) DO NOTHING;

-- Canonical Smith squat exists in a clean migration replay but was absent from the
-- active audit export. Reuse its historical UUID when present, preserving metadata
-- and variation schema. If absent, the insert above restores this same identifier.
UPDATE public.exercise_library SET catalog_meta='{"aliases":["присед смит","Приседания в Смите с обычной постановкой ног","smith squat"],"tags":["Смит"],"equipmentKeys":["Машина Смита"],"measurementType":"reps"}'::jsonb,is_archived=false
WHERE id='33333333-3333-4333-8333-000000000072'::uuid AND trainer_id IS NULL AND NOT is_custom AND name='Приседания в Смите'
AND (catalog_meta IS DISTINCT FROM '{"aliases":["присед смит","Приседания в Смите с обычной постановкой ног","smith squat"],"tags":["Смит"],"equipmentKeys":["Машина Смита"],"measurementType":"reps"}'::jsonb OR is_archived);
-- Refuse an inconsistent total before leaving this migration.
DO $verify$
BEGIN
 IF (SELECT count(*) FROM public.exercise_library WHERE trainer_id IS NULL AND NOT is_custom AND NOT is_archived) <> 364 OR
    (SELECT count(*) FROM public.exercise_library WHERE trainer_id IS NULL AND NOT is_custom AND NOT is_archived AND coalesce(catalog_meta->>'hidden','false')='true') <> 4
 THEN RAISE EXCEPTION 'Stage 6C catalog count mismatch; reconcile system rows before release'; END IF;
END $verify$;

-- ============================================================================
-- Migration: 20261231150000_preserve_source_note_on_remaining_replacement.sql
-- Position: 50/51
-- ============================================================================

-- Local candidate: preserve completed source commentary; new remaining-sets replacement starts with no exercise note.
-- Existing ownership, entitlement checks, transaction and set identities are preserved.
-- Do not apply to production until separately approved.
CREATE OR REPLACE FUNCTION public.replace_remaining_workout_sets_atomic(
 p_workout_exercise_id uuid,p_replacement_exercise_id uuid,p_ordered_workout_exercise_ids uuid[])
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE wid uuid; replacement uuid;
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authentication required' USING ERRCODE='42501'; END IF;
 SELECT x.workout_id INTO wid FROM public.workout_exercises x JOIN public.workouts w ON w.id=x.workout_id
 WHERE x.id=p_workout_exercise_id AND w.trainer_id=auth.uid();
 IF NOT FOUND THEN RAISE EXCEPTION 'Workout exercise was not found or is unavailable' USING ERRCODE='P0001'; END IF;
 PERFORM coachflow_private.assert_workout_write(wid);
 replacement := public.replace_remaining_workout_sets_atomic_m37_base(p_workout_exercise_id,p_replacement_exercise_id,p_ordered_workout_exercise_ids);
 IF replacement IS DISTINCT FROM p_workout_exercise_id THEN
  UPDATE public.workout_exercises SET notes='' WHERE id=replacement AND workout_id=wid;
 END IF;
 RETURN replacement;
END $$;

-- ============================================================================
-- Migration: 20270101180000_workout_save_integrity.sql
-- Position: 51/51
-- ============================================================================

-- Stage 11B. Local candidate only; production requires separate owner approval.
-- One revisioned, idempotent workout transaction; no existing data rewrite.
-- Older PWA clients cannot start a new mutation (including the old preparatory
-- blank snapshot). Already-recorded exact requests remain replayable.
CREATE FUNCTION public.workout_save_integrity_contract() RETURNS integer
LANGUAGE plpgsql STABLE SET search_path=pg_catalog AS $contract$
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authentication required' USING ERRCODE='42501'; END IF;
 RETURN 1;
END $contract$;
REVOKE ALL ON FUNCTION public.workout_save_integrity_contract() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.workout_save_integrity_contract() TO authenticated;

-- Domain facts, not service timestamps or group layout. Protect executed rows
-- against aggregate plan omission/truncation/relabel, including schedule merge.
CREATE FUNCTION coachflow_private.workout_performed_facts(p_workouts uuid[]) RETURNS jsonb
LANGUAGE sql VOLATILE SET search_path=pg_catalog AS $facts$
 SELECT COALESCE(jsonb_agg(jsonb_build_object(
   'id',s.id,'exercise_row_id',x.id,'exercise_id',x.exercise_id,
   'set_number',s.set_number,'weight',s.weight,'reps',s.reps,'rpe',s.rpe,
   'duration_seconds',s.duration_seconds,'variation_value',s.variation_value,
   'measurement_type',x.measurement_type,'completed',s.completed
 ) ORDER BY s.id),'[]'::jsonb)
 FROM public.workout_exercise_sets s
 JOIN public.workout_exercises x ON x.id=s.workout_exercise_id
 WHERE x.workout_id=ANY(p_workouts) AND s.completed;
$facts$;

-- Parent workout lock and current edit revision are held by mutate_workout_atomic.
-- Validate exact move membership and destination values BEFORE replacement.
CREATE FUNCTION coachflow_private.validate_workout_replacement_values(
 p_workout_id uuid,p_exercise_id uuid,p_payload jsonb
) RETURNS uuid[] LANGUAGE plpgsql SET search_path=pg_catalog AS $validate$
DECLARE ex public.workout_exercises; all_ids uuid[]; done_ids uuid[]; moving_ids uuid[];
 supplied uuid[]; remaining_only boolean; item jsonb; reps_num numeric; target_variation text;
BEGIN
 SELECT * INTO ex FROM public.workout_exercises WHERE id=p_exercise_id AND workout_id=p_workout_id;
 IF NOT FOUND THEN RAISE EXCEPTION 'Workout exercise unavailable' USING ERRCODE='42501'; END IF;
 IF ex.exercise_id IS DISTINCT FROM (p_payload->>'expected_exercise_id')::uuid THEN
  RAISE EXCEPTION 'Workout exercise changed while replacing sets' USING ERRCODE='PT409'; END IF;
 IF jsonb_typeof(p_payload->'remaining_only') IS DISTINCT FROM 'boolean'
    OR jsonb_typeof(p_payload->'set_ids') IS DISTINCT FROM 'array'
    OR jsonb_typeof(p_payload->'completed_ids') IS DISTINCT FROM 'array'
    OR jsonb_typeof(p_payload->'replacement_values') IS DISTINCT FROM 'array' THEN
  RAISE EXCEPTION 'Explicit replacement mode and complete destination set values required' USING ERRCODE='23514'; END IF;
 remaining_only:=(p_payload->>'remaining_only')::boolean;
 SELECT COALESCE(array_agg(id ORDER BY id),ARRAY[]::uuid[]),
        COALESCE(array_agg(id ORDER BY id) FILTER (WHERE completed),ARRAY[]::uuid[]),
        COALESCE(array_agg(id ORDER BY id) FILTER (WHERE NOT completed),ARRAY[]::uuid[])
 INTO all_ids,done_ids,moving_ids FROM public.workout_exercise_sets WHERE workout_exercise_id=ex.id;
 supplied:=ARRAY(SELECT value::uuid FROM jsonb_array_elements_text(p_payload->'set_ids') ORDER BY value::uuid);
 IF all_ids IS DISTINCT FROM supplied THEN RAISE EXCEPTION 'Workout sets changed while replacing exercise' USING ERRCODE='PT409'; END IF;
 supplied:=ARRAY(SELECT value::uuid FROM jsonb_array_elements_text(p_payload->'completed_ids') ORDER BY value::uuid);
 IF done_ids IS DISTINCT FROM supplied THEN RAISE EXCEPTION 'Workout completed sets changed while replacing exercise' USING ERRCODE='PT409'; END IF;
 IF NOT remaining_only AND cardinality(done_ids)>0 THEN
  RAISE EXCEPTION 'Full replacement cannot relabel completed workout results' USING ERRCODE='23514'; END IF;
 IF remaining_only AND (cardinality(done_ids)=0 OR cardinality(moving_ids)=0 OR EXISTS(
  SELECT 1 FROM (SELECT set_number,row_number() OVER (ORDER BY set_number,id) AS position
    FROM public.workout_exercise_sets WHERE workout_exercise_id=ex.id AND completed) contiguous
  WHERE contiguous.set_number<>contiguous.position
 )) THEN RAISE EXCEPTION 'Remaining replacement requires a contiguous completed prefix and remaining sets' USING ERRCODE='23514'; END IF;
 -- A replacement of an exercise by itself is not a useful mutation.
 IF ex.exercise_id IS NOT DISTINCT FROM (p_payload->>'replacement_id')::uuid THEN
  RAISE EXCEPTION 'Replacement exercise must be different' USING ERRCODE='23514'; END IF;
 SELECT CASE WHEN e.equipment = 'Гантели' AND e.muscle_group NOT IN
   ('Ноги','Ягодичные','Приводящие','Икры','Бицепс бедра','Квадрицепс') AND e.variation_type='grip_width'
   THEN 'none' ELSE COALESCE(e.variation_type,'none') END
 INTO target_variation FROM public.exercise_library e WHERE e.id=(p_payload->>'replacement_id')::uuid
   AND ((e.trainer_id=auth.uid() AND e.is_custom) OR (e.trainer_id IS NULL AND NOT e.is_custom));
 IF NOT FOUND THEN RAISE EXCEPTION 'Replacement exercise is unavailable' USING ERRCODE='23514'; END IF;
 FOR item IN SELECT value FROM jsonb_array_elements(p_payload->'replacement_values') LOOP
  IF jsonb_typeof(item) IS DISTINCT FROM 'object'
    OR NOT (item ?& ARRAY['id','weight','reps','duration_seconds','rpe','variation_value'])
    OR EXISTS(SELECT 1 FROM jsonb_object_keys(item) k WHERE k NOT IN ('id','weight','reps','duration_seconds','rpe','variation_value'))
    OR jsonb_typeof(item->'id') IS DISTINCT FROM 'string'
    OR jsonb_typeof(item->'weight') NOT IN ('number','null')
    OR jsonb_typeof(item->'reps') IS DISTINCT FROM 'number'
    OR jsonb_typeof(item->'duration_seconds') NOT IN ('number','null')
    OR jsonb_typeof(item->'rpe') NOT IN ('number','null')
    OR jsonb_typeof(item->'variation_value') NOT IN ('string','null')
  THEN RAISE EXCEPTION 'Invalid replacement set values' USING ERRCODE='23514'; END IF;
  reps_num:=(item->>'reps')::numeric;
  IF reps_num<0 OR reps_num>2147483647 OR reps_num<>trunc(reps_num)
     OR (item->>'duration_seconds')::numeric<0
     OR (item->>'variation_value' IS NOT NULL AND
       (target_variation='none' OR item->>'variation_value' NOT IN ('wide','medium','narrow')))
     OR (ex.measurement_type='time' AND reps_num<>0)
     OR (ex.measurement_type='reps' AND item->>'duration_seconds' IS NOT NULL)
   THEN RAISE EXCEPTION 'Invalid replacement measurement values' USING ERRCODE='23514'; END IF;
 END LOOP;
 supplied:=ARRAY(SELECT (value->>'id')::uuid FROM jsonb_array_elements(p_payload->'replacement_values') ORDER BY (value->>'id')::uuid);
 IF supplied IS DISTINCT FROM moving_ids THEN
  RAISE EXCEPTION 'Replacement values do not match uncompleted set membership' USING ERRCODE='PT409'; END IF;
 RETURN moving_ids;
END $validate$;

-- Apply values only to the same uncompleted rows now under the destination.
-- The old source is untouched by this update; any error aborts the whole RPC.
CREATE FUNCTION coachflow_private.apply_workout_replacement_values(
 p_destination uuid,p_moving_ids uuid[],p_values jsonb
) RETURNS void LANGUAGE plpgsql SET search_path=pg_catalog AS $apply$
DECLARE changed integer;
BEGIN
 UPDATE public.workout_exercise_sets v
 SET weight=seed.weight,reps=seed.reps,duration_seconds=seed.duration_seconds,
     rpe=seed.rpe,variation_value=seed.variation_value
 FROM jsonb_to_recordset(p_values) AS seed(id uuid,weight numeric,reps integer,duration_seconds numeric,rpe numeric,variation_value text)
 WHERE v.id=seed.id AND v.id=ANY(p_moving_ids)
   AND v.workout_exercise_id=p_destination AND NOT v.completed;
 GET DIAGNOSTICS changed=ROW_COUNT;
 IF changed<>cardinality(p_moving_ids) THEN
  RAISE EXCEPTION 'Replacement set destination changed' USING ERRCODE='PT409'; END IF;
END $apply$;

-- Keep the final order and group bookkeeping consistent before the receipt.
-- Deliberately scope all changes to the current workout; do not normalize other workouts.
CREATE FUNCTION coachflow_private.reindex_workout_structure_after_delete(p_workout_id uuid)
RETURNS void LANGUAGE plpgsql SET search_path=pg_catalog AS $reindex$
DECLARE n integer; r record;
BEGIN
 DELETE FROM public.workout_exercise_group_slots slot
 WHERE slot.workout_id=p_workout_id AND NOT EXISTS(
  SELECT 1 FROM public.workout_exercises x WHERE x.group_slot_id=slot.id AND x.workout_id=p_workout_id);
 UPDATE public.workout_exercise_group_slots slot SET group_id=NULL,position=NULL
 WHERE slot.workout_id=p_workout_id AND slot.group_id IN (
  SELECT x.group_id FROM public.workout_exercise_group_slots x WHERE x.workout_id=p_workout_id AND x.group_id IS NOT NULL
  GROUP BY x.group_id HAVING count(*)=1);
 DELETE FROM public.workout_exercise_groups g WHERE g.workout_id=p_workout_id AND NOT EXISTS(
  SELECT 1 FROM public.workout_exercise_group_slots slot WHERE slot.group_id=g.id AND slot.workout_id=p_workout_id);
 SELECT LEAST(COALESCE(min(order_index),0),0)-count(*)::integer-1 INTO n
  FROM public.workout_exercises WHERE workout_id=p_workout_id;
 FOR r IN SELECT id,row_number() OVER (ORDER BY order_index,id)::integer AS ord
   FROM public.workout_exercises WHERE workout_id=p_workout_id LOOP
  UPDATE public.workout_exercises SET order_index=n-r.ord WHERE id=r.id;
 END LOOP;
 FOR r IN SELECT id,row_number() OVER (ORDER BY order_index DESC,id)::integer-1 AS ord
   FROM public.workout_exercises WHERE workout_id=p_workout_id LOOP
  UPDATE public.workout_exercises SET order_index=r.ord WHERE id=r.id;
 END LOOP;
 SELECT COALESCE(max(position),0)+count(*)::integer+1 INTO n
  FROM public.workout_exercise_group_slots WHERE workout_id=p_workout_id;
 FOR r IN SELECT id,row_number() OVER (ORDER BY id)::integer ord
   FROM public.workout_exercise_group_slots WHERE workout_id=p_workout_id AND group_id IS NOT NULL LOOP
  UPDATE public.workout_exercise_group_slots SET position=n+r.ord WHERE id=r.id;
 END LOOP;
 FOR r IN SELECT slot.id,(row_number() OVER(PARTITION BY slot.group_id ORDER BY min(x.order_index),slot.id)-1)::integer AS pos
   FROM public.workout_exercise_group_slots slot JOIN public.workout_exercises x ON x.group_slot_id=slot.id
   WHERE slot.workout_id=p_workout_id AND slot.group_id IS NOT NULL GROUP BY slot.id,slot.group_id LOOP
  UPDATE public.workout_exercise_group_slots SET position=r.pos WHERE id=r.id;
 END LOOP;
END $reindex$;

CREATE FUNCTION coachflow_private.refresh_workout_continuation_offsets(p_slot_id uuid,p_workout_id uuid)
RETURNS void LANGUAGE sql VOLATILE SET search_path=pg_catalog AS $offsets$
 UPDATE public.workout_exercises x SET round_offset=expected.offset_n
 FROM (
  SELECT q.id,COALESCE(sum(q.prescribed_sets) OVER (ORDER BY q.continuation_index
    ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING),0)::integer AS offset_n
  FROM public.workout_exercises q
  WHERE p_slot_id IS NOT NULL AND q.group_slot_id=p_slot_id AND q.workout_id=p_workout_id
 ) expected
 WHERE x.id=expected.id AND x.workout_id=p_workout_id AND x.round_offset IS DISTINCT FROM expected.offset_n;
$offsets$;

-- Explicit history delete calls carry exact user-confirmed membership and
-- performed-result identities. Generic delete only removes unperformed data.
-- Grouped exercise deletion removes the whole logical slot, not one segment.
CREATE FUNCTION coachflow_private.delete_workout_exercise_confirmed(
 p_workout_id uuid,p_status text,p_payload jsonb,p_explicit boolean
) RETURNS jsonb LANGUAGE plpgsql SET search_path=pg_catalog AS $delete_exercise$
DECLARE ex public.workout_exercises; logical_ids uuid[]; promised uuid[]; all_ids uuid[]; done_ids uuid[];
BEGIN
 SELECT * INTO ex FROM public.workout_exercises WHERE id=(p_payload->>'exercise_id')::uuid AND workout_id=p_workout_id;
 IF NOT FOUND THEN RAISE EXCEPTION 'Workout exercise unavailable' USING ERRCODE='42501'; END IF;
 SELECT ARRAY(SELECT x.id FROM public.workout_exercises x WHERE x.workout_id=p_workout_id
  AND (x.id=ex.id OR (ex.group_slot_id IS NOT NULL AND x.group_slot_id=ex.group_slot_id)) ORDER BY x.id)
 INTO logical_ids;
 IF p_payload?'exercise_ids' THEN
  IF jsonb_typeof(p_payload->'exercise_ids') IS DISTINCT FROM 'array' THEN
   RAISE EXCEPTION 'Logical exercise membership required' USING ERRCODE='23514'; END IF;
  promised:=ARRAY(SELECT value::uuid FROM jsonb_array_elements_text(p_payload->'exercise_ids') ORDER BY value::uuid);
 ELSE
  promised:=ARRAY[ex.id];
 END IF;
 IF logical_ids IS DISTINCT FROM promised THEN
  RAISE EXCEPTION 'Workout logical exercise membership changed' USING ERRCODE='PT409'; END IF;
 SELECT COALESCE(array_agg(id ORDER BY id),ARRAY[]::uuid[]),
        COALESCE(array_agg(id ORDER BY id) FILTER (WHERE completed),ARRAY[]::uuid[])
 INTO all_ids,done_ids FROM public.workout_exercise_sets WHERE workout_exercise_id=ANY(logical_ids);
 IF p_explicit THEN
  IF p_payload->'confirm_history' IS DISTINCT FROM 'true'::jsonb
    OR jsonb_typeof(p_payload->'exercise_ids') IS DISTINCT FROM 'array'
    OR jsonb_typeof(p_payload->'expected_set_ids') IS DISTINCT FROM 'array'
    OR jsonb_typeof(p_payload->'expected_completed_ids') IS DISTINCT FROM 'array'
    OR (p_status<>'completed' AND cardinality(done_ids)=0) THEN
   RAISE EXCEPTION 'Explicit confirmation of history deletion required' USING ERRCODE='23514'; END IF;
  promised:=ARRAY(SELECT value::uuid FROM jsonb_array_elements_text(p_payload->'expected_set_ids') ORDER BY value::uuid);
  IF all_ids IS DISTINCT FROM promised THEN RAISE EXCEPTION 'Workout set membership changed' USING ERRCODE='PT409'; END IF;
  promised:=ARRAY(SELECT value::uuid FROM jsonb_array_elements_text(p_payload->'expected_completed_ids') ORDER BY value::uuid);
  IF done_ids IS DISTINCT FROM promised THEN RAISE EXCEPTION 'Workout completed sets changed' USING ERRCODE='PT409'; END IF;
 ELSIF cardinality(done_ids)>0 THEN
  RAISE EXCEPTION 'Use explicit history deletion for performed results' USING ERRCODE='23514';
 END IF;
 DELETE FROM public.workout_exercises WHERE workout_id=p_workout_id AND id=ANY(logical_ids);
 PERFORM coachflow_private.reindex_workout_structure_after_delete(p_workout_id);
 RETURN jsonb_build_object('deleted_exercise_ids',to_jsonb(logical_ids),'deleted_set_ids',to_jsonb(all_ids),'deleted_completed_set_ids',to_jsonb(done_ids));
END $delete_exercise$;

CREATE FUNCTION coachflow_private.delete_workout_set_confirmed(
 p_workout_id uuid,p_status text,p_payload jsonb,p_explicit boolean
) RETURNS jsonb LANGUAGE plpgsql SET search_path=pg_catalog AS $delete_set$
DECLARE ex public.workout_exercises; s public.workout_exercise_sets; all_ids uuid[]; done_ids uuid[]; promised uuid[]; r record; i integer:=0;
BEGIN
 SELECT * INTO ex FROM public.workout_exercises WHERE id=(p_payload->>'exercise_id')::uuid AND workout_id=p_workout_id;
 IF NOT FOUND THEN RAISE EXCEPTION 'Workout exercise unavailable' USING ERRCODE='42501'; END IF;
 SELECT * INTO s FROM public.workout_exercise_sets WHERE id=(p_payload->>'set_id')::uuid AND workout_exercise_id=ex.id;
 IF NOT FOUND THEN RAISE EXCEPTION 'Workout set unavailable' USING ERRCODE='42501'; END IF;
 IF p_explicit THEN
  IF p_payload->'confirm_history' IS DISTINCT FROM 'true'::jsonb
    OR jsonb_typeof(p_payload->'expected_set_ids') IS DISTINCT FROM 'array'
    OR jsonb_typeof(p_payload->'expected_completed_ids') IS DISTINCT FROM 'array'
    OR (p_status<>'completed' AND NOT s.completed) THEN
   RAISE EXCEPTION 'Explicit confirmation of history deletion required' USING ERRCODE='23514'; END IF;
  SELECT COALESCE(array_agg(id ORDER BY id),ARRAY[]::uuid[]),
         COALESCE(array_agg(id ORDER BY id) FILTER(WHERE completed),ARRAY[]::uuid[])
  INTO all_ids,done_ids FROM public.workout_exercise_sets WHERE workout_exercise_id=ex.id;
  promised:=ARRAY(SELECT value::uuid FROM jsonb_array_elements_text(p_payload->'expected_set_ids') ORDER BY value::uuid);
  IF all_ids IS DISTINCT FROM promised THEN RAISE EXCEPTION 'Workout set membership changed' USING ERRCODE='PT409'; END IF;
  promised:=ARRAY(SELECT value::uuid FROM jsonb_array_elements_text(p_payload->'expected_completed_ids') ORDER BY value::uuid);
  IF done_ids IS DISTINCT FROM promised THEN RAISE EXCEPTION 'Workout completed sets changed' USING ERRCODE='PT409'; END IF;
 ELSIF s.completed THEN
  RAISE EXCEPTION 'Use explicit history deletion for performed results' USING ERRCODE='23514';
 END IF;
 DELETE FROM public.workout_exercise_sets WHERE workout_exercise_id=ex.id AND id=s.id;
 FOR r IN SELECT id FROM public.workout_exercise_sets WHERE workout_exercise_id=ex.id ORDER BY set_number,id LOOP
  i:=i+1;UPDATE public.workout_exercise_sets SET set_number=i WHERE id=r.id AND set_number<>i;
 END LOOP;
 UPDATE public.workout_exercises SET prescribed_sets=i WHERE id=ex.id;
 PERFORM coachflow_private.refresh_workout_continuation_offsets(ex.group_slot_id,p_workout_id);
 RETURN jsonb_build_object('deleted_set_ids',jsonb_build_array(s.id),'deleted_completed_set_ids',
  CASE WHEN s.completed THEN jsonb_build_array(s.id) ELSE '[]'::jsonb END);
END $delete_set$;
REVOKE ALL ON FUNCTION coachflow_private.workout_performed_facts(uuid[]),
 coachflow_private.validate_workout_replacement_values(uuid,uuid,jsonb),
 coachflow_private.apply_workout_replacement_values(uuid,uuid[],jsonb),
 coachflow_private.reindex_workout_structure_after_delete(uuid),
 coachflow_private.refresh_workout_continuation_offsets(uuid,uuid),
 coachflow_private.delete_workout_exercise_confirmed(uuid,text,jsonb,boolean),
 coachflow_private.delete_workout_set_confirmed(uuid,text,jsonb,boolean)
 FROM PUBLIC,anon,authenticated,service_role;

-- Modify only explicitly anchored fragments of the current installed M44+M48
-- definition. Exact-one matching rejects unknown baselines; preserve OID,
-- owner, ACL, SECURITY DEFINER and other pg_proc metadata.
DO $migration$
DECLARE f_oid oid:='public.mutate_workout_atomic(uuid,uuid,uuid,text,jsonb)'::regprocedure;
 definition text; before_meta jsonb; after_meta jsonb; patch jsonb; old_fragment text; new_fragment text;
 patches jsonb:=jsonb_build_array(
  jsonb_build_object('old',$old$patched public.workout_exercise_sets; entry jsonb; old_sets uuid[]; r record; new_id uuid;n integer;i integer;field text;$old$,
   'new',$new$patched public.workout_exercise_sets; entry jsonb; old_sets uuid[]; r record; new_id uuid;n integer;i integer;field text;
 performed_facts jsonb; moving_ids uuid[];$new$),
  jsonb_build_object('old',$old$'delete_set','append_exercise','delete_exercise','reorder','replace','snapshot','measurement'$old$,
   'new',$new$'delete_set','delete_history_set','append_exercise','delete_exercise','delete_history_exercise','reorder','replace','snapshot','measurement'$new$),
  jsonb_build_object('old',$old$  RETURN receipt||jsonb_build_object('replayed',true,'snapshot',coachflow_private.workout_snapshot(destination,trainer));
 END IF;
 IF p_workout_id IS NULL THEN$old$,
   'new',$new$  RETURN receipt||jsonb_build_object('replayed',true,'snapshot',coachflow_private.workout_snapshot(destination,trainer));
 END IF;
 IF p_payload->>'save_integrity_version' IS DISTINCT FROM '1' THEN
  RAISE EXCEPTION 'Workout save integrity protocol required; update CoachMode before saving' USING ERRCODE='PT426'; END IF;
 IF p_workout_id IS NULL THEN$new$),
  jsonb_build_object('old',$old$ WHEN 'plan' THEN
  SELECT array_agg(s0.id) INTO old_sets$old$,
   'new',$new$ WHEN 'plan' THEN
  IF w.status='completed' THEN RAISE EXCEPTION 'Completed workout cannot be rewritten as a plan' USING ERRCODE='23514'; END IF;
  performed_facts:=coachflow_private.workout_performed_facts(ARRAY[w.id,target.id]);
  SELECT array_agg(s0.id) INTO old_sets$new$),
  jsonb_build_object('old',$old$   END IF;
  END LOOP;
 WHEN 'reschedule' THEN$old$,
   'new',$new$   END IF;
  END LOOP;
  IF coachflow_private.workout_performed_facts(ARRAY[destination]) IS DISTINCT FROM performed_facts THEN
   RAISE EXCEPTION 'Workout plan would modify performed results' USING ERRCODE='23514'; END IF;
 WHEN 'reschedule' THEN$new$),
  jsonb_build_object('old',$old$  result:=jsonb_build_object('set',to_jsonb(s));
 WHEN 'delete_set' THEN
  SELECT * INTO ex FROM public.workout_exercises WHERE id=(p_payload->>'exercise_id')::uuid AND workout_id=w.id;
  IF ex.id IS NULL THEN RAISE EXCEPTION 'Workout exercise unavailable' USING ERRCODE='42501';END IF;
  DELETE FROM public.workout_exercise_sets WHERE id=(p_payload->>'set_id')::uuid AND workout_exercise_id=ex.id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Workout set unavailable' USING ERRCODE='42501';END IF;
  i:=0;FOR r IN SELECT id FROM public.workout_exercise_sets WHERE workout_exercise_id=ex.id ORDER BY set_number,id LOOP
   i:=i+1;UPDATE public.workout_exercise_sets SET set_number=i WHERE id=r.id;
  END LOOP;
  UPDATE public.workout_exercises SET prescribed_sets=i WHERE id=ex.id;$old$,
   'new',$new$  PERFORM coachflow_private.refresh_workout_continuation_offsets(ex.group_slot_id,w.id);
  result:=jsonb_build_object('set',to_jsonb(s));
 WHEN 'delete_set','delete_history_set' THEN
  result:=coachflow_private.delete_workout_set_confirmed(w.id,w.status,p_payload,p_command='delete_history_set');$new$),
  jsonb_build_object('old',$old$ WHEN 'delete_exercise' THEN
  DELETE FROM public.workout_exercises WHERE id=(p_payload->>'exercise_id')::uuid AND workout_id=w.id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Workout exercise unavailable' USING ERRCODE='42501';END IF;$old$,
   'new',$new$ WHEN 'delete_exercise','delete_history_exercise' THEN
  result:=coachflow_private.delete_workout_exercise_confirmed(w.id,w.status,p_payload,p_command='delete_history_exercise');$new$),
  jsonb_build_object('old',$old$  IF ex.id IS NULL THEN RAISE EXCEPTION 'Workout exercise unavailable' USING ERRCODE='42501';END IF;
  destination:=public.replace_workout_exercise_atomic$old$,
   'new',$new$  IF ex.id IS NULL THEN RAISE EXCEPTION 'Workout exercise unavailable' USING ERRCODE='42501';END IF;
  IF p_payload->>'measurement_version' IS DISTINCT FROM '1' THEN
   RAISE EXCEPTION 'Measurement-aware replacement required' USING ERRCODE='23514'; END IF;
  moving_ids:=coachflow_private.validate_workout_replacement_values(w.id,ex.id,p_payload);
  destination:=public.replace_workout_exercise_atomic$new$),
  jsonb_build_object('old',$old$  result:=jsonb_build_object('exercise_id',destination);destination:=w.id;
 WHEN 'snapshot' THEN$old$,
   'new',$new$  PERFORM coachflow_private.apply_workout_replacement_values(destination,moving_ids,p_payload->'replacement_values');
  result:=jsonb_build_object('exercise_id',destination);destination:=w.id;
 WHEN 'snapshot' THEN$new$)
 );
BEGIN
 SELECT replace(pg_get_functiondef(f_oid),E'\r\n',E'\n'),to_jsonb(p)-'prosrc' INTO definition,before_meta FROM pg_proc p WHERE p.oid=f_oid;
 IF position('OR v.completed=false)' IN definition)=0 THEN
  RAISE EXCEPTION 'Expected M48 completed-set guard is missing'; END IF;
 FOR patch IN SELECT value FROM jsonb_array_elements(patches) LOOP
  old_fragment:=patch->>'old';new_fragment:=patch->>'new';
  IF (length(definition)-length(replace(definition,old_fragment,'')))/length(old_fragment)<>1 THEN
   RAISE EXCEPTION 'Unexpected workout command baseline; stage11b anchored patch mismatch: %',left(old_fragment,90); END IF;
  definition:=replace(definition,old_fragment,new_fragment);
 END LOOP;
 EXECUTE definition;
 SELECT to_jsonb(p)-'prosrc' INTO after_meta FROM pg_proc p WHERE p.oid=f_oid;
 IF before_meta IS DISTINCT FROM after_meta THEN
  RAISE EXCEPTION 'Workout command metadata changed; stage11b migration refused'; END IF;
END $migration$;
NOTIFY pgrst,'reload schema';
