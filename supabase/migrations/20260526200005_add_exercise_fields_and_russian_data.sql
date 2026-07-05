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
('11111111-1111-1111-1111-111111111101', 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11', 'Fullbody', 'Полная тренировка всего тела. Идеально для начинающих и поддержания формы.', 'Fullbody', true),
-- Split variants
('11111111-1111-1111-1111-111111111102', 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11', 'Split 1', 'Сплит-система вариант 1: Грудь + Трицепс + Плечи', 'Split', true),
('11111111-1111-1111-1111-111111111103', 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11', 'Split 2', 'Сплит-система вариант 2: Спина + Бицепс', 'Split', true),
('11111111-1111-1111-1111-111111111104', 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11', 'Split 3', 'Сплит-система вариант 3: Ноги + Пресс', 'Split', true),
-- Upper
('11111111-1111-1111-1111-111111111105', 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11', 'Upper', 'Верх тела: Грудь, спина, плечи, руки. Отлично для развития торса.', 'Upper', true),
-- Lower
('11111111-1111-1111-1111-111111111106', 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11', 'Lower', 'Низ тела: Квадрицепс, бицепс бедра, ягодицы, икры, пресс.', 'Lower', true),
-- Push Pull Legs
('11111111-1111-1111-1111-111111111107', 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11', 'Push Pull Legs', 'Классическая схема: День жимов, день тяг, день ног.', 'Push Pull Legs', true);
