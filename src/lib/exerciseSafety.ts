import type { Exercise } from './types';

export type ExerciseSafetyTag =
  | 'axial_load'
  | 'heavy_free_weight'
  | 'loaded_hinge'
  | 'unsupported_bent_position'
  | 'spinal_flexion'
  | 'spinal_hyperextension'
  | 'deep_knee_flexion'
  | 'dynamic_lunge'
  | 'open_chain_knee_extension'
  | 'impact'
  | 'overhead_load'
  | 'behind_neck'
  | 'deep_shoulder_extension'
  | 'upright_row'
  | 'long_isometric'
  | 'inverted_position'
  | 'high_bracing_demand'
  | 'wrist_extension_load'
  | 'strong_grip'
  | 'standing_calf_load'
  | 'unstable_surface'
  | 'straight_bar_elbow_extension'
  | 'hanging_leg_raise'
  | 'rapid_position_change'
  | 'fixed_machine'
  | 'supported_seated'
  | 'supported_lying'
  | 'neutral_grip'
  | 'low_impact_cardio'
  | 'controlled_core';

export interface LimitationProfile {
  id: string;
  label: string;
  keywords: string[];
  avoidTags: ExerciseSafetyTag[];
  cautionTags: ExerciseSafetyTag[];
  preferredTags: ExerciseSafetyTag[];
  coachNote: string;
}

export const EXERCISE_SAFETY_DISCLAIMER =
  'Подсказка не заменяет медицинское заключение. Допуск, амплитуду и нагрузку определяют с учётом диагноза, стадии восстановления, симптомов и рекомендаций врача или реабилитолога.';

export const EXERCISE_SAFETY_REFERENCES = [
  'https://corkscrew.acsm.org/education-resources/books/preparticipation-physical-evaluation-monograph/',
  'https://orthoinfo.aaos.org/en/recovery/spine-conditioning-program',
  'https://www.heart.org/en/health-topics/high-blood-pressure/changes-you-can-make-to-manage-high-blood-pressure/getting-active-to-control-high-blood-pressure',
  'https://www.cdc.gov/diabetes/living-with/physical-activity.html',
  'https://www.bonehealthandosteoporosis.org/preventing-fractures/exercise-to-stay-healthy/',
] as const;

export const LIMITATION_PROFILES: LimitationProfile[] = [
  {
    id: 'spine',
    label: 'Позвоночник',
    keywords: ['грыж', 'протрузи', 'спондилолист', 'позвоноч', 'острая боль в спине'],
    avoidTags: ['axial_load', 'loaded_hinge', 'unsupported_bent_position', 'spinal_flexion', 'spinal_hyperextension'],
    cautionTags: ['heavy_free_weight', 'high_bracing_demand'],
    preferredTags: ['fixed_machine', 'supported_seated', 'supported_lying', 'controlled_core'],
    coachNote: 'Проверить осевую нагрузку, положение позвоночника и отсутствие боли; предпочтительны упражнения с опорой.',
  },
  {
    id: 'knee',
    label: 'Коленные суставы',
    keywords: ['мениск', 'пкс', 'зкс', 'артроз колен', 'хондромаляц', 'коленн'],
    avoidTags: ['deep_knee_flexion', 'dynamic_lunge', 'impact'],
    cautionTags: ['open_chain_knee_extension', 'heavy_free_weight'],
    preferredTags: ['supported_lying', 'fixed_machine', 'low_impact_cardio'],
    coachNote: 'Проверить допустимую глубину сгибания, стабильность колена и врачебные ограничения.',
  },
  {
    id: 'shoulder',
    label: 'Плечевые суставы',
    keywords: ['импиджмент', 'ротатор', 'манжет', 'плечев'],
    avoidTags: ['behind_neck', 'deep_shoulder_extension', 'upright_row'],
    cautionTags: ['overhead_load', 'heavy_free_weight'],
    preferredTags: ['neutral_grip', 'fixed_machine'],
    coachNote: 'Не работать через боль; контролировать плоскость лопатки, амплитуду и положение локтей.',
  },
  {
    id: 'cardiovascular',
    label: 'Сердечно-сосудистая система',
    keywords: ['гипертензи', 'давлен', 'варикоз', 'сердечно', 'сосудист'],
    avoidTags: ['heavy_free_weight', 'long_isometric', 'high_bracing_demand', 'overhead_load'],
    cautionTags: ['standing_calf_load'],
    preferredTags: ['supported_seated', 'supported_lying', 'low_impact_cardio'],
    coachNote: 'Исключить задержку дыхания и натуживание; интенсивность и допуск согласовать с врачом.',
  },
  {
    id: 'retina',
    label: 'Зрение и сетчатка',
    keywords: ['миопи', 'сетчат', 'отслойк', 'зрени'],
    avoidTags: ['inverted_position', 'high_bracing_demand', 'unsupported_bent_position', 'heavy_free_weight'],
    cautionTags: ['loaded_hinge'],
    preferredTags: ['supported_seated', 'fixed_machine'],
    coachNote: 'Избегать натуживания и положения головы ниже таза; необходим медицинский допуск.',
  },
  {
    id: 'postpartum',
    label: 'Диастаз и послеродовой период',
    keywords: ['диастаз', 'послеродов', 'после родов'],
    avoidTags: ['spinal_flexion', 'hanging_leg_raise', 'impact', 'high_bracing_demand', 'long_isometric'],
    cautionTags: ['deep_knee_flexion', 'heavy_free_weight'],
    preferredTags: ['controlled_core', 'supported_lying'],
    coachNote: 'Оценить контроль брюшной стенки и тазового дна; прогрессировать после допуска специалиста.',
  },
  {
    id: 'wrist',
    label: 'Кисти и запястья',
    keywords: ['туннельн', 'запяст', 'кист', 'артрит кист', 'артроз кист'],
    avoidTags: ['wrist_extension_load', 'strong_grip'],
    cautionTags: ['heavy_free_weight'],
    preferredTags: ['neutral_grip', 'fixed_machine'],
    coachNote: 'Сохранять нейтральное запястье; при необходимости использовать рукояти, лямки или ортез по рекомендации специалиста.',
  },
  {
    id: 'ankle',
    label: 'Голеностоп и стопа',
    keywords: ['плоскостоп', 'фасциит', 'голеностоп', 'стопы', 'вывих стоп'],
    avoidTags: ['impact', 'dynamic_lunge', 'standing_calf_load'],
    cautionTags: ['unstable_surface'],
    preferredTags: ['fixed_machine', 'low_impact_cardio'],
    coachNote: 'Контролировать опору всей стопой и избегать ударной нагрузки.',
  },
  {
    id: 'abdominal_pelvic',
    label: 'Брюшная полость и малый таз',
    keywords: ['грыжа живота', 'пупочная грыжа', 'опущение орган', 'малого таза'],
    avoidTags: ['high_bracing_demand', 'heavy_free_weight', 'hanging_leg_raise', 'spinal_hyperextension'],
    cautionTags: ['deep_knee_flexion'],
    preferredTags: ['supported_seated', 'supported_lying', 'fixed_machine'],
    coachNote: 'Не допускать натуживания; нагрузку согласовать с врачом.',
  },
  {
    id: 'epilepsy',
    label: 'Эпилепсия и судорожные синдромы',
    keywords: ['эпилеп', 'судорож'],
    avoidTags: ['overhead_load', 'heavy_free_weight', 'unstable_surface'],
    cautionTags: ['inverted_position'],
    preferredTags: ['fixed_machine', 'supported_lying'],
    coachNote: 'Нужны безопасная среда, страховка и индивидуальные рекомендации лечащего врача.',
  },
  {
    id: 'diabetes',
    label: 'Сахарный диабет',
    keywords: ['диабет', 'гипогликем'],
    avoidTags: ['impact'],
    cautionTags: ['heavy_free_weight', 'long_isometric'],
    preferredTags: ['fixed_machine', 'low_impact_cardio'],
    coachNote: 'Контролировать сахар, самочувствие и состояние стоп; иметь быстрые углеводы согласно личному плану.',
  },
  {
    id: 'elbow',
    label: 'Локтевые суставы',
    keywords: ['эпикондил', 'локоть теннисиста', 'локоть гольфиста', 'локтев'],
    avoidTags: ['straight_bar_elbow_extension', 'deep_shoulder_extension', 'strong_grip'],
    cautionTags: ['heavy_free_weight'],
    preferredTags: ['neutral_grip', 'fixed_machine'],
    coachNote: 'Подбирать безболезненный хват и амплитуду, снижать нагрузку на сухожилия предплечья.',
  },
  {
    id: 'glaucoma',
    label: 'Глаукома',
    keywords: ['глауком'],
    avoidTags: ['inverted_position', 'high_bracing_demand', 'heavy_free_weight'],
    cautionTags: ['loaded_hinge', 'long_isometric'],
    preferredTags: ['supported_seated', 'fixed_machine'],
    coachNote: 'Исключить задержку дыхания и перевёрнутые положения; необходим допуск офтальмолога.',
  },
  {
    id: 'cervical',
    label: 'Шейный отдел',
    keywords: ['шейный остеохондроз', 'позвоночной артерии', 'шейн'],
    avoidTags: ['behind_neck', 'axial_load', 'spinal_hyperextension'],
    cautionTags: ['overhead_load', 'unsupported_bent_position'],
    preferredTags: ['supported_seated', 'fixed_machine'],
    coachNote: 'Голова и шея — в нейтрали; прекратить упражнение при головокружении, тошноте или нарушении координации.',
  },
  {
    id: 'scapula',
    label: 'Лопатки',
    keywords: ['крыловидная лопат', 'лопаточно', 'лопатк'],
    avoidTags: ['heavy_free_weight', 'deep_shoulder_extension'],
    cautionTags: ['overhead_load'],
    preferredTags: ['fixed_machine', 'controlled_core'],
    coachNote: 'Контролировать движение лопатки и не допускать проваливания плечевого пояса.',
  },
  {
    id: 'osteoporosis',
    label: 'Остеопороз',
    keywords: ['остеопор'],
    avoidTags: ['impact', 'spinal_flexion', 'unsupported_bent_position', 'unstable_surface'],
    cautionTags: ['heavy_free_weight', 'loaded_hinge'],
    preferredTags: ['supported_seated', 'fixed_machine'],
    coachNote: 'Минимизировать риск падения и компрессионной нагрузки; программу согласовать с врачом.',
  },
  {
    id: 'low_back_pain',
    label: 'Хроническая боль в пояснице',
    keywords: ['боль в пояснице', 'пояснич', 'люмбалг'],
    avoidTags: ['unsupported_bent_position', 'loaded_hinge', 'spinal_hyperextension'],
    cautionTags: ['axial_load', 'high_bracing_demand'],
    preferredTags: ['supported_seated', 'supported_lying', 'controlled_core'],
    coachNote: 'Не работать через боль; предпочтительны нейтральный позвоночник и опора корпуса.',
  },
  {
    id: 'respiratory',
    label: 'Органы дыхания',
    keywords: ['астм', 'пневмони', 'дыхательн', 'бронх'],
    avoidTags: ['impact'],
    cautionTags: ['heavy_free_weight', 'long_isometric'],
    preferredTags: ['low_impact_cardio', 'fixed_machine'],
    coachNote: 'Поддерживать разговорный темп и достаточный отдых; учитывать персональный план лечения.',
  },
  {
    id: 'patellar_tendon',
    label: 'Сухожилие надколенника',
    keywords: ['колено прыгуна', 'тендинит квадрицеп', 'тендинопатия надколен'],
    avoidTags: ['impact', 'deep_knee_flexion', 'dynamic_lunge'],
    cautionTags: ['open_chain_knee_extension'],
    preferredTags: ['fixed_machine', 'long_isometric'],
    coachNote: 'Амплитуда и тип нагрузки зависят от стадии тендинопатии и плана реабилитации.',
  },
  {
    id: 'vestibular',
    label: 'Вестибулярный аппарат',
    keywords: ['меньер', 'вестибуляр', 'головокруж'],
    avoidTags: ['rapid_position_change', 'unstable_surface', 'inverted_position'],
    cautionTags: ['loaded_hinge'],
    preferredTags: ['fixed_machine', 'supported_seated'],
    coachNote: 'Сохранять стабильное положение головы и исключить быстрые смены положения тела.',
  },
  {
    id: 'shoulder_postop',
    label: 'Состояние после травм плеча',
    keywords: ['slap', 'банкарта', 'артроскопии плеч', 'после травмы плеч'],
    avoidTags: ['deep_shoulder_extension', 'overhead_load', 'behind_neck'],
    cautionTags: ['strong_grip', 'heavy_free_weight'],
    preferredTags: ['neutral_grip', 'fixed_machine'],
    coachNote: 'Следовать этапу реабилитационного протокола и ограничениям хирурга или реабилитолога.',
  },
  {
    id: 'inguinal_hernia',
    label: 'Паховая грыжа',
    keywords: ['паховая грыж', 'после операции грыж'],
    avoidTags: ['high_bracing_demand', 'heavy_free_weight', 'deep_knee_flexion', 'hanging_leg_raise'],
    cautionTags: ['loaded_hinge'],
    preferredTags: ['supported_seated', 'supported_lying'],
    coachNote: 'Исключить натуживание и согласовать нагрузку с хирургом.',
  },
  {
    id: 'bursitis',
    label: 'Бурсит',
    keywords: ['бурсит'],
    avoidTags: ['long_isometric', 'deep_knee_flexion'],
    cautionTags: ['wrist_extension_load'],
    preferredTags: ['fixed_machine', 'supported_lying'],
    coachNote: 'Не создавать прямое давление на воспалённую бурсу и не работать через боль.',
  },
  {
    id: 'hypermobility',
    label: 'Гипермобильность суставов',
    keywords: ['гипермобиль', 'дисплазия соединительной'],
    avoidTags: ['deep_shoulder_extension', 'deep_knee_flexion', 'impact', 'unstable_surface'],
    cautionTags: ['heavy_free_weight', 'loaded_hinge'],
    preferredTags: ['fixed_machine', 'controlled_core'],
    coachNote: 'Не замыкать суставы и не уходить в крайнюю амплитуду; движение медленное и контролируемое.',
  },
];

export interface LimitationExerciseGuidance {
  avoidExerciseKeywords: string[];
  preferredExerciseKeywords: string[];
  programmingNotes: string[];
}

/**
 * Initial trainer-facing knowledge base for future AI retrieval.
 * These are screening prompts, not diagnoses or automatic permissions.
 */
export const LIMITATION_EXERCISE_GUIDANCE: Record<string, LimitationExerciseGuidance> = {
  spine: {
    avoidExerciseKeywords: ['приседания со штангой', 'становая тяга', 'армейский жим', 'тяга штанги в наклоне', 'скручивания', 'гиперэкстензия'],
    preferredExerciseKeywords: ['жим ногами горизонтальный', 'кубковые приседания', 'ягодичный мост', 'тяга горизонтального блока с упором грудью', 'тяга т-грифа с упором грудью', 'мёртвый жук', 'боковая планка'],
    programmingNotes: ['Нейтральный позвоночник', 'Без боли и переразгибания', 'Предпочитать опору корпуса'],
  },
  knee: {
    avoidExerciseKeywords: ['глубокие приседания', 'выпады в ходьбе', 'выпады назад', 'разгибания ног', 'прыжки', 'бег'],
    preferredExerciseKeywords: ['приседания на ящик', 'полуприседы', 'румынская тяга', 'ягодичный мост', 'эллиптический тренажёр', 'сайклинг'],
    programmingNotes: ['Глубина и открытая цепь зависят от диагноза и этапа реабилитации', 'Контроль оси колена'],
  },
  shoulder: {
    avoidExerciseKeywords: ['из-за головы', 'за голову', 'отжимания на брусьях', 'протяжка', 'к подбородку'],
    preferredExerciseKeywords: ['жим гантелей сидя нейтральным хватом', 'тяга верхнего блока нейтральным хватом', 'тяга каната к лицу', 'внешняя ротация плеча'],
    programmingNotes: ['Работа в плоскости лопатки', 'Не поднимать руку через боль'],
  },
  cardiovascular: {
    avoidExerciseKeywords: ['тяжёлые приседания', 'спринт', 'длительная планка'],
    preferredExerciseKeywords: ['велотренажёр', 'эллиптический тренажёр', 'ходьба', 'сгибания ног лёжа', 'жим ногами горизонтальный'],
    programmingNotes: ['Без задержки дыхания', 'Умеренная интенсивность', 'Плавная разминка и заминка'],
  },
  retina: {
    avoidExerciseKeywords: ['вниз головой', 'жим ногами', 'становая тяга', 'тяга в наклоне'],
    preferredExerciseKeywords: ['жим в тренажёре', 'тяга блока сидя', 'сгибания рук в тренажёре'],
    programmingNotes: ['Голова выше или на уровне таза', 'Без натуживания'],
  },
  postpartum: {
    avoidExerciseKeywords: ['скручивания', 'велосипед', 'подъём прямых ног', 'планка', 'прыжки', 'глубокие приседания'],
    preferredExerciseKeywords: ['диафрагмальное дыхание', 'мёртвый жук', 'боковая планка с колен', 'ягодичный мост', 'приседания на стул'],
    programmingNotes: ['Прогрессировать по контролю брюшной стенки и тазового дна'],
  },
  wrist: {
    avoidExerciseKeywords: ['отжимания от пола', 'жим штанги лёжа', 'отжимания на брусьях', 'подтягивания'],
    preferredExerciseKeywords: ['жим гантелей нейтральным хватом', 'жим гантелей лёжа на полу', 'тяга в тренажёре'],
    programmingNotes: ['Нейтральное запястье', 'При необходимости рукояти, лямки или ортез'],
  },
  ankle: {
    avoidExerciseKeywords: ['прыжки', 'бег', 'выпады в ходьбе', 'подъёмы на носки стоя'],
    preferredExerciseKeywords: ['велотренажёр', 'эллиптический тренажёр', 'сплит-приседания в смите', 'жим ногами горизонтальный'],
    programmingNotes: ['Опора на всю стопу', 'Без ударной нагрузки'],
  },
  abdominal_pelvic: {
    avoidExerciseKeywords: ['становая тяга', 'приседания со штангой', 'подъём прямых ног в висе', 'гиперэкстензия'],
    preferredExerciseKeywords: ['жим в тренажёре', 'тяга блока сидя', 'сгибания ног лёжа'],
    programmingNotes: ['Непрерывный выдох на усилии', 'Исключить натуживание'],
  },
  epilepsy: {
    avoidExerciseKeywords: ['жим штанги лёжа', 'армейский жим', 'приседания со штангой', 'прыжки на тумбу'],
    preferredExerciseKeywords: ['жим в тренажёре', 'тяга блока', 'ягодичный мост', 'отжимания от возвышения'],
    programmingNotes: ['Страховка и безопасная среда', 'Не тренироваться при известных провоцирующих факторах'],
  },
  diabetes: {
    avoidExerciseKeywords: ['спринт', 'прыжки на скакалке'],
    preferredExerciseKeywords: ['ходьба', 'велотренажёр', 'жим в тренажёре', 'тяга блока'],
    programmingNotes: ['Контроль глюкозы согласно личному плану', 'Не тренироваться натощак без медицинской рекомендации'],
  },
  elbow: {
    avoidExerciseKeywords: ['французский жим', 'подтягивания обратным хватом', 'отжимания на брусьях', 'разгибания на блоке обратным хватом'],
    preferredExerciseKeywords: ['разгибания рук из-за головы с канатом', 'тяга верхнего блока нейтральным хватом', 'жим гантелей нейтральным хватом'],
    programmingNotes: ['Безболезненный хват', 'Снизить объём сильного хвата'],
  },
  glaucoma: {
    avoidExerciseKeywords: ['жим ногами', 'обратный наклон', 'гиперэкстензия', 'становая тяга'],
    preferredExerciseKeywords: ['жим гантелей сидя', 'тяга блока к поясу', 'жим в тренажёре'],
    programmingNotes: ['Без задержки дыхания', 'Голова не ниже таза'],
  },
  cervical: {
    avoidExerciseKeywords: ['из-за головы', 'за голову', 'приседания со штангой', 'гиперэкстензия'],
    preferredExerciseKeywords: ['тяга верхнего блока к груди', 'жим в тренажёре', 'тяга с упором грудью'],
    programmingNotes: ['Шея в нейтрали', 'Остановиться при головокружении или тошноте'],
  },
  scapula: {
    avoidExerciseKeywords: ['отжимания от пола', 'жим штанги лёжа', 'подтягивания широким хватом'],
    preferredExerciseKeywords: ['отжимания от возвышения', 'лопаточные подтягивания', 'жим гантелей лёжа на полу', 'тяга горизонтального блока одной рукой'],
    programmingNotes: ['Контроль протракции и ретракции лопаток'],
  },
  osteoporosis: {
    avoidExerciseKeywords: ['прыжки', 'гудморнинг', 'скручивания', 'bosu', 'наклоны'],
    preferredExerciseKeywords: ['приседания на стул', 'жим гантелей сидя', 'тяга блока', 'ходьба'],
    programmingNotes: ['Минимизировать риск падения', 'Не сгибать и не скручивать позвоночник под нагрузкой'],
  },
  low_back_pain: {
    avoidExerciseKeywords: ['тяга штанги в наклоне', 'румынская тяга', 'гиперэкстензия'],
    preferredExerciseKeywords: ['тяга т-грифа с упором грудью', 'тяга гантелей лёжа грудью', 'ягодичный мост', 'мёртвый жук'],
    programmingNotes: ['Работа в безболезненном диапазоне', 'Опора корпуса'],
  },
  respiratory: {
    avoidExerciseKeywords: ['спринт', 'прыжки на скакалке', 'берпи'],
    preferredExerciseKeywords: ['ходьба', 'велотренажёр', 'эллиптический тренажёр'],
    programmingNotes: ['Разговорный темп', 'Увеличенный отдых и доступ к назначенному ингалятору согласно плану врача'],
  },
  patellar_tendon: {
    avoidExerciseKeywords: ['выпады вперёд', 'глубокие приседания', 'прыжки', 'жим ногами'],
    preferredExerciseKeywords: ['удержание стульчика', 'приседания в смите', 'разгибания ног'],
    programmingNotes: ['Тип изометрической и динамической нагрузки зависит от стадии'],
  },
  vestibular: {
    avoidExerciseKeywords: ['берпи', 'прыжки', 'турецкий подъём', 'bosu', 'наклоны'],
    preferredExerciseKeywords: ['жим в тренажёре', 'тяга блока сидя', 'жим ногами горизонтальный'],
    programmingNotes: ['Медленная смена положений', 'Голова фиксирована'],
  },
  shoulder_postop: {
    avoidExerciseKeywords: ['подтягивания', 'пуловер', 'из-за головы', 'отжимания на брусьях'],
    preferredExerciseKeywords: ['жим гантелей лёжа на полу', 'отжимания от возвышения', 'тяга с упором грудью'],
    programmingNotes: ['Строго следовать этапу послеоперационного протокола'],
  },
  inguinal_hernia: {
    avoidExerciseKeywords: ['сумо-приседания', 'становая тяга', 'жим ногами', 'подъём ног в висе', 'скручивания'],
    preferredExerciseKeywords: ['сгибания ног', 'разгибания ног', 'ягодичный мост', 'тяга верхнего блока'],
    programmingNotes: ['Выдох на усилии', 'Без натуживания'],
  },
  bursitis: {
    avoidExerciseKeywords: ['планка на локтях', 'отжимания с колен', 'выпады с колен'],
    preferredExerciseKeywords: ['планка на прямых руках', 'жим ногами', 'разгибания ног', 'ягодичный мост'],
    programmingNotes: ['Не опираться на воспалённый сустав'],
  },
  hypermobility: {
    avoidExerciseKeywords: ['глубокие разведения', 'румынская тяга', 'прыжки'],
    preferredExerciseKeywords: ['жим в тренажёре', 'тяга в тренажёре', 'жим паллофа'],
    programmingNotes: ['Не замыкать суставы', 'Медленный темп и ограниченная амплитуда'],
  },
};

const includesAny = (value: string, fragments: string[]) =>
  fragments.some(fragment => value.includes(fragment));

const SAFETY_TAGS: ExerciseSafetyTag[] = [
  'axial_load', 'heavy_free_weight', 'loaded_hinge', 'unsupported_bent_position',
  'spinal_flexion', 'spinal_hyperextension', 'deep_knee_flexion', 'dynamic_lunge',
  'open_chain_knee_extension', 'impact', 'overhead_load', 'behind_neck',
  'deep_shoulder_extension', 'upright_row', 'long_isometric', 'inverted_position',
  'high_bracing_demand', 'wrist_extension_load', 'strong_grip', 'standing_calf_load',
  'unstable_surface', 'straight_bar_elbow_extension', 'hanging_leg_raise',
  'rapid_position_change', 'fixed_machine', 'supported_seated', 'supported_lying',
  'neutral_grip', 'low_impact_cardio', 'controlled_core',
];

export function getExerciseSafetyTags(
  exercise: Pick<Exercise, 'name' | 'pattern' | 'equipment' | 'notes'>
) {
  const value = `${exercise.name} ${exercise.pattern} ${exercise.equipment} ${exercise.notes}`.toLowerCase();
  const tags = new Set<ExerciseSafetyTag>();
  SAFETY_TAGS.forEach(tag => {
    if (value.includes(tag)) tags.add(tag);
  });

  if (includesAny(value, ['приседания со штангой', 'армейский жим', 'жим стоя', 'гудморнинг'])) tags.add('axial_load');
  if (includesAny(value, ['становая', 'румынская', 'мёртвая тяга', 'мертвая тяга', 'гудморнинг'])) tags.add('loaded_hinge');
  if (includesAny(value, ['в наклоне', 'наклоны'])) tags.add('unsupported_bent_position');
  if (includesAny(value, ['скручив', 'кранч', 'ситап'])) tags.add('spinal_flexion');
  if (includesAny(value, ['гиперэкстенз'])) tags.add('spinal_hyperextension');
  if (includesAny(value, ['глубок', 'полная амплитуда', 'асс ту грасс'])) tags.add('deep_knee_flexion');
  if (includesAny(value, ['выпады в движении', 'ходьбе', 'реверанс'])) tags.add('dynamic_lunge');
  if (includesAny(value, ['разгибания ног'])) tags.add('open_chain_knee_extension');
  if (includesAny(value, ['прыж', 'бег', 'берпи', 'спринт'])) tags.add('impact');
  if (includesAny(value, ['над головой', 'армейский', 'жим стоя', 'жим сидя'])) tags.add('overhead_load');
  if (includesAny(value, ['из-за головы', 'за голову'])) tags.add('behind_neck');
  if (includesAny(value, ['брусьях', 'глубокие отжимания', 'пуловер'])) tags.add('deep_shoulder_extension');
  if (includesAny(value, ['к подбородку', 'протяжка'])) tags.add('upright_row');
  if (includesAny(value, ['планка', 'удержание', 'стульчик'])) tags.add('long_isometric');
  if (includesAny(value, ['вниз головой', 'обратный наклон', 'жим ногами 45'])) tags.add('inverted_position');
  if (includesAny(value, ['становая', 'приседания со штангой', 'жим ногами', 'подъём ног в висе', 'подъем ног в висе'])) tags.add('high_bracing_demand');
  if (includesAny(value, ['отжимания от пола', 'планка на прямых'])) tags.add('wrist_extension_load');
  if (includesAny(value, ['подтягивания', 'штанга', 'гантели', 'фермер'])) tags.add('strong_grip');
  if (includesAny(value, ['подъёмы на носки стоя', 'подъемы на носки стоя'])) tags.add('standing_calf_load');
  if (includesAny(value, ['bosu', 'нестабильн', 'фитбол'])) tags.add('unstable_surface');
  if (includesAny(value, ['французский жим', 'прямая рукоять'])) tags.add('straight_bar_elbow_extension');
  if (includesAny(value, ['подъём ног в висе', 'подъем ног в висе'])) tags.add('hanging_leg_raise');
  if (includesAny(value, ['берпи', 'турецкий подъём', 'турецкий подъем'])) tags.add('rapid_position_change');
  if (exercise.equipment === 'Тренажёр' || exercise.equipment === 'Гравитрон') tags.add('fixed_machine');
  if (includesAny(value, ['сидя', 'с упором', 'хаммер'])) tags.add('supported_seated');
  if (includesAny(value, ['лёжа', 'лежа', 'ягодичный мост', 'на полу'])) tags.add('supported_lying');
  if (includesAny(value, ['нейтральн', 'параллельн', 'канат'])) tags.add('neutral_grip');
  if (includesAny(value, ['эллип', 'велотренаж', 'сайклинг', 'ходьба', 'плавание'])) tags.add('low_impact_cardio');
  if (includesAny(value, ['мёртвый жук', 'мертвый жук', 'bird dog', 'берд-дог', 'pallof', 'паллоф', 'диафрагмальн'])) tags.add('controlled_core');
  if (exercise.equipment === 'Штанга' && includesAny(value, ['присед', 'станов', 'жим'])) tags.add('heavy_free_weight');

  return tags;
}

export interface ExerciseSafetyAssessment {
  severity: 'avoid' | 'caution';
  profiles: LimitationProfile[];
  message: string;
}

export function assessExerciseForLimitations(
  exercise: Pick<Exercise, 'name' | 'pattern' | 'equipment' | 'notes'>,
  limitations: string
): ExerciseSafetyAssessment | null {
  const normalizedLimitations = limitations.toLowerCase().trim();
  if (!normalizedLimitations) return null;

  const matchedProfiles = LIMITATION_PROFILES.filter(profile =>
    profile.keywords.some(keyword => normalizedLimitations.includes(keyword))
  );
  if (matchedProfiles.length === 0) return null;

  const tags = getExerciseSafetyTags(exercise);
  const exerciseName = exercise.name.toLowerCase();
  const avoidProfiles = matchedProfiles.filter(profile =>
    profile.avoidTags.some(tag => tags.has(tag)) ||
    LIMITATION_EXERCISE_GUIDANCE[profile.id]?.avoidExerciseKeywords.some(keyword => exerciseName.includes(keyword))
  );
  const cautionProfiles = matchedProfiles.filter(profile => profile.cautionTags.some(tag => tags.has(tag)));
  const profiles = avoidProfiles.length > 0 ? avoidProfiles : cautionProfiles;
  if (profiles.length === 0) return null;

  return {
    severity: avoidProfiles.length > 0 ? 'avoid' : 'caution',
    profiles,
    message: profiles.map(profile => `${profile.label}: ${profile.coachNote}`).join(' '),
  };
}
