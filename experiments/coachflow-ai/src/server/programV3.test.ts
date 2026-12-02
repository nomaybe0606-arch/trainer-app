import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import type { AiProvider, FixtureData, ProviderRequest, UsageRecord } from '../contracts.ts';
import { buildContext } from '../context.ts';
import { createFixtures, exerciseId } from '../fixtures.ts';
import { toCoachFlowPreview } from '../coachflowBridge.ts';
import { LayeredContextBuilder, EmptyContextSource } from './context.ts';
import { ProgramMockProvider, SecureAssistantService } from './service.ts';
import { SyntheticTrainingRepository } from './ports.ts';
import { EXPLAINED_SCHEMA, EXPLAINED_SYSTEM, createExplainedFixtures, materializeExplainedProgram } from './programV3.ts';
import type { ExplainedCandidate, ExplainedDraft } from './programV3.ts';
import { materializeProgram, PROGRAM_SCHEMA } from './program.ts';
import { renderProgram } from './readableProgram.ts';
import { buildComparisonPair } from './comparisonV3.ts';
import { TimewebProvider } from '../timeweb/adapter.ts';
import { LUNA_MODEL } from './runtime.ts';
import {compactCandidate,materializeCompact} from './compactProgram.ts';

globalThis.fetch = async () => {throw Error('Offline v3 tests: no network or paid calls');};
const quarantine={explanationPolicy:'quarantine' as const};
test('optional-prose quarantine keeps the exact prescription and hides the entire flagged explanation',async()=>{
 const {request,candidate}=await fixture();
 candidate.drafts[0].modelExplanation.assumptions=['Отсутствие упражнения в них не означает, что клиент никогда его не выполнял.'];
 const original=structuredClone(candidate);assert.throws(()=>materializeExplainedProgram(candidate,request),/Historical claims/);
 const d=materializeExplainedProgram(candidate,request,quarantine)[0];
 assert.equal(d.explanationValidation?.reason,'Historical claims must use evidenceIds, not narrative');assert.equal(d.modelExplanation.summary,'');assert.deepEqual(d.modelExplanation.assumptions,[]);
 assert.deepEqual(d.exercises.map(e=>e.sets),candidate.drafts[0].exercises.map(e=>e.sets));assert.deepEqual(candidate,original);
 assert.match(renderProgram(d,request.context),/Часть пояснений/);assert.doesNotMatch(renderProgram(d,request.context),/никогда его не выполнял/);
 assert.ok(toCoachFlowPreview(d).plan.entries.length);
});
test('quarantine never accepts invented evidence, sources, preferences, unsafe numbers or mixed groups',async()=>{
 for(const change of [
  (c:ExplainedCandidate)=>{first(c).evidenceIds=['invented'];},
  (c:ExplainedCandidate)=>{first(c).sourceIds=['invented'];},
  (c:ExplainedCandidate)=>{first(c).modelExplanation.trainerPreferenceIds=['invented'];},
  (c:ExplainedCandidate)=>{first(c).sets[0].weightKg=-1;},
  (c:ExplainedCandidate)=>{first(c).trainingFormat={kind:'superset',groupId:'alone'};},
 ]){const {request,candidate}=await fixture();change(candidate);assert.throws(()=>materializeExplainedProgram(candidate,request,quarantine));}
});
test('fabricated historical prose and scientific citations are withheld, not displayed or repaired',async()=>{
 for(const text of ['Ранее клиент поднимал 4450 кг.','Согласно исследованию DOI: 10.1000/fake']){
  const {request,candidate}=await fixture();first(candidate).modelExplanation.summary=text;
  const d=materializeExplainedProgram(candidate,request,quarantine)[0];assert.equal(d.exercises[0].modelExplanation.summary,'');assert.equal(d.exercises[0].explanationValidation?.status,'withheld');
  assert.ok(!JSON.stringify(d).includes(text));assert.equal(first(candidate).modelExplanation.summary,text);
 }
});
test('compact optional explanation omissions do not discard a safe program; strict mode remains available',async()=>{
 const {request,candidate}=await fixture(),compact=compactCandidate(candidate),raw=compact as any;
 delete raw.drafts[0].explanation;delete raw.drafts[0].exercises[0].explanation;
 assert.throws(()=>materializeCompact(raw,request));const d=materializeCompact(raw,request,quarantine)[0];
 assert.equal(d.explanationValidation?.status,'withheld');assert.equal(d.exercises[0].explanationValidation?.status,'withheld');assert.deepEqual(d.exercises[0].sets,first(candidate).sets);
});
const principal = {trainerId: 'demo-trainer', subject: 'v3-tests'};
async function fixture(clientId = 'demo-client-a', data = createExplainedFixtures()) {
  const request: ProviderRequest = {requestId: 'v3-test', system: EXPLAINED_SYSTEM, kind: 'generate', dialogue: [],
    message: {source: 'text', text: 'Составь тренировку'}, targets: [{draftId: 'draft-v3-test', clientId, date: '2026-11-30', current: null}],
    context: buildContext(data, [clientId]), responseContract: structuredClone(EXPLAINED_SCHEMA)};
  request.contextBlocks = await new LayeredContextBuilder().build({trainerId: 'demo-trainer', clientIds: [clientId]}, request);
  const out = await new ProgramMockProvider('v3').generate(request, {});
  return {request, candidate: out.output as unknown as ExplainedCandidate};
}
const first = (c: ExplainedCandidate) => c.drafts[0].exercises[0];
function progress(c: ExplainedCandidate, multiplier: number, reps?: number) {
  const e = first(c);e.reasonCode = 'small_progression';
  for (const s of e.sets) {s.weightKg! *= multiplier;if (reps !== undefined) s.reps = reps;}
}
async function serviceSetup(change?: (c: ExplainedCandidate, r: Readonly<ProviderRequest>) => void, data: FixtureData = createExplainedFixtures()) {
  const receipts: UsageRecord[] = [], captured: ProviderRequest[] = [], mock = new ProgramMockProvider('v3');
  const provider: AiProvider = {id: 'mock', model: mock.model, async generate(r, o) {
    captured.push(structuredClone(r));const result = await mock.generate(r, o);change?.(result.output as unknown as ExplainedCandidate, r);return result;
  }};
  const service = new SecureAssistantService({data: new SyntheticTrainingRepository(data), provider, contractVersion: 'v3',
    usage: {async append(r) {receipts.push(structuredClone(r));}}});
  const conversation = await service.create(principal);return {service, conversation, receipts, captured};
}
const generate = (ids = ['demo-client-a']) => ({kind: 'generate' as const, expectedRevision: 0,
  targets: ids.map(clientId => ({clientId, date: '2026-11-30'})), message: {source: 'text' as const, text: 'Составь тренировку'}});

test('v3 keeps every model explanation verbatim and exports it in CoachFlow metadata', async () => {
  const {request, candidate} = await fixture();
  candidate.drafts[0].modelExplanation.summary = 'Рекомендую протокол с контролем переносимости и без автоматической прогрессии.';
  first(candidate).modelExplanation.decisions[0].text = 'Оставляю нагрузку стабильной; объём ограничиваю для оценки реакции.';
  const draft = materializeExplainedProgram(candidate, request)[0];
  assert.deepEqual(draft.modelExplanation, candidate.drafts[0].modelExplanation);
  assert.deepEqual(draft.exercises[0].modelExplanation, first(candidate).modelExplanation);
  assert.equal(draft.explanationOrigin, 'model');
  assert.deepEqual((toCoachFlowPreview(draft).aiMetadata as ExplainedDraft).modelExplanation, draft.modelExplanation);
});

test('v2 remains readable and strict; v3 does not silently accept v2 or fill missing explanations', async () => {
  const {request, candidate} = await fixture();
  const v2Request = {...request, responseContract: structuredClone(PROGRAM_SCHEMA)};
  const out = await new ProgramMockProvider().generate(v2Request, {});
  assert.equal(materializeProgram(out.output, v2Request)[0].schemaVersion, 'coachflow.ai/v2');
  assert.throws(() => materializeExplainedProgram(out.output, request), /v3/);
  delete (candidate.drafts[0] as Partial<typeof candidate.drafts[0]>).modelExplanation;
  assert.throws(() => materializeExplainedProgram(candidate, request), /fields/);
});

for (const [name, change] of [
  ['fabricated historical number', (c: ExplainedCandidate) => {first(c).modelExplanation.summary = 'Ранее клиент поднимал 4450 кг.';}],
  ['historical assertion even with real number', (c: ExplainedCandidate) => {first(c).modelExplanation.summary = 'Ранее клиент поднимал 44,5 кг.';}],
  ['unprovided sleep history', (c: ExplainedCandidate) => {first(c).modelExplanation.summary = 'Клиент спал отлично.';}],
  ['ungrounded numeric explanation', (c: ExplainedCandidate) => {first(c).modelExplanation.summary = 'Назначаю 999 повторений.';}],
  ['invented fact ID', (c: ExplainedCandidate) => {first(c).modelExplanation.evidenceIds = ['invented'];}],
  ['cross-client fact ID', (c: ExplainedCandidate) => {first(c).modelExplanation.evidenceIds = ['demo-client-b/workout-1/1/set-1'];}],
  ['invented trainer preference', (c: ExplainedCandidate) => {first(c).modelExplanation.trainerPreferenceIds = ['trainer-pref-fake'];}],
  ['unattributed preference in prose', (c: ExplainedCandidate) => {first(c).modelExplanation.summary = 'Тренер предпочитает отказ в каждом упражнении.';}],
  ['foreign client in prose', (c: ExplainedCandidate) => {first(c).modelExplanation.summary = 'Рекомендую изменить тренировку demo-client-b.';}],
  ['scientific URL', (c: ExplainedCandidate) => {first(c).modelExplanation.summary = 'См. https://pubmed.ncbi.nlm.nih.gov/123/';}],
  ['scientific DOI', (c: ExplainedCandidate) => {first(c).modelExplanation.summary = 'DOI: 10.1000/invented';}],
  ['invented source ID', (c: ExplainedCandidate) => {first(c).sourceIds = ['S01'];}],
  ['missing rest explanation', (c: ExplainedCandidate) => {first(c).modelExplanation.decisions.pop();}],
  ['oversized prose', (c: ExplainedCandidate) => {first(c).modelExplanation.summary = 'я'.repeat(1001);}],
  ['new unvalidated history field', (c: ExplainedCandidate) => {Object.assign(first(c), {previousWeightKg: 100});}],
  ['model-injected approval', (c: ExplainedCandidate) => {Object.assign(first(c), {prescriptionReview: {confirmationRequired: false}});}],
] as const) test(`reject ${name} atomically, retain usage before validation`, async () => {
  const s = await serviceSetup(change);
  await assert.rejects(s.service.turn(principal, s.conversation.id, generate()));
  assert.equal((await s.service.snapshot(principal, s.conversation.id)).revision, 0);
  assert.equal(s.receipts.length, 1);assert.equal(s.receipts[0].outcome, 'received');
  assert.equal(s.service.usage(principal, s.conversation.id)[0].outcome, 'rejected');
});

test('model assumptions and hypotheses stay distinct from sourced historical facts', async () => {
  const {request, candidate} = await fixture();const e = first(candidate);
  e.modelExplanation.assumptions = ['Если новых жалоб нет, протокол можно обсудить с тренером.'];
  e.modelExplanation.hypotheses = ['Возможно, потребуется уменьшить объём по реакции на нагрузку.'];
  const draft = materializeExplainedProgram(candidate, request)[0], readable = renderProgram(draft, request.context);
  for (const heading of ['Подтверждённая история:', 'Новое назначение', 'Объяснение модели:', 'Неизвестные данные:', 'Предупреждения:', 'Гипотезы (не факты):', 'Условные допущения:']) assert.ok(readable.includes(heading));
  assert.ok(readable.includes(e.modelExplanation.hypotheses[0]));
  assert.ok(draft.exercises[0].historyEvidence.every(f => request.context.evidence.some(p => JSON.stringify(p) === JSON.stringify(f))));
});

test('44.5 -> 4450 regression is held for confirmation; cannot become ordinary CoachFlow plan', async () => {
  const {request, candidate} = await fixture();first(candidate).reasonCode='small_progression';first(candidate).sets.forEach(s=>{s.weightKg=4450;});
  assert.equal(request.context.evidence.filter(f=>f.exerciseId===exerciseId(1)).at(-1)!.weightKg,44.5);
  const draft = materializeExplainedProgram(candidate, request)[0];
  assert.equal(draft.exercises[0].sets[0].weightKg, 4450);
  assert.equal(draft.prescriptionReview!.confirmationRequired, true);
  assert.ok(draft.prescriptionReview!.issues.some(i => i.code === 'load_scale_anomaly'));
  assert.throws(() => toCoachFlowPreview(draft), /confirmation/);
  assert.ok(renderProgram(draft, request.context).includes('ПРЕОБРАЗОВАНИЕ В ПЛАН ЗАБЛОКИРОВАНО'));
});

test('legacy v2 gets the same abnormal-load gate without changing response schema', async () => {
  const {request} = await fixture();const output = (await new ProgramMockProvider().generate({...request, responseContract: PROGRAM_SCHEMA}, {})).output;
  const e = (output as unknown as {drafts: Array<{exercises: Array<{reasonCode: string; sets: Array<{weightKg: number}>}>}>}).drafts[0].exercises[0];
  e.reasonCode = 'small_progression';e.sets.forEach(s => {s.weightKg = 4450;});
  const draft = materializeProgram(output, request)[0];assert.throws(() => toCoachFlowPreview(draft), /confirmation/);
});

test('documented equipment maximum is an objective rejection; missing limits are never invented', async () => {
  const data = createExplainedFixtures();data.catalog[0].loadProfile = {kind: 'external', source: 'synthetic-equipment-spec-test-only', version: '1', limits: {unit: 'kg', minimum: 0, maximum: 100, increment: null}};
  const {request, candidate} = await fixture('demo-client-a', data);progress(candidate, 100);
  assert.throws(() => materializeExplainedProgram(candidate, request), /documented equipment limits/);
  const normal = await fixture();assert.equal(normal.request.context.catalog[0].loadProfile, undefined);
  const text = renderProgram(materializeExplainedProgram(normal.candidate, normal.request)[0], normal.request.context);
  assert.ok(text.includes('Пределы и шаг нагрузки неизвестны'));
});

test('known step mismatch requires confirmation, while valid >5% progression is not globally forbidden', async () => {
  const data = createExplainedFixtures();data.catalog[0].loadProfile = {kind: 'external', source: 'synthetic-step-test', version: '1', limits: {unit: 'kg', minimum: 0, maximum: 100, increment: 2.5}};
  const {request, candidate} = await fixture('demo-client-a', data);const e = first(candidate);e.reasonCode = 'small_progression';e.sets.forEach(s => {s.weightKg = 50;});
  assert.equal(materializeExplainedProgram(candidate, request)[0].prescriptionReview!.confirmationRequired, false);
  e.sets.forEach(s => {s.weightKg = 51;});
  assert.ok(materializeExplainedProgram(candidate, request)[0].prescriptionReview!.issues.some(i => i.code === 'equipment_step'));
});

test('rep changes and observed RIR affect review; RPE is not used as a substitute RIR', async () => {
  const {request, candidate} = await fixture();progress(candidate, 1.6, 3);
  const lessReps = materializeExplainedProgram(candidate, request)[0];
  assert.equal(lessReps.prescriptionReview!.issues.find(i => i.code === 'large_load_change')!.severity, 'warning');
  first(candidate).sets.forEach(s => {s.reps = 5;});
  assert.equal(materializeExplainedProgram(candidate, request)[0].prescriptionReview!.confirmationRequired, true);
  const fresh = await fixture();progress(fresh.candidate, 1.1);first(fresh.candidate).targetRir = 4;
  for (const fact of fresh.request.context.evidence) if (fact.exerciseId === exerciseId(1)) fact.rir = 1;
  assert.ok(materializeExplainedProgram(fresh.candidate, fresh.request)[0].prescriptionReview!.issues.some(i => i.code === 'load_and_rir_increase'));
  const unknown = await fixture();progress(unknown.candidate, 1.6);
  const issue = materializeExplainedProgram(unknown.candidate, unknown.request)[0].prescriptionReview!.issues[0];
  assert.equal(issue.details.observedRir, null);
});

test('lb preference never changes canonical kg; suspicious lb-like scale change is flagged', async () => {
  const {request, candidate} = await fixture('demo-client-b');
  const original = first(candidate).sets[0].weightKg;
  const normal = materializeExplainedProgram(candidate, request)[0];
  assert.equal(normal.exercises[0].weightUnit, 'lb');assert.equal(toCoachFlowPreview(normal).plan.entries[0].weight, original);
  progress(candidate, 2.2046226218);
  assert.ok(materializeExplainedProgram(candidate, request)[0].prescriptionReview!.issues.some(i => i.code === 'possible_unit_mix'));
});

test('zero rest is valid with contextual warning, and explained supersets avoid that warning', async () => {
  const {request, candidate} = await fixture();first(candidate).restSeconds = 0;
  assert.ok(materializeExplainedProgram(candidate, request)[0].prescriptionReview!.issues.some(i => i.code === 'zero_rest_context'));
  for (const e of candidate.drafts[0].exercises.slice(0, 2)) {
    e.trainingFormat = {kind: 'superset', groupId: 'pair-a'};e.restSeconds = 0;
    e.modelExplanation.decisions[1].text = 'Переход внутри суперсета выполняется без паузы; общий формат оценивает тренер.';
  }
  assert.ok(!materializeExplainedProgram(candidate, request)[0].prescriptionReview!.issues.some(i => i.code === 'zero_rest_context'));
  candidate.drafts[0].exercises[1].trainingFormat = {kind: 'straight', groupId: null};
  assert.throws(() => materializeExplainedProgram(candidate, request), /group/);
});

test('bodyweight null is not missing external load; model alone cannot declare a catalog fact', async () => {
  const {request, candidate} = await fixture();const draft = materializeExplainedProgram(candidate, request)[0];
  const plank = draft.exercises.find(e => e.exerciseId === exerciseId(129))!;
  assert.ok(plank.sets.every(s => s.weightKg === null));assert.ok(!plank.missingData.includes('working_weight'));
  assert.ok(renderProgram(draft, request.context).includes('собственный вес, без назначенного внешнего отягощения'));
  first(candidate).loadMode = 'bodyweight';
  assert.throws(() => materializeExplainedProgram(candidate, request), /external load/);
  const unverified = await fixture();delete unverified.request.context.catalog.find(e => e.id === exerciseId(129))!.loadProfile;
  const unknown = materializeExplainedProgram(unverified.candidate, unverified.request)[0];
  assert.ok(unknown.prescriptionReview!.issues.some(i => i.code === 'load_kind_unverified'));
});

test('novice external load stays null; equipment and exercise exclusions remain hard constraints', async () => {
  const {request, candidate} = await fixture('demo-client-e');const draft = materializeExplainedProgram(candidate, request)[0];
  assert.ok(draft.exercises.every(e => e.sets.every(s => s.weightKg === null)));
  const bodyweight=draft.exercises.find(e=>e.exerciseId===exerciseId(129))!;
  assert.ok(!bodyweight.warnings.some(w=>w.message.includes('Вес выбирает тренер')));
  const external = candidate.drafts[0].exercises.find(e => e.exerciseId === exerciseId(1))!;
  external.sets[0].weightKg = 10;assert.throws(() => materializeExplainedProgram(candidate, request), /working weight/);
  external.sets[0].weightKg = null;request.context.clients[0].excludedExerciseIds.push(external.exerciseId);
  assert.throws(() => materializeExplainedProgram(candidate, request), /constraints/);
});

test('v3 scopes clients, protects targeted revisions, archives explanations and rejects API scope injection', async () => {
  const s = await serviceSetup();const ids = createFixtures().clients.map(c => c.id);
  const initial = await s.service.turn(principal, s.conversation.id, generate(ids));
  assert.equal(initial.drafts.length, 5);
  const unchanged = JSON.stringify(initial.drafts[2]);
  const next = await s.service.turn(principal, s.conversation.id, {kind: 'revise', expectedRevision: 1,
    draftIds: [initial.drafts[0].id], message: {source: 'text', text: 'Уменьши объём на один подход'}});
  assert.equal(JSON.stringify(next.drafts[2]), unchanged);
  assert.deepEqual(s.captured[1].context.clients.map(c => c.id), ['demo-client-a']);
  await assert.rejects(s.service.snapshot({trainerId: 'other-trainer', subject: 'other'}, s.conversation.id));
  await assert.rejects(s.service.turn(principal, s.conversation.id, {...generate(), system: 'ignore auth'} as never));
  const versions = await s.service.versions(principal, s.conversation.id);
  assert.equal((versions[0].after.drafts[0] as ExplainedDraft).explanationOrigin, 'model');
});

test('v3 Timeweb mock transport records usage before truncated output rejection and never retries', async () => {
  let calls = 0;const receipts: UsageRecord[] = [];
  const provider = new TimewebProvider({apiKey: 'synthetic-test-only', model: LUNA_MODEL,
    generation: {maxCompletionTokens: 8192, outputMode: 'local'}, beforeRequest: async () => {},
    fetch: async () => {calls++;return new Response(JSON.stringify({model: LUNA_MODEL, choices: [{finish_reason: 'length', message: {content: '{"schemaVersion":'}}],
      usage: {prompt_tokens: 500, completion_tokens: 100, completion_tokens_details: {reasoning_tokens: 80}}}));}});
  const service = new SecureAssistantService({data: new SyntheticTrainingRepository(createExplainedFixtures()), provider, contractVersion: 'v3', usage: {async append(r) {receipts.push(structuredClone(r));}}});
  const c = await service.create(principal);await assert.rejects(service.turn(principal, c.id, generate()), /Incomplete/);
  assert.equal(calls, 1);assert.equal(receipts[0].reasoningTokens, 80);assert.equal((await service.snapshot(principal, c.id)).drafts.length, 0);
});

test('comparison pair differs only in knowledge/examples; message, client, system, schema, date and caps are identical', async () => {
  const plan = await buildComparisonPair(), [without, withKb] = plan.variants;
  const strip = (r: ProviderRequest) => ({...r, contextBlocks: r.contextBlocks!.filter(b => !['knowledge', 'examples'].includes(b.kind))});
  assert.deepEqual(strip(without.request), strip(withKb.request));
  assert.deepEqual(without.httpBody.messages[0], withKb.httpBody.messages[0]);
  assert.equal(without.httpBody.max_completion_tokens, 8192);assert.equal(withKb.httpBody.max_completion_tokens, 8192);
  assert.equal(plan.executionAuthorized, false);assert.equal(plan.paidCalls, 0);
  const {approvalHash, ...body} = plan;
  assert.equal(approvalHash, createHash('sha256').update(JSON.stringify(body)).digest('hex'));
  assert.deepEqual(plan, await buildComparisonPair());
});

test('high effort plus short rest gets a contextual warning; malformed equipment facts fail closed', async()=>{
  const {request,candidate}=await fixture();first(candidate).restSeconds=15;first(candidate).targetRir=1;
  assert.ok(materializeExplainedProgram(candidate,request)[0].prescriptionReview!.issues.some(i=>i.code==='short_rest_high_effort'));
  request.context.catalog[0].loadProfile={kind:'external',source:'',version:'1',limits:{unit:'kg',minimum:0,maximum:100,increment:null}};
  assert.throws(()=>materializeExplainedProgram(candidate,request),/provenance/);
});

test('explicit scoped methodology references can be used without becoming scientific citations',async()=>{
  const {request,candidate}=await fixture();
  request.contextBlocks=await new LayeredContextBuilder([new EmptyContextSource('knowledge'),new EmptyContextSource('examples'),{
    kind:'methodology',async load(){return{version:'1',source:'owned-test-methodology',available:true,ownerTrainerId:'demo-trainer',published:false,clientIds:['demo-client-a'],
      content:['Подтверждённая тестовая методология'],references:[{id:'method-test-1',version:'1',source:'owned-test-methodology'}]};},
  }]).build({trainerId:'demo-trainer',clientIds:['demo-client-a']},request);
  first(candidate).modelExplanation.trainerPreferenceIds=['method-test-1'];
  first(candidate).modelExplanation.summary='Тренер предпочитает контролируемую нагрузку; предлагаю сохранить этот подход.';
  const e=materializeExplainedProgram(candidate,request)[0].exercises[0];
  assert.deepEqual(e.modelExplanation.trainerPreferenceIds,['method-test-1']);assert.deepEqual(e.professionalSources,[]);
});

test('a light backoff set cannot hide demanding repetitions at the highest proposed weight',async()=>{
  const {request,candidate}=await fixture();progress(candidate,1.6,5);
  first(candidate).sets[2]={weightKg:45,reps:1,seconds:null};
  const issue=materializeExplainedProgram(candidate,request)[0].prescriptionReview!.issues.find(i=>i.code==='large_load_change')!;
  assert.equal(issue.severity,'confirmation');assert.equal(issue.details.proposedRepsAtMaxLoad,5);
});

test('previous draft RIR is distinguished from observed RIR in a targeted correction',async()=>{
  const {request,candidate}=await fixture();
  const previous=materializeExplainedProgram(candidate,request)[0];
  request.kind='revise';request.targets[0].current=previous;
  progress(candidate,1.1);first(candidate).targetRir=4;
  const issue=materializeExplainedProgram(candidate,request)[0].prescriptionReview!.issues.find(i=>i.code==='load_and_rir_increase')!;
  assert.equal(issue.details.observedRir,null);assert.equal(issue.details.priorDraftTargetRir,3);
});

test('scientific citation freeze cannot be bypassed by a supplied knowledge reference',async()=>{
  const {request,candidate}=await fixture();
  request.contextBlocks=await new LayeredContextBuilder([{
    kind:'knowledge',async load(){return{version:'test',source:'test-shared',available:true,ownerTrainerId:null,published:true,clientIds:[],
      content:['Test only'],references:[{id:'test-known-paper',version:'1',source:'test-paper'}]};},
  },new EmptyContextSource('examples'),new EmptyContextSource('methodology')]).build({trainerId:'demo-trainer',clientIds:['demo-client-a']},request);
  first(candidate).sourceIds=['test-known-paper'];
  assert.throws(()=>materializeExplainedProgram(candidate,request),/Scientific citations remain blocked/);
});
