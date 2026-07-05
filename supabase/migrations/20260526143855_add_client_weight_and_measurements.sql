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
