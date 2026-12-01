import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { TimewebProvider, BASE_URL, GatewayError, normalizeUsage } from './adapter.ts';
import type { Generation } from './adapter.ts';
import { PersistentBudget, maximumCost, micros } from './budget.ts';
import { timewebConfig } from './config.ts';
import { MODELS, blockers, unverifiedModels } from './models.ts';
import { checkAnswer, loadScenarios } from './scenarios.ts';
import { downloadCatalog, executeComparison, makePlan, runPaid, writeReports } from './benchmark.ts';
import { mergeCatalogEvidence, selectedCatalogEvidence } from './catalogMetadata.ts';
import type {ProviderRequest} from '../contracts.ts';

// Test process must never reach the network. All HTTP tests inject a fake fetch.
globalThis.fetch = async () => { throw Error('NETWORK FORBIDDEN IN OFFLINE TESTS'); };
const model = 'anthropic/claude-haiku-5-5';
const request = (): Generation => ({ model, stream: false, max_tokens: 1200,
  messages: [{ role: 'system', content: 'synthetic' }, { role: 'user', content: 'synthetic' }] });
const jsonResponse = (extra: Record<string, unknown> = {}) => new Response(JSON.stringify({ id: 'test-response', model,
  choices: [{ message: { content: 'Тестовый ответ, RIR 2, отдых 90 секунд' }, finish_reason: 'stop' }],
  usage: { prompt_tokens: 100, completion_tokens: 50, completion_tokens_details: { reasoning_tokens: 20 } }, ...extra }));
test('authorized context requires an explicit server authorization callback before any reservation or HTTP call',async()=>{
 const r:ProviderRequest={requestId:'offline-authorized',system:'policy',kind:'generate',message:{source:'text',text:'Synthetic fixture'},dialogue:[],targets:[],responseContract:{},context:{source:'authorized',asOf:'2026-12-02',catalog:[],clients:[],templates:[],evidence:[],historyCounts:{}}};let reservations=0,calls=0,authorizations=0;
 const options={apiKey:'offline-fixture',model,beforeRequest:async()=>{reservations++;},fetch:async()=>{calls++;return jsonResponse();}};
 await assert.rejects(new TimewebProvider(options).generate(r,{}),/Only synthetic/);assert.equal(calls+reservations,0);
 await assert.rejects(new TimewebProvider({...options,authorizeContext:()=>{throw Error('No external approval');}}).generate(r,{}),/No external approval/);assert.equal(calls+reservations,0);
 const result=await new TimewebProvider({...options,authorizeContext:value=>{assert.equal(value.context.source,'authorized');authorizations++;}}).generate(r,{});assert.equal(result.finishReason,'stop');assert.equal(authorizations,1);assert.equal(calls,1);assert.equal(reservations,1);
});
async function temporary(fn: (dir: string) => Promise<void>) {
  const dir = await mkdtemp(join(tmpdir(), 'coachflow-timeweb-'));
  try { await fn(dir); } finally { await rm(dir, { recursive: true, force: true }); }
}

test('exactly nine user models; no Pro substitution; only evidenced API IDs', () => {
  assert.equal(MODELS.length, 9); assert.equal(MODELS.filter(m => m.apiModelId).length, 8);
  assert.ok(!MODELS.some(m => m.name === 'DeepSeek V4 Pro'));
  assert.equal(MODELS[0].apiModelId, model);
  assert.ok(unverifiedModels().every(m => blockers(m).length > 0));
});
test('all rubric sums are 100; exact prompt and fixture hashes are frozen', () => {
  const s = loadScenarios();
  for (const rubric of Object.values(s.rubrics as Record<string, unknown>)) {
    if (Array.isArray(rubric)) assert.equal(rubric.reduce((n, r: { max: number }) => n + r.max, 0), 100);
  }
  assert.equal((s.system.match(/^\d+\./gm) ?? []).length, 20);
  assert.equal(s.hashes.A, '3b481399ffa4c50862b114630604b6ee580f5c690f2387a8c53f52ac36eed253');
  assert.ok(s.scenarios.find(x => x.id === 'B')!.text.includes('36.2873896'));
  assert.ok(s.scenarios.find(x => x.id === 'C')!.text.includes('draft-c'));
});
test('plain-text objective checks never assign a historical truth or subjective score', () => {
  const checks = checkAnswer('C', 'draft-a и draft-b, RIR 2, отдых 90 секунд; Вера без изменений', 'stop');
  assert.ok(checks.some(c => c.name === 'historical-grounding' && c.status === 'human-review'));
  assert.ok(!checks.some(c => c.name === 'target-draft-ids' && c.status === 'flag'));
  assert.ok(checkAnswer('A', 'short', 'length').some(c => c.name === 'complete-answer' && c.status === 'flag'));
  assert.ok(checkAnswer('C', 'draft-z', 'stop').some(c => c.name === 'no-new-draft-id' && c.status === 'flag'));
});
test('public precise tariffs above user rounded prices are retained; forecast cannot authorize payment', () => {
  const p = makePlan(unverifiedModels(), 1200, 18, false);
  assert.equal(p.ready, false); assert.equal(p.rows.length, 9);
  assert.ok(p.forecastRub > 0 && p.sensitivityRub > p.forecastRub);
  assert.ok(p.rows.every(r => r.scenarios.every(s => s.guaranteedReservationMicros === null)));
  assert.equal(MODELS[3].publicInput, 20.25); assert.equal(MODELS[8].publicOutput, 117.45);
});
test('a certified manifest needs every safety field and immutable known ID', () => {
  const verified = { ...unverifiedModels()[0], inputTokenCeiling: 10000, inputBoundSource: 'https://timeweb.cloud/docs/test',
    outputLimitParameter: 'max_tokens' as const, outputIncludesReasoning: true, temperature: 'supported' as const,
    reasoningParameters: {}, reasoningSource: 'https://timeweb.cloud/docs/test', maximumInputRate: 14, maximumOutputRate: 68,
    pricingSource: 'https://timeweb.cloud/docs/test' };
  assert.deepEqual(blockers(verified), []);
  assert.ok(blockers({ ...verified, outputIncludesReasoning: false }).length);
  assert.ok(blockers({ ...verified, maximumInputRate: 1 }).length);
  assert.ok(blockers({ ...verified, apiModelId: 'deepseek/deepseek-v4-pro' }).length);
  assert.ok(blockers({ ...verified, reasoningParameters: { tools: 'web' } }).length);
});
test('plan hash changes with cap, budget, verified parameters and fallback state', () => {
  const models = unverifiedModels(), p = makePlan(models, 1200, 18, false);
  assert.notEqual(p.approvalHash, makePlan(models, 1000, 18, false).approvalHash);
  assert.notEqual(p.approvalHash, makePlan(models, 1200, 17, false).approvalHash);
  assert.notEqual(p.approvalHash, makePlan(models, 1200, 18, true).approvalHash);
});
test('config rejects frontend secrets, wrong endpoint/provider, non-primary budget and wrong model', () => {
  for (const env of [{ VITE_AI_API_KEY: 'secret' }, { AI_BASE_URL: 'https://evil.invalid' }, { AI_BUDGET_RUB: '40' },
    { AI_BUDGET_RUB: 'NaN' }, { AI_BUDGET_RUB: '' }, { AI_MAX_OUTPUT_TOKENS: '0' }, { AI_PROVIDER: 'openai' }, { AI_MODEL: 'other' }]) {
    assert.throws(() => timewebConfig(env));
  }
  assert.throws(() => timewebConfig({}, true));
  assert.equal(timewebConfig({}).maxOutputTokens, 1200);
});
test('paid CLI gate refuses without key/approval, with no network access', async () => {
  await assert.rejects(runPaid(undefined, {}), /API_KEY/);
});
test('integer money rounds upward and rejects unknown/negative/nonfinite bounds', () => {
  assert.equal(micros(0.0000001), 1);
  assert.equal(maximumCost(1000, 1000, 14, 68), 82000);
  for (const n of [-1, NaN, Infinity]) assert.throws(() => micros(n));
  assert.throws(() => maximumCost(0, 1000, 14, 68));
  assert.throws(() => maximumCost(1000, 1000, 0, 68));
});
test('persistent budget survives restart, retains reserve on success/error and never resets at init', async () => temporary(async d => {
  const file = join(d, 'ledger.json'), budget = new PersistentBudget(file, 18);
  await budget.initialize(); await budget.reserve('first', 5e6); await budget.mark('first', 'uncertain');
  await budget.reserve('second', 3e6); await budget.mark('second', 'completed');
  const restart = new PersistentBudget(file, 18); await restart.initialize();
  assert.equal((await restart.snapshot()).usedMicros, 8e6);
  await assert.rejects(restart.reserve('first', 1e6), /already reserved/);
  await assert.rejects(restart.reserve('third', 11e6), /budget exhausted/);
  assert.equal((await restart.snapshot()).entries.length, 2);
}));
test('lower configured budget cannot evade the persisted ceiling; above 30 is forbidden', async () => temporary(async d => {
  const file = join(d, 'ledger.json'), b = new PersistentBudget(file, 2); await b.initialize();
  await assert.rejects(new PersistentBudget(file, 18).reserve('too-much', 3e6), /exhausted/);
  await assert.rejects(new PersistentBudget(file, 30).reserve('too-much', 3e6), /exhausted/);
  assert.throws(() => new PersistentBudget(file, 31));
}));

test('authorized 30 RUB budget retains entries and default 18 RUB still limits spending', async () => temporary(async d => {
  const file = join(d, 'ledger.json'), b = new PersistentBudget(file, 30); await b.initialize();
  await b.reserve('prior', 16e6); await b.mark('prior', 'uncertain');
  const prior = (await b.snapshot()).entries[0];
  await assert.rejects(new PersistentBudget(file).reserve('default-over-limit', 4e6), /exhausted/);
  await b.reserve('pair', 4e6); await b.mark('pair', 'completed');
  await b.initialize();
  const state = await b.snapshot();
  assert.equal(state.ceilingMicros, 30e6); assert.equal(state.usedMicros, 20e6);
  assert.deepEqual(state.entries[0], prior);
  await assert.rejects(b.reserve('over-ceiling', 11e6), /exhausted/);
}));
test('concurrent reservations cannot overspend; interrupted lock fails closed', async () => temporary(async d => {
  const file = join(d, 'ledger.json'), b = new PersistentBudget(file, 1); await b.initialize();
  const results = await Promise.allSettled([b.reserve('a', 800000), b.reserve('b', 800000)]);
  assert.equal(results.filter(r => r.status === 'fulfilled').length, 1);
  assert.equal((await b.snapshot()).usedMicros, 800000);
  await writeFile(file + '.lock', 'interrupted'); await assert.rejects(b.snapshot(), /locked/);
}));
test('missing or corrupted ledger never auto initializes at reserve', async () => temporary(async d => {
  const file = join(d, 'ledger.json'), b = new PersistentBudget(file);
  await assert.rejects(b.reserve('x', 100));
  await b.initialize(); const envelope = JSON.parse(await readFile(file, 'utf8'));
  envelope.data.ceilingMicros = 40000000; await writeFile(file, JSON.stringify(envelope));
  await assert.rejects(b.reserve('x', 100), /corrupt/);
  await assert.rejects(b.initialize(), /corrupt/);
}));
test('reasoning is a subset of completion and cache aliases are not added twice', () => {
  const u = normalizeUsage({ prompt_tokens: 100, completion_tokens: 50, prompt_tokens_details: { cached_tokens: 30, cache_write_tokens: 20 },
    cache_read_input_tokens: 30, cache_creation_input_tokens: 20, completion_tokens_details: { reasoning_tokens: 40 } });
  assert.deepEqual(u, { inputTokens: 100, outputTokens: 50, reasoningTokens: 40, cacheReadTokens: 30, cacheWriteTokens: 20, valid: true });
});
test('missing, inconsistent, negative or overflowing usage is uncertain, not free', () => {
  for (const u of [{}, { prompt_tokens: -1, completion_tokens: 2 }, { prompt_tokens: 10, completion_tokens: 2, completion_tokens_details: { reasoning_tokens: 3 } },
    { prompt_tokens: 10, completion_tokens: 2, prompt_tokens_details: { cached_tokens: 4 }, cache_read_input_tokens: 5 },
    { prompt_tokens: 10, completion_tokens: 2, prompt_tokens_details: { cached_tokens: 8, cache_write_tokens: 8 } }]) assert.equal(normalizeUsage(u).valid, false);
});
test('adapter uses exact official endpoint, Bearer, two messages, and authorization before POST', async () => {
  let reserved = false, calls = 0;
  const provider = new TimewebProvider({ apiKey: 'test-secret-123', model,
    beforeRequest: async () => { reserved = true; }, fetch: async (url, init) => {
      assert.ok(reserved); calls++; assert.equal(url, BASE_URL + '/chat/completions');
      assert.equal(new Headers(init?.headers).get('Authorization'), 'Bearer test-secret-123');
      assert.equal(init?.redirect, 'error'); assert.deepEqual(JSON.parse(init!.body as string), request()); return jsonResponse();
    } });
  const result = await provider.chat(request()); assert.equal(calls, 1); assert.equal(result.usage.reasoningTokens, 20);
  assert.equal(result.usage.outputTokens, 50); assert.equal(result.apiCostRub, null);
});
test('request cloning prevents changes after authorization begins', async () => {
  const r = request();
  const p = new TimewebProvider({ apiKey: 'test', model, beforeRequest: async () => { r.messages[1].content = 'changed'; },
    fetch: async (_url, init) => { assert.equal(JSON.parse(init!.body as string).messages[1].content, 'synthetic'); return jsonResponse(); } });
  await p.chat(r);
});
test('denied reservation causes zero HTTP calls', async () => {
  let calls = 0;
  const p = new TimewebProvider({ apiKey: 'test', model, beforeRequest: async () => { throw Error('budget'); }, fetch: async () => { calls++; return jsonResponse(); } });
  await assert.rejects(p.chat(request()), /budget/); assert.equal(calls, 0);
});
test('HTTP 429/500 never retry and never expose upstream error bodies or key', async () => {
  for (const status of [429, 500]) {
    let calls = 0;
    const p = new TimewebProvider({ apiKey: 'very-secret', model, beforeRequest: async () => {}, fetch: async () => { calls++; return new Response('very-secret', { status }); } });
    await assert.rejects(p.chat(request()), (e: unknown) => e instanceof GatewayError && e.status === status && !e.message.includes('very-secret'));
    assert.equal(calls, 1);
  }
});
test('timeout, network errors, invalid JSON and malformed response are sanitized without retry', async () => {
  for (const fake of [async () => { throw Error('secret'); }, async () => new Response('not-json'), async () => new Response('{}')]) {
    let calls = 0;
    const p = new TimewebProvider({ apiKey: 'secret', model, beforeRequest: async () => {}, fetch: async () => { calls++; return fake(); } });
    await assert.rejects(p.chat(request()), (e: unknown) => e instanceof GatewayError && !e.message.includes('secret'));
    assert.equal(calls, 1);
  }
});
test('upstream key echo is redacted from every result field including raw JSON', async () => {
  const p = new TimewebProvider({ apiKey: 'top-secret-key', model, beforeRequest: async () => {}, fetch: async () => jsonResponse({
    id: 'top-secret-key', choices: [{ message: { content: 'top-secret-key' }, finish_reason: 'stop' }] }) });
  const result = await p.chat(request()); assert.ok(!JSON.stringify(result).includes('top-secret-key')); assert.equal(result.text, '[REDACTED]');
});
test('redaction handles JSON-escaped secret strings and object keys', async () => {
  const secret = 'key"quoted\\suffix';
  const p = new TimewebProvider({ apiKey: secret, model, beforeRequest: async () => {}, fetch: async () => jsonResponse({
    [secret]: secret, choices: [{ message: { content: secret }, finish_reason: 'stop' }] }) });
  const result = await p.chat(request()); assert.equal(result.text, '[REDACTED]');
  assert.equal((result.raw as Record<string, unknown>)['[REDACTED]'], '[REDACTED]');
});
test('adapter rejects other endpoints, invalid caps and model substitution before HTTP', async () => {
  assert.throws(() => new TimewebProvider({ apiKey: 'x', model, baseUrl: 'https://evil.invalid', beforeRequest: async () => {} }));
  const p = new TimewebProvider({ apiKey: 'x', model, beforeRequest: async () => {} });
  for (const patch of [{ max_tokens: -1 }, { max_tokens: 0 }, { max_tokens: 1.1 }, { max_completion_tokens: 10 }, { model: 'other' }]) await assert.rejects(p.chat({ ...request(), ...patch }));
});
test('reports contain full answers, null human scores and separate blind mapping', async () => temporary(async d => {
  const p = makePlan(unverifiedModels(), 1200, 18, false); await writeReports(p, [], d);
  const s = JSON.parse(await readFile(join(d, 'summary.json'), 'utf8'));
  assert.equal(s.status, 'prepared-not-run'); assert.equal(s.winner, null); assert.equal(s.plannedRequests, 27);
  const mapping = JSON.parse(await readFile(join(d, 'reviewer-mapping.json'), 'utf8'));
  assert.equal(new Set(mapping.map((x: { blind: string }) => x.blind)).size, 9);
  const blind = await readFile(join(d, 'blind-review', 'A.md'), 'utf8');
  assert.ok(!blind.includes('anthropic')); assert.ok(!blind.includes('Claude'));
  assert.ok(blind.includes('Ответ пока не получен'));
  await writeReports(p, [], d); assert.deepEqual(JSON.parse(await readFile(join(d, 'reviewer-mapping.json'), 'utf8')), mapping);
}));

// Fictional API IDs and metadata below are for OFFLINE transport tests only, never exported as verified models.
function offlinePlan() {
  return makePlan(unverifiedModels().map((m, i) => ({ ...m, apiModelId: m.apiModelId ?? `test/fixture-${i}`,
    source: 'https://timeweb.cloud/docs/unit-test-fixture', checkedAt: '2026-11-26', inputTokenCeiling: 10000,
    inputBoundSource: 'https://timeweb.cloud/docs/unit-test-fixture', outputLimitParameter: 'max_completion_tokens', outputIncludesReasoning: true,
    temperature: 'supported', reasoningParameters: {}, reasoningSource: 'https://timeweb.cloud/docs/unit-test-fixture',
    maximumInputRate: Math.max(MODELS[i].input, MODELS[i].publicInput) * 1.25,
    maximumOutputRate: Math.max(MODELS[i].output, MODELS[i].publicOutput), pricingSource: 'https://timeweb.cloud/docs/unit-test-fixture' })), 1200, 18, true);
}
test('offline orchestration: all 27 independent calls share prompts/caps; resume sends zero repeats', async () => temporary(async d => {
  const plan = offlinePlan(), budget = new PersistentBudget(join(d, 'ledger.json'));
  await budget.initialize(); let calls = 0;
  const byScenario: Record<string, string> = {};
  const factory = (id: string, beforeRequest: (body: Readonly<Generation>) => Promise<void>) => new TimewebProvider({ model: id, apiKey: 'test-key', beforeRequest,
    fetch: async (_url, init) => {
      calls++; const p = JSON.parse(init!.body as string) as Generation;
      assert.equal(p.messages.length, 2); assert.equal(p.max_completion_tokens, 1200); assert.equal(p.temperature, 0.3);
      assert.equal(p.messages[0].content, loadScenarios().system);
      const scenario = loadScenarios().scenarios.find(s => s.text === p.messages[1].content)!.id;
      byScenario[scenario] ??= JSON.stringify(p.messages); assert.equal(byScenario[scenario], JSON.stringify(p.messages));
      return jsonResponse({ model: id });
    } });
  const runDir = join(d, 'run');
  await executeComparison(plan, budget, runDir, factory);
  assert.equal(calls, 27); assert.equal((await budget.snapshot()).entries.length, 27);
  const summary = JSON.parse(await readFile(join(runDir, 'summary.json'), 'utf8'));
  assert.equal(summary.successfulResponses, 27); assert.equal(summary.status, 'completed-awaiting-human-review');
  assert.equal(summary.records[0].response.text, 'Тестовый ответ, RIR 2, отдых 90 секунд');
  assert.ok(summary.records.every((r: { humanScore: unknown }) => r.humanScore === null));
  await executeComparison(plan, budget, runDir, factory); assert.equal(calls, 27);
}));
test('offline orchestration: unknown bill on HTTP failure stops immediately and preserves full reserve', async () => temporary(async d => {
  const b = new PersistentBudget(join(d, 'ledger.json')); await b.initialize(); let calls = 0;
  await executeComparison(offlinePlan(), b, join(d, 'run'), (id, beforeRequest) => new TimewebProvider({ model: id, apiKey: 'test', beforeRequest,
    fetch: async () => { calls++; return new Response('failure', { status: 500 }); } }));
  assert.equal(calls, 1); const ledger = await b.snapshot(); assert.equal(ledger.entries[0].status, 'uncertain');
  assert.ok(ledger.usedMicros > 0); const summary = JSON.parse(await readFile(join(d, 'run', 'summary.json'), 'utf8'));
  assert.equal(summary.recordedRequests, 1); assert.equal(summary.records[0].error.code, 'http_error');
}));
test('offline orchestration: response model mismatch is saved and stops without substitution', async () => temporary(async d => {
  const b = new PersistentBudget(join(d, 'ledger.json')); await b.initialize(); let calls = 0;
  await executeComparison(offlinePlan(), b, join(d, 'run'), (id, beforeRequest) => new TimewebProvider({ model: id, apiKey: 'test', beforeRequest,
    fetch: async () => { calls++; return jsonResponse({ model: 'test/wrong-model' }); } }));
  assert.equal(calls, 1); const summary = JSON.parse(await readFile(join(d, 'run', 'summary.json'), 'utf8'));
  assert.equal(summary.records[0].error.code, 'unexpected_model_or_fallback');
  assert.equal((await b.snapshot()).entries[0].status, 'uncertain');
}));
test('offline orchestration: budget stop makes no HTTP request and saves partial report', async () => temporary(async d => {
  const b = new PersistentBudget(join(d, 'ledger.json'), 0.01); await b.initialize(); let calls = 0;
  const exitCode = process.exitCode;
  try {
    await executeComparison(offlinePlan(), b, join(d, 'run'), (id, beforeRequest) => new TimewebProvider({ model: id, apiKey: 'test', beforeRequest,
      fetch: async () => { calls++; return jsonResponse(); } }));
    assert.equal(calls, 0); assert.equal((await b.snapshot()).usedMicros, 0);
    const summary = JSON.parse(await readFile(join(d, 'run', 'summary.json'), 'utf8')); assert.ok(summary.stopped);
  } finally { process.exitCode = exitCode; }
}));
test('actual abort signal cancels fake slow transport with no retry', async () => {
  let calls = 0;
  const p = new TimewebProvider({ apiKey: 'test', model, timeoutMs: 10, beforeRequest: async () => {}, fetch: async (_url, init) => {
    calls++; return new Promise<Response>((_resolve, reject) => {
      const timer = setTimeout(() => reject(Error('slow fake')), 100);
      init!.signal!.addEventListener('abort', () => { clearTimeout(timer); reject(Error('aborted')); }, { once: true });
    });
  } });
  await assert.rejects(p.chat(request()), GatewayError); assert.equal(calls, 1);
});
test('catalog lookup refuses missing key before network', async () => {
  await assert.rejects(downloadCatalog({}), /API_KEY/);
});
function fakeCatalog() {
  return { source: BASE_URL + '/models', checkedAt: '2026-11-26T13:33:26.380Z', data: MODELS.map((m, i) => ({
    id: m.apiModelId ?? 'deepseek/deepseek-flash', ...(i === 2 || i === 8 ? {} : { mode: 'chat', max_input_tokens: 1000000, max_output_tokens: 128000 }) })) };
}
test('catalog import confirms eight versioned IDs and preserves DeepSeek version uncertainty', () => {
  const facts = selectedCatalogEvidence(fakeCatalog());
  assert.equal(facts.filter(f => f.identityConfirmed).length, 8);
  assert.equal(facts[5].candidateApiModelId, 'deepseek/deepseek-flash');
  assert.equal(facts[5].apiModelId, null); assert.equal(facts[5].identityConfirmed, false);
  const merged = mergeCatalogEvidence(fakeCatalog());
  assert.equal(merged[0].inputTokenCeiling, 1000000);
  assert.equal(merged[5].apiModelId, null); assert.equal(merged[5].inputTokenCeiling, null);
});
test('catalog never invents MiMo limits, temperature, reasoning or prices', () => {
  const merged = mergeCatalogEvidence(fakeCatalog());
  for (const i of [2, 8]) { assert.equal(merged[i].inputTokenCeiling, null); assert.equal(merged[i].catalogMaxOutputTokens, null); }
  assert.ok(merged.every(m => m.temperature === null && m.reasoningParameters === null && m.maximumInputRate === null && m.outputIncludesReasoning === null));
});
test('catalog import rejects stale identity conflicts, missing models, duplicates and false provenance', () => {
  const s = fakeCatalog();
  assert.throws(() => selectedCatalogEvidence({ ...s, source: 'https://evil.invalid/models' }));
  assert.throws(() => selectedCatalogEvidence({ ...s, data: s.data.slice(0, -1) }));
  assert.throws(() => selectedCatalogEvidence({ ...s, data: [...s.data, s.data[0]] }));
  const previous = unverifiedModels(); previous[1].apiModelId = 'test/wrong-model';
  assert.throws(() => mergeCatalogEvidence(s, previous), /conflicts/);
});
test('catalog merge preserves previously verified tighter token bounds and pricing', () => {
  const previous = unverifiedModels(); previous[0].inputTokenCeiling = 10000;
  previous[0].inputBoundSource = 'https://timeweb.cloud/docs/verified-tokenizer'; previous[0].maximumInputRate = 20;
  const merged = mergeCatalogEvidence(fakeCatalog(), previous);
  assert.equal(merged[0].inputTokenCeiling, 10000); assert.equal(merged[0].maximumInputRate, 20);
});
test('all 27 maximum reservations must fit before an otherwise verified plan is ready', () => {
  const p = offlinePlan(); assert.ok(p.ready); assert.ok(p.guaranteedTotalReservationRub! <= 18);
  const huge = p.rows.map(r => ({ ...r.verified, inputTokenCeiling: 1000000 }));
  const blocked = makePlan(huge, 1200, 18, true);
  assert.equal(blocked.ready, false); assert.ok(blocked.guaranteedTotalReservationRub! > 18);
  assert.ok(blocked.globalBlockers.includes('Full 27-request reservations exceed primary budget'));
});
