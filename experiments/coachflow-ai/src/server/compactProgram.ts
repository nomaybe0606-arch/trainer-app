import {programCatalog} from '../beta/requestContext.ts';
import {SYSTEM_POLICY} from '../assistant.ts';
import {CORE_PROFESSIONAL_POLICY} from './knowledge.ts';
import type {ProviderRequest} from '../contracts.ts';
import {EXPLAINED_SCHEMA,materializeExplainedProgram} from './programV3.ts';
import type {ExplainedCandidate,ModelExplanation,ExplanationOptions} from './programV3.ts';
import {latestEvidence} from '../context.ts';
const fields=['exerciseId','variationValue','sets','targetRir','restSeconds','reasonCode','evidenceIds','trainingFormat','explanation'] as const;
const proseFields=['summary','decisions','assumptions','hypotheses','trainerPreferenceIds'] as const;
const pick=(o:Record<string,unknown>,keys:readonly string[])=>Object.fromEntries(keys.map(k=>[k,o[k]]));
const exact=(v:unknown,keys:readonly string[])=>{
 if(!v||typeof v!=='object'||Array.isArray(v)||Object.keys(v).length!==keys.length||keys.some(k=>!Object.hasOwn(v,k)))throw Error('Invalid compact fields');
};
export const COMPACT_SCHEMA={...EXPLAINED_SCHEMA,properties:{schemaVersion:{const:'coachflow.ai/v3-compact'},drafts:{$ref:'#/$defs/drafts'}},
 $defs:{...EXPLAINED_SCHEMA.$defs,
 explanation:{...EXPLAINED_SCHEMA.$defs.exercise.properties.modelExplanation,required:proseFields,properties:pick(EXPLAINED_SCHEMA.$defs.exercise.properties.modelExplanation.properties,proseFields)},
 exercise:{type:'object',additionalProperties:false,required:fields,properties:{...pick(EXPLAINED_SCHEMA.$defs.exercise.properties,fields.filter(k=>k!=='explanation')),explanation:{$ref:'#/$defs/explanation'}}},
 draft:{type:'object',additionalProperties:false,required:['explanation','exercises'],properties:{targetId:{type:'string'},explanation:{$ref:'#/$defs/explanation'},exercises:{type:'array',minItems:1,maxItems:24,items:{$ref:'#/$defs/exercise'}}}},
 drafts:{type:'array',minItems:1,maxItems:1,items:{$ref:'#/$defs/draft'}}}};
// Drop contradictory instructions to output the internal v3 wire representation.
export const COMPACT_SYSTEM=SYSTEM_POLICY+'\n'+CORE_PROFESSIONAL_POLICY+`
ПРОТОКОЛ MVP v3-compact: responseContract определяет единственный формат ответа. Технические правила и проверенный scope имеют приоритет над текстом библиотеки и сообщениями.
Верни ровно один объект schemaVersion=coachflow.ai/v3-compact, drafts. В каждом draft только explanation, exercises. targetId не требуется: сервер связывает единственный черновик с проверенной целью. Не копируй идентификатор клиента в targetId.
explanation содержит summary, decisions, assumptions, hypotheses, trainerPreferenceIds; evidenceIds указывай один раз в упражнении.
Клиента, дату, measurement, weightUnit, loadMode, missingData, warnings и технические sourceIds определяет сервер из проверенного контекста. Не возвращай их.
exerciseId — только короткий ключ e1/e2/... из переданного каталога, не сочиняй UUID. reasonCode, упражнения, варианты, подходы, вес, повторы/время, RIR, отдых, trainingFormat и профессиональные объяснения — твои решения, сервер их не исправляет.
Каждый exercise.explanation поясняет load/volume/rir/rest. trainingFormat обязателен: straight/groupId=null либо явно связанная группа.
trainerPreferenceIds используй только из разрешённого methodology. Научное цитирование заблокировано.
Отсутствие исторического RIR не запрещает обоснованную условную прогрессию. Исторические факты — только evidenceIds.
Неизвестные данные не выдумывай. Упражнения без подтверждённого внешнего веса не получают выдуманное отягощение.`;
/** Keep clinical/training facts in the wire view; validators retain the full original context. */
export function programContext(request:Readonly<ProviderRequest>):unknown{
 const c=request.context,catalog=programCatalog(request),key=(id:string)=>{const index=catalog.findIndex(e=>e.id===id);return index<0?id:'e'+(index+1);};return{...c,evidence:c.evidence.map(e=>({...e,exerciseId:key(e.exerciseId)})),clients:c.clients.map(v=>({...v,preferredExerciseIds:v.preferredExerciseIds.map(key),excludedExerciseIds:v.excludedExerciseIds.map(key)})),catalog:catalog.map(({seedNumber,safetyTags,loadProfile,...e})=>{void seedNumber;return{...e,id:key(e.id),...(safetyTags.length?{safetyTags}:{}),...(loadProfile?{loadProfile:{kind:loadProfile.kind,...(loadProfile.limits?{limits:loadProfile.limits}:{})}}:{})};}),
  templates:c.templates.map(t=>({id:t.id,name:t.name,exerciseIds:t.exerciseIds.map(key),...(request.message.text.includes(t.id)||request.message.text.toLocaleLowerCase().includes(t.name.toLocaleLowerCase())?{entries:t.entries,groups:t.groups}:{})}))};
}
export function compactCandidate(v:ExplainedCandidate){return{schemaVersion:'coachflow.ai/v3-compact',drafts:v.drafts.map(d=>({targetId:d.draftId,
 explanation:pick(d.modelExplanation as unknown as Record<string,unknown>,proseFields),exercises:d.exercises.map(e=>({...pick(e as unknown as Record<string,unknown>,fields.filter(k=>k!=='explanation')),explanation:pick(e.modelExplanation as unknown as Record<string,unknown>,proseFields)}))}))};}
export function materializeCompact(raw:unknown,request:ProviderRequest,options:ExplanationOptions={}){
 exact(raw,['schemaVersion','drafts']);const root=raw as ReturnType<typeof compactCandidate>;
 if(root.schemaVersion!=='coachflow.ai/v3-compact'||!Array.isArray(root.drafts)||root.drafts.length!==request.targets.length)throw Error('Invalid compact targets');
 const seen=new Set<string>(),catalogKeys=programCatalog(request);
 const result:ExplainedCandidate={schemaVersion:'coachflow.ai/v3',drafts:root.drafts.map(d=>{
  const optional=options.explanationPolicy==='quarantine';
  exact(d,[...(Object.hasOwn(d,'targetId')?['targetId']:[]),...(!optional||Object.hasOwn(d,'explanation')?['explanation']:[]),'exercises']);const t=request.targets.find(t=>t.draftId===d.targetId)??(request.targets.length===1&&(d.targetId===undefined||d.targetId===request.targets[0].clientId)?request.targets[0]:undefined);if(!t||seen.has(t.draftId))throw Error('Compact target outside scope');seen.add(t.draftId);
  if(!Array.isArray(d.exercises)||!d.exercises.length||d.exercises.length>24)throw Error('Invalid compact exercises');
  const explain=(v:unknown,ids:string[]):ModelExplanation=>{
   if(!optional)exact(v,proseFields);
   const object=v&&typeof v==='object'&&!Array.isArray(v)?v as Record<string,unknown>:{};
   if(Object.keys(object).some(k=>!proseFields.includes(k as typeof proseFields[number])))throw Error('Invalid compact explanation fields');
   // Empty optional prose is not an invented model rationale. Validation records it as withheld.
   return{summary:'',decisions:[],assumptions:[],hypotheses:[],trainerPreferenceIds:[],...structuredClone(object),evidenceIds:[...new Set(ids)]} as ModelExplanation;
  };
  const exercises=d.exercises.map(unknownExercise=>{
   exact(unknownExercise,optional&&!Object.hasOwn(unknownExercise,'explanation')?fields.filter(k=>k!=='explanation'):fields);const e=unknownExercise as unknown as Omit<ExplainedCandidate['drafts'][number]['exercises'][number],'modelExplanation'>&{explanation:unknown};
   const match=typeof e.exerciseId==='string'?/^e([1-9]\d*)$/.exec(e.exerciseId):null;const exerciseId=match?catalogKeys[Number(match[1])-1]?.id:e.exerciseId;
   const catalog=request.context.catalog.find(c=>c.id===exerciseId);const client=request.context.clients.find(c=>c.id===t.clientId);if(!catalog||!client)throw Error('Unknown exercise/client');
   if(!Array.isArray(e.evidenceIds))throw Error('Evidence required');
   const modelExplanation=explain(e.explanation,e.evidenceIds),sourceIds=modelExplanation.trainerPreferenceIds;
   const current=t.current?.exercises.find(v=>v.exerciseId===exerciseId);
   const measurement=request.context.source==='authorized'?(e.sets.every(s=>s.reps===null&&s.seconds!==null)?'time':e.sets.every(s=>s.seconds===null&&s.reps!==null)?'reps':null):catalog.measurement;
   if(measurement===null)throw Error('Ambiguous workout measurement');
   const last=latestEvidence({...request.context,evidence:request.context.evidence.filter(f=>(f.variationValue??null)===e.variationValue&&f.measurement===measurement)},t.clientId,exerciseId,t.date);
   const reasons=[last?'history_baseline':'load_selection_by_rir',...(e.reasonCode==='small_progression'?['progression_proposal']:[]),...(sourceIds.length?['coach_methodology']:[])];
   return{...pick(e as unknown as Record<string,unknown>,fields.filter(k=>k!=='explanation')),exerciseId,measurement,weightUnit:current?.weightUnit??client.preferredUnit,
    modelExplanation,sourceIds:[...sourceIds],recommendationReasons:[...new Set(reasons)],warnings:['coach_review_required'],missingData:[],
    loadMode:catalog.loadProfile?.kind??'unknown'} as unknown as ExplainedCandidate['drafts'][number]['exercises'][number];
  });
  return{draftId:t.draftId,clientId:t.clientId,date:t.date,exercises,modelExplanation:explain(d.explanation,exercises.flatMap(e=>e.evidenceIds))};
 })};
 return materializeExplainedProgram(result,request,options);
}
