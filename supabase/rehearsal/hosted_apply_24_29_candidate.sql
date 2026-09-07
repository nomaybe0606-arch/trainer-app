/*
  CoachFlow hosted disposable candidate bundle: migrations 24-29

  AUTO-GENERATED. DO NOT EDIT BY HAND.

  This script is only for the disposable hosted project used by
  the hosted rehearsal procedures. It is deliberately incompatible with the
  accepted production database: its opening guard requires an absent migration
  ledger and the exact disposable state documented for this stage.

  Canonical migration range: 20260729120000 through 20260813120000.
  The pending 20260813120000 candidate is present with SHA-256
  c586bb294d6335d482105c7bc6c5afa527e4e608e7a37ff89d6fb9750851a60d.
  No statement writes supabase_migrations.schema_migrations.
  The whole bundle runs in one explicit transaction; any error rolls it back.

  IMPORTANT: clear any SQL Editor selection and run this whole file unchanged.
  If the UI reports a timeout, disconnect or no final result row, do not rerun
  it. First inspect the database with a separate read-only state probe because
  the COMMIT might already have succeeded.
*/

BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '5min';
SET LOCAL search_path = public, extensions;

DO $hosted_candidate24_29_preflight$
DECLARE
  actual_tables integer;
  actual_system_exercises integer;
  actual_templates integer;
  actual_template_children integer;
BEGIN
  IF to_regclass('supabase_migrations.schema_migrations') IS NOT NULL THEN
    RAISE EXCEPTION
      'Refused: candidate 24-29 bundle requires an absent migration ledger';
  END IF;

  SELECT count(*)::integer
  INTO actual_tables
  FROM pg_catalog.pg_class AS relation
  JOIN pg_catalog.pg_namespace AS namespace
    ON namespace.oid = relation.relnamespace
  WHERE namespace.nspname = 'public'
    AND relation.relkind IN ('r', 'p')
    AND relation.relname IN (
      'trainer_profiles',
      'clients',
      'exercise_library',
      'workout_templates',
      'workout_template_exercises',
      'workouts',
      'workout_exercises',
      'workout_exercise_sets',
      'client_measurements',
      'trainer_hidden_exercises',
      'user_roles',
      'feedback'
    );

  SELECT count(*)::integer
  INTO actual_system_exercises
  FROM public.exercise_library
  WHERE trainer_id IS NULL AND is_custom = false;

  SELECT count(*)::integer
  INTO actual_templates
  FROM public.workout_templates
  WHERE trainer_id IS NULL AND is_global = true;

  SELECT count(*)::integer
  INTO actual_template_children
  FROM public.workout_template_exercises AS template_exercise
  JOIN public.workout_templates AS template
    ON template.id = template_exercise.template_id
  WHERE template.trainer_id IS NULL AND template.is_global = true;

  IF actual_tables <> 10
     OR actual_system_exercises <> 35
     OR actual_templates <> 7
     OR actual_template_children <> 24
     OR (SELECT count(*) FROM auth.users) <> 1
     OR (SELECT count(*) FROM public.trainer_profiles) <> 1
     OR (SELECT count(*) FROM public.exercise_library) <> 36
     OR (SELECT count(*) FROM public.exercise_library
         WHERE id = 'dad30000-0000-4000-8000-000000000001'::uuid
           AND trainer_id IS NOT NULL
           AND is_custom = true
           AND is_archived = false
           AND lower(btrim(name)) = lower(btrim('Приседания в Смите'))) <> 1
     OR EXISTS (SELECT 1 FROM public.clients)
     OR EXISTS (SELECT 1 FROM public.workouts)
     OR EXISTS (SELECT 1 FROM public.workout_exercises)
     OR EXISTS (SELECT 1 FROM public.workout_exercise_sets)
     OR EXISTS (SELECT 1 FROM public.client_measurements)
     OR EXISTS (SELECT 1 FROM public.trainer_hidden_exercises)
     OR EXISTS (
       SELECT 1
       FROM public.exercise_library
       WHERE id = '33333333-3333-4333-8333-000000000072'::uuid
     ) THEN
    RAISE EXCEPTION
      'Candidate 24-29 preflight mismatch: tables %, system exercises %, templates %, children %',
      actual_tables,
      actual_system_exercises,
      actual_templates,
      actual_template_children;
  END IF;
END
$hosted_candidate24_29_preflight$;

-- ============================================================================
-- Migration: 20260729120000_expand_standard_exercise_library_to_200.sql
-- Bundle position: 01/06
-- Accepted SHA-256: 2a1696b40cb43d7c5cf80dfbcccfbe7c740e5f908e4606243f50358876a20b2c
-- ============================================================================

/*
  Expand the global exercise pool from 35 to 200 entries.

  The seed keeps AI-relevant metadata in dedicated columns and in a compact,
  structured notes string: target, movement pattern, primary muscle group,
  technique cue and safety tags. Existing rows are never duplicated by name.
*/

WITH raw(seed_no, row_data) AS (
  VALUES
    (1, 'Жим в тренажёре на грудь|Грудь|Тренажёр|жим|гипертрофия|fixed_machine,supported_seated|none'),
    (2, 'Жим в хаммере на грудь|Грудь|Тренажёр|жим|гипертрофия|fixed_machine,supported_seated|none'),
    (3, 'Жим в хаммере на наклонной скамье|Грудь|Тренажёр|жим|верх груди|fixed_machine,supported_seated|none'),
    (4, 'Жим штанги на скамье с отрицательным наклоном|Грудь|Штанга|жим|низ груди|heavy_free_weight,high_bracing_demand|grip_width'),
    (5, 'Жим гантелей на скамье с отрицательным наклоном|Грудь|Гантели|жим|низ груди|supported_lying,strong_grip|none'),
    (6, 'Жим гантелей лёжа на полу|Грудь|Гантели|жим|грудь и трицепс|supported_lying,neutral_grip|none'),
    (7, 'Жим штанги лёжа в Смите|Грудь|Тренажёр|жим|сила и гипертрофия|fixed_machine,supported_lying|grip_width'),
    (8, 'Жим штанги на наклонной скамье в Смите|Грудь|Тренажёр|жим|верх груди|fixed_machine,supported_lying|grip_width'),
    (9, 'Жим одной рукой в кроссовере|Грудь|Блок|жим|грудь и стабилизация|supported_seated|none'),
    (10, 'Кроссовер стоя|Грудь|Блок|сведение|гипертрофия|shoulder_adduction|none'),
    (11, 'Кроссовер снизу вверх|Грудь|Блок|сведение|верх груди|shoulder_adduction|none'),
    (12, 'Кроссовер сверху вниз|Грудь|Блок|сведение|низ груди|shoulder_adduction|none'),
    (13, 'Сведение рук в тренажёре бабочка|Грудь|Тренажёр|сведение|изоляция груди|fixed_machine,supported_seated|none'),
    (14, 'Жим гантелей с прижатием друг к другу|Грудь|Гантели|жим|внутренняя часть груди|supported_lying,neutral_grip|none'),
    (15, 'Отжимания от возвышения|Грудь|Без оборудования|жим|облегчённая нагрузка|wrist_extension_load,scapular_control|none'),

    (16, 'Тяга Т-грифа с упором грудью|Спина|Тренажёр|тяга|толщина спины|fixed_machine,supported_seated|grip_width'),
    (17, 'Тяга гантелей лёжа грудью на наклонной скамье|Спина|Гантели|тяга|толщина спины|supported_lying,strong_grip|none'),
    (18, 'Тяга горизонтального блока с упором грудью|Спина|Блок|тяга|середина спины|supported_seated,neutral_grip|grip_width'),
    (19, 'Тяга горизонтального блока одной рукой|Спина|Блок|тяга|широчайшие и лопатка|supported_seated|none'),
    (20, 'Тяга верхнего блока нейтральным хватом|Спина|Блок|тяга|широчайшие|supported_seated,neutral_grip|grip_width'),
    (21, 'Тяга верхнего блока обратным хватом|Спина|Блок|тяга|широчайшие и бицепс|supported_seated,strong_grip|grip_width'),
    (22, 'Тяга верхнего блока широким хватом к груди|Спина|Блок|тяга|ширина спины|supported_seated,strong_grip|grip_width'),
    (23, 'Тяга прямыми руками на блоке|Спина|Блок|тяга|изоляция широчайших|supported_seated|grip_width'),
    (24, 'Пуловер в тренажёре|Спина|Тренажёр|тяга|широчайшие|fixed_machine,supported_seated,deep_shoulder_extension|none'),
    (25, 'Подтягивания нейтральным хватом|Спина|Без оборудования|тяга|широчайшие и бицепс|strong_grip,overhead_position|grip_width'),
    (26, 'Подтягивания обратным хватом|Спина|Без оборудования|тяга|широчайшие и бицепс|strong_grip,overhead_position|grip_width'),
    (27, 'Австралийские подтягивания|Спина|Без оборудования|тяга|середина спины|strong_grip,scapular_control|grip_width'),
    (28, 'Тяга штанги к поясу в Смите|Спина|Тренажёр|тяга|толщина спины|fixed_machine,unsupported_bent_position|grip_width'),
    (29, 'Тяга лэндмайн одной рукой|Спина|Штанга|тяга|широчайшие|strong_grip,unsupported_bent_position|none'),
    (30, 'Высокая тяга в тренажёре|Спина|Тренажёр|тяга|верх спины|fixed_machine,supported_seated|grip_width'),
    (31, 'Низкая тяга в тренажёре|Спина|Тренажёр|тяга|широчайшие|fixed_machine,supported_seated|grip_width'),
    (32, 'Тяга каната к груди сидя|Спина|Блок|тяга|ромбовидные и задняя дельта|supported_seated,neutral_grip|grip_width'),
    (33, 'Тяга блока к поясу узким параллельным хватом|Спина|Блок|тяга|широчайшие|supported_seated,neutral_grip|grip_width'),
    (34, 'Тяга блока к поясу широким хватом|Спина|Блок|тяга|верх спины|supported_seated,strong_grip|grip_width'),
    (35, 'Лопаточные подтягивания|Спина|Без оборудования|тяга|контроль лопаток|strong_grip,scapular_control|grip_width'),

    (36, 'Жим гантелей сидя нейтральным хватом|Плечи|Гантели|жим|передняя и средняя дельта|supported_seated,neutral_grip,overhead_load|none'),
    (37, 'Жим в тренажёре на плечи|Плечи|Тренажёр|жим|дельтовидные|fixed_machine,supported_seated,overhead_load|none'),
    (38, 'Жим Арнольда сидя|Плечи|Гантели|жим|дельтовидные|supported_seated,overhead_load|none'),
    (39, 'Жим одной рукой на блоке вверх|Плечи|Блок|жим|дельтовидные и стабилизация|supported_seated,overhead_load|none'),
    (40, 'Махи гантелей в стороны сидя|Плечи|Гантели|разведение|средняя дельта|supported_seated|none'),
    (41, 'Махи одной рукой на нижнем блоке|Плечи|Блок|разведение|средняя дельта|supported_seated|none'),
    (42, 'Махи в стороны в тренажёре|Плечи|Тренажёр|разведение|средняя дельта|fixed_machine,supported_seated|none'),
    (43, 'Обратная бабочка|Плечи|Тренажёр|разведение|задняя дельта|fixed_machine,supported_seated,scapular_control|none'),
    (44, 'Разведение рук на блоках на заднюю дельту|Плечи|Блок|разведение|задняя дельта|scapular_control|none'),
    (45, 'Тяга каната к лицу|Плечи|Блок|тяга|задняя дельта и ротаторы|neutral_grip,scapular_control|grip_width'),
    (46, 'Подъём гантелей перед собой сидя|Плечи|Гантели|подъём|передняя дельта|supported_seated|none'),
    (47, 'Подъём гантелей перед собой поочерёдно|Плечи|Гантели|подъём|передняя дельта|strong_grip|none'),
    (48, 'Y-подъёмы лёжа на наклонной скамье|Плечи|Гантели|подъём|нижняя трапеция и плечи|supported_lying,scapular_control|none'),
    (49, 'Внешняя ротация плеча на блоке|Плечи|Блок|вращение|ротаторная манжета|controlled_range|none'),
    (50, 'Внешняя ротация плеча лёжа с гантелью|Плечи|Гантели|вращение|ротаторная манжета|supported_lying,controlled_range|none'),

    (51, 'Сгибания рук на скамье Скотта со штангой|Бицепс|Штанга|сгибание|бицепс|supported_seated,strong_grip|none'),
    (52, 'Сгибания рук на скамье Скотта с гантелью|Бицепс|Гантели|сгибание|бицепс|supported_seated,strong_grip|none'),
    (53, 'Сгибания рук в тренажёре|Бицепс|Тренажёр|сгибание|бицепс|fixed_machine,supported_seated|none'),
    (54, 'Сгибания рук на нижнем блоке|Бицепс|Блок|сгибание|бицепс|supported_seated|none'),
    (55, 'Сгибания рук с канатом на блоке|Бицепс|Блок|сгибание|бицепс и брахиалис|neutral_grip|none'),
    (56, 'Концентрированные сгибания с гантелью|Бицепс|Гантели|сгибание|бицепс|supported_seated,strong_grip|none'),
    (57, 'Сгибания рук на наклонной скамье|Бицепс|Гантели|сгибание|длинная головка бицепса|supported_seated,strong_grip|none'),
    (58, 'Паучьи сгибания с гантелями|Бицепс|Гантели|сгибание|бицепс|supported_lying,strong_grip|none'),
    (59, 'Обратные сгибания рук со штангой|Бицепс|Штанга|сгибание|брахиалис и предплечья|strong_grip|none'),
    (60, 'Сгибания Зоттмана|Бицепс|Гантели|сгибание|бицепс и предплечья|strong_grip|none'),

    (61, 'Разгибания рук на блоке с канатом|Трицепс|Блок|разгибание|трицепс|neutral_grip|none'),
    (62, 'Разгибания рук на блоке обратным хватом|Трицепс|Блок|разгибание|трицепс|strong_grip|none'),
    (63, 'Разгибание руки на блоке одной рукой|Трицепс|Блок|разгибание|трицепс|controlled_range|none'),
    (64, 'Разгибания рук из-за головы с канатом|Трицепс|Блок|разгибание|длинная головка трицепса|neutral_grip,overhead_load|none'),
    (65, 'Французский жим с EZ-грифом лёжа|Трицепс|Штанга|разгибание|трицепс|straight_bar_elbow_extension,supported_lying|none'),
    (66, 'Французский жим с гантелями нейтральным хватом|Трицепс|Гантели|разгибание|трицепс|neutral_grip,supported_lying|none'),
    (67, 'Разгибание руки с гантелью из-за головы сидя|Трицепс|Гантели|разгибание|длинная головка трицепса|supported_seated,overhead_load|none'),
    (68, 'Жим узким хватом в Смите|Трицепс|Тренажёр|жим|трицепс и грудь|fixed_machine,supported_lying|grip_width'),
    (69, 'Отжимания узким хватом от возвышения|Трицепс|Без оборудования|жим|трицепс|wrist_extension_load|none'),
    (70, 'Разгибания рук в тренажёре|Трицепс|Тренажёр|разгибание|трицепс|fixed_machine,supported_seated|none'),

    (71, 'Гакк-приседания|Квадрицепс|Тренажёр|приседание|квадрицепс|fixed_machine,deep_knee_flexion,high_bracing_demand|stance_width'),
    (72, 'Приседания в Смите|Квадрицепс|Тренажёр|приседание|квадрицепс и ягодичные|fixed_machine,axial_load,deep_knee_flexion|stance_width'),
    (73, 'Приседания на ящик|Квадрицепс|Штанга|приседание|квадрицепс и контроль глубины|axial_load,heavy_free_weight|stance_width'),
    (74, 'Кубковые приседания|Квадрицепс|Гантели|приседание|квадрицепс и ягодичные|high_bracing_demand|stance_width'),
    (75, 'Полуприседы с собственным весом|Квадрицепс|Без оборудования|приседание|квадрицепс|controlled_range|stance_width'),
    (76, 'Приседания на стул|Квадрицепс|Без оборудования|приседание|квадрицепс и бытовая сила|controlled_range|stance_width'),
    (77, 'Сплит-приседания на месте|Квадрицепс|Гантели|выпад|квадрицепс и ягодичные|deep_knee_flexion,strong_grip|stance_width'),
    (78, 'Сплит-приседания в Смите|Квадрицепс|Тренажёр|выпад|квадрицепс и ягодичные|fixed_machine,deep_knee_flexion|stance_width'),
    (79, 'Выпады вперёд|Квадрицепс|Гантели|выпад|квадрицепс и ягодичные|dynamic_lunge,deep_knee_flexion|stance_width'),
    (80, 'Выпады назад|Квадрицепс|Гантели|выпад|квадрицепс и ягодичные|dynamic_lunge,deep_knee_flexion|stance_width'),
    (81, 'Выпады в ходьбе|Квадрицепс|Гантели|выпад|квадрицепс и ягодичные|dynamic_lunge,impact|stance_width'),
    (82, 'Жим ногами горизонтальный|Квадрицепс|Тренажёр|приседание|квадрицепс|fixed_machine,supported_seated,high_bracing_demand|stance_width'),
    (83, 'Жим ногами одной ногой|Квадрицепс|Тренажёр|приседание|квадрицепс и контроль сторон|fixed_machine,supported_seated|stance_width'),
    (84, 'Разгибания ног поочерёдно|Квадрицепс|Тренажёр|разгибание|квадрицепс|fixed_machine,open_chain_knee_extension|none'),
    (85, 'Удержание стульчика у стены|Квадрицепс|Без оборудования|стабилизация|изометрия квадрицепса|long_isometric|stance_width'),

    (86, 'Сгибания ног лёжа|Бицепс бедра|Тренажёр|сгибание|бицепс бедра|fixed_machine,supported_lying|none'),
    (87, 'Сгибания ног сидя|Бицепс бедра|Тренажёр|сгибание|бицепс бедра|fixed_machine,supported_seated|none'),
    (88, 'Сгибание ноги стоя в тренажёре|Бицепс бедра|Тренажёр|сгибание|бицепс бедра|fixed_machine|none'),
    (89, 'Румынская тяга с гантелями|Бицепс бедра|Гантели|наклон|бицепс бедра и ягодичные|loaded_hinge,high_bracing_demand|stance_width'),
    (90, 'Румынская тяга на одной ноге|Бицепс бедра|Гантели|наклон|бицепс бедра и баланс|loaded_hinge,unstable_surface|stance_width'),
    (91, 'Румынская тяга в Смите|Бицепс бедра|Тренажёр|наклон|бицепс бедра и ягодичные|fixed_machine,loaded_hinge|stance_width'),
    (92, 'Гудморнинг со штангой|Бицепс бедра|Штанга|наклон|задняя цепь|axial_load,loaded_hinge,unsupported_bent_position|stance_width'),
    (93, 'Гудморнинг в Смите|Бицепс бедра|Тренажёр|наклон|задняя цепь|fixed_machine,axial_load,loaded_hinge|stance_width'),
    (94, 'Нордические сгибания|Бицепс бедра|Без оборудования|сгибание|эксцентрическая сила бицепса бедра|high_tendon_load|none'),
    (95, 'Сгибания ног с фитболом|Бицепс бедра|Без оборудования|сгибание|бицепс бедра и кор|unstable_surface,supported_lying|none'),
    (96, 'Сгибания ног на скользящей опоре|Бицепс бедра|Без оборудования|сгибание|бицепс бедра и кор|supported_lying|none'),
    (97, 'Обратная гиперэкстензия|Бицепс бедра|Тренажёр|разгибание|задняя цепь|fixed_machine,spinal_extension|none'),

    (98, 'Хип-траст со штангой|Ягодичные|Штанга|мост|ягодичные|supported_lying,high_bracing_demand|stance_width'),
    (99, 'Хип-траст в Смите|Ягодичные|Тренажёр|мост|ягодичные|fixed_machine,supported_lying|stance_width'),
    (100, 'Хип-траст в тренажёре|Ягодичные|Тренажёр|мост|ягодичные|fixed_machine,supported_lying|stance_width'),
    (101, 'Ягодичный мост с гантелью|Ягодичные|Гантели|мост|ягодичные|supported_lying|stance_width'),
    (102, 'Ягодичный мост на одной ноге|Ягодичные|Без оборудования|мост|ягодичные и контроль сторон|supported_lying,unstable_surface|stance_width'),
    (103, 'Отведение ног сидя в тренажёре|Ягодичные|Тренажёр|отведение|средняя ягодичная|fixed_machine,supported_seated|none'),
    (104, 'Отведение ноги назад в кроссовере|Ягодичные|Блок|отведение|большая ягодичная|supported_seated|none'),
    (105, 'Отведение ноги в сторону в кроссовере|Ягодичные|Блок|отведение|средняя ягодичная|supported_seated|none'),
    (106, 'Отведение ноги лёжа на боку|Ягодичные|Без оборудования|отведение|средняя ягодичная|supported_lying|none'),
    (107, 'Ракушка лёжа на боку|Ягодичные|Без оборудования|отведение|средняя ягодичная и ротаторы|supported_lying|none'),
    (108, 'Зашагивания на низкую платформу|Ягодичные|Гантели|выпад|ягодичные и квадрицепс|dynamic_lunge,strong_grip|stance_width'),
    (109, 'Выпады реверанс|Ягодичные|Гантели|выпад|ягодичные|dynamic_lunge,deep_knee_flexion|stance_width'),
    (110, 'Сумо-приседания с гантелью|Ягодичные|Гантели|приседание|ягодичные и приводящие|deep_knee_flexion,high_bracing_demand|stance_width'),
    (111, 'Становая тяга сумо|Ягодичные|Штанга|наклон|ягодичные и приводящие|heavy_free_weight,loaded_hinge,high_bracing_demand|stance_width'),
    (112, 'Тяга каната между ног|Ягодичные|Блок|наклон|ягодичные и задняя цепь|loaded_hinge|stance_width'),

    (113, 'Подъёмы на носки стоя в тренажёре|Икры|Тренажёр|подъём|икроножная мышца|fixed_machine,standing_calf_load|none'),
    (114, 'Подъёмы на носки в Смите|Икры|Тренажёр|подъём|икроножная мышца|fixed_machine,standing_calf_load|none'),
    (115, 'Подъёмы на носки в жиме ногами|Икры|Тренажёр|подъём|икроножная мышца|fixed_machine,supported_lying|none'),
    (116, 'Подъёмы на носок одной ногой|Икры|Без оборудования|подъём|икроножная мышца|standing_calf_load,unstable_surface|none'),
    (117, 'Ослиные подъёмы на носки|Икры|Тренажёр|подъём|икроножная мышца|fixed_machine,unsupported_bent_position|none'),
    (118, 'Подъёмы носков сидя|Икры|Без оборудования|подъём|передняя большеберцовая|supported_seated|none'),
    (119, 'Подъёмы носков у стены|Икры|Без оборудования|подъём|передняя большеберцовая|supported_seated|none'),
    (120, 'Инверсия стопы на нижнем блоке|Икры|Блок|вращение|мышцы голени и стабилизация стопы|controlled_range|none'),

    (121, 'Приведение ног сидя в тренажёре|Приводящие|Тренажёр|приведение|приводящие мышцы|fixed_machine,supported_seated|none'),
    (122, 'Приведение ноги в кроссовере|Приводящие|Блок|приведение|приводящие мышцы|controlled_range|none'),
    (123, 'Приведение ноги лёжа на боку|Приводящие|Без оборудования|приведение|приводящие мышцы|supported_lying|none'),
    (124, 'Боковые выпады|Приводящие|Гантели|выпад|приводящие и ягодичные|dynamic_lunge,deep_knee_flexion|stance_width'),
    (125, 'Казачьи приседания|Приводящие|Без оборудования|приседание|приводящие и мобильность|deep_knee_flexion,extreme_range|stance_width'),
    (126, 'Сумо-приседания в Смите|Приводящие|Тренажёр|приседание|приводящие и ягодичные|fixed_machine,deep_knee_flexion|stance_width'),
    (127, 'Боковая планка Копенгаген|Приводящие|Без оборудования|стабилизация|приводящие и кор|long_isometric|none'),
    (128, 'Сведение ног с мячом лёжа|Приводящие|Без оборудования|приведение|приводящие мышцы|supported_lying,long_isometric|none'),

    (129, 'Планка на прямых руках|Пресс|Без оборудования|стабилизация|кор|long_isometric,wrist_extension_load|none'),
    (130, 'Боковая планка|Пресс|Без оборудования|стабилизация|косые мышцы и кор|long_isometric|none'),
    (131, 'Боковая планка с колен|Пресс|Без оборудования|стабилизация|косые мышцы и кор|controlled_core,long_isometric|none'),
    (132, 'Мёртвый жук|Пресс|Без оборудования|стабилизация|глубокие мышцы кора|controlled_core,supported_lying|none'),
    (133, 'Берд-дог|Пресс|Без оборудования|стабилизация|кор и контроль позвоночника|controlled_core|none'),
    (134, 'Жим Паллофа стоя|Пресс|Блок|стабилизация|анти-ротация|controlled_core|none'),
    (135, 'Жим Паллофа на коленях|Пресс|Блок|стабилизация|анти-ротация|controlled_core|none'),
    (136, 'Удержание корпуса hollow body|Пресс|Без оборудования|стабилизация|передняя цепь кора|long_isometric,high_bracing_demand|none'),
    (137, 'Скручивания на полу|Пресс|Без оборудования|скручивание|прямая мышца живота|spinal_flexion|none'),
    (138, 'Скручивания в тренажёре|Пресс|Тренажёр|скручивание|прямая мышца живота|fixed_machine,spinal_flexion|none'),
    (139, 'Скручивания на верхнем блоке|Пресс|Блок|скручивание|прямая мышца живота|spinal_flexion,high_bracing_demand|none'),
    (140, 'Обратные скручивания|Пресс|Без оборудования|скручивание|нижняя часть пресса|spinal_flexion,supported_lying|none'),
    (141, 'Подъём согнутых ног лёжа|Пресс|Без оборудования|подъём|нижняя часть пресса|supported_lying,high_bracing_demand|none'),
    (142, 'Подъём прямых ног лёжа|Пресс|Без оборудования|подъём|нижняя часть пресса|supported_lying,high_bracing_demand|none'),
    (143, 'Подъём коленей в висе|Пресс|Без оборудования|подъём|пресс и сгибатели бедра|hanging_leg_raise,strong_grip,high_bracing_demand|none'),
    (144, 'Подъём прямых ног в висе|Пресс|Без оборудования|подъём|пресс и сгибатели бедра|hanging_leg_raise,strong_grip,high_bracing_demand|none'),
    (145, 'Дровосек на верхнем блоке|Пресс|Блок|вращение|косые мышцы|spinal_rotation|none'),
    (146, 'Дровосек на нижнем блоке|Пресс|Блок|вращение|косые мышцы|spinal_rotation|none'),
    (147, 'Фермерская прогулка|Пресс|Гантели|перенос груза|кор и хват|strong_grip,axial_load,high_bracing_demand|none'),
    (148, 'Диафрагмальное дыхание лёжа|Пресс|Без оборудования|стабилизация|дыхание и глубокий кор|controlled_core,supported_lying|none'),

    (149, 'Ходьба на беговой дорожке|Кардио|Тренажёр|кардио|аэробная выносливость|low_impact_cardio|none'),
    (150, 'Ходьба на дорожке под уклоном|Кардио|Тренажёр|кардио|аэробная выносливость и ягодичные|low_impact_cardio|none'),
    (151, 'Лёгкий бег на дорожке|Кардио|Тренажёр|кардио|аэробная выносливость|impact|none'),
    (152, 'Спринт на дорожке|Кардио|Тренажёр|кардио|скорость и анаэробная выносливость|impact,high_intensity|none'),
    (153, 'Велотренажёр|Кардио|Тренажёр|кардио|аэробная выносливость|low_impact_cardio,supported_seated|none'),
    (154, 'Сайклинг с низким сопротивлением|Кардио|Тренажёр|кардио|восстановительное кардио|low_impact_cardio,supported_seated|none'),
    (155, 'Эллиптический тренажёр|Кардио|Тренажёр|кардио|аэробная выносливость|low_impact_cardio|none'),
    (156, 'Гребной тренажёр|Кардио|Тренажёр|кардио|общая выносливость|supported_seated,loaded_hinge|none'),
    (157, 'Степпер|Кардио|Тренажёр|кардио|выносливость ног|repeated_knee_flexion|none'),
    (158, 'Прыжки на скакалке|Кардио|Без оборудования|кардио|координация и выносливость|impact|none'),

    (159, 'Шраги с гантелями|Трапеция|Гантели|подъём|верх трапеции|strong_grip,axial_load|none'),
    (160, 'Шраги со штангой|Трапеция|Штанга|подъём|верх трапеции|strong_grip,heavy_free_weight,axial_load|grip_width'),
    (161, 'Шраги в Смите|Трапеция|Тренажёр|подъём|верх трапеции|fixed_machine,strong_grip|grip_width'),
    (162, 'Шраги на нижнем блоке|Трапеция|Блок|подъём|верх трапеции|strong_grip|grip_width'),
    (163, 'Шраги в тренажёре|Трапеция|Тренажёр|подъём|верх трапеции|fixed_machine|none'),
    (164, 'Подъём плеч лёжа грудью на скамье|Трапеция|Гантели|подъём|средняя трапеция|supported_lying,scapular_control|none'),
    (165, 'Сведение лопаток в тренажёре|Трапеция|Тренажёр|сведение|средняя и нижняя трапеция|fixed_machine,supported_seated,scapular_control|none')
),
seed AS (
  SELECT
    ('33333333-3333-4333-8333-' || lpad(seed_no::text, 12, '0'))::uuid AS id,
    split_part(row_data, '|', 1) AS name,
    split_part(row_data, '|', 2) AS muscle_group,
    split_part(row_data, '|', 3) AS equipment,
    split_part(row_data, '|', 4) AS pattern,
    split_part(row_data, '|', 5) AS goal,
    split_part(row_data, '|', 6) AS safety_tags,
    split_part(row_data, '|', 7) AS variation_type
  FROM raw
)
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
  variation_type,
  is_custom,
  is_archived
)
SELECT
  seed.id,
  NULL,
  seed.name,
  seed.muscle_group,
  CASE WHEN seed.muscle_group = 'Кардио' THEN 'Кардио' ELSE 'Силовое' END,
  seed.equipment,
  seed.pattern,
  seed.goal,
  concat(
    'AI: основная группа — ', seed.muscle_group,
    '; цель — ', seed.goal,
    '; паттерн — ', seed.pattern,
    '. Техника: контролируемая амплитуда, нейтральное положение суставов, выдох на усилии; индивидуально скорректировать под клиента. ',
    'Метки безопасности: ', seed.safety_tags, '.'
  ),
  seed.variation_type,
  false,
  false
FROM seed
WHERE NOT EXISTS (
  SELECT 1
  FROM exercise_library existing
  WHERE lower(btrim(existing.name)) = lower(btrim(seed.name))
)
ON CONFLICT (id) DO NOTHING;

-- ============================================================================
-- Migration: 20260809120000_add_feedback_and_admin_roles.sql
-- Bundle position: 02/06
-- Accepted SHA-256: 9bef37d71617fa6d6b686a73ccff557e0765ae88a2faf7b604fed3e9939caccd
-- ============================================================================

/*
  # Feedback and administrator roles

  Keeps authorization roles outside editable trainer profiles. Regular users
  can create and read their own feedback. Only administrators can read all
  feedback and change its workflow status.
*/

CREATE TABLE IF NOT EXISTS public.user_roles (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  role text NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'admin')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS set_user_roles_updated_at ON public.user_roles;
CREATE TRIGGER set_user_roles_updated_at
  BEFORE UPDATE ON public.user_roles
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

INSERT INTO public.user_roles (user_id, role)
SELECT auth_user.id, 'user'
FROM auth.users AS auth_user
ON CONFLICT (user_id) DO NOTHING;

UPDATE public.user_roles AS user_role
SET role = 'admin', updated_at = now()
FROM auth.users AS auth_user
WHERE auth_user.id = user_role.user_id
  AND lower(auth_user.email) = lower('vlad06062001@mail.ru');

CREATE OR REPLACE FUNCTION public.create_default_user_role()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.user_roles (user_id, role)
  VALUES (NEW.id, 'user')
  ON CONFLICT (user_id) DO NOTHING;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS create_default_role_on_auth_user ON auth.users;
CREATE TRIGGER create_default_role_on_auth_user
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.create_default_user_role();

ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can read own role" ON public.user_roles;
CREATE POLICY "Users can read own role"
  ON public.user_roles
  FOR SELECT
  TO authenticated
  USING (user_id = auth.uid());

REVOKE ALL ON public.user_roles FROM anon, authenticated;
GRANT SELECT ON public.user_roles TO authenticated;

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.user_roles
    WHERE user_id = auth.uid()
      AND role = 'admin'
  );
$$;

REVOKE ALL ON FUNCTION public.is_admin() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_admin() TO authenticated;

CREATE TABLE IF NOT EXISTS public.feedback (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.trainer_profiles(id) ON DELETE CASCADE,
  type text NOT NULL CHECK (type IN ('bug', 'idea')),
  message text NOT NULL CHECK (char_length(btrim(message)) > 0),
  additional_context text,
  status text NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'in_progress', 'resolved')),
  source_screen text,
  technical_info jsonb NOT NULL DEFAULT '{}'::jsonb,
  attachment_url text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS feedback_status_created_idx
  ON public.feedback (status, created_at DESC);

CREATE INDEX IF NOT EXISTS feedback_user_created_idx
  ON public.feedback (user_id, created_at DESC);

DROP TRIGGER IF EXISTS set_feedback_updated_at ON public.feedback;
CREATE TRIGGER set_feedback_updated_at
  BEFORE UPDATE ON public.feedback
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.feedback ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can create own feedback" ON public.feedback;
CREATE POLICY "Users can create own feedback"
  ON public.feedback
  FOR INSERT
  TO authenticated
  WITH CHECK (user_id = auth.uid() AND status = 'new');

DROP POLICY IF EXISTS "Users can read own feedback" ON public.feedback;
CREATE POLICY "Users can read own feedback"
  ON public.feedback
  FOR SELECT
  TO authenticated
  USING (user_id = auth.uid() OR public.is_admin());

DROP POLICY IF EXISTS "Admins can update feedback" ON public.feedback;
CREATE POLICY "Admins can update feedback"
  ON public.feedback
  FOR UPDATE
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "Admins can read trainer profiles" ON public.trainer_profiles;
CREATE POLICY "Admins can read trainer profiles"
  ON public.trainer_profiles
  FOR SELECT
  TO authenticated
  USING (public.is_admin());

REVOKE ALL ON public.feedback FROM anon;
GRANT SELECT, INSERT, UPDATE ON public.feedback TO authenticated;

-- ============================================================================
-- Migration: 20260809150000_add_feedback_archive.sql
-- Bundle position: 03/06
-- Accepted SHA-256: 444766f5f7e64903d05b4dfadb508589dec921cd850eb14f1ea9e62da73eea99
-- ============================================================================

/*
  # Archive processed feedback

  Keeps the admin inbox clean without deleting support history.
*/

ALTER TABLE public.feedback
  ADD COLUMN IF NOT EXISTS archived_at timestamptz;

CREATE INDEX IF NOT EXISTS feedback_inbox_created_idx
  ON public.feedback (created_at DESC)
  WHERE archived_at IS NULL;

-- ============================================================================
-- Migration: 20260809170000_add_custom_exercise_similarity.sql
-- Bundle position: 04/06
-- Accepted SHA-256: ebd945995379ce11114a0e9cc7d7eb8fb8f9b4dbad20b74cb95e0b61c73a1141
-- ============================================================================

/*
  # Custom exercise replacement classification

  Stores both the selected standard exercise and an immutable metadata snapshot.
  The snapshot keeps replacement matching stable if the source exercise is later
  renamed or removed. Existing exercises remain valid and unclassified.
*/

ALTER TABLE public.exercise_library
  ADD COLUMN IF NOT EXISTS similar_exercise_id uuid
    REFERENCES public.exercise_library(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS similarity_profile jsonb;

CREATE INDEX IF NOT EXISTS exercise_library_similar_exercise_idx
  ON public.exercise_library (trainer_id, similar_exercise_id)
  WHERE is_custom = true AND similar_exercise_id IS NOT NULL;

COMMENT ON COLUMN public.exercise_library.similar_exercise_id IS
  'Optional standard exercise selected as the closest analogue for replacement matching.';

COMMENT ON COLUMN public.exercise_library.similarity_profile IS
  'Stable versioned snapshot of internal replacement metadata derived from the selected analogue.';

-- ============================================================================
-- Migration: 20260812120000_expand_system_exercise_library.sql
-- Bundle position: 05/06
-- Accepted SHA-256: 1ba1797ef0c7ea4fd8d3df8330b72c09d1048fe762b33d9a15b8affab4753f9a
-- ============================================================================

/*
  # Expand the CoachFlow system exercise library

  Adds 94 reviewed global exercises after exact and semantic deduplication.
  Existing global and custom exercises, workouts, history and relationships are
  never updated or deleted. Re-running this migration is safe: both stable IDs
  and normalized Russian/English aliases protect against duplicate insertion.
*/

WITH raw(seed_no, row_data) AS (
  VALUES
    (1, 'Приседания с поясом|Квадрицепс|Тренажёр|приседание|квадрицепс и ягодичные|supported_upright,deep_knee_flexion|stance_width|Закрепить пояс, держать корпус вертикально и приседать до контролируемой глубины.|Belt Squat'),
    (2, 'Маятниковые приседания|Квадрицепс|Тренажёр|приседание|квадрицепс и ягодичные|fixed_machine,deep_knee_flexion|stance_width|Плотно прижать спину к опоре, вести колени по направлению стоп и плавно разогнуть ноги.|Pendulum Squat'),
    (3, 'Сисси-приседания|Квадрицепс|Без оборудования|приседание|квадрицепс|deep_knee_flexion,balance_demand|stance_width|Удерживая опору, вывести колени вперёд и отклонить корпус назад без сгибания в тазу.|Sissy Squat'),
    (4, 'Испанские приседания с резинкой|Квадрицепс|Резинка|приседание|квадрицепс|band_resistance,deep_knee_flexion|stance_width|Расположить ленту под коленями, сесть назад с вертикальным корпусом и разогнуть ноги.|Spanish Squat'),
    (5, 'Приседания «пистолет»|Квадрицепс|Без оборудования|приседание|квадрицепс и ягодичные|unilateral,balance_demand,deep_knee_flexion|stance_width|Приседать на одной ноге, удерживая вторую впереди и контролируя положение колена.|Pistol Squat~Single Leg Squat'),
    (6, 'Спуск с платформы одной ногой|Квадрицепс|Без оборудования|выпад|квадрицепс и контроль таза|unilateral,balance_demand,controlled_range|none|Медленно опустить свободную пятку к полу, сохраняя таз ровным и колено опорной ноги стабильным.|Step Down~Single Leg Step Down'),
    (7, 'Сплит-приседания с передней ногой на возвышении|Квадрицепс|Гантели|выпад|квадрицепс и ягодичные|unilateral,deep_knee_flexion,strong_grip|none|Поставить переднюю стопу на невысокую опору и опускаться вертикально в комфортной амплитуде.|Front Foot Elevated Split Squat'),
    (8, 'Обратные нордические разгибания|Квадрицепс|Без оборудования|разгибание ног|квадрицепс|deep_knee_flexion,controlled_range|none|Стоя на коленях, отклонить прямой корпус назад и вернуться усилием квадрицепсов.|Reverse Nordic Curl'),

    (9, 'Становая тяга с трэп-грифом|Бицепс бедра|Штанга|тазодоминантное движение|задняя цепь и квадрицепс|heavy_free_weight,axial_load,strong_grip|stance_width|Встать в центр грифа, создать жёсткий корпус и подняться одновременным разгибанием коленей и таза.|Trap Bar Deadlift~Hex Bar Deadlift'),
    (10, 'Становая тяга с гирей|Бицепс бедра|Гиря|тазодоминантное движение|задняя цепь|free_weight,high_bracing_demand|stance_width|Расположить гирю между стопами и поднять её разгибанием таза, сохраняя нейтральную спину.|Kettlebell Deadlift'),
    (11, 'Румынская тяга на нижнем блоке|Бицепс бедра|Блок|тазодоминантное движение|бицепс бедра и ягодичные|cable_resistance,high_bracing_demand|stance_width|Отвести таз назад с мягкими коленями и вернуться разгибанием таза без округления спины.|Cable Romanian Deadlift~Cable RDL'),
    (12, 'Гиперэкстензия под углом 45°|Бицепс бедра|Тренажёр|тазодоминантное движение|задняя цепь|supported_hinge,spinal_control|none|Сгибаться преимущественно в тазобедренных суставах и подниматься до нейтральной линии корпуса.|45 Degree Back Extension~45 Degree Hyperextension'),
    (13, 'Сгибание ноги на нижнем блоке лёжа|Бицепс бедра|Блок|сгибание ног|бицепс бедра|cable_resistance,supported_lying|none|Закрепить манжету на голени и согнуть колено без отрыва таза от опоры.|Lying Cable Leg Curl'),
    (14, 'Сгибание ног лёжа с резинкой|Бицепс бедра|Резинка|сгибание ног|бицепс бедра|band_resistance,supported_lying|none|Зафиксировать ленту, согнуть колени и медленно вернуть ноги, сохраняя таз неподвижным.|Banded Lying Leg Curl'),
    (15, 'Ягодичный мост «лягушка»|Ягодичные|Без оборудования|мост|ягодичные|supported_lying,hip_external_rotation|none|Соединить стопы, развести колени и поднять таз сокращением ягодичных без прогиба поясницы.|Frog Pump~Frog Bridge'),
    (16, 'Хип-траст на одной ноге|Ягодичные|Без оборудования|мост|ягодичные|unilateral,supported_upper_back|none|Опираясь лопатками на скамью, поднять таз одной ногой и удержать таз без разворота.|Single Leg Hip Thrust'),
    (17, 'Разгибание бедра на четвереньках с резинкой|Ягодичные|Резинка|разгибание бедра|ягодичные|band_resistance,quadruped|none|Из положения на четвереньках отвести бедро назад, не разворачивая таз и не прогибая поясницу.|Banded Donkey Kick'),

    (18, 'Боковая ходьба с резинкой|Отводящие|Резинка|отведение бедра|средняя ягодичная и отводящие|band_resistance,lateral_movement|none|Сохранять натяжение ленты и выполнять короткие шаги в сторону без раскачивания таза.|Lateral Band Walk'),
    (19, 'Ходьба «монстр» с резинкой|Отводящие|Резинка|отведение бедра|средняя ягодичная и отводящие|band_resistance,diagonal_movement|none|Двигаться диагональными шагами вперёд и назад, удерживая колени направленными наружу.|Monster Walk'),
    (20, 'Отведение ноги стоя с резинкой|Отводящие|Резинка|отведение бедра|отводящие мышцы бедра|band_resistance,balance_demand|none|Отвести прямую ногу в сторону без наклона корпуса и подконтрольно вернуть её.|Standing Band Hip Abduction'),
    (21, 'Боковая планка с отведением ноги|Отводящие|Без оборудования|антибоковое сгибание|отводящие и кор|unilateral,shoulder_support|none|Удерживать боковую планку и поднять верхнюю ногу без провисания таза.|Side Plank Hip Abduction'),
    (22, 'Сгибание бедра на нижнем блоке|Сгибатели бедра|Блок|сгибание бедра|сгибатели бедра|cable_resistance,balance_demand|none|Закрепить манжету на голени и поднять бедро вперёд без отклонения корпуса.|Cable Hip Flexion'),
    (23, 'Марш с резинкой на сгибатели бедра|Сгибатели бедра|Резинка|сгибание бедра|сгибатели бедра и стабилизация|band_resistance,unilateral_stability|none|Поочерёдно поднимать колени против ленты, сохраняя корпус и таз неподвижными.|Banded Psoas March~Banded Hip Flexor March'),
    (25, 'Подъёмы на носки сидя в Смите|Икры|Тренажёр|подъём на носки|камбаловидная мышца|fixed_machine,supported_seated|none|Разместить мягкую опору грифа над коленями и поднимать пятки через полную контролируемую амплитуду.|Smith Seated Calf Raise'),
    (26, 'Подъём на носок сидя одной ногой с гантелью|Икры|Гантели|подъём на носки|камбаловидная мышца|unilateral,supported_seated|none|Поставить носок на опору, расположить гантель над коленом и поднимать пятку одной ноги.|Single Leg Seated Calf Raise'),
    (27, 'Эверсия стопы на нижнем блоке|Икры|Блок|эверсия стопы|малоберцовые мышцы|cable_resistance,controlled_range|none|Закрепить манжету на передней части стопы и повернуть стопу наружу без движения колена.|Cable Foot Eversion~Cable Ankle Eversion'),

    (28, 'Отжимания от пола|Грудь|Без оборудования|горизонтальный жим|грудь и трицепс|wrist_extension_load,scapular_control|none|Сохранять прямую линию корпуса, опустить грудь между ладонями и выжать себя вверх.|Push Up~Push-Up'),
    (29, 'Отжимания с колен|Грудь|Без оборудования|горизонтальный жим|грудь и трицепс|wrist_extension_load,reduced_load|none|Опираясь на колени, удерживать корпус прямым от колен до головы и выполнить отжимание.|Knee Push Up~Modified Push Up'),
    (30, 'Отжимания с ногами на возвышении|Грудь|Без оборудования|горизонтальный жим|верх груди и плечи|wrist_extension_load,elevated_feet|none|Поставить стопы на опору и выполнить отжимание без провисания поясницы.|Decline Push Up~Feet Elevated Push Up'),
    (31, 'Разведение гантелей лёжа|Грудь|Гантели|сведение плеч|грудные мышцы|supported_lying,deep_shoulder_extension|none|С мягкими локтями развести гантели до комфортного растяжения и свести руки над грудью.|Dumbbell Fly~Dumbbell Chest Fly'),
    (32, 'Сведение рук на блоках лёжа|Грудь|Блок|сведение плеч|грудные мышцы|cable_resistance,supported_lying|none|Лёжа между блоками, свести рукояти над грудью по дуге и медленно развести руки.|Lying Cable Fly'),
    (33, 'Жим гантели лёжа одной рукой|Грудь|Гантели|горизонтальный жим|грудь и стабилизация|unilateral,supported_lying|none|Зафиксировать таз и корпус, опустить одну гантель к груди и выжать без разворота тела.|Single Arm Dumbbell Bench Press'),
    (34, 'Жим одной рукой в тренажёре на грудь|Грудь|Тренажёр|горизонтальный жим|грудь и стабилизация|fixed_machine,unilateral,supported_seated|none|Прижать спину к опоре и выжать рукоять одной рукой без разворота корпуса.|Single Arm Machine Chest Press'),
    (35, 'Жим от груди в петлях TRX|Грудь|TRX|горизонтальный жим|грудь и трицепс|suspension,core_stability|none|Наклонить прямой корпус вперёд, опустить грудь между рукоятями и выжать себя назад.|TRX Chest Press~Suspension Chest Press'),

    (36, 'Тяга верхнего блока одной рукой|Спина|Блок|вертикальная тяга|широчайшие|cable_resistance,unilateral,supported_seated|none|Опустить плечо и привести локоть одной руки к боку без разворота корпуса.|Single Arm Lat Pulldown'),
    (37, 'Тяга Пендли|Спина|Штанга|горизонтальная тяга|середина спины|heavy_free_weight,unsupported_bent_position|grip_width|Из фиксированного наклона тянуть штангу от пола к нижней части груди и опускать на пол.|Pendlay Row'),
    (38, 'Тяга штанги лёжа на скамье|Спина|Штанга|горизонтальная тяга|середина спины|supported_lying,strong_grip|grip_width|Лечь грудью на высокую скамью и тянуть штангу к её нижней поверхности без отрыва корпуса.|Seal Row~Prone Barbell Row'),
    (39, 'Тяга одной рукой в тренажёре|Спина|Тренажёр|горизонтальная тяга|широчайшие и середина спины|fixed_machine,unilateral,supported_seated|none|Сохранять грудь у опоры и тянуть рукоять локтем назад без поворота таза.|Single Arm Machine Row'),
    (40, 'Пуловер с гантелью|Спина|Гантели|вертикальная тяга|широчайшие и грудные|supported_lying,deep_shoulder_extension|none|Лёжа поперёк или вдоль скамьи, опустить гантель за голову и вернуть усилием широчайших.|Dumbbell Pullover'),
    (41, 'Горизонтальная тяга с резинкой|Спина|Резинка|горизонтальная тяга|середина спины|band_resistance,scapular_control|grip_width|Закрепить ленту перед собой и тянуть её к поясу, сводя лопатки без подъёма плеч.|Resistance Band Row~Standing Tubing Row'),
    (42, 'Тяга сверху с резинкой|Спина|Резинка|вертикальная тяга|широчайшие|band_resistance,overhead_position|grip_width|Закрепить ленту сверху и привести локти к бокам, сохраняя рёбра под контролем.|Band Lat Pulldown~Resistance Band Pulldown'),
    (43, 'Горизонтальная тяга в петлях TRX|Спина|TRX|горизонтальная тяга|середина спины|suspension,scapular_control|none|Удерживая прямой корпус, подтянуть грудь к рукоятям и подконтрольно отклониться назад.|TRX Row~Suspension Row'),
    (44, 'Тяга прямыми руками с резинкой|Спина|Резинка|вертикальная тяга|широчайшие|band_resistance,straight_arm_pull|none|С прямыми мягкими локтями опустить ленту от уровня головы к бёдрам без прогиба поясницы.|Band Straight Arm Pulldown'),

    (45, 'Жим лэндмайн одной рукой|Плечи|Штанга|вертикальный жим|передняя дельта и стабилизация|unilateral,angled_press|none|Удерживать конец грифа у плеча и выжать его вперёд-вверх без разворота корпуса.|Single Arm Landmine Press'),
    (46, 'Отжимания уголком|Плечи|Без оборудования|вертикальный жим|плечи и трицепс|bodyweight,overhead_load|none|Поднять таз, направить голову между ладонями и выжать корпус вверх без провисания поясницы.|Pike Push Up'),
    (47, 'Махи на блоке из-за корпуса|Плечи|Блок|отведение плеч|средняя дельта|cable_resistance,controlled_range|none|Взять нижний блок позади корпуса и поднять руку в сторону не выше комфортного уровня.|Behind The Back Cable Lateral Raise'),
    (48, 'Тяга гантелей на заднюю дельту|Плечи|Гантели|горизонтальная тяга|задняя дельта и верх спины|unsupported_bent_position,strong_grip|none|В наклоне тянуть локти в стороны к уровню плеч, сохраняя шею нейтральной.|Dumbbell Rear Delt Row'),
    (49, 'Разведение резинки перед собой|Плечи|Резинка|контроль лопаток|задняя дельта и лопатки|band_resistance,scapular_control|none|На уровне груди растянуть ленту прямыми руками, сводя лопатки без подъёма плеч.|Band Pull Apart'),
    (50, 'W-подъёмы лёжа|Плечи|Без оборудования|контроль лопаток|ротаторная манжета и нижняя трапеция|supported_lying,scapular_control|none|Лёжа лицом вниз, поднять согнутые руки в форме W и мягко свести лопатки.|Prone W Raise'),
    (51, 'Лопаточные отжимания|Плечи|Без оборудования|контроль лопаток|передняя зубчатая и лопатки|wrist_extension_load,scapular_control|none|В планке оставить локти прямыми и сводить и разводить лопатки движением грудной клетки.|Scapular Push Up'),
    (52, 'Внутренняя ротация плеча на блоке|Плечи|Блок|внутренняя ротация плеча|ротаторная манжета|cable_resistance,controlled_range|none|Прижать локоть к боку и повернуть предплечье к животу без движения плеча вперёд.|Cable Shoulder Internal Rotation'),
    (53, 'Жим гири над головой|Плечи|Гиря|вертикальный жим|плечи и трицепс|free_weight,overhead_load,unilateral|none|Из положения гири у плеча выжать её над головой, сохраняя запястье и корпус стабильными.|Kettlebell Overhead Press'),

    (54, 'Байесовские сгибания рук на блоке|Бицепс|Блок|сгибание рук|длинная головка бицепса|cable_resistance,shoulder_extension|none|Стоя спиной к нижнему блоку, удерживать плечо позади корпуса и сгибать локоть.|Bayesian Cable Curl'),
    (55, 'Молотковые сгибания к противоположному плечу|Бицепс|Гантели|сгибание рук|брахиалис и бицепс|neutral_grip,strong_grip|none|С нейтральной кистью направлять гантель к противоположному плечу без движения локтя вперёд.|Cross Body Hammer Curl'),
    (56, 'Паучьи сгибания со штангой|Бицепс|Штанга|сгибание рук|бицепс|supported_lying,strong_grip|none|Лечь грудью на наклонную скамью и сгибать руки со свободно свисающим грифом.|Barbell Spider Curl'),
    (57, 'Сгибания рук на скамье Скотта с блоком|Бицепс|Блок|сгибание рук|бицепс|cable_resistance,supported_seated|none|Зафиксировать плечи на скамье и сгибать рукоять блока без отрыва локтей.|Cable Preacher Curl'),
    (58, 'Обратные сгибания рук на блоке|Бицепс|Блок|сгибание рук|брахиалис и предплечья|cable_resistance,pronated_grip|none|Взять прямую рукоять сверху и сгибать локти, удерживая запястья нейтральными.|Reverse Cable Curl'),

    (59, 'Жим штанги лёжа узким хватом|Трицепс|Штанга|горизонтальный жим|трицепс и грудь|heavy_free_weight,supported_lying|grip_width|Опустить гриф к нижней части груди с локтями ближе к корпусу и выжать вверх.|Close Grip Barbell Bench Press'),
    (60, 'Обратные отжимания от скамьи|Трицепс|Без оборудования|разгибание рук|трицепс|shoulder_extension,wrist_extension_load|none|Опираясь ладонями на скамью, согнуть локти до комфортной глубины и разогнуть руки.|Bench Dips'),
    (61, 'Разгибание руки с гантелью в наклоне|Трицепс|Гантели|разгибание рук|трицепс|unsupported_bent_position,unilateral|none|Зафиксировать плечо вдоль корпуса и полностью разогнуть локоть без маха.|Dumbbell Triceps Kickback'),
    (62, 'Разгибание гантели из-за головы двумя руками|Трицепс|Гантели|разгибание рук|длинная головка трицепса|supported_seated,overhead_load|none|Удерживать одну гантель двумя руками, согнуть локти за головой и разогнуть их вверх.|Two Hand Dumbbell Overhead Triceps Extension'),

    (63, 'Сгибания кистей со штангой|Предплечья|Штанга|сгибание кистей|сгибатели предплечья|supported_seated,strong_grip|none|Положить предплечья на опору и сгибать кисти, не отрывая предплечий.|Barbell Wrist Curl'),
    (64, 'Разгибания кистей со штангой|Предплечья|Штанга|разгибание кистей|разгибатели предплечья|supported_seated,strong_grip|none|С хватом сверху зафиксировать предплечья и поднять тыльную сторону кистей.|Reverse Barbell Wrist Curl~Barbell Wrist Extension'),
    (65, 'Пронация и супинация предплечья с гантелью|Предплечья|Гантели|вращение предплечья|ротаторы предплечья|supported_seated,controlled_range|none|Зафиксировать локоть и медленно поворачивать предплечье ладонью вверх и вниз.|Dumbbell Forearm Pronation Supination'),
    (66, 'Вращение кистевого роллера|Предплечья|Тренажёр|хват|предплечья и хват|sustained_grip,overhead_hold|none|Вращать рукоять попеременно кистями, поднимая и опуская груз без движения плеч.|Wrist Roller'),
    (67, 'Удержание дисков пальцами|Предплечья|Штанга|хват|щипковый хват|sustained_grip|none|Сжать гладкие стороны дисков пальцами и удерживать их при нейтральном запястье.|Plate Pinch Hold'),
    (68, 'Вис на перекладине|Предплечья|Без оборудования|хват|хват и плечевой пояс|sustained_grip,overhead_position|grip_width|Повиснуть на перекладине без раскачивания, сохраняя контролируемое положение плеч.|Dead Hang'),
    (69, 'Вис на полотенце|Предплечья|Без оборудования|хват|хват и предплечья|sustained_grip,overhead_position|none|Удерживаться за перекинутое через перекладину полотенце без раскачивания корпуса.|Towel Hang'),

    (70, 'Планка на локтях|Пресс|Без оборудования|антиразгибание|кор|static_core,elbow_pressure|none|Удерживать прямую линию тела, слегка подкрутить таз и не допускать прогиба поясницы.|Forearm Plank~Elbow Plank'),
    (71, 'Медвежья планка|Пресс|Без оборудования|антиразгибание|кор и стабилизация|quadruped,static_core|none|Поднять колени на несколько сантиметров от пола и удерживать таз неподвижным.|Bear Plank'),
    (72, 'Планка с движением корпуса назад|Пресс|Без оборудования|антиразгибание|кор|dynamic_core,shoulder_support|none|Из планки на локтях плавно смещать корпус назад и возвращаться без прогиба поясницы.|Body Saw Plank~Body Saw'),
    (73, 'Выкатывание ролика|Пресс|Без оборудования|антиразгибание|кор и широчайшие|dynamic_core,shoulder_overhead|none|Катить ролик вперёд только до сохранения нейтральной поясницы и вернуть корпус усилием кора.|Ab Wheel Rollout'),
    (74, 'Выкатывание на фитболе|Пресс|Без оборудования|антиразгибание|кор|dynamic_core,unstable_support|none|Стоя на коленях с предплечьями на мяче, прокатить его вперёд без потери положения таза.|Stability Ball Rollout'),
    (75, 'Переноска чемодана|Пресс|Гантели|перенос груза|кор и хват|unilateral,strong_grip,anti_lateral_flexion|none|Идти с гантелью в одной руке, сохраняя плечи и таз горизонтальными.|Suitcase Carry'),
    (76, 'Переноска гантели над головой|Пресс|Гантели|перенос груза|кор и плечевой пояс|unilateral,overhead_load,strong_grip|none|Идти с устойчиво выпрямленной рукой над головой, не отклоняя корпус в сторону.|Dumbbell Overhead Carry~Waiter Carry'),
    (77, 'Переноска гири у груди|Пресс|Гиря|перенос груза|кор и верх спины|front_rack,strong_grip|none|Удерживать гирю у плеча или две гири у груди и идти без переразгибания поясницы.|Kettlebell Front Rack Carry'),
    (78, 'Русские скручивания|Пресс|Без оборудования|ротация кора|косые мышцы живота|seated_rotation,spinal_flexion|none|Сидя с устойчивым корпусом, поворачивать грудную клетку в стороны в контролируемой амплитуде.|Russian Twist'),
    (79, 'Горизонтальное вращение корпуса на блоке|Пресс|Блок|ротация кора|косые мышцы живота|cable_resistance,rotational|none|Поворачивать грудную клетку и таз единым блоком, контролируя возврат рукояти.|Cable Core Rotation~Horizontal Cable Rotation'),
    (80, 'Вращение лэндмайн|Пресс|Штанга|ротация кора|кор и плечевой пояс|rotational,strong_grip|none|Перемещать конец грифа по дуге от плеча к плечу, разворачивая корпус под контролем.|Landmine Rotation~Landmine 180'),
    (82, 'Медвежья ходьба|Пресс|Без оборудования|стабилизация|кор и плечевой пояс|quadruped,locomotion|none|Перемещать противоположные руку и ногу короткими шагами, удерживая таз низко и ровно.|Bear Crawl'),
    (83, 'Турецкий подъём|Пресс|Гиря|стабилизация|кор и плечевой пояс|unilateral,overhead_load,complex|none|Поэтапно подняться из положения лёжа в стойку, сохраняя гирю над плечом и взгляд на ней.|Turkish Get Up'),

    (84, 'Махи гирей|Ягодичные|Гиря|силовое тазодоминантное|ягодичные и задняя цепь|ballistic_hinge,strong_grip|none|Отвести таз назад и разогнать гирю разгибанием таза без подъёма руками.|Kettlebell Swing'),
    (85, 'Взятие гири на грудь|Ягодичные|Гиря|силовое тазодоминантное|задняя цепь и плечевой пояс|ballistic_hinge,strong_grip|none|Разогнать гирю тазом и мягко принять её у предплечья без удара о запястье.|Kettlebell Clean'),
    (86, 'Рывок гири|Ягодичные|Гиря|силовое тазодоминантное|задняя цепь и плечевой пояс|ballistic_hinge,overhead_load|none|Разогнать гирю тазом и вывести её над головой одним плавным движением без удара о кисть.|Kettlebell Snatch'),
    (87, 'Фронтальные приседания с двумя гирями|Квадрицепс|Гиря|приседание|квадрицепс и ягодичные|front_rack,high_bracing_demand|stance_width|Удерживать гири у плеч, присесть между стопами и подняться без потери положения корпуса.|Double Kettlebell Front Squat'),
    (88, 'Выпады назад с гирями у груди|Квадрицепс|Гиря|выпад|квадрицепс и ягодичные|front_rack,unilateral|none|Удерживая гири у плеч, сделать шаг назад и опуститься вертикально на передней ноге.|Kettlebell Front Rack Reverse Lunge'),
    (89, 'Толкание саней|Кардио|Сани|кондиционирование|ноги и общая выносливость|sled,high_intensity|none|Наклониться к рукоятям и толкать сани короткими мощными шагами без округления спины.|Sled Push~Prowler Push'),
    (90, 'Тяга саней|Кардио|Сани|кондиционирование|ноги и общая выносливость|sled,high_intensity|none|Двигаться назад или вперёд, равномерно натягивая ремни и сохраняя устойчивое положение корпуса.|Sled Pull~Sled Drag'),
    (91, 'Волны с канатами|Кардио|Канаты|кондиционирование|плечевой пояс и общая выносливость|high_intensity,strong_grip|none|Сохраняя устойчивую стойку, создавать равномерные волны попеременными движениями рук.|Battle Ropes~Rope Waves'),
    (92, 'Сгибания рук в петлях TRX|Бицепс|TRX|сгибание рук|бицепс|suspension,body_angle_load|none|Отклонить прямой корпус назад и подтянуть кисти ко лбу сгибанием локтей.|TRX Biceps Curl~Suspension Biceps Curl'),
    (93, 'Разгибания рук в петлях TRX|Трицепс|TRX|разгибание рук|трицепс|suspension,body_angle_load|none|Наклонить корпус вперёд, согнуть локти у головы и разогнуть руки без движения плеч.|TRX Triceps Extension~Suspension Triceps Extension'),
    (94, 'Сгибания ног в петлях TRX|Бицепс бедра|TRX|сгибание ног|бицепс бедра и ягодичные|suspension,supported_lying|none|Лёжа с пятками в петлях, поднять таз и подтянуть пятки к ягодицам.|TRX Hamstring Curl~Suspension Leg Curl'),
    (95, 'Бёрпи|Кардио|Без оборудования|кондиционирование|общая выносливость|impact,high_intensity|none|Перейти из стойки в упор, вернуть ноги вперёд и подняться или выпрыгнуть с контролем приземления.|Burpee'),
    (96, 'Прыжки на тумбу|Кардио|Без оборудования|нижняя плиометрика|взрывная сила ног|impact,high_intensity|none|Запрыгнуть на устойчивую тумбу, мягко приземлиться всей стопой и сойти вниз под контролем.|Box Jump')
),
seed AS (
  SELECT
    ('44444444-4444-4444-8444-' || lpad(seed_no::text, 12, '0'))::uuid AS id,
    split_part(row_data, '|', 1) AS name,
    split_part(row_data, '|', 2) AS muscle_group,
    split_part(row_data, '|', 3) AS equipment,
    split_part(row_data, '|', 4) AS pattern,
    split_part(row_data, '|', 5) AS goal,
    split_part(row_data, '|', 6) AS safety_tags,
    split_part(row_data, '|', 7) AS variation_type,
    split_part(row_data, '|', 8) AS technique,
    split_part(row_data, '|', 9) AS aliases
  FROM raw
),
prepared AS (
  SELECT
    seed.*,
    regexp_replace(replace(lower(btrim(seed.name)), 'ё', 'е'), '[^a-zа-я0-9]+', '', 'g') AS normalized_name
  FROM seed
)
INSERT INTO public.exercise_library (
  id, trainer_id, name, muscle_group, category, equipment, pattern, goal,
  notes, variation_type, is_custom, is_archived
)
SELECT
  prepared.id,
  NULL,
  prepared.name,
  prepared.muscle_group,
  CASE WHEN prepared.muscle_group = 'Кардио' THEN 'Кардио' ELSE 'Силовое' END,
  prepared.equipment,
  prepared.pattern,
  prepared.goal,
  concat(
    'AI: основная группа — ', prepared.muscle_group,
    '; цель — ', prepared.goal,
    '; паттерн — ', prepared.pattern,
    '. Техника: ', prepared.technique,
    ' Метки безопасности: ', prepared.safety_tags,
    '. Поисковые алиасы: ', prepared.aliases, '.'
  ),
  prepared.variation_type,
  false,
  false
FROM prepared
WHERE NOT EXISTS (
  SELECT 1
  FROM public.exercise_library existing
  WHERE existing.trainer_id IS NULL
    AND existing.is_custom = false
    AND (
      regexp_replace(replace(lower(btrim(existing.name)), 'ё', 'е'), '[^a-zа-я0-9]+', '', 'g') = prepared.normalized_name
      OR EXISTS (
        SELECT 1
        FROM unnest(string_to_array(prepared.aliases, '~')) AS alias_name
        WHERE regexp_replace(replace(lower(btrim(alias_name)), 'ё', 'е'), '[^a-zа-я0-9]+', '', 'g') =
          regexp_replace(replace(lower(btrim(existing.name)), 'ё', 'е'), '[^a-zа-я0-9]+', '', 'g')
      )
    )
)
ON CONFLICT (id) DO NOTHING;

-- ============================================================================
-- Migration: 20260813120000_harden_global_content_rls.sql
-- Bundle position: 06/06
-- Candidate SHA-256: c586bb294d6335d482105c7bc6c5afa527e4e608e7a37ff89d6fb9750851a60d
-- ============================================================================

/*
  # Harden system exercise and global template publishing

  Global content is owned by the database (`trainer_id IS NULL`). Authenticated
  trainers may manage only canonical private rows. This migration never repairs
  or deletes inconsistent data: its preflight aborts before policy changes when
  pseudo-global rows, invalid template-child exercise references or unexpected
  permissive policies are present.
*/

-- Hold concurrent writes until the preflight and policy replacement finish.
-- Apply this migration through transactional migration tooling and use a
-- maintenance window; statement-by-statement autocommit would release the lock.
LOCK TABLE
  public.exercise_library,
  public.workout_templates,
  public.workout_template_exercises
IN SHARE ROW EXCLUSIVE MODE;

DO $$
DECLARE
  invalid_exercise_count bigint;
  invalid_template_count bigint;
  invalid_template_exercise_reference_count bigint;
  invalid_exercise_sample text;
  invalid_template_sample text;
  invalid_template_exercise_reference_sample text;
  unexpected_policies text;
BEGIN
  SELECT count(*)
  INTO invalid_exercise_count
  FROM public.exercise_library
  WHERE NOT (
    (trainer_id IS NULL AND is_custom = false)
    OR (trainer_id IS NOT NULL AND is_custom = true)
  );

  SELECT string_agg(format('%s (%s)', invalid.id, invalid.name), ', ' ORDER BY invalid.id)
  INTO invalid_exercise_sample
  FROM (
    SELECT id, name
    FROM public.exercise_library
    WHERE NOT (
      (trainer_id IS NULL AND is_custom = false)
      OR (trainer_id IS NOT NULL AND is_custom = true)
    )
    ORDER BY id
    LIMIT 10
  ) AS invalid;

  SELECT count(*)
  INTO invalid_template_count
  FROM public.workout_templates
  WHERE NOT (
    (trainer_id IS NULL AND is_global = true)
    OR (
      trainer_id IS NOT NULL
      AND is_global = false
      AND lower(btrim(category)) <> 'global'
    )
  );

  SELECT string_agg(format('%s (%s)', invalid.id, invalid.name), ', ' ORDER BY invalid.id)
  INTO invalid_template_sample
  FROM (
    SELECT id, name
    FROM public.workout_templates
    WHERE NOT (
      (trainer_id IS NULL AND is_global = true)
      OR (
        trainer_id IS NOT NULL
        AND is_global = false
        AND lower(btrim(category)) <> 'global'
      )
    )
    ORDER BY id
    LIMIT 10
  ) AS invalid;

  SELECT count(*)
  INTO invalid_template_exercise_reference_count
  FROM public.workout_template_exercises AS template_exercise
  JOIN public.workout_templates AS template
    ON template.id = template_exercise.template_id
  JOIN public.exercise_library AS exercise
    ON exercise.id = template_exercise.exercise_id
  WHERE NOT (
    (
      template.trainer_id IS NULL
      AND template.is_global = true
      AND exercise.trainer_id IS NULL
      AND exercise.is_custom = false
    )
    OR (
      template.trainer_id IS NOT NULL
      AND template.is_global = false
      AND lower(btrim(template.category)) <> 'global'
      AND (
        (
          exercise.trainer_id = template.trainer_id
          AND exercise.is_custom = true
        )
        OR (
          exercise.trainer_id IS NULL
          AND exercise.is_custom = false
        )
      )
    )
  );

  SELECT string_agg(
    format(
      'child=%s template=%s exercise=%s',
      invalid.id,
      invalid.template_id,
      invalid.exercise_id
    ),
    ', ' ORDER BY invalid.id
  )
  INTO invalid_template_exercise_reference_sample
  FROM (
    SELECT
      template_exercise.id,
      template_exercise.template_id,
      template_exercise.exercise_id
    FROM public.workout_template_exercises AS template_exercise
    JOIN public.workout_templates AS template
      ON template.id = template_exercise.template_id
    JOIN public.exercise_library AS exercise
      ON exercise.id = template_exercise.exercise_id
    WHERE NOT (
      (
        template.trainer_id IS NULL
        AND template.is_global = true
        AND exercise.trainer_id IS NULL
        AND exercise.is_custom = false
      )
      OR (
        template.trainer_id IS NOT NULL
        AND template.is_global = false
        AND lower(btrim(template.category)) <> 'global'
        AND (
          (
            exercise.trainer_id = template.trainer_id
            AND exercise.is_custom = true
          )
          OR (
            exercise.trainer_id IS NULL
            AND exercise.is_custom = false
          )
        )
      )
    )
    ORDER BY template_exercise.id
    LIMIT 10
  ) AS invalid;

  IF invalid_exercise_count > 0
     OR invalid_template_count > 0
     OR invalid_template_exercise_reference_count > 0 THEN
    RAISE EXCEPTION USING
      MESSAGE = 'Global-content RLS hardening preflight failed: inconsistent rows exist',
      DETAIL = format(
        'Exercises: %s [%s]. Templates: %s [%s]. Template exercise references: %s [%s].',
        invalid_exercise_count,
        COALESCE(invalid_exercise_sample, 'none'),
        invalid_template_count,
        COALESCE(invalid_template_sample, 'none'),
        invalid_template_exercise_reference_count,
        COALESCE(invalid_template_exercise_reference_sample, 'none')
      ),
      HINT = 'Run supabase/preflight/20260813120000_harden_global_content_rls.sql, review every row, and do not delete or rewrite data automatically.';
  END IF;

  SELECT string_agg(
    format('%I.%I / %I (%s)', policy.schemaname, policy.tablename, policy.policyname, policy.cmd),
    ', ' ORDER BY policy.tablename, policy.policyname
  )
  INTO unexpected_policies
  FROM pg_catalog.pg_policies AS policy
  WHERE policy.schemaname = 'public'
    AND policy.tablename IN (
      'exercise_library',
      'workout_templates',
      'workout_template_exercises'
    )
    AND policy.permissive = 'PERMISSIVE'
    AND policy.cmd IN ('ALL', 'SELECT', 'INSERT', 'UPDATE', 'DELETE')
    AND NOT (
      (
        policy.tablename = 'exercise_library'
        AND policy.policyname IN (
          'Trainer exercises are private and global exercises are readable',
          'Trainer manages own custom exercises',
          'Authenticated users read own custom and system exercises',
          'Trainers create own custom exercises',
          'Trainers update own custom exercises',
          'Trainers delete own custom exercises'
        )
      )
      OR (
        policy.tablename = 'workout_templates'
        AND policy.policyname IN (
          'Templates are own or global',
          'Trainer manages own templates',
          'Authenticated users read own and system templates',
          'Trainers create own private templates',
          'Trainers update own private templates',
          'Trainers delete own private templates'
        )
      )
      OR (
        policy.tablename = 'workout_template_exercises'
        AND policy.policyname IN (
          'Template exercises follow template ownership',
          'Trainer manages own template exercises',
          'Template exercises follow canonical template visibility',
          'Trainers create exercises in own private templates',
          'Trainers update exercises in own private templates',
          'Trainers delete exercises from own private templates'
        )
      )
    );

  IF unexpected_policies IS NOT NULL THEN
    RAISE EXCEPTION USING
      MESSAGE = 'Global-content RLS hardening preflight failed: unexpected permissive policies exist',
      DETAIL = unexpected_policies,
      HINT = 'Review the live pg_policies catalog before applying this migration. An extra permissive policy can bypass the intended restrictions.';
  END IF;
END $$;

ALTER TABLE public.exercise_library ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.workout_templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.workout_template_exercises ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Trainer exercises are private and global exercises are readable" ON public.exercise_library;
DROP POLICY IF EXISTS "Trainer manages own custom exercises" ON public.exercise_library;
DROP POLICY IF EXISTS "Authenticated users read own custom and system exercises" ON public.exercise_library;
DROP POLICY IF EXISTS "Trainers create own custom exercises" ON public.exercise_library;
DROP POLICY IF EXISTS "Trainers update own custom exercises" ON public.exercise_library;
DROP POLICY IF EXISTS "Trainers delete own custom exercises" ON public.exercise_library;

CREATE POLICY "Authenticated users read own custom and system exercises"
  ON public.exercise_library
  FOR SELECT
  TO authenticated
  USING (
    (trainer_id = (SELECT auth.uid()) AND is_custom = true)
    OR (trainer_id IS NULL AND is_custom = false)
  );

CREATE POLICY "Trainers create own custom exercises"
  ON public.exercise_library
  FOR INSERT
  TO authenticated
  WITH CHECK (trainer_id = (SELECT auth.uid()) AND is_custom = true);

CREATE POLICY "Trainers update own custom exercises"
  ON public.exercise_library
  FOR UPDATE
  TO authenticated
  USING (trainer_id = (SELECT auth.uid()) AND is_custom = true)
  WITH CHECK (trainer_id = (SELECT auth.uid()) AND is_custom = true);

CREATE POLICY "Trainers delete own custom exercises"
  ON public.exercise_library
  FOR DELETE
  TO authenticated
  USING (trainer_id = (SELECT auth.uid()) AND is_custom = true);

DROP POLICY IF EXISTS "Templates are own or global" ON public.workout_templates;
DROP POLICY IF EXISTS "Trainer manages own templates" ON public.workout_templates;
DROP POLICY IF EXISTS "Authenticated users read own and system templates" ON public.workout_templates;
DROP POLICY IF EXISTS "Trainers create own private templates" ON public.workout_templates;
DROP POLICY IF EXISTS "Trainers update own private templates" ON public.workout_templates;
DROP POLICY IF EXISTS "Trainers delete own private templates" ON public.workout_templates;

CREATE POLICY "Authenticated users read own and system templates"
  ON public.workout_templates
  FOR SELECT
  TO authenticated
  USING (
    (
      trainer_id = (SELECT auth.uid())
      AND is_global = false
      AND lower(btrim(category)) <> 'global'
    )
    OR (trainer_id IS NULL AND is_global = true)
  );

CREATE POLICY "Trainers create own private templates"
  ON public.workout_templates
  FOR INSERT
  TO authenticated
  WITH CHECK (
    trainer_id = (SELECT auth.uid())
    AND is_global = false
    AND lower(btrim(category)) <> 'global'
    AND (
      client_id IS NULL
      OR EXISTS (
        SELECT 1
        FROM public.clients
        WHERE clients.id = workout_templates.client_id
          AND clients.trainer_id = (SELECT auth.uid())
      )
    )
  );

CREATE POLICY "Trainers update own private templates"
  ON public.workout_templates
  FOR UPDATE
  TO authenticated
  USING (
    trainer_id = (SELECT auth.uid())
    AND is_global = false
    AND lower(btrim(category)) <> 'global'
  )
  WITH CHECK (
    trainer_id = (SELECT auth.uid())
    AND is_global = false
    AND lower(btrim(category)) <> 'global'
    AND (
      client_id IS NULL
      OR EXISTS (
        SELECT 1
        FROM public.clients
        WHERE clients.id = workout_templates.client_id
          AND clients.trainer_id = (SELECT auth.uid())
      )
    )
  );

CREATE POLICY "Trainers delete own private templates"
  ON public.workout_templates
  FOR DELETE
  TO authenticated
  USING (
    trainer_id = (SELECT auth.uid())
    AND is_global = false
    AND lower(btrim(category)) <> 'global'
  );

DROP POLICY IF EXISTS "Template exercises follow template ownership" ON public.workout_template_exercises;
DROP POLICY IF EXISTS "Trainer manages own template exercises" ON public.workout_template_exercises;
DROP POLICY IF EXISTS "Template exercises follow canonical template visibility" ON public.workout_template_exercises;
DROP POLICY IF EXISTS "Trainers create exercises in own private templates" ON public.workout_template_exercises;
DROP POLICY IF EXISTS "Trainers update exercises in own private templates" ON public.workout_template_exercises;
DROP POLICY IF EXISTS "Trainers delete exercises from own private templates" ON public.workout_template_exercises;

CREATE POLICY "Template exercises follow canonical template visibility"
  ON public.workout_template_exercises
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.workout_templates
      WHERE workout_templates.id = workout_template_exercises.template_id
        AND (
          (
            workout_templates.trainer_id = (SELECT auth.uid())
            AND workout_templates.is_global = false
            AND lower(btrim(workout_templates.category)) <> 'global'
          )
          OR (
            workout_templates.trainer_id IS NULL
            AND workout_templates.is_global = true
          )
        )
    )
  );

CREATE POLICY "Trainers create exercises in own private templates"
  ON public.workout_template_exercises
  FOR INSERT
  TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.workout_templates
      WHERE workout_templates.id = workout_template_exercises.template_id
        AND workout_templates.trainer_id = (SELECT auth.uid())
        AND workout_templates.is_global = false
        AND lower(btrim(workout_templates.category)) <> 'global'
    )
    AND EXISTS (
      SELECT 1
      FROM public.exercise_library AS referenced_exercise
      WHERE referenced_exercise.id = workout_template_exercises.exercise_id
        AND (
          (
            referenced_exercise.trainer_id = (SELECT auth.uid())
            AND referenced_exercise.is_custom = true
          )
          OR (
            referenced_exercise.trainer_id IS NULL
            AND referenced_exercise.is_custom = false
          )
        )
    )
  );

CREATE POLICY "Trainers update exercises in own private templates"
  ON public.workout_template_exercises
  FOR UPDATE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.workout_templates
      WHERE workout_templates.id = workout_template_exercises.template_id
        AND workout_templates.trainer_id = (SELECT auth.uid())
        AND workout_templates.is_global = false
        AND lower(btrim(workout_templates.category)) <> 'global'
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.workout_templates
      WHERE workout_templates.id = workout_template_exercises.template_id
        AND workout_templates.trainer_id = (SELECT auth.uid())
        AND workout_templates.is_global = false
        AND lower(btrim(workout_templates.category)) <> 'global'
    )
    AND EXISTS (
      SELECT 1
      FROM public.exercise_library AS referenced_exercise
      WHERE referenced_exercise.id = workout_template_exercises.exercise_id
        AND (
          (
            referenced_exercise.trainer_id = (SELECT auth.uid())
            AND referenced_exercise.is_custom = true
          )
          OR (
            referenced_exercise.trainer_id IS NULL
            AND referenced_exercise.is_custom = false
          )
        )
    )
  );

CREATE POLICY "Trainers delete exercises from own private templates"
  ON public.workout_template_exercises
  FOR DELETE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.workout_templates
      WHERE workout_templates.id = workout_template_exercises.template_id
        AND workout_templates.trainer_id = (SELECT auth.uid())
        AND workout_templates.is_global = false
        AND lower(btrim(workout_templates.category)) <> 'global'
    )
  );


DO $hosted_candidate24_29_postflight$
DECLARE
  actual_tables integer;
  actual_columns integer;
  actual_indexes integer;
  actual_policies integer;
  actual_functions integer;
  actual_triggers integer;
  actual_constraints integer;
  actual_system_exercises integer;
  actual_templates integer;
  actual_template_children integer;
BEGIN
  IF to_regclass('supabase_migrations.schema_migrations') IS NOT NULL THEN
    RAISE EXCEPTION 'Candidate 24-29 bundle unexpectedly created a migration ledger';
  END IF;

  SELECT count(DISTINCT relation.oid)::integer, count(attribute.attnum)::integer
  INTO actual_tables, actual_columns
  FROM pg_catalog.pg_class AS relation
  JOIN pg_catalog.pg_namespace AS namespace
    ON namespace.oid = relation.relnamespace
  JOIN pg_catalog.pg_attribute AS attribute
    ON attribute.attrelid = relation.oid
   AND attribute.attnum > 0
   AND NOT attribute.attisdropped
  WHERE namespace.nspname = 'public'
    AND relation.relkind IN ('r', 'p')
    AND relation.relname IN (
      'trainer_profiles',
      'clients',
      'exercise_library',
      'workout_templates',
      'workout_template_exercises',
      'workouts',
      'workout_exercises',
      'workout_exercise_sets',
      'client_measurements',
      'trainer_hidden_exercises',
      'user_roles',
      'feedback'
    );

  SELECT count(DISTINCT index_relation.oid)::integer
  INTO actual_indexes
  FROM pg_catalog.pg_index AS index_row
  JOIN pg_catalog.pg_class AS table_relation
    ON table_relation.oid = index_row.indrelid
  JOIN pg_catalog.pg_namespace AS namespace
    ON namespace.oid = table_relation.relnamespace
  JOIN pg_catalog.pg_class AS index_relation
    ON index_relation.oid = index_row.indexrelid
  WHERE namespace.nspname = 'public'
    AND table_relation.relkind IN ('r', 'p')
    AND table_relation.relname IN (
      'trainer_profiles',
      'clients',
      'exercise_library',
      'workout_templates',
      'workout_template_exercises',
      'workouts',
      'workout_exercises',
      'workout_exercise_sets',
      'client_measurements',
      'trainer_hidden_exercises',
      'user_roles',
      'feedback'
    );

  SELECT count(*)::integer
  INTO actual_policies
  FROM pg_catalog.pg_policy AS policy_row
  JOIN pg_catalog.pg_class AS relation
    ON relation.oid = policy_row.polrelid
  JOIN pg_catalog.pg_namespace AS namespace
    ON namespace.oid = relation.relnamespace
  WHERE namespace.nspname = 'public';

  SELECT count(*)::integer
  INTO actual_functions
  FROM pg_catalog.pg_proc AS function_row
  JOIN pg_catalog.pg_namespace AS namespace
    ON namespace.oid = function_row.pronamespace
  WHERE namespace.nspname = 'public'
    AND function_row.prokind = 'f'
    AND function_row.proname IN (
      'set_updated_at',
      'create_trainer_profile_for_auth_user',
      'delete_trainer_account',
      'create_default_user_role',
      'is_admin'
    );

  SELECT count(*)::integer
  INTO actual_triggers
  FROM pg_catalog.pg_trigger AS trigger_row
  JOIN pg_catalog.pg_class AS relation
    ON relation.oid = trigger_row.tgrelid
  JOIN pg_catalog.pg_namespace AS namespace
    ON namespace.oid = relation.relnamespace
  WHERE NOT trigger_row.tgisinternal
    AND (
      namespace.nspname = 'public'
      OR (namespace.nspname = 'auth' AND relation.relname = 'users')
    )
    AND trigger_row.tgname IN (
      'set_trainer_profiles_updated_at',
      'set_clients_updated_at',
      'set_exercise_library_updated_at',
      'set_workout_templates_updated_at',
      'set_workout_template_exercises_updated_at',
      'set_workouts_updated_at',
      'set_workout_exercises_updated_at',
      'set_workout_exercise_sets_updated_at',
      'create_trainer_profile_on_auth_user',
      'set_user_roles_updated_at',
      'create_default_role_on_auth_user',
      'set_feedback_updated_at'
    );

  SELECT count(*)::integer
  INTO actual_constraints
  FROM pg_catalog.pg_constraint AS constraint_row
  JOIN pg_catalog.pg_class AS relation
    ON relation.oid = constraint_row.conrelid
  JOIN pg_catalog.pg_namespace AS namespace
    ON namespace.oid = relation.relnamespace
  WHERE namespace.nspname = 'public'
    AND relation.relname IN (
      'trainer_profiles',
      'clients',
      'exercise_library',
      'workout_templates',
      'workout_template_exercises',
      'workouts',
      'workout_exercises',
      'workout_exercise_sets',
      'client_measurements',
      'trainer_hidden_exercises',
      'user_roles',
      'feedback'
    );

  SELECT count(*)::integer
  INTO actual_system_exercises
  FROM public.exercise_library
  WHERE trainer_id IS NULL AND is_custom = false;

  SELECT count(*)::integer
  INTO actual_templates
  FROM public.workout_templates
  WHERE trainer_id IS NULL AND is_global = true;

  SELECT count(*)::integer
  INTO actual_template_children
  FROM public.workout_template_exercises AS template_exercise
  JOIN public.workout_templates AS template
    ON template.id = template_exercise.template_id
  WHERE template.trainer_id IS NULL AND template.is_global = true;

  IF actual_tables <> 12
     OR actual_columns <> 128
     OR actual_indexes <> 36
     OR actual_policies <> 24
     OR actual_functions <> 5
     OR actual_triggers <> 12
     OR actual_constraints <> 39
     OR actual_system_exercises <> 293
     OR actual_templates <> 7
     OR actual_template_children <> 24
     OR (SELECT count(*) FROM auth.users) <> 1
     OR (SELECT count(*) FROM public.trainer_profiles) <> 1
     OR (SELECT count(*) FROM public.exercise_library) <> 294
     OR (SELECT count(*) FROM public.user_roles) <> 1
     OR (SELECT count(*)
         FROM public.user_roles AS user_role
         JOIN auth.users AS auth_user ON auth_user.id = user_role.user_id
         WHERE user_role.role = 'user') <> 1
     OR EXISTS (SELECT 1 FROM public.clients)
     OR EXISTS (SELECT 1 FROM public.workouts)
     OR EXISTS (SELECT 1 FROM public.workout_exercises)
     OR EXISTS (SELECT 1 FROM public.workout_exercise_sets)
     OR EXISTS (SELECT 1 FROM public.client_measurements)
     OR EXISTS (SELECT 1 FROM public.trainer_hidden_exercises)
     OR EXISTS (SELECT 1 FROM public.feedback)
     OR (SELECT count(*) FROM public.exercise_library
         WHERE id = 'dad30000-0000-4000-8000-000000000001'::uuid
           AND trainer_id IS NOT NULL
           AND is_custom = true
           AND is_archived = false
           AND lower(btrim(name)) = lower(btrim('Приседания в Смите'))) <> 1
     OR (SELECT count(*) FROM public.exercise_library
         WHERE lower(btrim(name)) = lower(btrim('Приседания в Смите'))) <> 1
     OR EXISTS (
       SELECT 1
       FROM public.exercise_library
       WHERE id = '33333333-3333-4333-8333-000000000072'::uuid
     ) THEN
    RAISE EXCEPTION
      'Candidate 24-29 postflight mismatch: tables %, columns %, indexes %, policies %, functions %, triggers %, constraints %, system exercises %, templates %, children %',
      actual_tables,
      actual_columns,
      actual_indexes,
      actual_policies,
      actual_functions,
      actual_triggers,
      actual_constraints,
      actual_system_exercises,
      actual_templates,
      actual_template_children;
  END IF;
END
$hosted_candidate24_29_postflight$;


DO $hosted_candidate29_policy_postflight$
DECLARE
  actual_target_policy_count integer;
  invalid_template_exercise_reference_count bigint;
BEGIN
  SELECT count(*)::integer
  INTO actual_target_policy_count
  FROM pg_catalog.pg_policies AS policy
  WHERE policy.schemaname = 'public'
    AND policy.tablename IN (
      'exercise_library',
      'workout_templates',
      'workout_template_exercises'
    );

  IF actual_target_policy_count <> 12 THEN
    RAISE EXCEPTION
      'Candidate 29 postflight mismatch: expected 12 target policies, found %',
      actual_target_policy_count;
  END IF;

  IF EXISTS (
    SELECT
      policy.tablename::text,
      policy.policyname::text,
      policy.cmd::text
    FROM pg_catalog.pg_policies AS policy
    WHERE policy.schemaname = 'public'
      AND policy.tablename IN (
        'exercise_library',
        'workout_templates',
        'workout_template_exercises'
      )
    EXCEPT
    SELECT expected.tablename, expected.policyname, expected.cmd
    FROM (VALUES
      ('exercise_library', 'Authenticated users read own custom and system exercises', 'SELECT'),
      ('exercise_library', 'Trainers create own custom exercises', 'INSERT'),
      ('exercise_library', 'Trainers update own custom exercises', 'UPDATE'),
      ('exercise_library', 'Trainers delete own custom exercises', 'DELETE'),
      ('workout_templates', 'Authenticated users read own and system templates', 'SELECT'),
      ('workout_templates', 'Trainers create own private templates', 'INSERT'),
      ('workout_templates', 'Trainers update own private templates', 'UPDATE'),
      ('workout_templates', 'Trainers delete own private templates', 'DELETE'),
      ('workout_template_exercises', 'Template exercises follow canonical template visibility', 'SELECT'),
      ('workout_template_exercises', 'Trainers create exercises in own private templates', 'INSERT'),
      ('workout_template_exercises', 'Trainers update exercises in own private templates', 'UPDATE'),
      ('workout_template_exercises', 'Trainers delete exercises from own private templates', 'DELETE')
    ) AS expected(tablename, policyname, cmd)
  ) OR EXISTS (
    SELECT expected.tablename, expected.policyname, expected.cmd
    FROM (VALUES
      ('exercise_library', 'Authenticated users read own custom and system exercises', 'SELECT'),
      ('exercise_library', 'Trainers create own custom exercises', 'INSERT'),
      ('exercise_library', 'Trainers update own custom exercises', 'UPDATE'),
      ('exercise_library', 'Trainers delete own custom exercises', 'DELETE'),
      ('workout_templates', 'Authenticated users read own and system templates', 'SELECT'),
      ('workout_templates', 'Trainers create own private templates', 'INSERT'),
      ('workout_templates', 'Trainers update own private templates', 'UPDATE'),
      ('workout_templates', 'Trainers delete own private templates', 'DELETE'),
      ('workout_template_exercises', 'Template exercises follow canonical template visibility', 'SELECT'),
      ('workout_template_exercises', 'Trainers create exercises in own private templates', 'INSERT'),
      ('workout_template_exercises', 'Trainers update exercises in own private templates', 'UPDATE'),
      ('workout_template_exercises', 'Trainers delete exercises from own private templates', 'DELETE')
    ) AS expected(tablename, policyname, cmd)
    EXCEPT
    SELECT
      policy.tablename::text,
      policy.policyname::text,
      policy.cmd::text
    FROM pg_catalog.pg_policies AS policy
    WHERE policy.schemaname = 'public'
      AND policy.tablename IN (
        'exercise_library',
        'workout_templates',
        'workout_template_exercises'
      )
  ) THEN
    RAISE EXCEPTION 'Candidate 29 postflight mismatch: canonical policy matrix differs';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM pg_catalog.pg_policies AS policy
    WHERE policy.schemaname = 'public'
      AND policy.tablename IN (
        'exercise_library',
        'workout_templates',
        'workout_template_exercises'
      )
      AND (
        policy.permissive <> 'PERMISSIVE'
        OR cardinality(policy.roles) <> 1
        OR NOT ('authenticated'::name = ANY(policy.roles))
      )
  ) THEN
    RAISE EXCEPTION
      'Candidate 29 postflight mismatch: target policies must be permissive and authenticated-only';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM pg_catalog.pg_class AS relation
    JOIN pg_catalog.pg_namespace AS namespace
      ON namespace.oid = relation.relnamespace
    WHERE namespace.nspname = 'public'
      AND relation.relname IN (
        'exercise_library',
        'workout_templates',
        'workout_template_exercises'
      )
      AND NOT relation.relrowsecurity
  ) THEN
    RAISE EXCEPTION 'Candidate 29 postflight mismatch: target RLS is not enabled';
  END IF;

  SELECT count(*)
  INTO invalid_template_exercise_reference_count
  FROM public.workout_template_exercises AS template_exercise
  JOIN public.workout_templates AS template
    ON template.id = template_exercise.template_id
  JOIN public.exercise_library AS exercise
    ON exercise.id = template_exercise.exercise_id
  WHERE NOT (
    (
      template.trainer_id IS NULL
      AND template.is_global = true
      AND exercise.trainer_id IS NULL
      AND exercise.is_custom = false
    )
    OR (
      template.trainer_id IS NOT NULL
      AND template.is_global = false
      AND lower(btrim(template.category)) <> 'global'
      AND (
        (
          exercise.trainer_id = template.trainer_id
          AND exercise.is_custom = true
        )
        OR (
          exercise.trainer_id IS NULL
          AND exercise.is_custom = false
        )
      )
    )
  );

  IF invalid_template_exercise_reference_count <> 0 THEN
    RAISE EXCEPTION
      'Candidate 29 postflight mismatch: invalid WTE references %',
      invalid_template_exercise_reference_count;
  END IF;
END
$hosted_candidate29_policy_postflight$;

COMMIT;

SELECT
  'hosted_candidate_20260813120000_empty_ledger'::text AS check_name,
  'c586bb294d6335d482105c7bc6c5afa527e4e608e7a37ff89d6fb9750851a60d'::text AS candidate_sha256,
  to_regclass('supabase_migrations.schema_migrations')::text AS ledger_relation,
  (SELECT count(*) FROM auth.users) AS auth_users,
  (SELECT count(*) FROM public.exercise_library
   WHERE trainer_id IS NULL AND is_custom = false) AS system_exercises,
  (SELECT count(*) FROM public.exercise_library
   WHERE id = '33333333-3333-4333-8333-000000000072'::uuid) AS system_smith_rows,
  (SELECT count(*) FROM public.exercise_library
   WHERE id = 'dad30000-0000-4000-8000-000000000001'::uuid
     AND trainer_id IS NOT NULL AND is_custom = true) AS synthetic_smith_rows,
  (SELECT count(*) FROM public.workout_templates
   WHERE trainer_id IS NULL AND is_global = true) AS global_templates,
  (SELECT count(*)
   FROM public.workout_template_exercises AS template_exercise
   JOIN public.workout_templates AS template
     ON template.id = template_exercise.template_id
   WHERE template.trainer_id IS NULL AND template.is_global = true) AS template_children,
  (SELECT count(*) FROM pg_catalog.pg_policies
   WHERE schemaname = 'public') AS public_policy_count,
  (SELECT count(*) FROM pg_catalog.pg_policies
   WHERE schemaname = 'public'
     AND tablename IN (
       'exercise_library',
       'workout_templates',
       'workout_template_exercises'
     )) AS target_policy_count,
  0::bigint AS invalid_wte_reference_count;
