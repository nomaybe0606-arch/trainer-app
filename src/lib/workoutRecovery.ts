export interface WorkoutRecovery<T> {
  clientId: string;
  name: string;
  status: string;
  scheduledDate: string | null;
  scheduledTime: string | null;
  exercises: T[];
  dirty: boolean;
}
export const workoutRecoveryKey = (trainerId: string, workoutId: string) =>
  `coachflowWorkoutRecovery:${trainerId}:${workoutId}`;
export function loadWorkoutRecovery<T>(trainerId: string, workoutId: string): WorkoutRecovery<T> | null {
  try {
    const value = JSON.parse(localStorage.getItem(workoutRecoveryKey(trainerId,workoutId)) ?? 'null');
    return value?.dirty && Array.isArray(value.exercises) ? value : null;
  } catch { return null; }
}
export function saveWorkoutRecovery<T>(trainerId: string, workoutId: string, recovery: WorkoutRecovery<T>) {
  if (!trainerId || !workoutId) return false;
  try {
    localStorage.setItem(workoutRecoveryKey(trainerId,workoutId),JSON.stringify(recovery));
    return true;
  } catch { return false; }
}
