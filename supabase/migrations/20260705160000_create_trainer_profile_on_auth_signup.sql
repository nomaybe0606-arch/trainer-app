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
