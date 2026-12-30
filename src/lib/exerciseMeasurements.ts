export type WeightUnit = 'kg' | 'lb';
export type MeasurementType = 'reps' | 'time';
export interface ExerciseMeasurement {
  weightUnit?: WeightUnit;
  measurementType?: MeasurementType;
  durationSeconds?: number | null;
  initialSets?: Array<{weight:number|null;reps:number;duration_seconds?:number|null;rpe?:number|null;variation_value?:string|null}>;
}
export const KG_PER_LB = 0.45359237;
export const weightUnitOf = (value: unknown): WeightUnit => value === 'lb' ? 'lb' : 'kg';
export const measurementTypeOf = (value: unknown): MeasurementType => value === 'time' ? 'time' : 'reps';
export const weightUnitLabel = (unit: unknown) => weightUnitOf(unit) === 'lb' ? 'lb' : 'кг';
export const secondLabel = (type: unknown) => measurementTypeOf(type) === 'time' ? 'Время, сек' : 'Повторы';
// Canonical values are always kg. Display rounding is never fed back into a save.
export const weightInKg = (value: number | null, unit: unknown) => value == null ? null : weightUnitOf(unit) === 'lb' ? value * KG_PER_LB : value;
export const displayWeight = (kg: number | null | undefined, unit: unknown): number | null =>
  kg == null ? null : weightUnitOf(unit) === 'lb' ? Number((kg / KG_PER_LB).toFixed(2)) : kg;
export const formatWeight = (kg: number | null | undefined, unit: unknown = 'kg') =>
  kg == null ? '—' : `${Number(displayWeight(kg, unit)!.toFixed(2))} ${weightUnitLabel(unit)}`;
export const formatPerformance = (kg: number | null | undefined, reps: number, seconds: number | null | undefined,
  unit: unknown = 'kg', type: unknown = 'reps') =>
  `${kg == null || kg === 0 ? '' : formatWeight(kg, unit) + ' × '}${measurementTypeOf(type) === 'time' ? `${seconds ?? '—'} сек` : `${reps} повт.`}`;

/** Recommendations apply only when adding a new instance, never when reading history. */
export function recommendedMeasurement(name: string, catalogMode?: MeasurementType): MeasurementType {
  if (catalogMode === 'time' || catalogMode === 'reps') return catalogMode;
  const normalized = name.toLowerCase();
  if (/планк|plank/.test(normalized) && !/движени|body saw|подъ[её]м|касани|динамич|шаг/.test(normalized)) return 'time';
  if (/стульчик|wall sit|статическ.*удерж|^удержание|isometric hold|hollow body hold|plate pinch hold/.test(normalized)) return 'time';
  // Ropes include waves, slams and counted movements. Keep explicit reps default.
  return 'reps';
}

export function comparableMeasurement(current: { measurementType?: MeasurementType }, base: { measurementType?: MeasurementType },
  reps: number, baseReps: number, seconds?: number | null, baseSeconds?: number | null) {
  if (measurementTypeOf(current.measurementType) !== measurementTypeOf(base.measurementType)) return false;
  return measurementTypeOf(current.measurementType) === 'time'
    ? seconds != null && seconds > 0 && seconds === baseSeconds
    : reps > 0 && reps === baseReps;
}
