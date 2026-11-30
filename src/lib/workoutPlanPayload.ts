import type {WorkoutPlanInput} from './workoutService';
/** Canonical M44 payload shared by the production command and the offline AI save transport. */
export function workoutPlanPayload(input:Pick<WorkoutPlanInput,'clientId'|'name'|'scheduledDate'|'scheduledTime'|'entries'|'templateId'>){
 return {measurement_version:1,template_id:input.templateId??null,client_id:input.clientId,name:input.name||'Новая тренировка',scheduled_date:input.scheduledDate,
 scheduled_time:input.scheduledTime?input.scheduledTime.substring(0,5)+':00':null,
 entries:input.entries.map(e=>({workout_exercise_id:e.workoutExerciseId??null,exercise_id:e.exercise.id,sets:e.sets,reps:e.measurementType==='time'?0:e.reps,rpe:e.rpe,rest_seconds:e.rest,weight:e.weight??null,weight_unit:e.weightUnit==='lb'?'lb':'kg',measurement_type:e.measurementType==='time'?'time':'reps',duration_seconds:e.durationSeconds??null,initial_sets:e.initialSets??null,clear_second:e.measurementClearConfirmed??false,group_id:e.groupId??null,group_slot_id:e.groupSlotId??null,group_order:e.groupOrder??null,continuation_index:e.continuationIndex??0,round_offset:e.roundOffset??0,group_rest_between_exercises_seconds:e.groupId?0:null,group_rest_between_rounds_seconds:e.groupId?90:null}))};
}
