import { Buffer } from 'node:buffer';
import type { AiProvider, CandidateExercise, CandidateResponse, Goal, ProviderRequest, ProviderResult, ReasonCode } from './contracts.ts';
import { daysBetween, latestEvidence } from './context.ts';

const policies: Record<Goal,{sets:number;reps:number;rest:number}> = {
  strength:{sets:3,reps:5,rest:150},hypertrophy:{sets:3,reps:10,rest:90},fitness:{sets:2,reps:12,rest:60},
  return:{sets:2,reps:12,rest:90},beginner:{sets:2,reps:10,rest:90},
};
const round = (n:number) => Math.round(n*10_000)/10_000;
/** Deterministic fixture adapter, NOT a language model or a validated coaching algorithm. */
export class MockProvider implements AiProvider {
  readonly id = 'mock' as const;
  readonly model:string;
  constructor(model = 'mock-coach-v1') { this.model=model; }
  async generate(request: Readonly<ProviderRequest>, {signal}: {signal?:AbortSignal}): Promise<ProviderResult> {
    signal?.throwIfAborted();
    const text = request.message.text.toLowerCase();
    const reduceVolume = /объ[её]м|меньше подход|volume/.test(text);
    const deload = /легче|разгруз|deload/.test(text);
    if (request.kind === 'revise' && !reduceVolume && !deload) throw Error('Mock understands only reduced volume / lighter load; clarify the request');
    const output: CandidateResponse = {schemaVersion:'coachflow.ai/v1',drafts:request.targets.map(target => {
      const client = request.context.clients.find(c=>c.id===target.clientId)!;
      let exercises: CandidateExercise[];
      if (target.current) exercises = target.current.exercises.map(e => ({exerciseId:e.exerciseId,measurement:e.measurement,weightUnit:e.weightUnit,
        sets:structuredClone(e.sets),restSeconds:e.restSeconds,reasonCode:e.reasonCode,evidenceIds:[...e.evidenceIds]}));
      else {
        const policy = policies[client.goal];
        exercises = client.preferredExerciseIds.filter(id => {
          const ex = request.context.catalog.find(e=>e.id===id)!;
          return !client.excludedExerciseIds.includes(id) && client.availableEquipment.includes(ex.equipment);
        }).map(exerciseId => {
          const exercise = request.context.catalog.find(e=>e.id===exerciseId)!;
          const last = latestEvidence(request.context,client.id,exerciseId,target.date);
          const stale = last && daysBetween(last.date,target.date)>21;
          const progress = last && !stale && exercise.measurement==='reps' && (request.context.historyCounts[client.id]??0)>=3 && last.rpe!==null && last.rpe<=7 && last.weightKg!==null && last.weightKg>0 && last.reps===policy.reps;
          const reasonCode:ReasonCode = !last?'first_exposure':stale?'reduce_load':progress?'small_progression':'repeat_last_load';
          const weightKg = last?.weightKg==null?null:stale?round(last.weightKg*0.9):progress?round(last.weightKg*1.025):last.weightKg;
          const seconds = exercise.measurement==='time' ? round((last?.seconds??20)*(stale ? 0.9 : 1)) : null;
          return {exerciseId,measurement:exercise.measurement,weightUnit:client.preferredUnit,
            sets:Array.from({length:policy.sets},()=>({weightKg,reps:exercise.measurement==='reps'?policy.reps:null,seconds})),
            restSeconds:policy.rest,reasonCode,evidenceIds:last?[last.setId]:[]};
        });
      }
      if (reduceVolume) exercises.forEach(e=>{e.sets=e.sets.slice(0,Math.max(1,e.sets.length-1));});
      if (deload) exercises.forEach(e=>{
        const last=latestEvidence(request.context,client.id,e.exerciseId,target.date);
        // Base every revision on observed history, not a compounded conversion.
        e.reasonCode=last?'reduce_load':'first_exposure';
        e.sets=e.sets.map(s=>({...s,weightKg:last?.weightKg==null?null:round(last.weightKg*.9),seconds:s.seconds===null?null:round((last?.seconds??s.seconds)*.9)}));
      });
      return {draftId:target.draftId,clientId:target.clientId,date:target.date,exercises};
    })};
    return {output,model:this.model,usage:{inputTokens:Math.ceil(Buffer.byteLength(JSON.stringify(request),'utf8')/4),
      outputTokens:Math.ceil(Buffer.byteLength(JSON.stringify(output),'utf8')/4),source:'estimated'}};
  }
}
