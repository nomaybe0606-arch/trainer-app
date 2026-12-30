export type Screen = 'landing' | 'login' | 'register' | 'forgot-password' | 'reset-password' | 'privacy' | 'dashboard' | 'clients' | 'client' | 'workout-builder' | 'progression' | 'settings' | 'referrals' | 'trainer-profile' | 'subscription' | 'subscription-checkout' | 'payment-placeholder' | 'payment-success' | 'payment-failed' | 'notifications' | 'templates' | 'help' | 'admin' | 'ai';

export const EXERCISE_EQUIPMENT_OPTIONS = [
  'Без оборудования',
  'Гантели',
  'Штанга',
  'Блок',
  'Тренажёр',
  'Гравитрон',
  'Гиря',
  'Резинка',
  'TRX',
  'Сани',
  'Канаты',
] as const;
export type ExerciseEquipment = typeof EXERCISE_EQUIPMENT_OPTIONS[number];

export const EXERCISE_VARIATION_TYPES = ['none', 'grip_width', 'stance_width'] as const;
export type ExerciseVariationType = typeof EXERCISE_VARIATION_TYPES[number];
export const EXERCISE_VARIATION_VALUES = ['narrow', 'medium', 'wide'] as const;
export type ExerciseVariationValue = typeof EXERCISE_VARIATION_VALUES[number];

export type ExerciseMovement =
  | 'horizontal_push' | 'vertical_push' | 'vertical_pull' | 'horizontal_pull'
  | 'squat' | 'lunge' | 'hip_hinge' | 'hip_extension'
  | 'knee_extension' | 'knee_flexion' | 'calf_raise'
  | 'elbow_flexion' | 'elbow_extension' | 'shoulder_abduction'
  | 'shoulder_rotation' | 'scapular_control' | 'chest_adduction'
  | 'hip_abduction' | 'hip_adduction' | 'ankle_inversion' | 'ankle_eversion'
  | 'hip_flexion' | 'wrist_flexion' | 'wrist_extension' | 'forearm_rotation' | 'grip'
  | 'core_flexion' | 'core_rotation' | 'core_anti_rotation'
  | 'core_anti_extension' | 'core_anti_lateral_flexion' | 'core_stability'
  | 'loaded_carry' | 'power_hinge' | 'conditioning' | 'lower_body_power' | 'cardio' | 'other';

export interface ExerciseSimilarityProfile {
  version: 1;
  sourceExerciseName: string;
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

export interface NavData {
  clientId?: string;
  workoutId?: string;
  templateId?: string;
  scheduledDate?: string;
  scheduledTime?: string;
  returnTo?: Screen;
  clientReturnTo?: Screen;
  billingPeriod?: 'monthly' | 'semiannual';
  sourceScreen?: string;
}

export interface Client {
  id: string;
  trainer_id: string;
  first_name: string;
  last_name: string;
  phone?: string | null;
  email?: string | null;
  photo_url: string | null;
  goal: string;
  notes: string;
  limitations: string;
  weight: number | null;
  measurement_notes: string;
  is_active: boolean;
  color_label?: string | null;
  access_locked?: boolean;
  created_at: string;
}

export interface ExerciseCatalogMetadata {
  aliases?: string[];
  tags?: string[];
  equipmentKeys?: string[];
  measurementType?: 'reps' | 'time';
  previousName?: string;
  hidden?: boolean;
  replacementIds?: string[];
  groupKey?: string;
  groupTitle?: string;
}
export interface Exercise {
  id: string;
  trainer_id: string;
  name: string;
  muscle_group: string;
  category: string;
  equipment: ExerciseEquipment;
  variation_type: ExerciseVariationType;
  pattern: string;
  goal: string;
  notes: string;
  is_custom: boolean;
  is_archived?: boolean;
  catalog_meta?: ExerciseCatalogMetadata | null;
  similar_exercise_id?: string | null;
  similarity_profile?: ExerciseSimilarityProfile | null;
  created_at: string;
}

export interface WorkoutTemplate {
  id: string;
  trainer_id: string;
  name: string;
  description: string;
  category: string;
  client_id: string | null;
  is_global: boolean;
  created_at: string;
}

export interface Workout {
  id: string;
  client_id: string;
  trainer_id: string;
  template_id: string | null;
  name: string;
  scheduled_date: string | null;
  scheduled_time: string | null;
  status: string;
  notes: string;
  completed_at: string | null;
  created_at: string;
  client?: { first_name: string; last_name: string } | null;
}

export interface WorkoutExercise {
  weight_unit?: import('./exerciseMeasurements').WeightUnit;
  measurement_type?: import('./exerciseMeasurements').MeasurementType;
  prescribed_duration_seconds?: number | null;
  id: string;
  workout_id: string;
  exercise_id: string;
  order_index: number;
  prescribed_sets: number;
  prescribed_reps: number;
  prescribed_rpe: number | null;
  rest_seconds: number;
  notes: string;
  is_substitution: boolean;
  original_exercise_id: string | null;
  exercise?: Exercise | null;
}

export interface WorkoutSet {
  duration_seconds?: number | null;
  id: string;
  workout_exercise_id: string;
  set_number: number;
  weight: number;
  reps: number;
  rpe: number | null;
  variation_value: ExerciseVariationValue | null;
  completed: boolean;
}

export interface ProgressionSuggestion {
  exerciseId: string;
  exerciseName: string;
  lastWeight: number;
  lastReps: number;
  lastVariationValue: ExerciseVariationValue | null;
  suggestedWeight: number;
  suggestedReps: number;
  reasoning: string;
  confidence: 'high' | 'medium' | 'low';
}
