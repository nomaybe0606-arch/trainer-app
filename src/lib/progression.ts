import type { ExerciseEquipment } from './types';

export const isInverseWeightEquipment = (equipment: string | null | undefined) =>
  equipment === 'Гравитрон';

export const exerciseWeightLabel = (equipment: string | null | undefined) =>
  isInverseWeightEquipment(equipment) ? 'Противовес (кг)' : 'Вес (кг)';

export function calculateProgressPercentage(
  currentWeight: number,
  currentReps: number,
  baseWeight: number,
  baseReps: number,
  equipment: ExerciseEquipment | string,
) {
  if (currentWeight === baseWeight) {
    if (!baseReps) return 100;
    return Math.round((currentReps / baseReps) * 100);
  }
  if (!baseWeight || !currentWeight) return currentWeight === baseWeight ? 100 : null;
  const ratio = isInverseWeightEquipment(equipment)
    ? baseWeight / currentWeight
    : currentWeight / baseWeight;
  return Math.round(ratio * 100);
}
