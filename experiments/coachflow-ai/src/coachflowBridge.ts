import type { WorkoutPlanInput, WorkoutPlanEntryInput } from '../../../src/lib/workoutService.ts';
import type { WorkoutDraft } from './contracts.ts';
import type { ProgramDraft } from './server/program.ts';
import type { ExplainedDraft } from './server/programV3.ts';
import { assertPrescriptionPreviewAllowed } from './server/prescriptionReview.ts';

/** Structural compatibility only. This module imports NO production runtime code. */
function preview(draft:WorkoutDraft,reviewConfirmed=false):{
  persisted:false; requiresCoachReview:true;
  plan:Pick<WorkoutPlanInput,'clientId'|'name'|'scheduledDate'|'scheduledTime'|'entries'>;
  aiMetadata?:ProgramDraft|ExplainedDraft;
} {
  const rich=draft.schemaVersion==='coachflow.ai/v3'?draft as ExplainedDraft:draft.schemaVersion==='coachflow.ai/v2'?draft as ProgramDraft:undefined;
  if(rich&&!reviewConfirmed)assertPrescriptionPreviewAllowed(rich);
  if(rich&&rich.exercises.some(e=>e.targetRir===undefined||e.variationValue===undefined))throw Error('Validated v2 metadata required');
  const entries:WorkoutPlanEntryInput[]=draft.exercises.map(exercise=>{
    const first=exercise.sets[0];
    return{exercise:{id:exercise.exerciseId},sets:exercise.sets.length,reps:first.reps??0,rpe:null,
      rest:exercise.restSeconds,weight:first.weightKg,weightUnit:exercise.weightUnit,
      measurementType:exercise.measurement,durationSeconds:first.seconds,
      // These are NEW proposed prescriptions, never completed historical sets.
      initialSets:exercise.sets.map(set=>({weight:set.weightKg,reps:set.reps??0,duration_seconds:set.seconds,rpe:null,
        variation_value:rich?.exercises.find(e=>e.exerciseId===exercise.exerciseId)?.variationValue??null}))};
  });
  return{persisted:false,requiresCoachReview:true,plan:{clientId:draft.clientId,name:draft.title,scheduledDate:draft.date,scheduledTime:null,entries},
    ...(rich?{aiMetadata:structuredClone(rich)}:{})};
}

export function toCoachFlowPreview(draft:WorkoutDraft){return preview(draft);}
/** Only a server-side explicit confirmation of this exact draft revision can use this path. */
export function toCoachFlowReviewedPreview(draft:WorkoutDraft,approval:{draftId:string;revision:number}){
 if(approval.draftId!==draft.id||approval.revision!==draft.revision)throw Error('Review approval does not match draft');
 return preview(draft,true);
}
