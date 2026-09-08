import { normalizeExerciseSearchText, scoreExerciseSearch, searchExerciseCatalog, tokenizeExerciseSearch } from './exerciseSearch.ts';
import type { Exercise, ExerciseMovement, ExerciseSimilarityProfile } from './types';

export type ExerciseSimilarityTier = 'direct' | 'same_movement' | 'close' | 'fallback';

export interface ExerciseReplacement<T extends Exercise = Exercise> {
  exercise: T;
  score: number;
  tier: ExerciseSimilarityTier;
  reasons: string[];
}

interface Metadata {
  movement: ExerciseMovement;
  trajectory: string;
  muscle: string;
  equipment: string;
  position: string;
  unilateral: boolean;
  gripType: 'pronated' | 'supinated' | 'neutral' | 'unknown';
  gripWidth: 'narrow' | 'medium' | 'wide' | 'unknown';
  angle: 'flat' | 'incline' | 'decline' | 'vertical' | 'unknown';
  support: 'chest_supported' | 'supported' | 'unsupported' | 'unknown';
  chain: 'open' | 'closed' | 'unknown';
  compound: boolean;
  complexity: number;
  axialLoad: number;
}

const includesAny = (value: string, fragments: string[]) => fragments.some(fragment => value.includes(fragment));

const normalizeMuscle = (value: string) => {
  const text = normalizeExerciseSearchText(value);
  if (includesAny(text, ['груд', 'пекторал', 'chest'])) return 'chest';
  if (includesAny(text, ['спин', 'широчайш', 'латы', 'back', 'latissimus'])) return 'back';
  if (includesAny(text, ['предплеч', 'кист', 'forearm', 'grip'])) return 'forearms';
  if (includesAny(text, ['плеч', 'дельт', 'shoulder', 'deltoid'])) return 'shoulders';
  if (includesAny(text, ['бицепс бед', 'задняя поверхность бед', 'hamstring'])) return 'hamstrings';
  if (includesAny(text, ['бицепс'])) return 'biceps';
  if (includesAny(text, ['трицепс'])) return 'triceps';
  if (includesAny(text, ['biceps'])) return 'biceps';
  if (includesAny(text, ['triceps'])) return 'triceps';
  if (includesAny(text, ['сгибател бед', 'подвздошно пояснич', 'hip flexor', 'iliopsoas'])) return 'hip_flexors';
  if (includesAny(text, ['отводящ', 'абдуктор', 'abductor'])) return 'abductors';
  if (includesAny(text, ['квадрицепс', 'передняя поверхность бед', 'quad'])) return 'quads';
  if (includesAny(text, ['ягод', 'glute'])) return 'glutes';
  if (includesAny(text, ['привод', 'adductor', 'groin'])) return 'adductors';
  if (includesAny(text, ['икр', 'голен', 'calf', 'calves', 'shin'])) return 'calves';
  if (includesAny(text, ['трапец', 'trap'])) return 'traps';
  if (includesAny(text, ['пресс', 'кор', 'живот', 'core', 'abs', 'abdominal'])) return 'core';
  if (includesAny(text, ['кардио', 'cardio', 'full body'])) return 'conditioning';
  if (includesAny(text, ['ног'])) return 'legs';
  return text || 'unknown';
};

const inferMovement = (exercise: Exercise): ExerciseMovement => {
  const value = normalizeExerciseSearchText(`${exercise.name} ${exercise.pattern} ${exercise.goal}`);
  const muscle = normalizeMuscle(exercise.muscle_group);
  // Specific shoulder/scapular rules must precede generic "machine press" rules.
  if (includesAny(value, ['контроль лопаток', 'лопаточн отжиман', 'w подъем', 'band pull apart'])) return 'scapular_control';
  if (muscle === 'shoulders' && includesAny(value, ['жим', 'press'])) return 'vertical_push';
  if (includesAny(value, ['перенос груза', 'переноска', 'фермерск прогул', 'чемодан', 'suitcase carry', 'farmer carry', 'overhead carry', 'front rack carry'])) return 'loaded_carry';
  if (includesAny(value, ['антиротац', 'анти ротац', 'палоф', 'pallof'])) return 'core_anti_rotation';
  if (includesAny(value, ['антибоков', 'анти боков', 'боковая планка', 'копенгаген'])) return 'core_anti_lateral_flexion';
  if (includesAny(value, ['антиразгиб', 'анти разгиб', 'выкатыван', 'ролик', 'body saw', 'hollow body', 'мертвый жук', 'dead bug', 'планка на локт', 'планка на прямых рук', 'медвежья планка'])) return 'core_anti_extension';
  if (includesAny(value, ['ротация кора', 'вращение корпуса', 'русск скручив', 'дровосек', 'landmine rotation'])) return 'core_rotation';
  if (includesAny(value, ['сгибание кист', 'wrist curl'])) return 'wrist_flexion';
  if (includesAny(value, ['разгибание кист', 'reverse wrist curl'])) return 'wrist_extension';
  if (includesAny(value, ['пронац', 'супинац предплеч', 'forearm rotation'])) return 'forearm_rotation';
  if (muscle === 'forearms' && includesAny(value, ['удержан', 'вис', 'хват', 'роллер', 'grip'])) return 'grip';
  if (includesAny(value, ['сгибание бедра', 'марш на сгибатели', 'hip flexion', 'psoas march'])) return 'hip_flexion';
  if (includesAny(value, ['инверсия стоп', 'foot inversion'])) return 'ankle_inversion';
  if (includesAny(value, ['эверсия стоп', 'foot eversion'])) return 'ankle_eversion';
  if (includesAny(value, ['нижняя плиометрика', 'прыжок на тумб', 'box jump'])) return 'lower_body_power';
  if (includesAny(value, ['кондицион', 'толкание сан', 'тяга сан', 'боевые канат', 'берпи', 'бёрпи', 'battle rope', 'sled push', 'sled pull', 'burpee'])) return 'conditioning';
  if (includesAny(value, ['силовое тазодоминантное', 'махи гирей', 'взятие гири', 'рывок гири', 'kettlebell swing', 'kettlebell clean', 'kettlebell snatch'])) return 'power_hinge';
  if (includesAny(value, ['жим ног', 'жим платформ', 'гакк', 'присед', 'squat', 'leg press'])) return 'squat';
  if (includesAny(value, ['выпад', 'сплит присед', 'зашагив'])) return 'lunge';
  if (includesAny(value, ['станов', 'румын', 'гудморнинг', 'наклон со штангой', 'тазодоминантное движение', 'deadlift', 'romanian deadlift', 'good morning'])) return 'hip_hinge';
  if ((value.includes('ягодичн') && value.includes('мост')) || includesAny(value, ['хип траст', 'подъем таза', 'разгибание бедра', 'frog pump'])) return 'hip_extension';
  if ((value.includes('разгибан') || value.includes('leg extension')) && muscle === 'quads') return 'knee_extension';
  if ((value.includes('сгибан') || value.includes('leg curl')) && muscle === 'hamstrings') return 'knee_flexion';
  if (includesAny(value, ['подъем на нос', 'икронож', 'calf raise'])) return 'calf_raise';
  if ((value.includes('вертикальн') && value.includes('тя')) || includesAny(value, ['верхнего блока', 'верхний блок', 'тяга сверху', 'подтяг', 'пуловер', 'pulldown', 'pull up', 'pullup', 'pullover'])) return 'vertical_pull';
  if ((value.includes('горизонтальн') && value.includes('тя')) || includesAny(value, ['тяга к пояс', 'тяга т грифа', 'греб', 'barbell row', 'cable row', 'trx row', 'seal row', 'pendlay row'])) return 'horizontal_pull';
  if (includesAny(value, ['армейск', 'жим над голов', 'жим вверх', 'жим лэндмайн', 'overhead press', 'shoulder press', 'landmine press', 'pike push'])) return 'vertical_push';
  if ((value.includes('жим') || value.includes('press')) && muscle === 'chest') return 'horizontal_push';
  if (includesAny(value, ['жим сидя', 'жим стоя'])) return 'vertical_push';
  if (includesAny(value, ['жим леж', 'жим от груд', 'жим в тренаж', 'жим хаммер', 'отжиман', 'брусь', 'bench press', 'push up', 'pushup', 'chest press'])) return 'horizontal_push';
  if ((value.includes('сгибан') && value.includes('рук')) || includesAny(value, ['подъем на бицепс', 'bicep curl', 'biceps curl'])) return 'elbow_flexion';
  if ((value.includes('разгибан') && value.includes('рук')) || includesAny(value, ['французск', 'трицепс', 'tricep', 'skull crusher'])) return 'elbow_extension';
  if (includesAny(value, ['внешняя ротация плеч', 'внутренняя ротация плеч', 'shoulder rotation'])) return 'shoulder_rotation';
  if (muscle === 'chest' && includesAny(value, ['разведен', 'сведен', 'бабочк', 'кроссовер', 'fly'])) return 'chest_adduction';
  if (muscle === 'shoulders' && includesAny(value, ['махи в сторон', 'подъем рук в сторон', 'разведен гантел', 'отведен плеч', 'lateral raise'])) return 'shoulder_abduction';
  if (includesAny(value, ['отведен', 'боковая ходьба', 'монстр', 'hip abduction'])) return 'hip_abduction';
  if (includesAny(value, ['приведен'])) return 'hip_adduction';
  if (includesAny(value, ['скручив', 'кранч', 'подъем ног'])) return 'core_flexion';
  if (muscle === 'core' && includesAny(value, ['планк', 'берд дог', 'bird dog', 'стабилиз'])) return 'core_stability';
  if (includesAny(value, ['бег', 'ходьб', 'эллип', 'велотренаж', 'сайкл', 'cardio'])) return 'cardio';
  return 'other';
};

const inferTrajectory = (exercise: Exercise, movement: ExerciseMovement) => {
  const value = normalizeExerciseSearchText(`${exercise.name} ${exercise.pattern} ${exercise.goal} ${exercise.notes}`);
  if (movement === 'squat') {
    if (includesAny(value, ['жим ног', 'жим платформ'])) return 'leg_press';
    if (includesAny(value, ['гакк', 'маятников', 'belt squat', 'pendulum squat', 'приседания с поясом'])) return 'machine_squat';
    return 'squat';
  }
  if (movement === 'vertical_pull') {
    if (includesAny(value, ['прямыми руками', 'пуловер', 'straight arm', 'pullover'])) return 'straight_arm_pulldown';
    if (includesAny(value, ['подтяг', 'pull up', 'pullup'])) {
      return includesAny(value, ['гравитрон', 'assisted']) ? 'assisted_pull_up' : 'pull_up';
    }
    return 'vertical_pulldown';
  }
  if (movement === 'horizontal_pull') {
    return includesAny(value, ['упором груд', 'лежа грудью', 'лёжа грудью', 'chest supported', 'seal row'])
      ? 'chest_supported_row'
      : 'horizontal_row';
  }
  if (movement === 'knee_extension') {
    if (includesAny(value, ['нордическ', 'reverse nordic'])) return 'reverse_nordic';
    if (['machine', 'cable'].includes(normalizeEquipment(exercise)) || includesAny(value, ['тренажер', 'блок'])) return 'machine_leg_extension';
    return 'knee_extension';
  }
  if (movement === 'knee_flexion') return 'hamstring_curl';
  if (movement === 'hip_hinge') {
    if (includesAny(value, ['румын', 'romanian', ' rdl '])) return 'rdl';
    if (includesAny(value, ['гудморнинг', 'good morning'])) return 'good_morning';
    if (includesAny(value, ['гиперэкстенз', 'гиперекстенз', 'back extension'])) return 'back_extension';
    return 'hip_hinge';
  }
  if (movement === 'horizontal_push') {
    if (includesAny(value, ['наклонн', 'incline', 'верх груди'])) return 'incline_chest_press';
    if (includesAny(value, ['отрицательн', 'decline', 'низ груди'])) return 'decline_chest_press';
    if (includesAny(value, ['брусь', 'dip'])) return 'dip';
    return 'horizontal_chest_press';
  }
  if (movement === 'vertical_push') {
    if (includesAny(value, ['уголком', 'pike push'])) return 'pike_push';
    return 'vertical_shoulder_press';
  }
  return movement;
};

const normalizeEquipment = (exercise: Exercise) => {
  const value = normalizeExerciseSearchText(`${exercise.equipment} ${exercise.name}`);
  if (includesAny(value, ['гравитрон'])) return 'assisted';
  if (includesAny(value, ['трэп гриф', 'трап гриф', 'trap bar', 'hex bar'])) return 'trap_bar';
  if (includesAny(value, ['гир', 'kettlebell'])) return 'kettlebell';
  if (includesAny(value, ['резин', 'эспандер', 'лента', ' band ', 'band', 'tube'])) return 'band';
  if (includesAny(value, ['trx', 'подвесн петл', 'suspension'])) return 'suspension';
  if (includesAny(value, ['сани', 'sled'])) return 'sled';
  if (includesAny(value, ['боевые канат', 'battle rope']) || normalizeExerciseSearchText(exercise.equipment) === 'канаты') return 'ropes';
  if (includesAny(value, ['смит'])) return 'smith';
  if (includesAny(value, ['хаммер'])) return 'machine';
  if (includesAny(value, ['блок', 'кроссовер', 'трос'])) return 'cable';
  if (includesAny(value, ['тренажер', 'машин', 'платформ'])) return 'machine';
  if (includesAny(value, ['гантел', 'dumbbell'])) return 'dumbbell';
  if (includesAny(value, ['штанг', 'гриф', 'barbell'])) return 'barbell';
  if (includesAny(value, ['резин', 'эспандер'])) return 'band';
  if (includesAny(value, ['без оборудован', 'собственн вес', 'bodyweight'])) return 'bodyweight';
  return normalizeExerciseSearchText(exercise.equipment) || 'other';
};

const inferModifiers = (exercise: Exercise, movement: ExerciseMovement, trajectory: string) => {
  const text = normalizeExerciseSearchText(`${exercise.name} ${exercise.pattern} ${exercise.goal} ${exercise.notes}`);
  const gripWidth = includesAny(text, ['широк хват', 'широким хват', 'широким прямым хват', 'wide grip'])
    ? 'wide' as const
    : includesAny(text, ['узк хват', 'узким хват', 'узким прямым хват', 'narrow grip', 'close grip'])
      ? 'narrow' as const
      : includesAny(text, ['средн хват', 'средним хват', 'хватом немного шире плеч', 'medium grip'])
        ? 'medium' as const
        : 'unknown' as const;
  const gripType = includesAny(text, ['нейтральн хват', 'нейтральным хват', 'параллельн хват', 'параллельным хват', 'neutral grip'])
    ? 'neutral' as const
    : includesAny(text, ['обратн хват', 'обратным хват', 'супинирован', 'supinated', 'reverse grip'])
      ? 'supinated' as const
      : includesAny(text, ['прямым хват', 'прямой хват', 'пронирован', 'pronated']) || gripWidth !== 'unknown'
        ? 'pronated' as const
        : 'unknown' as const;
  const unilateral = includesAny(text, [
    'одной рук', 'одной ног', 'поочеред', 'попеременно', 'unilateral',
    'single arm', 'single leg', 'one arm', 'one leg',
  ]);
  const position = includesAny(text, ['сидя', 'seated'])
    ? 'seated'
    : includesAny(text, ['лежа', 'лёжа', 'lying'])
      ? 'lying'
      : includesAny(text, ['стоя', 'standing'])
        ? 'standing'
        : 'unknown';
  const angle = movement === 'vertical_push' || movement === 'vertical_pull'
    ? 'vertical' as const
    : includesAny(text, ['отрицательн наклон', 'decline'])
      ? 'decline' as const
      : includesAny(text, ['наклонн', 'incline', 'верх груди'])
        ? 'incline' as const
        : movement === 'horizontal_push'
          ? 'flat' as const
          : 'unknown' as const;
  const support = includesAny(text, ['упором груд', 'лежа грудью', 'лёжа грудью', 'chest supported', 'seal row'])
    ? 'chest_supported' as const
    : includesAny(text, ['unsupported', 'без опоры'])
      ? 'unsupported' as const
      : includesAny(text, ['supported', 'фиксированн', 'fixed machine', 'скамь'])
        ? 'supported' as const
        : 'unknown' as const;
  const chain = trajectory === 'machine_leg_extension'
    ? 'open' as const
    : trajectory === 'reverse_nordic' || movement === 'squat' || movement === 'lunge'
      ? 'closed' as const
      : movement === 'horizontal_push' || movement === 'vertical_push'
        ? includesAny(text, ['отжиман', 'push up', 'pushup', 'pike push']) ? 'closed' as const : 'open' as const
      : 'unknown' as const;
  return { gripType, gripWidth, unilateral, position, angle, support, chain };
};

const isSimilarityProfile = (value: unknown): value is ExerciseSimilarityProfile => {
  if (!value || typeof value !== 'object') return false;
  const profile = value as Partial<ExerciseSimilarityProfile>;
  return profile.version === 1
    && typeof profile.sourceExerciseName === 'string'
    && typeof profile.movement === 'string'
    && typeof profile.trajectory === 'string'
    && typeof profile.position === 'string'
    && typeof profile.unilateral === 'boolean'
    && typeof profile.compound === 'boolean'
    && typeof profile.complexity === 'number'
    && typeof profile.axialLoad === 'number';
};

const inferMetadataFromExercise = (exercise: Exercise): Metadata => {
  const text = normalizeExerciseSearchText(`${exercise.name} ${exercise.notes}`);
  const equipment = normalizeEquipment(exercise);
  const movement = inferMovement(exercise);
  const trajectory = inferTrajectory(exercise, movement);
  const modifiers = inferModifiers(exercise, movement, trajectory);
  const compound = [
    'horizontal_push', 'vertical_push', 'vertical_pull', 'horizontal_pull', 'squat', 'lunge',
    'hip_hinge', 'hip_extension', 'loaded_carry', 'power_hinge', 'conditioning', 'lower_body_power',
  ].includes(movement);
  const freeWeight = ['barbell', 'trap_bar', 'dumbbell', 'kettlebell'].includes(equipment);
  return {
    movement,
    trajectory,
    muscle: normalizeMuscle(exercise.muscle_group),
    equipment,
    ...modifiers,
    compound,
    complexity: compound ? (freeWeight ? 3 : 2) : 1,
    axialLoad: includesAny(text, ['присед со штанг', 'станов', 'армейск', 'гудморнинг', 'deadlift', 'back squat']) ? 2 : freeWeight && includesAny(text, ['стоя', 'standing']) ? 1 : 0,
  };
};

const inferMetadata = (exercise: Exercise): Metadata => {
  const inferred = inferMetadataFromExercise(exercise);
  const profile = exercise.is_custom && isSimilarityProfile(exercise.similarity_profile)
    ? exercise.similarity_profile
    : null;
  if (!profile) return inferred;

  const analogueMetadata = inferMetadataFromExercise({
    ...exercise,
    name: profile.sourceExerciseName,
    pattern: profile.movement,
    goal: '',
    notes: '',
    similarity_profile: null,
  });
  return {
    movement: profile.movement,
    trajectory: profile.trajectory === profile.movement ? analogueMetadata.trajectory : profile.trajectory,
    position: profile.position,
    unilateral: profile.unilateral,
    compound: profile.compound,
    complexity: profile.complexity,
    axialLoad: profile.axialLoad,
    // Category and equipment remain owned by the custom exercise form.
    muscle: inferred.muscle,
    equipment: inferred.equipment,
    gripType: analogueMetadata.gripType,
    gripWidth: analogueMetadata.gripWidth,
    angle: analogueMetadata.angle,
    support: analogueMetadata.support,
    chain: analogueMetadata.chain,
  };
};

export const buildExerciseSimilarityProfile = (exercise: Exercise): ExerciseSimilarityProfile => {
  const metadata = inferMetadataFromExercise(exercise);
  return {
    version: 1,
    sourceExerciseName: exercise.name,
    ...metadata,
  };
};

const RELATED_MOVEMENTS: Partial<Record<ExerciseMovement, ExerciseMovement[]>> = {
  squat: ['lunge', 'knee_extension'], lunge: ['squat'], hip_hinge: ['hip_extension', 'knee_flexion', 'power_hinge'],
  hip_extension: ['hip_hinge'], vertical_pull: ['horizontal_pull'], horizontal_pull: ['vertical_pull'],
  horizontal_push: ['chest_adduction'], chest_adduction: ['horizontal_push'],
  shoulder_abduction: ['scapular_control'], shoulder_rotation: ['scapular_control'],
  scapular_control: ['shoulder_rotation', 'shoulder_abduction', 'horizontal_pull'],
  knee_flexion: ['hip_hinge'], knee_extension: ['squat'], hip_abduction: ['lunge'], hip_adduction: ['lunge'],
  wrist_flexion: ['wrist_extension', 'grip'], wrist_extension: ['wrist_flexion', 'grip'],
  forearm_rotation: ['grip'], grip: ['wrist_flexion', 'wrist_extension', 'forearm_rotation', 'loaded_carry'],
  core_flexion: ['core_rotation'], core_rotation: ['core_anti_rotation', 'core_flexion'],
  core_anti_rotation: ['core_rotation', 'core_stability'],
  core_anti_extension: ['core_stability'], core_anti_lateral_flexion: ['core_stability', 'loaded_carry'],
  core_stability: ['core_anti_extension', 'core_anti_rotation', 'core_anti_lateral_flexion'],
  loaded_carry: ['core_anti_lateral_flexion', 'grip'], conditioning: ['cardio', 'lower_body_power', 'power_hinge'],
  power_hinge: ['hip_hinge', 'conditioning'], lower_body_power: ['conditioning', 'squat'], cardio: ['conditioning'],
};

const equipmentSimilarity = (source: string, candidate: string) => {
  if (source === candidate) return 9;
  const machineFamily = new Set(['machine', 'cable', 'smith', 'assisted']);
  if (machineFamily.has(source) && machineFamily.has(candidate)) return 6;
  if ((source === 'barbell' && candidate === 'trap_bar') || (source === 'trap_bar' && candidate === 'barbell')) return 7;
  const handHeldFreeWeights = new Set(['dumbbell', 'kettlebell']);
  if (handHeldFreeWeights.has(source) && handHeldFreeWeights.has(candidate)) return 6;
  const freeWeights = new Set(['barbell', 'trap_bar', 'dumbbell', 'kettlebell']);
  if (freeWeights.has(source) && freeWeights.has(candidate)) return 3;
  if ((source === 'cable' && candidate === 'band') || (source === 'band' && candidate === 'cable')) return 4;
  if ((source === 'bodyweight' && candidate === 'suspension') || (source === 'suspension' && candidate === 'bodyweight')) return 4;
  if ((source === 'sled' && candidate === 'ropes') || (source === 'ropes' && candidate === 'sled')) return 2;
  return 0;
};

const haveCompatibleMuscles = (source: Metadata, candidate: Metadata) => {
  if (source.muscle !== 'unknown' && source.muscle === candidate.muscle) return true;
  if (source.movement === 'hip_abduction' && candidate.movement === 'hip_abduction') {
    return ['glutes', 'abductors'].includes(source.muscle) && ['glutes', 'abductors'].includes(candidate.muscle);
  }
  return false;
};

const pairKey = (left: string, right: string) => [left, right].sort().join('::');

// Small declarative families cover reliable biomechanical relationships that
// are more specific than the broad movement taxonomy.
const DIRECT_TRAJECTORY_PAIRS = new Set([
  pairKey('vertical_pulldown', 'assisted_pull_up'),
]);
const CLOSE_TRAJECTORY_PAIRS = new Set([
  pairKey('vertical_pulldown', 'straight_arm_pulldown'),
  pairKey('pull_up', 'straight_arm_pulldown'),
  pairKey('assisted_pull_up', 'straight_arm_pulldown'),
  pairKey('rdl', 'back_extension'),
  pairKey('machine_leg_extension', 'reverse_nordic'),
]);

const knownMismatch = (left: string, right: string) => left !== 'unknown' && right !== 'unknown' && left !== right;

const hasSeriousModifierMismatch = (source: Metadata, candidate: Metadata) => {
  if (source.unilateral !== candidate.unilateral) return true;
  if (knownMismatch(source.chain, candidate.chain)) return true;
  if (knownMismatch(source.angle, candidate.angle)) return true;
  if (source.movement === 'vertical_pull' && (
    knownMismatch(source.gripType, candidate.gripType) || knownMismatch(source.gripWidth, candidate.gripWidth)
  )) return true;
  if (source.trajectory === 'hamstring_curl' && knownMismatch(source.position, candidate.position)) return true;
  if (source.trajectory === 'chest_supported_row' && source.support !== candidate.support) return true;
  return false;
};

const replacementTier = (
  source: Metadata,
  candidate: Metadata,
  sameMovement: boolean,
  sameMuscle: boolean,
  relatedMovement: boolean,
  explicitAnalogue: boolean,
): ExerciseSimilarityTier | null => {
  const trajectoryPair = pairKey(source.trajectory, candidate.trajectory);
  const obviousCompatibility = sameMuscle && (sameMovement || relatedMovement);
  const incompatibleCoreFunctions = source.movement.startsWith('core_')
    && candidate.movement.startsWith('core_')
    && !sameMovement
    && !relatedMovement;
  if (incompatibleCoreFunctions) return null;
  if (explicitAnalogue && obviousCompatibility && !hasSeriousModifierMismatch(source, candidate)) return 'direct';

  if (sameMovement && sameMuscle) {
    if (CLOSE_TRAJECTORY_PAIRS.has(trajectoryPair)) return 'close';
    const compatibleTrajectory = source.trajectory === candidate.trajectory || DIRECT_TRAJECTORY_PAIRS.has(trajectoryPair);
    if (compatibleTrajectory && !hasSeriousModifierMismatch(source, candidate)) return 'direct';
    return 'same_movement';
  }
  if (sameMuscle && relatedMovement) return 'close';
  if (sameMuscle || (sameMovement && source.muscle === 'unknown')) return 'fallback';
  return null;
};

const modifierScore = (left: string, right: string, matchScore: number, mismatchPenalty: number) => {
  if (left === 'unknown' || right === 'unknown') return 0;
  return left === right ? matchScore : -mismatchPenalty;
};

const TIER_RANK: Record<ExerciseSimilarityTier, number> = {
  direct: 0,
  same_movement: 1,
  close: 2,
  fallback: 3,
};

export const findExerciseReplacements = <T extends Exercise>(source: Exercise, candidates: T[]): ExerciseReplacement<T>[] => {
  const sourceMeta = inferMetadata(source);
  const sourceName = normalizeExerciseSearchText(source.name);
  const seenNames = new Set<string>();

  return candidates.flatMap((exercise, originalIndex) => {
    const normalizedName = normalizeExerciseSearchText(exercise.name);
    if (exercise.id === source.id || normalizedName === sourceName || seenNames.has(normalizedName)) return [];
    seenNames.add(normalizedName);
    const candidateMeta = inferMetadata(exercise);
    const sameMovement = sourceMeta.movement !== 'other' && candidateMeta.movement === sourceMeta.movement;
    const relatedMovement = RELATED_MOVEMENTS[sourceMeta.movement]?.includes(candidateMeta.movement) ?? false;
    const sameMuscle = haveCompatibleMuscles(sourceMeta, candidateMeta);
    const explicitAnalogue = source.similar_exercise_id === exercise.id
      || exercise.similar_exercise_id === source.id
      || Boolean(source.similar_exercise_id && source.similar_exercise_id === exercise.similar_exercise_id);
    const tier = replacementTier(sourceMeta, candidateMeta, sameMovement, sameMuscle, relatedMovement, explicitAnalogue);
    if (!tier) return [];
    const seriousModifierMismatch = hasSeriousModifierMismatch(sourceMeta, candidateMeta);
    let score = 0;
    const reasons: string[] = [];

    if (explicitAnalogue) { score += 100; reasons.push('Указанный аналог'); }
    if (sourceMeta.trajectory === candidateMeta.trajectory) score += seriousModifierMismatch ? 28 : 50;
    else if (DIRECT_TRAJECTORY_PAIRS.has(pairKey(sourceMeta.trajectory, candidateMeta.trajectory))) score += 35;
    if (sameMovement) { score += 35; reasons.push('Тот же двигательный паттерн'); }
    else if (relatedMovement) { score += 16; reasons.push('Похожая механика'); }
    if (sameMuscle) { score += 30; reasons.push('Та же мышечная группа'); }
    const equipmentScore = equipmentSimilarity(sourceMeta.equipment, candidateMeta.equipment);
    score += equipmentScore * 1.25;
    if (equipmentScore >= 6 && candidateMeta.equipment !== sourceMeta.equipment) reasons.push('Близкий тип оборудования');
    else if (equipmentScore >= 3 && candidateMeta.equipment !== sourceMeta.equipment) reasons.push('Альтернативное сопротивление');
    score += modifierScore(sourceMeta.gripType, candidateMeta.gripType, 8, 5);
    score += modifierScore(sourceMeta.gripWidth, candidateMeta.gripWidth, 8, 5);
    score += modifierScore(sourceMeta.angle, candidateMeta.angle, 7, 5);
    score += modifierScore(sourceMeta.support, candidateMeta.support, 5, 3);
    score += modifierScore(sourceMeta.chain, candidateMeta.chain, 8, 10);
    score += sourceMeta.unilateral === candidateMeta.unilateral ? 7 : -25;
    if (candidateMeta.position === sourceMeta.position && sourceMeta.position !== 'unknown') score += 5;
    else if (knownMismatch(sourceMeta.position, candidateMeta.position)) score -= 3;
    if (source.goal && exercise.goal && normalizeExerciseSearchText(source.goal) === normalizeExerciseSearchText(exercise.goal)) score += 5;
    if (candidateMeta.compound === sourceMeta.compound) score += 4;
    else if (!sourceMeta.compound && candidateMeta.compound) score -= 8;
    if (candidateMeta.complexity > sourceMeta.complexity) score -= (candidateMeta.complexity - sourceMeta.complexity) * 7;
    if (candidateMeta.axialLoad > sourceMeta.axialLoad) score -= (candidateMeta.axialLoad - sourceMeta.axialLoad) * 10;
    score += Math.min(4, scoreExerciseSearch(exercise, source.name) * 0.08);
    const sharedTokens = tokenizeExerciseSearch(source.name).filter(token => tokenizeExerciseSearch(exercise.name).includes(token)).length;
    if (sharedTokens === 0 && !sameMovement) score -= 5;

    return [{ exercise, score: Number(score.toFixed(2)), tier, reasons: reasons.slice(0, 2), originalIndex }];
  }).sort((left, right) =>
    TIER_RANK[left.tier] - TIER_RANK[right.tier]
      || right.score - left.score
      || left.exercise.name.localeCompare(right.exercise.name, 'ru')
      || left.originalIndex - right.originalIndex
  ).map(result => ({
    exercise: result.exercise,
    score: result.score,
    tier: result.tier,
    reasons: result.reasons,
  }));
};

export const searchExerciseReplacements = <T extends Exercise>(
  source: Exercise,
  candidates: T[],
  query: string,
): ExerciseReplacement<T>[] => {
  const textScores = new Map(
    searchExerciseCatalog(candidates.filter(exercise => exercise.id !== source.id), query)
      .map(result => [result.exercise.id, result.relevanceScore]),
  );

  return findExerciseReplacements(source, candidates)
    .filter(item => textScores.has(item.exercise.id))
    .sort((left, right) =>
      TIER_RANK[left.tier] - TIER_RANK[right.tier]
      || (textScores.get(right.exercise.id) ?? 0) - (textScores.get(left.exercise.id) ?? 0)
      || right.score - left.score
      || left.exercise.name.localeCompare(right.exercise.name, 'ru')
    );
};

export const exerciseReplacementTierLabel: Record<ExerciseSimilarityTier, string> = {
  direct: 'Прямая замена',
  same_movement: 'Тот же паттерн',
  close: 'Близкая биомеханика',
  fallback: 'Запасные варианты',
};
