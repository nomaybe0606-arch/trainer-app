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
