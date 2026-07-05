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
