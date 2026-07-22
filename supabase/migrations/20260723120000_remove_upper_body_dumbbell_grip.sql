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
