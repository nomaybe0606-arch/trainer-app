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
