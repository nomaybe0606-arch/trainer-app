import {draftSlots} from './draftSlots.ts';
import type { WorkoutEditState } from './workoutEditSession';
export interface WorkoutRecovery<T> {
  editState?: WorkoutEditState;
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
    const value = JSON.parse(draftSlots.read(workoutRecoveryKey(trainerId,workoutId),localStorage) ?? 'null');
    return value?.dirty && Array.isArray(value.exercises) ? value : null;
  } catch { return null; }
}
export function saveWorkoutRecovery<T>(trainerId: string, workoutId: string, recovery: WorkoutRecovery<T>) {
  if (!trainerId || !workoutId) return false;
  try {
    const unsaved=recovery.dirty||Boolean(recovery.editState?.pending||recovery.editState?.conflict);
    // Confirmed data lives on the server; keep full bytes only while recovery is required.
    draftSlots.write(workoutRecoveryKey(trainerId,workoutId),JSON.stringify(unsaved?{...recovery,dirty:true}:{dirty:false}),localStorage);
    return true;
  } catch { return false; }
}

// Retain the previous local snapshot before an explicit user-approved server reload.
export function archiveWorkoutRecovery<T>(trainerId: string, workoutId: string, recovery: WorkoutRecovery<T>) {
  if (!trainerId || !workoutId) return false;
  try {
    localStorage.setItem('coachflowWorkoutRecoveryArchive:' + trainerId + ':' + workoutId + ':' + crypto.randomUUID(), JSON.stringify(recovery));
    return true;
  } catch { return false; }
}
