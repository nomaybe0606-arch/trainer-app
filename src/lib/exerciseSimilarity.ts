import { normalizeExerciseSearchText, scoreExerciseSearch, tokenizeExerciseSearch } from './exerciseSearch.ts';
import type { Exercise, ExerciseMovement, ExerciseSimilarityProfile } from './types';

export type ExerciseSimilarityTier = 'direct' | 'close' | 'conditional';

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
  if (includesAny(value, ['контроль лопаток', 'лопаточн отжиман', 'w подъем', 'band pull apart'])) return 'scapular_control';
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
  const value = normalizeExerciseSearchText(exercise.name);
  if (movement === 'squat') {
    if (includesAny(value, ['жим ног', 'жим платформ'])) return 'leg_press';
    if (includesAny(value, ['гакк'])) return 'hack_squat';
    return 'squat';
  }
  if (movement === 'vertical_pull' && includesAny(value, ['пуловер'])) return 'straight_arm_pull';
  if (movement === 'horizontal_push' && includesAny(value, ['брусь'])) return 'dip';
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
  const compound = [
    'horizontal_push', 'vertical_push', 'vertical_pull', 'horizontal_pull', 'squat', 'lunge',
    'hip_hinge', 'hip_extension', 'loaded_carry', 'power_hinge', 'conditioning', 'lower_body_power',
  ].includes(movement);
  const freeWeight = ['barbell', 'trap_bar', 'dumbbell', 'kettlebell'].includes(equipment);
  return {
    movement,
    trajectory: inferTrajectory(exercise, movement),
    muscle: normalizeMuscle(exercise.muscle_group),
    equipment,
    position: includesAny(text, ['сидя', 'seated']) ? 'seated' : includesAny(text, ['лежа', 'lying']) ? 'lying' : includesAny(text, ['стоя', 'standing']) ? 'standing' : 'unknown',
    unilateral: includesAny(text, ['одной рук', 'одной ног', 'поочеред', 'попеременно', 'single arm', 'single leg', 'one arm', 'one leg']),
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

  return {
    movement: profile.movement,
    trajectory: profile.trajectory,
    position: profile.position,
    unilateral: profile.unilateral,
    compound: profile.compound,
    complexity: profile.complexity,
    axialLoad: profile.axialLoad,
    // Category and equipment remain owned by the custom exercise form.
    muscle: inferred.muscle,
    equipment: inferred.equipment,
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

const tierFor = (score: number, sameMovement: boolean, sameTrajectory: boolean, sameMuscle: boolean, noExtraDemand: boolean): ExerciseSimilarityTier | null => {
  if (sameMovement && sameTrajectory && sameMuscle && noExtraDemand && score >= 72) return 'direct';
  if (sameMuscle && score >= 46) return 'close';
  if (score >= 27 && (sameMuscle || sameMovement)) return 'conditional';
  return null;
};

const haveCompatibleMuscles = (source: Metadata, candidate: Metadata) => {
  if (source.muscle !== 'unknown' && source.muscle === candidate.muscle) return true;
  if (source.movement === 'hip_abduction' && candidate.movement === 'hip_abduction') {
    return ['glutes', 'abductors'].includes(source.muscle) && ['glutes', 'abductors'].includes(candidate.muscle);
  }
  return false;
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
    const sameTrajectory = sameMovement && candidateMeta.trajectory === sourceMeta.trajectory;
    const relatedMovement = RELATED_MOVEMENTS[sourceMeta.movement]?.includes(candidateMeta.movement) ?? false;
    const sameMuscle = haveCompatibleMuscles(sourceMeta, candidateMeta);
    let score = 0;
    const reasons: string[] = [];

    if (sameMovement) { score += 42; reasons.push('Тот же двигательный паттерн'); }
    else if (relatedMovement) { score += 20; reasons.push('Похожая механика'); }
    else if (sourceMeta.movement !== 'other' && candidateMeta.movement !== 'other') score -= 18;
    if (sameMuscle) { score += 30; reasons.push('Та же мышечная группа'); }
    else if (sourceMeta.muscle !== 'unknown' && candidateMeta.muscle !== 'unknown') score -= 25;
    const equipmentScore = equipmentSimilarity(sourceMeta.equipment, candidateMeta.equipment);
    score += equipmentScore;
    if (equipmentScore >= 6 && candidateMeta.equipment !== sourceMeta.equipment) reasons.push('Близкий тип оборудования');
    else if (equipmentScore >= 3 && candidateMeta.equipment !== sourceMeta.equipment) reasons.push('Альтернативное сопротивление');
    if (candidateMeta.position === sourceMeta.position && sourceMeta.position !== 'unknown') score += 4;
    if (sameTrajectory) score += 5;
    if (source.goal && exercise.goal && normalizeExerciseSearchText(source.goal) === normalizeExerciseSearchText(exercise.goal)) score += 5;
    if (candidateMeta.unilateral === sourceMeta.unilateral) score += 3;
    if (candidateMeta.compound === sourceMeta.compound) score += 4;
    else if (!sourceMeta.compound && candidateMeta.compound) score -= 8;
    if (candidateMeta.complexity > sourceMeta.complexity) score -= (candidateMeta.complexity - sourceMeta.complexity) * 7;
    if (candidateMeta.axialLoad > sourceMeta.axialLoad) score -= (candidateMeta.axialLoad - sourceMeta.axialLoad) * 10;
    score += Math.min(10, scoreExerciseSearch(exercise, source.name) * 0.22);
    const sharedTokens = tokenizeExerciseSearch(source.name).filter(token => tokenizeExerciseSearch(exercise.name).includes(token)).length;
    if (sharedTokens === 0 && !sameMovement) score -= 5;

    const tier = tierFor(
      score,
      sameMovement,
      sameTrajectory,
      sameMuscle,
      candidateMeta.complexity <= sourceMeta.complexity && candidateMeta.axialLoad <= sourceMeta.axialLoad,
    );
    return tier ? [{ exercise, score: Number(score.toFixed(2)), tier, reasons: reasons.slice(0, 2), originalIndex }] : [];
  }).sort((left, right) =>
    right.score - left.score || left.exercise.name.localeCompare(right.exercise.name, 'ru') || left.originalIndex - right.originalIndex
  ).map(result => ({
    exercise: result.exercise,
    score: result.score,
    tier: result.tier,
    reasons: result.reasons,
  }));
};

export const exerciseReplacementTierLabel: Record<ExerciseSimilarityTier, string> = {
  direct: 'Прямая замена',
  close: 'Близкая замена',
  conditional: 'Условная замена',
};
