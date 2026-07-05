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
