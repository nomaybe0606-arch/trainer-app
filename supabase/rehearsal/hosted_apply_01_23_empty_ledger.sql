/*
  CoachFlow hosted disposable baseline bundle: migrations 01-23

  AUTO-GENERATED. DO NOT EDIT BY HAND.

  This script is only for the disposable hosted project used by
  the hosted rehearsal procedures. It is deliberately incompatible with the
  accepted production database: its opening guard requires an absent migration
  ledger and the exact disposable state documented for this stage.

  Canonical migration range: 20260526000000 through 20260723120000.
  The pending 20260813120000 migration is not present.
  No statement writes supabase_migrations.schema_migrations.
  The whole bundle runs in one explicit transaction; any error rolls it back.

  IMPORTANT: clear any SQL Editor selection and run this whole file unchanged.
  If the UI reports a timeout, disconnect or no final result row, do not rerun
  it. First inspect the database with a separate read-only state probe because
  the COMMIT might already have succeeded.
*/

BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '5min';
SET LOCAL search_path = public, extensions;

DO $hosted_first23_preflight$
DECLARE
  application_relations constant text[] := ARRAY[
    'trainer_profiles',
    'clients',
    'exercise_library',
    'workout_templates',
    'workout_template_exercises',
    'workouts',
    'workout_exercises',
    'workout_exercise_sets',
    'client_measurements',
    'trainer_hidden_exercises',
    'user_roles',
    'feedback'
  ];
  found_relations text[];
BEGIN
  IF current_user::text <> 'postgres'
     OR current_database() <> 'postgres'
     OR current_setting('server_version_num')::integer / 10000 <> 17
     OR pg_is_in_recovery() THEN
    RAISE EXCEPTION
      'Refused: expected postgres on a writable PostgreSQL 17 disposable database';
  END IF;

  IF to_regclass('auth.users') IS NULL
     OR to_regrole('anon') IS NULL
     OR to_regrole('authenticated') IS NULL
     OR to_regrole('service_role') IS NULL
     OR to_regprocedure('auth.uid()') IS NULL THEN
    RAISE EXCEPTION 'Refused: Supabase Auth/runtime prerequisites are missing';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_extension AS extension_row
    JOIN pg_catalog.pg_namespace AS namespace
      ON namespace.oid = extension_row.extnamespace
    WHERE extension_row.extname = 'pgcrypto'
      AND namespace.nspname = 'extensions'
  ) THEN
    RAISE EXCEPTION 'Refused: pgcrypto is not installed in extensions';
  END IF;

  IF to_regclass('supabase_migrations.schema_migrations') IS NOT NULL THEN
    RAISE EXCEPTION
      'Refused: disposable first-23 bundle requires an absent migration ledger';
  END IF;

  SELECT array_agg(candidate.name ORDER BY candidate.name)
  INTO found_relations
  FROM unnest(application_relations) AS candidate(name)
  WHERE to_regclass(pg_catalog.format('public.%I', candidate.name)) IS NOT NULL;

  IF found_relations IS NOT NULL THEN
    RAISE EXCEPTION 'Refused: CoachFlow relations already exist: %', found_relations;
  END IF;

  IF to_regprocedure('public.set_updated_at()') IS NOT NULL
     OR to_regprocedure('public.create_trainer_profile_for_auth_user()') IS NOT NULL
     OR to_regprocedure('public.delete_trainer_account()') IS NOT NULL
     OR to_regprocedure('public.create_default_user_role()') IS NOT NULL
     OR to_regprocedure('public.is_admin()') IS NOT NULL THEN
    RAISE EXCEPTION 'Refused: CoachFlow function residue exists';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM pg_catalog.pg_trigger AS trigger_row
    JOIN pg_catalog.pg_class AS relation
      ON relation.oid = trigger_row.tgrelid
    JOIN pg_catalog.pg_namespace AS namespace
      ON namespace.oid = relation.relnamespace
    WHERE namespace.nspname = 'auth'
      AND relation.relname = 'users'
      AND NOT trigger_row.tgisinternal
      AND trigger_row.tgname IN (
        'create_trainer_profile_on_auth_user',
        'create_default_role_on_auth_user'
      )
  ) OR EXISTS (
    SELECT 1
    FROM pg_catalog.pg_policies AS policy
    WHERE policy.schemaname = 'public'
      AND policy.tablename::text = ANY(application_relations)
  ) THEN
    RAISE EXCEPTION 'Refused: CoachFlow trigger or policy residue exists';
  END IF;

  IF (SELECT count(*) FROM auth.users) <> 0 THEN
    RAISE EXCEPTION
      'Refused: first-23 bundle requires zero Auth users in the disposable project';
  END IF;
END
$hosted_first23_preflight$;

-- ============================================================================
-- Migration: 20260526000000_initial_schema.sql
-- Bundle position: 01/23
-- Accepted SHA-256: 3597d4dfbc54ca6c1095fe2c42e9aaa8fcd950184bb3b53a5f486b8851ba6171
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
-- Bundle position: 02/23
-- Accepted SHA-256: bd5289e38c654c18060b678d8b8dda84dcb939799369218456bf3b296d9c3021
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
-- Bundle position: 03/23
-- Accepted SHA-256: 241ba701f810544b2ba72dc9ed8944fbdc0f9a198d08d7cc5ecc18a86feb11a0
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
-- Bundle position: 04/23
-- Accepted SHA-256: 2e7a770906e2cf124a96db0cfec3488ea9ac5864d60b03d7161180d07ae015f1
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
-- Bundle position: 05/23
-- Accepted SHA-256: d9282ee4738352955346c8f63cda4d56509f0cffb99076f615addb3cc72acc29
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
-- Bundle position: 06/23
-- Accepted SHA-256: ca7e77f50cbd741c3eb7d8cc4c413a8a4cbebd3e22435530159eb767c552d7f2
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
-- Bundle position: 07/23
-- Accepted SHA-256: 8cc9df54d265dae41c2dbc8f0adf283cc86468158da419deec55ae0b3c120d7a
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
-- Bundle position: 08/23
-- Accepted SHA-256: ec5eff1ef7fa967280f3064823d7fd425e58fdc9b25c06f2c9fbef43ad708e61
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
-- Bundle position: 09/23
-- Accepted SHA-256: 9a5ed962a708094e458c8da1e643fab0625f8d27d02cdf014f7bacebd9771ee8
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
-- Bundle position: 10/23
-- Accepted SHA-256: a41668bf6faedda7e0d43faa9b9d5dafc7a78128af75ff505edc6949f88efc91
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
-- Bundle position: 11/23
-- Accepted SHA-256: a3853177e1d78230ec54aa05f8cc7ca237bf7755a4b24962fb72dc2344df2ca8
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
-- Bundle position: 12/23
-- Accepted SHA-256: 1d9ebed95cc381666aacdad4571bd18da5d907fb8634d9a29af23df67b5090b9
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
-- Bundle position: 13/23
-- Accepted SHA-256: c6a90818829ee719ed50475fa57c8c334789d65b6bd0ebbfad4632633db328d2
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
-- Bundle position: 14/23
-- Accepted SHA-256: e0a048149f8a1ff3724fd3b9e829bbdb440056c64b73d9d5c003225810b9678e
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
-- Bundle position: 15/23
-- Accepted SHA-256: 7762bd9c5290e5ee6495272081f9761adada0766f37bbb201d9ba1395d3c713d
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
-- Bundle position: 16/23
-- Accepted SHA-256: be91bada302da9e6840f87cbc156b4a63cabde7796a9bf17b7a86031dba9662d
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
-- Bundle position: 17/23
-- Accepted SHA-256: f095ccb9b5d65246cc334de19f2be500c6595524d4ee6d8bcd091a2207b8cb08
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
-- Bundle position: 18/23
-- Accepted SHA-256: 46edc8f44f8e89690e8753043b80c75e393763638514d4f6a7f1133d8dc2f017
-- ============================================================================

ALTER TABLE exercise_library
  ADD COLUMN IF NOT EXISTS is_archived boolean NOT NULL DEFAULT false;

CREATE INDEX IF NOT EXISTS exercise_library_active_pool_idx
  ON exercise_library (trainer_id, is_archived, name);

-- ============================================================================
-- Migration: 20260716120000_add_trainer_hidden_exercises.sql
-- Bundle position: 19/23
-- Accepted SHA-256: e5ac0f7e7c0566d6f972b69b596eb70cffa3cd49c8d4b9dfb47a9eff5fa926fe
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
-- Bundle position: 20/23
-- Accepted SHA-256: 2b97bc21d947fac94380f6f0c6893f4e2e37a379de89539074af4299b484d46a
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
-- Bundle position: 21/23
-- Accepted SHA-256: 47d0b46455e052fa0b9bac00677732f97fd38ae7b18d8f69e04403f392071f75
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
-- Bundle position: 22/23
-- Accepted SHA-256: 1d1d6b168b7fb8d55b9d3f347168f21034ec0795c5271e8b815658e81df2bf69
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
-- Bundle position: 23/23
-- Accepted SHA-256: e684a26ac72d95e08802222014a54f897f0c8d2ac6a367c9114ba950414b1043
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


DO $hosted_first23_postflight$
DECLARE
  actual_tables integer;
  actual_columns integer;
  actual_indexes integer;
  actual_policies integer;
  actual_functions integer;
  actual_triggers integer;
  actual_constraints integer;
  actual_unvalidated_auth_fks integer;
  actual_rls_enabled integer;
  actual_rls_forced integer;
  actual_system_exercises integer;
  actual_total_exercises integer;
  actual_templates integer;
  actual_total_templates integer;
  actual_template_children integer;
  actual_total_template_children integer;
BEGIN
  IF to_regclass('supabase_migrations.schema_migrations') IS NOT NULL THEN
    RAISE EXCEPTION 'First-23 bundle unexpectedly created a migration ledger';
  END IF;

  SELECT count(DISTINCT relation.oid)::integer, count(attribute.attnum)::integer
  INTO actual_tables, actual_columns
  FROM pg_catalog.pg_class AS relation
  JOIN pg_catalog.pg_namespace AS namespace
    ON namespace.oid = relation.relnamespace
  JOIN pg_catalog.pg_attribute AS attribute
    ON attribute.attrelid = relation.oid
   AND attribute.attnum > 0
   AND NOT attribute.attisdropped
  WHERE namespace.nspname = 'public'
    AND relation.relkind IN ('r', 'p')
    AND relation.relname IN (
      'trainer_profiles',
      'clients',
      'exercise_library',
      'workout_templates',
      'workout_template_exercises',
      'workouts',
      'workout_exercises',
      'workout_exercise_sets',
      'client_measurements',
      'trainer_hidden_exercises',
      'user_roles',
      'feedback'
    );

  SELECT count(DISTINCT index_relation.oid)::integer
  INTO actual_indexes
  FROM pg_catalog.pg_index AS index_row
  JOIN pg_catalog.pg_class AS table_relation
    ON table_relation.oid = index_row.indrelid
  JOIN pg_catalog.pg_namespace AS namespace
    ON namespace.oid = table_relation.relnamespace
  JOIN pg_catalog.pg_class AS index_relation
    ON index_relation.oid = index_row.indexrelid
  WHERE namespace.nspname = 'public'
    AND table_relation.relkind IN ('r', 'p')
    AND table_relation.relname IN (
      'trainer_profiles',
      'clients',
      'exercise_library',
      'workout_templates',
      'workout_template_exercises',
      'workouts',
      'workout_exercises',
      'workout_exercise_sets',
      'client_measurements',
      'trainer_hidden_exercises'
    );

  SELECT count(*)::integer
  INTO actual_policies
  FROM pg_catalog.pg_policies AS policy
  WHERE policy.schemaname = 'public'
    AND policy.tablename IN (
      'trainer_profiles',
      'clients',
      'exercise_library',
      'workout_templates',
      'workout_template_exercises',
      'workouts',
      'workout_exercises',
      'workout_exercise_sets',
      'client_measurements',
      'trainer_hidden_exercises'
    );

  SELECT count(*)::integer
  INTO actual_functions
  FROM pg_catalog.pg_proc AS function_row
  JOIN pg_catalog.pg_namespace AS namespace
    ON namespace.oid = function_row.pronamespace
  WHERE namespace.nspname = 'public'
    AND function_row.prokind = 'f'
    AND function_row.proname IN (
      'set_updated_at',
      'create_trainer_profile_for_auth_user',
      'delete_trainer_account',
      'create_default_user_role',
      'is_admin'
    );

  SELECT count(*)::integer
  INTO actual_constraints
  FROM pg_catalog.pg_constraint AS constraint_row
  JOIN pg_catalog.pg_class AS relation
    ON relation.oid = constraint_row.conrelid
  JOIN pg_catalog.pg_namespace AS namespace
    ON namespace.oid = relation.relnamespace
  WHERE namespace.nspname = 'public'
    AND relation.relname IN (
      'trainer_profiles',
      'clients',
      'exercise_library',
      'workout_templates',
      'workout_template_exercises',
      'workouts',
      'workout_exercises',
      'workout_exercise_sets',
      'client_measurements',
      'trainer_hidden_exercises'
    );

  SELECT count(*)::integer
  INTO actual_unvalidated_auth_fks
  FROM pg_catalog.pg_constraint AS constraint_row
  JOIN pg_catalog.pg_class AS relation
    ON relation.oid = constraint_row.conrelid
  JOIN pg_catalog.pg_namespace AS namespace
    ON namespace.oid = relation.relnamespace
  JOIN pg_catalog.pg_class AS referenced_relation
    ON referenced_relation.oid = constraint_row.confrelid
  JOIN pg_catalog.pg_namespace AS referenced_namespace
    ON referenced_namespace.oid = referenced_relation.relnamespace
  WHERE constraint_row.contype = 'f'
    AND NOT constraint_row.convalidated
    AND namespace.nspname = 'public'
    AND referenced_namespace.nspname = 'auth'
    AND referenced_relation.relname = 'users'
    AND relation.relname IN (
      'trainer_profiles',
      'clients',
      'exercise_library',
      'workout_templates',
      'workouts'
    );

  SELECT
    count(*) FILTER (WHERE relation.relrowsecurity)::integer,
    count(*) FILTER (WHERE relation.relforcerowsecurity)::integer
  INTO actual_rls_enabled, actual_rls_forced
  FROM pg_catalog.pg_class AS relation
  JOIN pg_catalog.pg_namespace AS namespace
    ON namespace.oid = relation.relnamespace
  WHERE namespace.nspname = 'public'
    AND relation.relkind IN ('r', 'p')
    AND relation.relname IN (
      'trainer_profiles',
      'clients',
      'exercise_library',
      'workout_templates',
      'workout_template_exercises',
      'workouts',
      'workout_exercises',
      'workout_exercise_sets',
      'client_measurements',
      'trainer_hidden_exercises'
    );

  SELECT count(*)::integer
  INTO actual_triggers
  FROM pg_catalog.pg_trigger AS trigger_row
  JOIN pg_catalog.pg_class AS relation
    ON relation.oid = trigger_row.tgrelid
  JOIN pg_catalog.pg_namespace AS namespace
    ON namespace.oid = relation.relnamespace
  WHERE NOT trigger_row.tgisinternal
    AND (
      namespace.nspname = 'public'
      OR (namespace.nspname = 'auth' AND relation.relname = 'users')
    )
    AND trigger_row.tgname IN (
      'set_trainer_profiles_updated_at',
      'set_clients_updated_at',
      'set_exercise_library_updated_at',
      'set_workout_templates_updated_at',
      'set_workout_template_exercises_updated_at',
      'set_workouts_updated_at',
      'set_workout_exercises_updated_at',
      'set_workout_exercise_sets_updated_at',
      'create_trainer_profile_on_auth_user',
      'set_user_roles_updated_at',
      'create_default_role_on_auth_user',
      'set_feedback_updated_at'
    );

  SELECT count(*)::integer
  INTO actual_system_exercises
  FROM public.exercise_library
  WHERE trainer_id IS NULL AND is_custom = false;

  SELECT count(*)::integer
  INTO actual_total_exercises
  FROM public.exercise_library;

  SELECT count(*)::integer
  INTO actual_templates
  FROM public.workout_templates
  WHERE trainer_id IS NULL AND is_global = true;

  SELECT count(*)::integer
  INTO actual_total_templates
  FROM public.workout_templates;

  SELECT count(*)::integer
  INTO actual_template_children
  FROM public.workout_template_exercises AS template_exercise
  JOIN public.workout_templates AS template
    ON template.id = template_exercise.template_id
  WHERE template.trainer_id IS NULL AND template.is_global = true;

  SELECT count(*)::integer
  INTO actual_total_template_children
  FROM public.workout_template_exercises;

  IF actual_tables <> 10
     OR actual_columns <> 110
     OR actual_indexes <> 30
     OR actual_policies <> 13
     OR actual_functions <> 3
     OR actual_triggers <> 9
     OR actual_constraints <> 30
     OR actual_unvalidated_auth_fks <> 5
     OR actual_rls_enabled <> 10
     OR actual_rls_forced <> 0
     OR actual_system_exercises <> 35
     OR actual_total_exercises <> 35
     OR actual_templates <> 7
     OR actual_total_templates <> 7
     OR actual_template_children <> 24
     OR actual_total_template_children <> 24
     OR (SELECT count(*) FROM auth.users) <> 0
     OR EXISTS (SELECT 1 FROM public.trainer_profiles)
     OR EXISTS (SELECT 1 FROM public.clients)
     OR EXISTS (SELECT 1 FROM public.workouts)
     OR EXISTS (SELECT 1 FROM public.workout_exercises)
     OR EXISTS (SELECT 1 FROM public.workout_exercise_sets)
     OR EXISTS (SELECT 1 FROM public.client_measurements)
     OR EXISTS (SELECT 1 FROM public.trainer_hidden_exercises)
     OR EXISTS (
       SELECT 1
       FROM public.exercise_library
       WHERE trainer_id IS NOT NULL
          OR id = '33333333-3333-4333-8333-000000000072'::uuid
          OR lower(btrim(name)) = lower(btrim('Приседания в Смите'))
     ) THEN
    RAISE EXCEPTION
      'First-23 postflight mismatch: tables %, columns %, indexes %, policies %, functions %, triggers %, constraints %, auth FKs %, RLS %/%, exercises %/%, templates %/%, children %/%',
      actual_tables,
      actual_columns,
      actual_indexes,
      actual_policies,
      actual_functions,
      actual_triggers,
      actual_constraints,
      actual_unvalidated_auth_fks,
      actual_rls_enabled,
      actual_rls_forced,
      actual_system_exercises,
      actual_total_exercises,
      actual_templates,
      actual_total_templates,
      actual_template_children,
      actual_total_template_children;
  END IF;
END
$hosted_first23_postflight$;

COMMIT;

SELECT
  'hosted_first23_empty_ledger'::text AS check_name,
  to_regclass('supabase_migrations.schema_migrations')::text AS ledger_relation,
  (SELECT count(*) FROM auth.users) AS auth_users,
  (SELECT count(*) FROM public.exercise_library
   WHERE trainer_id IS NULL AND is_custom = false) AS system_exercises,
  (SELECT count(*) FROM public.workout_templates
   WHERE trainer_id IS NULL AND is_global = true) AS global_templates,
  (SELECT count(*)
   FROM public.workout_template_exercises AS template_exercise
   JOIN public.workout_templates AS template
     ON template.id = template_exercise.template_id
   WHERE template.trainer_id IS NULL AND template.is_global = true) AS template_children;
