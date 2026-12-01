import type { CandidateResponse, DraftExercise, Evidence, ProviderRequest, WorkoutDraft } from '../contracts.ts';
import { latestEvidence } from '../context.ts';
import { materializeDrafts, validateResponse } from '../validation.ts';
import { RESPONSE_SCHEMA } from '../responseSchema.ts';
import { reviewPrescriptions } from './prescriptionReview.ts';
import type { PrescriptionReview } from './prescriptionReview.ts';

export const RECOMMENDATION_REASONS=['history_baseline','load_selection_by_rir','progression_proposal','client_constraint','time_budget','coach_methodology','professional_source','expert_example'] as const;
export const WARNING_CODES=['coach_review_required','no_exercise_history','sparse_history','stale_history','constraint_review'] as const;
export const MISSING_CODES=['working_weight','historical_rir','variation','methodology','professional_sources'] as const;
type Variation = 'narrow'|'medium'|'wide'|null;
type BaseExercise = CandidateResponse['drafts'][number]['exercises'][number];
export interface ProgramExercise extends BaseExercise {
  variationValue: Variation; targetRir: number|null; recommendationReasons: string[];
  warnings: string[]; missingData: string[]; sourceIds: string[];
}
export interface ProgramCandidate { schemaVersion:'coachflow.ai/v2'; drafts: Array<{draftId:string;clientId:string;date:string;exercises:ProgramExercise[]}> }
export interface ProgramDraftExercise extends DraftExercise {
  variationValue: Variation; targetRir:number|null; recommendationReasons:string[];
  recommendationExplanation:string; historicalExplanation:string; missingData:string[];
  professionalSources:Array<{id:string;version:string;source:string}>;
  methodologySources:Array<{id:string;version:string;source:string}>;
  expertExampleSources:Array<{id:string;version:string;source:string}>;
}
export interface ProgramDraft extends WorkoutDraft { schemaVersion:'coachflow.ai/v2'; exercises:ProgramDraftExercise[]; prescriptionReview?:PrescriptionReview }
const enumArray=(values: readonly string[])=>({type:'array',maxItems:16,uniqueItems:true,items:{enum:values}});
export const PROGRAM_SCHEMA = {
  ...RESPONSE_SCHEMA,properties:{...RESPONSE_SCHEMA.properties,schemaVersion:{const:'coachflow.ai/v2'}},
  $defs:{...RESPONSE_SCHEMA.$defs,exercise:{...RESPONSE_SCHEMA.$defs.exercise,
    required:[...RESPONSE_SCHEMA.$defs.exercise.required,'variationValue','targetRir','recommendationReasons','warnings','missingData','sourceIds'],
    properties:{...RESPONSE_SCHEMA.$defs.exercise.properties,evidenceIds:{type:'array',maxItems:24,uniqueItems:true,items:{type:'string'}},
      variationValue:{enum:[null,'narrow','medium','wide']},targetRir:{type:['number','null'],minimum:0,maximum:10},
      recommendationReasons:enumArray(RECOMMENDATION_REASONS),warnings:enumArray(WARNING_CODES),missingData:enumArray(MISSING_CODES),
      sourceIds:{type:'array',maxItems:16,uniqueItems:true,items:{type:'string'}}}}},
} as const;
function exact(value:unknown, keys:string[]): asserts value is Record<string,unknown> {
  if(value===null||typeof value!=='object'||Array.isArray(value)||![Object.prototype,null].includes(Object.getPrototypeOf(value))
    ||Object.values(Object.getOwnPropertyDescriptors(value)).some(d=>!('value'in d))
    ||Object.keys(value).length!==keys.length||keys.some(k=>!Object.hasOwn(value,k)))throw Error('Invalid v2 response fields');
}
function strings(value:unknown,allowed?:readonly string[],maximum=16): asserts value is string[] {
  if(!Array.isArray(value)||value.length>maximum||new Set(value).size!==value.length||value.some(v=>typeof v!=='string'||allowed&&!allowed.includes(v)))throw Error('Invalid v2 references/codes');
}
const exKeys=[...RESPONSE_SCHEMA.$defs.exercise.required,'variationValue','targetRir','recommendationReasons','warnings','missingData','sourceIds'];
export function materializeProgram(raw:unknown, request:ProviderRequest):ProgramDraft[] {
  exact(raw,['schemaVersion','drafts']);
  if(raw.schemaVersion!=='coachflow.ai/v2'||!Array.isArray(raw.drafts)||raw.drafts.length!==request.targets.length)throw Error('Invalid v2 target coverage');
  const sourceBlocks=request.contextBlocks??[];
  const references=sourceBlocks.flatMap(b=>b.available?b.references:[]);
  for(const d of raw.drafts) {
    exact(d,['draftId','clientId','date','exercises']);
    if(!Array.isArray(d.exercises)||!d.exercises.length||d.exercises.length>24)throw Error('Invalid v2 exercises');
    for(const e of d.exercises) {
      exact(e,exKeys);
      if(![null,'narrow','medium','wide'].includes(e.variationValue as Variation))throw Error('Invalid exercise variation');
      const catalog=request.context.catalog.find(c=>c.id===e.exerciseId);
      if(catalog?.variationType==='none'&&e.variationValue!==null)throw Error('Variation unsupported by catalog');
      if(e.targetRir!==null&&(typeof e.targetRir!=='number'||!Number.isFinite(e.targetRir)||e.targetRir<0||e.targetRir>10))throw Error('Invalid target RIR');
      strings(e.evidenceIds,undefined,24);strings(e.recommendationReasons,RECOMMENDATION_REASONS);strings(e.warnings,WARNING_CODES);strings(e.missingData,MISSING_CODES);strings(e.sourceIds);
      if(e.sourceIds.some(id=>!references.some(r=>r.id===id)))throw Error('Invented professional/methodology source');
      const sourceIds=e.sourceIds;
      for(const[kind,code]of [['knowledge','professional_source'],['methodology','coach_methodology'],['examples','expert_example']] as const)
        if(e.recommendationReasons.includes(code)&&!sourceBlocks.some(b=>b.kind===kind&&b.available&&b.references.some(r=>sourceIds.includes(r.id))))throw Error('Rationale lacks a source');
      for(const id of e.evidenceIds)if(!request.context.evidence.some(v=>v.setId===id&&v.clientId===d.clientId&&v.exerciseId===e.exerciseId
        &&v.measurement===e.measurement&&v.date<(d.date as string)&&(v.variationValue??null)===e.variationValue))throw Error('Invented or mismatched historical evidence');
    }
  }
  const candidate=structuredClone(raw) as unknown as ProgramCandidate;
  const entries=new Map(candidate.drafts.flatMap(d=>d.exercises.map(e=>[`${d.clientId}:${e.exerciseId}`,e] as const)));
  const filtered:ProviderRequest={...request,context:{...request.context,evidence:request.context.evidence.filter(v=>{
    const entry=entries.get(`${v.clientId}:${v.exerciseId}`);return entry&&v.measurement===entry.measurement&&(v.variationValue??null)===entry.variationValue;
  })}};
  // Reuse the existing identity, catalog, equipment, units, kg, sets and evidence validators.
  const projection:CandidateResponse={schemaVersion:'coachflow.ai/v1',drafts:candidate.drafts.map(d=>({...d,exercises:d.exercises.map(e=>{
    const last=latestEvidence(filtered.context,d.clientId,e.exerciseId,d.date);
    if(last&&!e.evidenceIds.includes(last.setId))throw Error('Latest eligible history must be included');
    return{exerciseId:e.exerciseId,measurement:e.measurement,weightUnit:e.weightUnit,sets:e.sets,restSeconds:e.restSeconds,
      reasonCode:e.reasonCode,evidenceIds:last?[last.setId]:[]};
  })}))};
  const base=materializeDrafts(validateResponse(projection,filtered,{allowProgressionRepChange:true}),filtered);
  const drafts:ProgramDraft[]=base.map(d=>({...d,schemaVersion:'coachflow.ai/v2',exercises:d.exercises.map((e,i)=>{
    const v=candidate.drafts.find(c=>c.draftId===d.id)!.exercises[i];
    const facts=v.evidenceIds.map(id=>request.context.evidence.find(p=>p.setId===id)!) as Evidence[];
    const missing=new Set(v.missingData);
    if(!facts.length||facts.every(f=>f.weightKg===null))missing.add('working_weight');
    if(!facts.length||facts.some(f=>f.rir===undefined||f.rir===null))missing.add('historical_rir');
    if(v.variationValue===null&&request.context.catalog.find(c=>c.id===v.exerciseId)?.variationType!=='none')missing.add('variation');
    if(!sourceBlocks.some(b=>b.kind==='knowledge'&&b.available&&b.references.length))missing.add('professional_sources');
    if(!sourceBlocks.some(b=>b.kind==='methodology'&&b.available))missing.add('methodology');
    return{...e,explanation:'Назначение является рекомендацией и требует проверки тренером.',variationValue:v.variationValue,targetRir:v.targetRir,recommendationReasons:v.recommendationReasons,
      recommendationExplanation:`Рекомендация: ${v.reasonCode}; ${v.recommendationReasons.join(', ')||'проверка тренером'}. Целевой RIR: ${v.targetRir??'не задан'}.`,
      historicalExplanation:facts.length?`Подтверждённые подходы: ${facts.map(f=>f.setId).join(', ')}.`:'Подтверждённых результатов для этой вариации нет.',
      historyEvidence:structuredClone(facts),missingData:[...missing],
      professionalSources:sourceBlocks.filter(b=>b.kind==='knowledge').flatMap(b=>b.references).filter(r=>v.sourceIds.includes(r.id)),
      methodologySources:sourceBlocks.filter(b=>b.kind==='methodology').flatMap(b=>b.references).filter(r=>v.sourceIds.includes(r.id)),
      expertExampleSources:sourceBlocks.filter(b=>b.kind==='examples').flatMap(b=>b.references).filter(r=>v.sourceIds.includes(r.id)),
      warnings:[...e.warnings,...v.warnings.map(code=>({code,message:`Проверка тренером: ${code}`}))]};
  })}));
  for(const draft of drafts)draft.prescriptionReview=reviewPrescriptions(draft,request);
  return drafts;
}
