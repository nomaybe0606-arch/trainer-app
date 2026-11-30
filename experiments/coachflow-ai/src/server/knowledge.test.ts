import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import type { AiProvider, ProviderRequest, UsageRecord } from '../contracts.ts';
import { createFixtures } from '../fixtures.ts';
import { buildContext } from '../context.ts';
import { toCoachFlowPreview } from '../coachflowBridge.ts';
import { LayeredContextBuilder, EmptyContextSource, SERVER_SYSTEM } from './context.ts';
import { citationAllowed, knowledgeMode, LocalProfessionalSource, MAX_KNOWLEDGE_BYTES, selectProfessionalKnowledge, sourceReviewSnapshot } from './knowledge.ts';
import { PROGRAM_SCHEMA, materializeProgram } from './program.ts';
import type { ProgramCandidate, ProgramDraft } from './program.ts';
import { ProgramMockProvider, SecureAssistantService } from './service.ts';
import { SyntheticTrainingRepository } from './ports.ts';

globalThis.fetch = async () => { throw Error('No network or paid providers allowed in knowledge tests'); };
const principal = {trainerId: 'demo-trainer', subject: 'knowledge-test'};
const scope = {trainerId: principal.trainerId, clientIds: ['demo-client-a']};
function request(text = 'Составь тренировку'): ProviderRequest {
  const context = buildContext(createFixtures(), ['demo-client-a']);
  context.clients[0].experience = ''; context.clients[0].notes = '';
  return {requestId: 'offline-knowledge-test', system: SERVER_SYSTEM, kind: 'generate', message: {source: 'text', text},
    dialogue: [], targets: [{draftId: 'draft-knowledge-test', clientId: 'demo-client-a', date: '2026-11-30', current: null}],
    context, responseContract: structuredClone(PROGRAM_SCHEMA)};
}
async function setup(change?: (out: ProgramCandidate, r: Readonly<ProviderRequest>) => void) {
  const receipts: UsageRecord[] = [], captured: ProviderRequest[] = [], mock = new ProgramMockProvider();
  const provider: AiProvider = {id: 'mock', model: mock.model, async generate(r, o) {
    captured.push(structuredClone(r)); const result = await mock.generate(r, o); change?.(result.output as unknown as ProgramCandidate, r); return result;
  }};
  const service = new SecureAssistantService({data: new SyntheticTrainingRepository(), provider,
    usage: {async append(r) { receipts.push(structuredClone(r)); }}});
  const conversation = await service.create(principal);
  return {service, conversation, receipts, captured};
}
const generate = (text = 'Составь тренировку', ids = ['demo-client-a']) => ({kind: 'generate' as const, expectedRevision: 0,
  targets: ids.map(clientId => ({clientId, date: '2026-11-30'})), message: {source: 'text' as const, text}});

test('imported 27 files match the separately recorded archive inventory', () => {
  const root = new URL('../../knowledge/', import.meta.url);
  const inventory = JSON.parse(readFileSync(new URL('import-provenance.json', root), 'utf8')) as {files: Array<{path: string; sha256: string}>};
  assert.equal(inventory.files.length, 27);
  for (const item of inventory.files) assert.equal(createHash('sha256').update(readFileSync(new URL(`CoachFlow-AI-Knowledge-v1.0/${item.path}`, root))).digest('hex'), item.sha256);
});

test('Core Policy extends server instructions without replacing v2, null, scope or no-save protections', () => {
  for (const instruction of ['coachflow.ai/v2', 'weightKg=null', 'targets', 'SQL', 'историю', 'не записывает результаты', 'CORE PROFESSIONAL POLICY']) assert.ok(SERVER_SYSTEM.includes(instruction));
  assert.equal(PROGRAM_SCHEMA.properties.schemaVersion.const, 'coachflow.ai/v2');
});

test('CREATE and EDIT use the supplied index; Q&A and sports physiology retrieve only matching topics', () => {
  assert.deepEqual(selectProfessionalKnowledge(request()).sectionIds, [1, 2, 3, 4, 6, 7]);
  const edit = request(); edit.kind = 'revise';
  assert.deepEqual(selectProfessionalKnowledge(edit).sectionIds, [1, 2, 3, 6, 7]);
  assert.deepEqual(selectProfessionalKnowledge(request('Объясни биомеханику сгибания ног'), 'Q&A').sectionIds, [2, 3]);
  assert.deepEqual(selectProfessionalKnowledge(request('Аэробная работа и энергия'), 'Q&A').sectionIds, [8, 4]);
  assert.deepEqual(selectProfessionalKnowledge(request('Неизвестная тема'), 'Q&A').sectionIds, []);
  assert.deepEqual(selectProfessionalKnowledge(request(), 'ANALYZE').sectionIds, [4, 5, 6]);
});

test('LOG receives no science or examples; actual logging and partial completion are rejected before any provider call', async () => {
  const s = await setup();
  for (const text of ['Запиши результаты: жим 80×12, трицепс не делали', 'Заверши тренировку с незаполненными упражнениями']) {
    const r = request(text); assert.equal(knowledgeMode(r), 'LOG');
    assert.deepEqual(selectProfessionalKnowledge(r).sectionIds, []); assert.deepEqual(selectProfessionalKnowledge(r).caseIds, []);
    await assert.rejects(s.service.turn(principal, s.conversation.id, generate(text)), /LOG/);
  }
  assert.equal(s.captured.length, 0); assert.equal(s.receipts.length, 0);
  assert.equal((await s.service.snapshot(principal, s.conversation.id)).revision, 0);
});

test('pain, fatigue, progression and batch priorities are bounded and deterministic', () => {
  const r = request('Боль колена, усталость, прогрессия и периодизация');
  r.targets.push({...r.targets[0], draftId: 'draft-b', clientId: 'demo-client-b'});
  const selected = selectProfessionalKnowledge(r);
  assert.ok(selected.sectionIds.includes(7)); assert.ok(selected.sectionIds.includes(5));
  assert.ok(selected.caseIds.includes(10)); assert.ok(selected.caseIds.includes(4));
  assert.ok(selected.sectionIds.length <= 6 && selected.caseIds.length <= 3);
  assert.deepEqual(selected, selectProfessionalKnowledge(structuredClone(r)));
  assert.ok(selectProfessionalKnowledge(request('Повысить вес: прогрессия')).caseIds.includes(8));
});

test('topic selection ignores unrelated clients and client notes never enter shared professional content', async () => {
  const r = request();
  r.context.clients.push({...r.context.clients[0], id: 'other-client', notes: 'СЕКРЕТ ЛАКТАТ ЭНЕРГИЯ'});
  assert.ok(!selectProfessionalKnowledge(r).sectionIds.includes(8));
  await assert.rejects(new LayeredContextBuilder().build(scope, r), /scope mismatch/);
  r.context.clients.pop(); r.context.clients[0].notes = 'СЕКРЕТ: боль колена';
  const blocks = await new LayeredContextBuilder().build(scope, r);
  assert.ok(!JSON.stringify(blocks.filter(b => ['knowledge', 'examples'].includes(b.kind))).includes('СЕКРЕТ'));
});

test('all six layers retain deterministic provenance and independent methodology; context stays within byte limit', async () => {
  const r = request('Прогрессия и утомление');
  const first = await new LayeredContextBuilder().build(scope, r);
  assert.deepEqual(first, await new LayeredContextBuilder().build(scope, structuredClone(r)));
  assert.deepEqual(first.map(b => b.kind), ['system', 'knowledge', 'examples', 'methodology', 'client', 'dialogue']);
  assert.ok(first.every(b => b.source && b.version && /^[a-f0-9]{64}$/.test(b.sha256)));
  assert.equal(first.find(b => b.kind === 'methodology')!.available, false);
  for (const b of first.filter(b => ['knowledge', 'examples'].includes(b.kind))) assert.ok(Buffer.byteLength(JSON.stringify(b.content)) < MAX_KNOWLEDGE_BYTES);
  const examples = first.find(b => b.kind === 'examples')!;
  assert.ok(examples.references.every(ref => ref.id.startsWith('CF-CASE-')));
  assert.ok(JSON.stringify(examples.content).includes('never client history'));
  await assert.rejects(new LocalProfessionalSource('knowledge').load(scope), /authorized request/);
});

test('24 bibliography identities reviewed; metadata-only, reserve Morton and textbook cannot authorize citations', () => {
  const review = sourceReviewSnapshot(); assert.equal(review.sources.length, 24);
  assert.ok(review.sources.every(s => s.metadata_verified && s.title && s.url));
  assert.ok(review.sources.every(s => !citationAllowed(s)));
  assert.equal(review.sources.find(s => s.id === 'S23')!.status, 'reserve');
  assert.equal(review.sources.find(s => s.id === 'S24')!.status, 'bibliographic_only');
  for (const s of review.sources) { s.citation_allowed = true; assert.equal(citationAllowed(s), false); }
  assert.ok(sourceReviewSnapshot().sources.every(s => !s.citation_allowed));
});

for (const id of ['S01', 'S23', 'S24', 'CF-KB-06', 'https://invented.example/paper']) {
  test(`unapproved citation ${id} is rejected atomically after usage is recorded`, async () => {
    const s = await setup(out => { out.drafts[0].exercises[0].sourceIds = [id]; });
    await assert.rejects(s.service.turn(principal, s.conversation.id, generate('Прогрессия')), /source/);
    assert.equal(s.receipts.length, 1); assert.equal(s.receipts[0].outcome, 'received');
    assert.equal(s.service.usage(principal, s.conversation.id)[0].outcome, 'rejected');
    assert.equal((await s.service.snapshot(principal, s.conversation.id)).drafts.length, 0);
  });
}

test('only actually selected expert examples can be referenced and never become scientific sources', async () => {
  const s = await setup(out => { out.drafts[0].exercises[0].sourceIds = ['CF-CASE-08']; out.drafts[0].exercises[0].recommendationReasons = ['expert_example']; });
  const result = await s.service.turn(principal, s.conversation.id, generate('Прогрессия'));
  const e = (result.drafts[0] as ProgramDraft).exercises[0];
  assert.equal(e.expertExampleSources[0].id, 'CF-CASE-08'); assert.deepEqual(e.professionalSources, []);
  const bad = await setup(out => { out.drafts[0].exercises[0].sourceIds = ['CF-CASE-12']; });
  await assert.rejects(bad.service.turn(principal, bad.conversation.id, generate()), /source/);
});

test('before/after knowledge integration produces the same valid mock program; missing sources remain explicit', async () => {
  const empty = new LayeredContextBuilder(['knowledge', 'examples', 'methodology'].map(k => new EmptyContextSource(k as 'knowledge' | 'examples' | 'methodology')));
  const before = request(), after = request();
  before.contextBlocks = await empty.build(scope, before); after.contextBlocks = await new LayeredContextBuilder().build(scope, after);
  const mock = new ProgramMockProvider();
  const a = await mock.generate(before, {}), b = await mock.generate(after, {});
  assert.deepEqual(a.output, b.output);
  const drafts = materializeProgram(b.output, after);
  assert.ok(drafts[0].exercises.every(e => e.missingData.includes('professional_sources') && e.missingData.includes('methodology')));
  assert.ok(toCoachFlowPreview(drafts[0]));
});

test('novice receives no invented loads despite numeric case examples; incomplete sets never become evidence', async () => {
  const s = await setup(); const result = await s.service.turn(principal, s.conversation.id, generate('Тренировка новичку', ['demo-client-e']));
  const draft = result.drafts[0] as ProgramDraft;
  assert.ok(draft.exercises.every(e => e.sets.every(set => set.weightKg === null) && e.historyEvidence.length === 0));
  assert.ok(draft.exercises.every(e => e.missingData.includes('historical_rir')));
  assert.ok(!s.captured[0].context.evidence.some(e => e.weightKg === 999));
  assert.equal(draft.persisted, false); assert.ok(toCoachFlowPreview(draft));
});

test('five clients and targeted corrections retain untouched drafts byte-for-byte and archive context hashes', async () => {
  const s = await setup(); const ids = createFixtures().clients.map(c => c.id);
  const first = await s.service.turn(principal, s.conversation.id, generate('Пять индивидуальных тренировок', ids));
  assert.equal(first.drafts.length, 5);
  const untouched = first.drafts.filter((_, i) => ![1, 3].includes(i)).map(d => JSON.stringify(d));
  const next = await s.service.turn(principal, s.conversation.id, {kind: 'revise', expectedRevision: 1,
    draftIds: [first.drafts[1].id, first.drafts[3].id], message: {source: 'text', text: 'Уменьши объём на один подход'}});
  assert.deepEqual(next.drafts.filter((_, i) => ![1, 3].includes(i)).map(d => JSON.stringify(d)), untouched);
  const versions = await s.service.versions(principal, s.conversation.id);
  assert.ok(versions.every(v => v.contextVersions.some(b => b.kind === 'knowledge' && b.version.startsWith('1.0-draft'))));
});

test('a partial batch response is rejected as a whole with its usage retained', async () => {
  const s = await setup(out => { out.drafts.pop(); });
  await assert.rejects(s.service.turn(principal, s.conversation.id, generate('Две тренировки', ['demo-client-a', 'demo-client-b'])), /coverage/);
  assert.equal((await s.service.snapshot(principal, s.conversation.id)).drafts.length, 0); assert.equal(s.receipts.length, 1);
});

test('case numbers cannot be imported as historical facts and progression has no universal 5% rule', async () => {
  const forged = await setup(out => { Object.assign(out.drafts[0].exercises[0], {historicalWeightKg: 85}); });
  await assert.rejects(forged.service.turn(principal, forged.conversation.id, generate('Прогрессия')), /fields/);
  const progression = await setup((out, r) => {
    const e = out.drafts[0].exercises[0], last = r.context.evidence.find(v => v.setId === e.evidenceIds[0])!;
    e.reasonCode = 'small_progression'; for (const set of e.sets) {set.weightKg = last.weightKg! * 1.2; set.reps = last.reps! - 1;}
  });
  const result = await progression.service.turn(principal, progression.conversation.id, generate('Прогрессия'));
  assert.equal(result.revision, 1);
});

test('editorial alternatives never override explicit exercise exclusions or available equipment', async () => {
  const r = request('Новая боль колена; рассмотри допустимые альтернативы');
  r.contextBlocks = await new LayeredContextBuilder().build(scope, r);
  const result = await new ProgramMockProvider().generate(r, {});
  const out = result.output as unknown as ProgramCandidate;
  r.context.clients[0].excludedExerciseIds.push(out.drafts[0].exercises[0].exerciseId);
  assert.throws(() => materializeProgram(out, r), /constraints/);
  r.context.clients[0].excludedExerciseIds = []; r.context.clients[0].availableEquipment = [];
  assert.throws(() => materializeProgram(out, r), /constraints/);
});

test('known client history survives knowledge loading without incomplete or illustrative numeric values', async () => {
  const s = await setup();
  const result = await s.service.turn(principal, s.conversation.id, generate('Прогрессия, жим и биомеханика'));
  const context = s.captured[0].context;
  assert.ok(context.evidence.length > 0 && context.evidence.every(e => e.weightKg !== 999));
  for (const exercise of (result.drafts[0] as ProgramDraft).exercises) {
    for (const fact of exercise.historyEvidence) assert.deepEqual(fact, context.evidence.find(e => e.setId === fact.setId));
  }
});
