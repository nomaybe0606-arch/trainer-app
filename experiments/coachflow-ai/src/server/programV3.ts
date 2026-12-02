import type { ProviderRequest } from '../contracts.ts';
import { createFixtures } from '../fixtures.ts';
import { SERVER_SYSTEM } from './context.ts';
import { PROGRAM_SCHEMA, materializeProgram } from './program.ts';
import type { ProgramCandidate, ProgramDraft, ProgramDraftExercise, ProgramExercise } from './program.ts';
import { reviewPrescriptions } from './prescriptionReview.ts';

export const ASPECTS = ['selection', 'load', 'volume', 'rir', 'rest', 'variation'] as const;
export interface ModelExplanation {
  summary: string;
  decisions: Array<{aspects: Array<typeof ASPECTS[number]>; text: string}>;
  evidenceIds: string[]; assumptions: string[]; hypotheses: string[]; trainerPreferenceIds: string[];
}
export interface ExplainedExercise extends ProgramExercise {
  modelExplanation: ModelExplanation;
  loadMode: 'external' | 'bodyweight' | 'assisted' | 'unknown';
  trainingFormat: {kind: 'straight' | 'superset' | 'circuit'; groupId: string | null};
}
export interface ExplanationValidation {status: 'withheld'; reason: string}
export interface ExplanationOptions {explanationPolicy?: 'strict' | 'quarantine'}
export interface ExplainedCandidate {
  schemaVersion: 'coachflow.ai/v3';
  drafts: Array<{draftId: string; clientId: string; date: string; modelExplanation: ModelExplanation; exercises: ExplainedExercise[]}>;
}
export interface ExplainedDraftExercise extends ProgramDraftExercise {
  modelExplanation: ModelExplanation; explanationOrigin: 'model' | 'stored';
  explanationValidation?: ExplanationValidation;
  loadMode: ExplainedExercise['loadMode']; trainingFormat: ExplainedExercise['trainingFormat'];
}
export interface ExplainedDraft extends Omit<ProgramDraft, 'schemaVersion' | 'exercises'> {
  schemaVersion: 'coachflow.ai/v3'; modelExplanation: ModelExplanation; explanationOrigin: 'model' | 'stored'; exercises: ExplainedDraftExercise[];
  explanationValidation?: ExplanationValidation;
}
const text = {type: 'string', minLength: 1, maxLength: 1000} as const;
const ids = {type: 'array', maxItems: 24, uniqueItems: true, items: {type: 'string'}} as const;
const texts = {type: 'array', maxItems: 6, uniqueItems: true, items: {...text, maxLength: 400}} as const;
export const EXPLANATION_SCHEMA = {type: 'object', additionalProperties: false,
  required: ['summary', 'decisions', 'evidenceIds', 'assumptions', 'hypotheses', 'trainerPreferenceIds'],
  properties: {summary: text, evidenceIds: ids, assumptions: texts, hypotheses: texts, trainerPreferenceIds: ids,
    decisions: {type: 'array', maxItems: 8, items: {type: 'object', additionalProperties: false, required: ['aspects', 'text'],
      properties: {aspects: {type: 'array', minItems: 1, maxItems: 6, uniqueItems: true, items: {enum: ASPECTS}}, text: {...text, maxLength: 800}}}}}} as const;
export const EXPLAINED_SCHEMA = {...PROGRAM_SCHEMA, properties: {...PROGRAM_SCHEMA.properties, schemaVersion: {const: 'coachflow.ai/v3'}},
  $defs: {...PROGRAM_SCHEMA.$defs,
    draft: {...PROGRAM_SCHEMA.$defs.draft, required: [...PROGRAM_SCHEMA.$defs.draft.required, 'modelExplanation'],
      properties: {...PROGRAM_SCHEMA.$defs.draft.properties, modelExplanation: EXPLANATION_SCHEMA}},
    exercise: {...PROGRAM_SCHEMA.$defs.exercise,
      required: [...PROGRAM_SCHEMA.$defs.exercise.required, 'modelExplanation', 'loadMode', 'trainingFormat'],
      properties: {...PROGRAM_SCHEMA.$defs.exercise.properties, modelExplanation: EXPLANATION_SCHEMA,
        loadMode: {enum: ['external', 'bodyweight', 'assisted', 'unknown']},
        trainingFormat: {type: 'object', additionalProperties: false, required: ['kind', 'groupId'],
          properties: {kind: {enum: ['straight', 'superset', 'circuit']}, groupId: {type: ['string', 'null'], minLength: 1, maxLength: 64}}}}}}} as const;

export const EXPLAINED_SYSTEM_V1 = SERVER_SYSTEM.replaceAll('coachflow.ai/v2', 'coachflow.ai/v3') + `
ОБЪЯСНЕНИЯ v3:
Верни modelExplanation для всей тренировки и каждого упражнения; это твои собственные краткие пояснения, не цепочка внутренних рассуждений.
summary — профессиональная рекомендация. decisions — значимые решения по аспектам load/volume/rir/rest; можно объединять аспекты в одном пояснении, не объясняй каждый подход.
Исторические факты не пересказывай свободным текстом: только evidenceIds. Числа в тексте могут относиться только к новому назначению; историю покажет сервер отдельно.
Не утверждай прошлые результаты, самочувствие или предпочитаемый стиль тренера без источника. assumptions — явно условные допущения, hypotheses — непроверенные гипотезы.
trainerPreferenceIds — только ссылки из авторизованного methodology-блока. При его отсутствии массив пуст. Не подменяй предпочтения тренера своими рекомендациями.
Научные цитаты заблокированы: не вставляй URL, DOI, PMID, библиографические цитаты или ссылки на knowledge в sourceIds.
loadMode=bodyweight означает отсутствие внешнего отягощения; weightKg=null не превращай в ноль. Применимость собственного веса подтверждается loadProfile каталога.
trainingFormat связывает упражнения суперсета/круга через groupId. straight требует groupId=null. Нулевой отдых допустим, объясни его связь с форматом.
Пределы оборудования и шаг веса не придумывай. RPE не является измеренным RIR без явно подтверждённой шкалы.
Если объяснение недоступно, не заполняй его серверным шаблоном; неполный v3 будет отклонён.`;

export const EXPLAINED_SYSTEM_REVISION = 'v3-framing-r2';
export const EXPLAINED_SYSTEM = EXPLAINED_SYSTEM_V1 + `
УТОЧНЕНИЯ ТЕХНИЧЕСКОГО КОНТРАКТА v3 (framing-r2):
Выведи ровно один корневой JSON-объект по responseContract. drafts — его массив; не добавляй внешние массивы, второй документ, Markdown или текст вне объекта.
Останови вывод сразу после завершения корневого объекта. Сверь вложенность и все required поля перед ответом.
В ответе используй exerciseId, без добавления поля name: название уже есть в каталоге и будет показано сервером.
В каждом упражнении обязательны loadMode и trainingFormat, включая обычные подходы: kind=straight, groupId=null.
Каждое упражнение должно иметь пояснения аспектов load, volume, rir, rest. Для собственного веса/времени тоже поясни отсутствие внешнего отягощения и решение не назначать численный RIR; аспекты не пропускай.
Неизвестный исторический RIR оставляй неизвестным. Целевой RIR — отдельная новая рекомендация и может быть указан.
Отсутствие исторического RIR само по себе НЕ запрещает прогрессию. Допустимо обоснованное условное увеличение нагрузки по истории конкретного упражнения, динамике повторений, технике, ограничениям и указаниям тренера.
Такое увеличение не является подтверждённой готовностью клиента: явно укажи условия проверки, целевой запас и действия при несоответствии. Не повышай вес автоматически только из-за даты новой тренировки.
Утверждения о прошлых результатах передавай evidenceIds, условия новой работы — assumptions, непроверенные предположения — hypotheses.
Числа в профессиональном пояснении относятся к новому назначению либо к переданным sessionConstraints этого клиента; допустим также проверяемый остаток времени как общий бюджет минус разминка. Исторические числа не пересказывай как свободные факты.`;

function exact(value: unknown, keys: readonly string[]): asserts value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value) || ![Object.prototype, null].includes(Object.getPrototypeOf(value))
    || Object.values(Object.getOwnPropertyDescriptors(value)).some(d => !('value' in d))
    || Object.keys(value).length !== keys.length || keys.some(k => !Object.hasOwn(value, k))) throw Error('Invalid v3 fields');
}
function stringList(value: unknown, limit = 24): asserts value is string[] {
  if (!Array.isArray(value) || value.length > limit || new Set(value).size !== value.length || value.some(v => typeof v !== 'string' || !v.trim())) throw Error('Invalid explanation list');
}
export function assertNarrativeProvenance(value:string){
  if (/https?:|www\.|doi\b|pmid\b|10\.\d{4,9}\/|\[\d+\]|(?:согласно|исследовани[ея].*показ|et\s+al\b)/iu.test(value)) throw Error('Scientific citations blocked in narrative');
  // Conservative lexical guard, not a semantic proof. Facts are never accepted as narrative evidence.
  // "Прекратить подход раньше, если ..." describes the new prescription, not past history.
  // Exempt only this bounded instruction; historical assertions elsewhere still run through the guard.
  const historicalText = value.replace(/(?<!\p{L})(?:прекрати(?:ть|те)|останови(?:ть|те)|заверши(?:ть|те))\s+подход\s+раньше(?=\s*[,;:]?\s*(?:если|при)(?!\p{L}))/giu, 'условно завершить подход').replace(/(?<!\p{L})(?:рассматривать|рассматривайте|выбрать|выберите)\s+(?:только\s+)?ранее\s+переносимые\s+движения(?!\p{L})/giu,'рассматривать переносимые движения');
  if (/(?<!\p{L})(?:раньше|ранее)(?!\p{L})|в\s+прошл|прошл(?:ой|ом|ую)\s+трен|выполн(?:ял|ил|ено|ены)|поднимал|достиг|(?:клиент|он|она)\s+(?:был|была|спал|спала|чувств)|\b(?:previously|performed|completed|lifted|achieved|slept)\b|\d{4}-\d{2}-\d{2}/iu.test(historicalText)) throw Error('Historical claims must use evidenceIds, not narrative');
}
export function validateV3Narrative(value: unknown, numbers: Set<number>, maximum: number): asserts value is string {
  if (typeof value !== 'string' || !value.trim() || value.length > maximum || [...value].some(c => c.charCodeAt(0) < 32 && !['\n', '\r', '\t'].includes(c))) throw Error('Invalid model narrative');
  assertNarrativeProvenance(value);
  for (const match of value.matchAll(/\d+(?:[.,]\d+)?/g)) if (!numbers.has(Number(match[0].replace(',', '.')))) throw Error('Ungrounded numeric narrative claim');
}
export function validateModelExplanation(value: unknown, request: ProviderRequest, evidenceIds: string[], exercises: ProgramExercise[], exerciseLevel: boolean, clientId?:string): asserts value is ModelExplanation {
  exact(value, EXPLANATION_SCHEMA.required);
  stringList(value.evidenceIds);stringList(value.assumptions, 6);stringList(value.hypotheses, 6);stringList(value.trainerPreferenceIds);
  if (value.evidenceIds.some(id => !evidenceIds.includes(id))) throw Error('Invented/out-of-scope explanation evidence');
  const methodology = request.contextBlocks?.filter(b => b.kind === 'methodology' && b.available).flatMap(b => b.references) ?? [];
  if (value.trainerPreferenceIds.some(id => !methodology.some(r => r.id === id))) throw Error('Invented trainer preference');
  const numbers = new Set(exercises.flatMap(e => [e.sets.length, e.restSeconds, e.targetRir, ...e.sets.flatMap(s => [s.weightKg, s.reps, s.seconds])]).filter(v => v !== null));
  for(const c of request.context.sessionConstraints??[]){
    if(!request.targets.some(t=>t.clientId===c.clientId)||clientId&&c.clientId!==clientId)continue;
    if(!c.source?.trim()||!c.version?.trim()||!Number.isFinite(c.timeBudgetMinutes)||c.timeBudgetMinutes<=0
      ||!Number.isFinite(c.warmupMinutes)||c.warmupMinutes<0||c.warmupMinutes>c.timeBudgetMinutes)throw Error('Invalid session constraints provenance or values');
    numbers.add(c.timeBudgetMinutes);numbers.add(c.warmupMinutes);numbers.add(c.timeBudgetMinutes-c.warmupMinutes);
  }
  validateV3Narrative(value.summary, numbers, 1000);
  for (const s of [...value.assumptions, ...value.hypotheses]) validateV3Narrative(s, numbers, 400);
  if (!Array.isArray(value.decisions) || value.decisions.length > 8) throw Error('Invalid explanation decisions');
  const aspects = new Set<string>();
  for (const d of value.decisions) {
    exact(d, ['aspects', 'text']); stringList(d.aspects, 6);
    if (!d.aspects.length || d.aspects.some(a => !ASPECTS.includes(a as typeof ASPECTS[number]))) throw Error('Invalid decision aspect');
    d.aspects.forEach(a => aspects.add(a)); validateV3Narrative(d.text, numbers, 800);
  }
  const prose=[value.summary,...value.decisions.map(d=>d.text),...value.assumptions,...value.hypotheses].join('\n');
  if(!value.trainerPreferenceIds.length&&/тренер\S*\s+предпочит|ваш\S*\s+методолог|\bcoach\S*\s+prefer|\byour\s+methodolog/iu.test(prose))throw Error('Unattributed trainer preference');
  for(const match of prose.matchAll(/demo-client-[a-z]+/g))if(!request.targets.some(t=>t.clientId===match[0]))throw Error('Out-of-scope client narrative');
  if (exerciseLevel && ['load', 'volume', 'rir', 'rest'].some(a => !aspects.has(a))) throw Error('Missing significant prescription explanation');
}

export function materializeExplainedProgram(raw: unknown, request: ProviderRequest, options: ExplanationOptions = {}): ExplainedDraft[] {
  exact(raw, ['schemaVersion', 'drafts']);
  if (raw.schemaVersion !== 'coachflow.ai/v3' || !Array.isArray(raw.drafts)) throw Error('Invalid v3 response');
  for(const draft of raw.drafts){
    exact(draft,[...PROGRAM_SCHEMA.$defs.draft.required,'modelExplanation']);
    if(!Array.isArray(draft.exercises)||draft.exercises.length>24)throw Error('Invalid v3 exercises');
    for(const e of draft.exercises)exact(e,EXPLAINED_SCHEMA.$defs.exercise.required);
  }
  const candidate = raw as unknown as ExplainedCandidate;
  const projected: ProgramCandidate = {schemaVersion: 'coachflow.ai/v2', drafts: candidate.drafts.map(d => {
    exact(d, [...PROGRAM_SCHEMA.$defs.draft.required, 'modelExplanation']);
    if (!Array.isArray(d.exercises)) throw Error('Invalid v3 exercises');
    return {draftId: d.draftId, clientId: d.clientId, date: d.date, exercises: d.exercises.map(e => {
      exact(e, EXPLAINED_SCHEMA.$defs.exercise.required);
      return Object.fromEntries(PROGRAM_SCHEMA.$defs.exercise.required.map(key=>[key,e[key as keyof ExplainedExercise]])) as unknown as ProgramExercise;
    })};
  })};
  const base = materializeProgram(projected, request);
  // References remain hard checks. Failed optional prose is withheld, never repaired or used as
  // historical evidence. The unchanged provider response remains in the diagnostic archive.
  const explanation = (value: ModelExplanation, ids: string[], exercises: ProgramExercise[], exerciseLevel: boolean, clientId: string) => {
    stringList(value.evidenceIds); stringList(value.trainerPreferenceIds);
    if(value.evidenceIds.some(id=>!ids.includes(id)))throw Error('Invented/out-of-scope explanation evidence');
    const refs=request.contextBlocks?.filter(b=>b.kind==='methodology'&&b.available).flatMap(b=>b.references)??[];
    if(value.trainerPreferenceIds.some(id=>!refs.some(r=>r.id===id)))throw Error('Invented trainer preference');
    try {validateModelExplanation(value,request,ids,exercises,exerciseLevel,clientId);return {value:structuredClone(value),validation:undefined};}
    catch(error){
      if(options.explanationPolicy!=='quarantine')throw error;
      return {value:{summary:'',decisions:[],evidenceIds:[...value.evidenceIds],assumptions:[],hypotheses:[],trainerPreferenceIds:[...value.trainerPreferenceIds]} as ModelExplanation,
        validation:{status:'withheld' as const,reason:error instanceof Error?error.message:'Invalid explanation'}};
    }
  };
  return base.map(d => {
    const source = candidate.drafts.find(v => v.draftId === d.id)!;
    const draftExplanation=explanation(source.modelExplanation,source.exercises.flatMap(e=>e.evidenceIds),source.exercises,false,d.clientId);
    const explanations=source.exercises.map(e=>explanation(e.modelExplanation,e.evidenceIds,[e],true,d.clientId));
    const groups = new Map<string, Array<ExplainedExercise['trainingFormat']>>();
    for (const e of source.exercises) {
      if (!['external', 'bodyweight', 'assisted', 'unknown'].includes(e.loadMode)) throw Error('Invalid load mode');
      const knowledgeRefs = request.contextBlocks?.filter(b => b.kind === 'knowledge').flatMap(b => b.references) ?? [];
      if (e.sourceIds.some(id => knowledgeRefs.some(r => r.id === id))) throw Error('Scientific citations remain blocked');
      exact(e.trainingFormat, ['kind', 'groupId']); const format = e.trainingFormat;
      if (!['straight', 'superset', 'circuit'].includes(format.kind) || (format.kind === 'straight' ? format.groupId !== null
        : typeof format.groupId !== 'string' || !/^[a-zA-Z0-9_-]{1,64}$/.test(format.groupId))) throw Error('Invalid training group');
      if (format.groupId) groups.set(format.groupId, [...(groups.get(format.groupId) ?? []), format]);
    }
    for (const values of groups.values()) if (values.length < 2 || new Set(values.map(v => v.kind)).size !== 1) throw Error('Incomplete or mixed training group');
    const prescriptionReview = reviewPrescriptions(d, request, source.exercises.map(e => ({exerciseId: e.exerciseId,
      loadMode: e.loadMode, format: e.trainingFormat.kind, groupId: e.trainingFormat.groupId,
      restExplained: explanations[source.exercises.indexOf(e)].value.decisions.some(decision => decision.aspects.includes('rest'))})));
    return {...d, schemaVersion: 'coachflow.ai/v3', modelExplanation: draftExplanation.value, explanationOrigin: 'model', explanationValidation:draftExplanation.validation,prescriptionReview,
      exercises: d.exercises.map((e, i) => {
        const v = source.exercises[i];
        const confirmedBodyweight = v.loadMode === 'bodyweight' && request.context.catalog.find(c => c.id === e.exerciseId)?.loadProfile?.kind === 'bodyweight';
        return {...e, loadMode: v.loadMode, trainingFormat: structuredClone(v.trainingFormat), modelExplanation: explanations[i].value,explanationValidation:explanations[i].validation,
          explanationOrigin: 'model', recommendationExplanation: explanations[i].value.summary, explanation: explanations[i].value.summary,
          warnings:confirmedBodyweight?e.warnings.map(w=>w.code==='no_exercise_history'?{...w,message:'Подтверждённой истории упражнения нет. Дозировку оценивает тренер; внешнее отягощение не назначено.'}:w):e.warnings,
          missingData: confirmedBodyweight ? e.missingData.filter(k => k !== 'working_weight') : e.missingData};
      })};
  });
}

/** Explicitly synthetic mock-model text, never used to fill a real provider's missing explanations. */
export function mockExplainedCandidate(base: ProgramCandidate, request: Readonly<ProviderRequest>): ExplainedCandidate {
  const explain = (summary: string, evidenceIds: string[]): ModelExplanation => ({summary, evidenceIds: [...evidenceIds],
    decisions: [{aspects: ['load', 'volume'], text: 'Рекомендую контролируемый объём; нагрузку оценивает тренер по переносимости.'},
      {aspects: ['rir', 'rest'], text: 'Целевой запас и отдых являются рекомендацией; при ухудшении техники протокол следует пересмотреть.'}],
    assumptions: ['Назначение условно при отсутствии новых жалоб; состояние необходимо уточнить у тренера.'], hypotheses: [], trainerPreferenceIds: []});
  return {schemaVersion: 'coachflow.ai/v3', drafts: base.drafts.map(d => ({...structuredClone(d),
    modelExplanation: explain('Предлагаю индивидуальный тренировочный протокол для проверки тренером.', d.exercises.flatMap(e => e.evidenceIds)),
    exercises: d.exercises.map(e => ({...structuredClone(e), targetRir:e.measurement==='time'?null:e.targetRir,
      variationValue:request.context.evidence.find(f=>f.setId===e.evidenceIds[0])?.variationValue??null,
      loadMode: request.context.catalog.find(c => c.id === e.exerciseId)?.loadProfile?.kind === 'bodyweight' ? 'bodyweight' : 'external',
      trainingFormat: {kind: 'straight', groupId: null}, modelExplanation: explain('Сохраняю упражнение с контролем техники и переносимости.', e.evidenceIds)}))}))};
}
export function createExplainedFixtures() {
  const data = createFixtures();
  for (const e of data.catalog) if ([76, 129].includes(e.seedNumber)) e.loadProfile = {kind: 'bodyweight', source: 'local-reviewed-exercise-description', version: 'v1'};
  return data; // No equipment range or increment has been invented.
}
