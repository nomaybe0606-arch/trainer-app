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
  if (includesAny(text, ['груд', 'пекторал'])) return 'chest';
  if (includesAny(text, ['спин', 'широчайш', 'латы'])) return 'back';
  if (includesAny(text, ['плеч', 'дельт'])) return 'shoulders';
  if (includesAny(text, ['бицепс бед', 'задняя поверхность бед'])) return 'hamstrings';
  if (includesAny(text, ['бицепс'])) return 'biceps';
  if (includesAny(text, ['трицепс'])) return 'triceps';
  if (includesAny(text, ['квадрицепс', 'передняя поверхность бед'])) return 'quads';
  if (includesAny(text, ['ягод'])) return 'glutes';
  if (includesAny(text, ['привод'])) return 'adductors';
  if (includesAny(text, ['икр', 'голен'])) return 'calves';
  if (includesAny(text, ['пресс', 'кор', 'живот'])) return 'core';
  if (includesAny(text, ['ног'])) return 'legs';
  return text || 'unknown';
};

const inferMovement = (exercise: Exercise): ExerciseMovement => {
  const value = normalizeExerciseSearchText(`${exercise.name} ${exercise.pattern} ${exercise.goal}`);
  if (includesAny(value, ['жим ног', 'жим платформ', 'гакк', 'присед'])) return 'squat';
  if (includesAny(value, ['выпад', 'сплит присед', 'зашагив'])) return 'lunge';
  if (includesAny(value, ['станов', 'румын', 'гудморнинг', 'наклон со штангой'])) return 'hip_hinge';
  if (includesAny(value, ['ягодичн мост', 'ягодичн мостик', 'хип траст', 'подъем таза'])) return 'hip_extension';
  if (value.includes('разгибан') && normalizeMuscle(exercise.muscle_group) === 'quads') return 'knee_extension';
  if (value.includes('сгибан') && normalizeMuscle(exercise.muscle_group) === 'hamstrings') return 'knee_flexion';
  if (includesAny(value, ['подъем на нос', 'икронож'])) return 'calf_raise';
  if (includesAny(value, ['верхн блок', 'вертикальн тя', 'тяга сверху', 'подтяг', 'pulldown'])) return 'vertical_pull';
  if (includesAny(value, ['горизонтальн тя', 'тяга к пояс', 'тяга т грифа', 'греб'])) return 'horizontal_pull';
  if (includesAny(value, ['армейск', 'жим над голов', 'жим вверх'])) return 'vertical_push';
  if (value.includes('жим') && normalizeMuscle(exercise.muscle_group) === 'chest') return 'horizontal_push';
  if (includesAny(value, ['жим сидя', 'жим стоя'])) return 'vertical_push';
  if (includesAny(value, ['жим леж', 'жим от груд', 'жим в тренаж', 'жим хаммер', 'отжиман', 'брусь'])) return 'horizontal_push';
  if (includesAny(value, ['сгибан рук', 'подъем на бицепс'])) return 'elbow_flexion';
  if (includesAny(value, ['разгибан рук', 'французск', 'трицепс'])) return 'elbow_extension';
  if (includesAny(value, ['махи в сторон', 'подъем рук в сторон', 'разведен гантел'])) return 'shoulder_abduction';
  if (includesAny(value, ['сведен', 'бабочк', 'кроссовер'])) return 'chest_adduction';
  if (includesAny(value, ['отведен'])) return 'hip_abduction';
  if (includesAny(value, ['приведен'])) return 'hip_adduction';
  if (includesAny(value, ['скручив', 'кранч', 'подъем ног'])) return 'core_flexion';
  if (includesAny(value, ['планк', 'мертвый жук', 'палоф', 'стабилиз'])) return 'core_stability';
  if (includesAny(value, ['бег', 'ходьб', 'эллип', 'велотренаж', 'сайкл'])) return 'cardio';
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
  if (includesAny(value, ['смит'])) return 'smith';
  if (includesAny(value, ['хаммер'])) return 'machine';
  if (includesAny(value, ['блок', 'кроссовер', 'трос'])) return 'cable';
  if (includesAny(value, ['тренажер', 'машин', 'платформ'])) return 'machine';
  if (includesAny(value, ['гантел'])) return 'dumbbell';
  if (includesAny(value, ['штанг', 'гриф'])) return 'barbell';
  if (includesAny(value, ['резин', 'эспандер'])) return 'band';
  if (includesAny(value, ['без оборудован', 'собственн вес'])) return 'bodyweight';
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
  const compound = ['horizontal_push', 'vertical_push', 'vertical_pull', 'horizontal_pull', 'squat', 'lunge', 'hip_hinge'].includes(movement);
  const freeWeight = equipment === 'barbell' || equipment === 'dumbbell';
  return {
    movement,
    trajectory: inferTrajectory(exercise, movement),
    muscle: normalizeMuscle(exercise.muscle_group),
    equipment,
    position: includesAny(text, ['сидя']) ? 'seated' : includesAny(text, ['лежа']) ? 'lying' : includesAny(text, ['стоя']) ? 'standing' : 'unknown',
    unilateral: includesAny(text, ['одной рук', 'одной ног', 'поочеред', 'попеременно']),
    compound,
    complexity: compound ? (freeWeight ? 3 : 2) : 1,
    axialLoad: includesAny(text, ['присед со штанг', 'станов', 'армейск', 'гудморнинг']) ? 2 : freeWeight && includesAny(text, ['стоя']) ? 1 : 0,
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
  squat: ['lunge', 'knee_extension'], lunge: ['squat'], hip_hinge: ['hip_extension', 'knee_flexion'],
  hip_extension: ['hip_hinge'], vertical_pull: ['horizontal_pull'], horizontal_pull: ['vertical_pull'],
  horizontal_push: ['chest_adduction'], chest_adduction: ['horizontal_push'],
  knee_flexion: ['hip_hinge'], knee_extension: ['squat'], core_flexion: ['core_stability'], core_stability: ['core_flexion'],
};

const tierFor = (score: number, sameMovement: boolean, sameTrajectory: boolean, sameMuscle: boolean, noExtraDemand: boolean): ExerciseSimilarityTier | null => {
  if (sameMovement && sameTrajectory && sameMuscle && noExtraDemand && score >= 72) return 'direct';
  if (sameMuscle && score >= 46) return 'close';
  if (score >= 27 && (sameMuscle || sameMovement)) return 'conditional';
  return null;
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
    const sameMuscle = sourceMeta.muscle !== 'unknown' && candidateMeta.muscle === sourceMeta.muscle;
    let score = 0;
    const reasons: string[] = [];

    if (sameMovement) { score += 42; reasons.push('Тот же двигательный паттерн'); }
    else if (relatedMovement) { score += 20; reasons.push('Похожая механика'); }
    else if (sourceMeta.movement !== 'other' && candidateMeta.movement !== 'other') score -= 18;
    if (sameMuscle) { score += 30; reasons.push('Та же мышечная группа'); }
    else if (sourceMeta.muscle !== 'unknown' && candidateMeta.muscle !== 'unknown') score -= 25;
    if (candidateMeta.equipment === sourceMeta.equipment) score += 9;
    else if (['machine', 'cable', 'smith', 'assisted'].includes(candidateMeta.equipment) && ['machine', 'cable', 'smith', 'assisted'].includes(sourceMeta.equipment)) {
      score += 6; reasons.push('Альтернативный тренажёр');
    } else if (['barbell', 'dumbbell', 'bodyweight'].includes(candidateMeta.equipment)) {
      score += 2; reasons.push('Вариант со свободным весом');
    }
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
