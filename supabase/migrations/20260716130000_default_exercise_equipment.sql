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
