import type { WorkoutDetail } from './workoutDetail';
import type { WorkoutRecovery } from './workoutRecovery';
import { measurementTypeOf, weightUnitOf, type ExerciseMeasurement } from './exerciseMeasurements';
interface SnapshotSet { id: string; set_number: number; weight: number|null; reps: number; duration_seconds?:number|null; rpe: number | null; variation_value: string | null; completed: boolean }
interface SnapshotExercise extends ExerciseMeasurement { exerciseName?: string; id: string; exerciseId: string; notes: string; sets: SnapshotSet[]; groupId?: string|null; groupSlotId?: string|null; groupOrder?: number|null; continuationIndex?: number; roundOffset?: number; restSeconds?: number }
export type WorkoutSaveSnapshot = Omit<WorkoutRecovery<SnapshotExercise>, 'dirty'>;
// Compare only persisted fields. History hints and UI expansion are not edits.
export function workoutSnapshotSignature(snapshot: WorkoutSaveSnapshot) {
  return JSON.stringify([snapshot.clientId,snapshot.name,snapshot.status,snapshot.scheduledDate,snapshot.scheduledTime?.substring(0,5)||null,
    snapshot.exercises.map(e=>[e.id,e.exerciseId,e.notes||'',e.groupId??null,e.groupSlotId??null,e.groupOrder??null,e.continuationIndex??0,e.roundOffset??0,e.restSeconds??90,weightUnitOf(e.weightUnit),measurementTypeOf(e.measurementType),
      e.sets.map(s=>[s.id,s.set_number,s.weight==null?null:Number(s.weight),Number(s.reps)||0,s.duration_seconds??null,s.rpe==null?null:Number(s.rpe),s.variation_value??null,s.completed])])]);
}
export function serverWorkoutSnapshot(detail: WorkoutDetail): WorkoutSaveSnapshot {
  return {clientId:detail.client_id,name:detail.name,status:detail.status,scheduledDate:detail.scheduled_date,scheduledTime:detail.scheduled_time,
    exercises:detail.workout_exercises.map(e=>({id:e.id,exerciseId:e.exercise_id,notes:e.notes??'',groupId:e.group_slot?.group_id??null,groupSlotId:e.group_slot_id,groupOrder:e.group_slot?.position??null,continuationIndex:e.continuation_index,roundOffset:e.round_offset,restSeconds:e.rest_seconds,weightUnit:weightUnitOf(e.weight_unit),measurementType:measurementTypeOf(e.measurement_type),
      sets:e.workout_exercise_sets.map(s=>({...s,weight:s.weight==null?null:Number(s.weight),duration_seconds:s.duration_seconds??null,rpe:s.rpe==null?null:Number(s.rpe)}))}))};
}
export function workoutSnapshotMatchesServer(snapshot: WorkoutSaveSnapshot, detail: WorkoutDetail) {
  return workoutSnapshotSignature(snapshot)===workoutSnapshotSignature(serverWorkoutSnapshot(detail));
}
