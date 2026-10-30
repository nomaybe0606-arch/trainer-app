import {draftSlots} from './draftSlots.ts';
import type { WorkoutBuilderDraft } from '../components/WorkoutBuilder';
type DraftStorage = Pick<Storage,'getItem'|'setItem'|'removeItem'>;
export const builderDraftKey = (trainerId: string, context: readonly (string | undefined)[]) =>
  'coachflowBuilderDraft:v1:' + trainerId + ':' + JSON.stringify(context.map(value=>value??''));
export function loadBuilderDraft(key: string, storage: DraftStorage = localStorage): WorkoutBuilderDraft | undefined {
  try {
    const envelope=JSON.parse(draftSlots.read(key,storage)??'null');
    const draft=envelope?.draft;
    if(envelope?.version!==1 || draft?.dirty!==true || !Array.isArray(draft.entries)
      || !draft.entries.every((entry: {tempId?:unknown;exercise?:{id?:unknown}})=>typeof entry?.tempId==='string'&&typeof entry.exercise?.id==='string')
      || !['selectedClientId','workoutName','workoutDate','workoutTime','templateName'].every(field=>typeof draft[field]==='string')) return undefined;
    return draft as WorkoutBuilderDraft;
  } catch { return undefined; }
}
export function storeBuilderDraft(key: string, draft: WorkoutBuilderDraft, storage: DraftStorage = localStorage) {
  try {
    if(!draft.dirty){draftSlots.clear(key,storage);return true;}
    const {selectedClientId,workoutName,workoutDate,workoutTime,entries,templateName,dirty,expanded,serverUpdatedAt,editState}=draft;
    draftSlots.write(key,JSON.stringify({version:1,draft:{selectedClientId,workoutName,workoutDate,workoutTime,entries,templateName,dirty,expanded,serverUpdatedAt,editState}}),storage);
    return true;
  } catch { return false; }
}

export function clearBuilderDraft(key: string, storage: DraftStorage = localStorage) {
  try { draftSlots.clear(key,storage); return true; } catch { return false; }
}
