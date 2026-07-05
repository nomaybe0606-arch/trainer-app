/*
  # Exercise category cleanup

  Aligns imported exercise categories with the UI.
*/

UPDATE exercise_library
SET muscle_group = 'Плечи'
WHERE muscle_group = 'Rear Delts';
