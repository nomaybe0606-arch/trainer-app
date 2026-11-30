import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { randomInt } from 'node:crypto';
import { TimewebProvider, GatewayError, BASE_URL, redactSecret } from './adapter.ts';
import type { ChatResult, Generation } from './adapter.ts';
import { PersistentBudget, maximumCost } from './budget.ts';
import { timewebConfig } from './config.ts';
import { MODELS, blockers, unverifiedModels } from './models.ts';
import type { VerifiedModel } from './models.ts';
import { checkAnswer, loadScenarios, sha256 } from './scenarios.ts';
import type { ScenarioId } from './scenarios.ts';
import { mergeCatalogEvidence, selectedCatalogEvidence } from './catalogMetadata.ts';
import type { CatalogSnapshot } from './catalogMetadata.ts';

const moduleRoot = fileURLToPath(new URL('../../', import.meta.url));
export const OUTPUT = resolve(moduleRoot, '../../output/coachflow-ai-stage2');
export const LEDGER = resolve(OUTPUT, 'budget-ledger.json');
const localModels = resolve(moduleRoot, 'timeweb-models.local');
const save = async (file: string, value: unknown) => writeFile(file, JSON.stringify(value, null, 2) + '\n', { mode: 0o600 });
async function reviewedModels(): Promise<VerifiedModel[]> {
  try {
    const value: unknown = JSON.parse(await readFile(localModels, 'utf8'));
    if (!Array.isArray(value) || value.length !== 9 || value.some((m, i) => m?.name !== MODELS[i].name)) throw Error('Model review must contain exactly the nine models in fixed order');
    return value as VerifiedModel[];
  } catch (e) { if ((e as NodeJS.ErrnoException).code === 'ENOENT') return unverifiedModels(); throw e; }
}
export function makePlan(models: VerifiedModel[], maxOutputTokens: number, budgetRub: number, fallbacksDisabled: boolean) {
  const suite = loadScenarios();
  const rows = models.map((m, i) => {
    const base = MODELS[i];
    const issues = blockers(m);
    if (!fallbacksDisabled) issues.push('Gateway key fallback not confirmed disabled');
    const inputRate = Math.max(base.input, base.publicInput) * (i === 1 ? 1.25 : 1);
    const outputRate = Math.max(base.output, base.publicOutput);
    const scenarios = suite.scenarios.map(s => {
      const utf8Bytes = Buffer.byteLength(suite.system + s.text, 'utf8');
      // Forecast only. Neither heuristic is permitted to authorize an HTTP request.
      const estimatedInputTokens = Math.ceil(utf8Bytes / 4);
      const stressInputTokens = utf8Bytes + 64;
      return { scenario: s.id, utf8Bytes, estimatedInputTokens,
        forecastRub: (estimatedInputTokens * inputRate + maxOutputTokens * outputRate) / 1e6,
        sensitivityRub: (stressInputTokens * inputRate + maxOutputTokens * outputRate) / 1e6,
        guaranteedReservationMicros: issues.length ? null : maximumCost(m.inputTokenCeiling!, maxOutputTokens, m.maximumInputRate!, m.maximumOutputRate!) };
    });
    return { ...base, verified: m, blockers: issues, scenarios };
  });
  const allReservations = rows.flatMap(r => r.scenarios.map(s => s.guaranteedReservationMicros));
  const guaranteedTotalReservationRub = allReservations.every((v): v is number => v !== null)
    ? allReservations.reduce((n, v) => n + v, 0) / 1e6 : null;
  const globalBlockers: string[] = [];
  if (guaranteedTotalReservationRub === null) globalBlockers.push('Full 27-request cost bound unavailable');
  else if (guaranteedTotalReservationRub > budgetRub) globalBlockers.push('Full 27-request reservations exceed primary budget');
  const plan = { suiteVersion: suite.version, hashes: suite.hashes, rubrics: suite.rubrics, maxOutputTokens, budgetRub,
    temperature: 0.3, phase: 'primary-only', rows, noRetries: true, fallbackDisabled: fallbacksDisabled,
    forecastRub: rows.reduce((n, m) => n + m.scenarios.reduce((a, s) => a + s.forecastRub, 0), 0),
    sensitivityRub: rows.reduce((n, m) => n + m.scenarios.reduce((a, s) => a + s.sensitivityRub, 0), 0),
    guaranteedTotalReservationRub, globalBlockers,
    forecastCaveat: 'Heuristics, not a spending guarantee. Output assumed at cap; actual tokenization/cache/tier/reasoning semantics require verified metadata. No paid call without certified bounds.',
    ready: globalBlockers.length === 0 && rows.every(r => r.blockers.length === 0) };
  return { ...plan, approvalHash: sha256(JSON.stringify(plan)) };
}
type Plan = ReturnType<typeof makePlan>;
export interface ResultRecord {
  requestKey: string; modelName: string; apiModelId: string; scenario: ScenarioId; at: string;
  parameters: Generation; response: ChatResult | null; error: { code: string; status: number | null } | null;
  reservedMaximumRub: number; calculatedConservativeRub: number | null; apiCostRub: null;
  elapsedMs: number; checks: ReturnType<typeof checkAnswer>; humanScore: null;
}
function parameters(m: VerifiedModel, id: ScenarioId, maxOutputTokens: number): Generation {
  const suite = loadScenarios(); const scenario = suite.scenarios.find(s => s.id === id)!;
  return { model: m.apiModelId!, messages: [{ role: 'system', content: suite.system }, { role: 'user', content: scenario.text }],
    stream: false, ...(m.temperature === 'supported' ? { temperature: 0.3 } : {}),
    ...m.reasoningParameters, [m.outputLimitParameter!]: maxOutputTokens };
}
export async function writeReports(plan: Plan, records: ResultRecord[], directory = OUTPUT, stopped: string | null = null) {
  await mkdir(directory, { recursive: true });
  const summary = { status: records.length === 27 && records.every(r => !r.error) ? 'completed-awaiting-human-review' : records.length ? 'partial' : 'prepared-not-run', plannedRequests: 27, recordedRequests: records.length,
    successfulResponses: records.filter(r => r.response && !r.error).length,
    paidCallsExecutedByPreparation: 0, approvalHash: plan.approvalHash, forecastRub: plan.forecastRub, sensitivityRub: plan.sensitivityRub,
    forecastCaveat: plan.forecastCaveat, guaranteedTotalReservationRub: plan.guaranteedTotalReservationRub,
    globalBlockers: plan.globalBlockers, ready: plan.ready, stopped, models: plan.rows, records,
    humanScores: null, winner: null, apiBillingCostAvailable: false };
  await save(resolve(directory, 'summary.json'), summary);
  const lines = ['# CoachFlow AI — Timeweb, этап 2', '', `Статус: ${records.length ? `получено записей: ${records.length}/27` : 'подготовлено, платные запросы не выполнены'}.`,
    `План: ${plan.approvalHash}`, '', `Прогноз при UTF-8 bytes/4 и полном выходе ${plan.maxOutputTokens}: ${plan.forecastRub.toFixed(4)} ₽.`,
    `Чувствительность при 1 токене/байт + 64: ${plan.sensitivityRub.toFixed(4)} ₽. Это не гарантированный потолок.`,
    'Потолок этапа 18 ₽; углублённые 17 ₽ и резерв 5 ₽ недоступны раннеру. Неизвестные пределы блокируют POST.', '',
    `Гарантированный резерв всех 27 запросов: ${plan.guaranteedTotalReservationRub ?? 'не установлен'} ₽.`,
    ...plan.globalBlockers.map(b => `Блокировка плана: ${b}`), '',
    '| Модель | API ID | Блокирующие проверки |', '|---|---|---|',
    ...plan.rows.map(m => `| ${m.name} | ${m.verified.apiModelId ?? 'не подтверждён'} | ${m.blockers.join('; ') || 'нет'} |`), '',
    '## Результаты', '', ...records.map(r => `- ${r.modelName}/${r.scenario}: ${r.error?.code ?? r.response?.finishReason}; ${r.elapsedMs} ms; резерв ${r.reservedMaximumRub.toFixed(6)} ₽; расчёт ${r.calculatedConservativeRub ?? 'неизвестен'} ₽.`), '',
    'Экспертные оценки не выставлены. Автопроверки проверяют формат и отмечают места для проверки человеком; корректность истории в свободном тексте и качество программы не доказаны. Победитель не выбран.',
    'Суммы расчётные; reasoning — подмножество completion_tokens и второй раз не прибавляется. Кэш-алиасы не суммируются. Резерв не освобождается автоматически даже после ошибки или получения usage.',
    ...(stopped ? ['', `Остановка: ${stopped}`] : []), ''];
  await writeFile(resolve(directory, 'summary.md'), lines.join('\n'));
  // Randomized mapping is created once and is deliberately OUTSIDE the blind packet.
  const mappingPath = resolve(directory, 'reviewer-mapping.json');
  let mapping: Array<{ blind: string; name: string }>;
  try { mapping = JSON.parse(await readFile(mappingPath, 'utf8')) as typeof mapping; }
  catch (e) {
    if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e;
    const names = MODELS.map(m => m.name);
    for (let i = names.length - 1; i > 0; i--) { const j = randomInt(i + 1); [names[i], names[j]] = [names[j], names[i]]; }
    mapping = names.map((name, i) => ({ blind: String.fromCharCode(65 + i), name })); await save(mappingPath, mapping);
  }
  const blindDir = resolve(directory, 'blind-review'); await mkdir(blindDir, { recursive: true });
  await save(resolve(blindDir, 'rubrics.json'), loadScenarios().rubrics);
  for (const item of mapping) {
    const entries = records.filter(r => r.modelName === item.name);
    const text = [`# Модель ${item.blind}`, '', ...(['A', 'B', 'C'] as const).flatMap(id => {
      const result = entries.find(r => r.scenario === id);
      let answer = result?.response?.text ?? 'Ответ пока не получен.';
      for (const m of plan.rows) for (const brand of [m.name, m.verified.apiModelId].filter((v): v is string => !!v)) answer = answer.split(brand).join('[модель]');
      return [`## Сценарий ${id}`, '', answer, '', 'Оценка эксперта: не выставлена.', ''];
    })];
    await writeFile(resolve(blindDir, `${item.blind}.md`), text.join('\n'));
  }
}
export async function prepare(env: Readonly<Record<string, string | undefined>> = process.env) {
  const c = timewebConfig(env), models = await reviewedModels();
  const plan = makePlan(models, c.maxOutputTokens, c.budgetRub, c.fallbacksDisabled);
  await mkdir(OUTPUT, { recursive: true }); await save(resolve(OUTPUT, 'plan.json'), plan);
  await save(resolve(OUTPUT, 'verified-models.example.json'), unverifiedModels());
  // Preparation never initializes/resets the monetary ledger or touches previous run artifacts.
  await writeReports(plan, [], resolve(OUTPUT, 'preparation'));
  console.log(`Prepared, no model calls. Forecast ${plan.forecastRub.toFixed(4)} RUB, sensitivity ${plan.sensitivityRub.toFixed(4)} RUB. Ready: ${plan.ready}. Plan: ${plan.approvalHash}`);
  return plan;
}
export async function downloadCatalog(env: Readonly<Record<string, string | undefined>> = process.env, transport: typeof fetch = globalThis.fetch) {
  const c = timewebConfig(env, true);
  // Read-only discovery, never POST and never a generation request.
  const response = await transport(BASE_URL + '/models', { method: 'GET', redirect: 'error',
    headers: { Authorization: `Bearer ${c.apiKey}` }, signal: AbortSignal.timeout(20_000) });
  if (!response.ok) throw new GatewayError('catalog_http_error', response.status);
  const parsed = redactSecret(JSON.parse(await response.text()), c.apiKey) as { data?: unknown };
  if (!Array.isArray(parsed.data)) throw Error('Unexpected model catalog');
  await mkdir(OUTPUT, { recursive: true });
  await save(resolve(OUTPUT, 'gateway-catalog.json'), { source: BASE_URL + '/models', checkedAt: new Date().toISOString(), data: parsed.data });
  console.log('Read-only model catalog saved locally; no generation requests. Mapping and limits still require review.');
}
export async function importCatalogMetadata() {
  const snapshot = JSON.parse(await readFile(resolve(OUTPUT, 'gateway-catalog.json'), 'utf8')) as CatalogSnapshot;
  const facts = selectedCatalogEvidence(snapshot);
  const metadata = mergeCatalogEvidence(snapshot, await reviewedModels());
  await save(localModels, metadata);
  await save(resolve(moduleRoot, 'data/timeweb-v01/catalog.snapshot.json'), { source: snapshot.source, checkedAt: snapshot.checkedAt,
    facts, unresolved: ['DeepSeek alias version', 'MiMo token limits', 'Per-model generation parameters', 'Reasoning mode', 'Maximum cache/tier tariffs'] });
  console.log('Catalog facts imported: eight versioned IDs; DeepSeek alias identity and unsupported metadata remain blocked. No network calls.');
}
export async function assessReadiness(env: Readonly<Record<string, string | undefined>> = process.env) {
  const c = timewebConfig(env), models = await reviewedModels();
  const suite = loadScenarios();
  const alternatives = [1200, 2400, 4096].map(cap => {
    const p = makePlan(models, cap, c.budgetRub, c.fallbacksDisabled);
    return { cap, forecastRub: p.forecastRub, sensitivityRub: p.sensitivityRub,
      guaranteedTotalReservationRub: p.guaranteedTotalReservationRub, ready: p.ready,
      supportedByCurrentLocalCap: cap <= 2400,
      adequacy: 'Not empirically verified; shared reasoning/output cap can leave insufficient visible text' };
  });
  const source = JSON.parse(await readFile(resolve(OUTPUT, 'gateway-catalog.json'), 'utf8')) as CatalogSnapshot;
  const facts = selectedCatalogEvidence(source);
  const contextReservationInputOnlyRub = facts.filter(f => f.maxInputTokens !== null).reduce((n, f) => {
    const i = MODELS.findIndex(m => m.name === f.name), base = MODELS[i];
    return n + f.maxInputTokens! * Math.max(base.input, base.publicInput) * (i === 1 ? 1.25 : 1) * 3 / 1e6;
  }, 0);
  const assessment = { checkedAt: source.checkedAt, modelCount: 9, plannedRequests: 27, paidRequestsMade: 0,
    inputEstimateMethod: 'UTF-8 bytes/4, forecast only; not used by financial authorization',
    sensitivityMethod: 'one token per UTF-8 byte + 64, forecast only; not a certified tokenizer/framing bound',
    alternatives, recommendation: { proposedCap: 2400, appliedToLocalEnvironment: false,
      condition: 'Only after per-model reasoning mode and visible-text headroom are verified. 1200 is not demonstrated sufficient. Increasing the shared cap alone does not guarantee full answers.' },
    fullContextReservation: { modelsWithKnownInputLimit: facts.filter(f => f.maxInputTokens !== null).length,
      inputOnlyRub: contextReservationInputOnlyRub, note: 'At base conservative rates for catalog maximum contexts, NOT expected actual input or a bill. MiMo and maximum tier/cache prices remain unknown.' },
    gatewayContract: { source: 'https://raw.githubusercontent.com/timeweb-cloud/sdk-go/main/api/openapi.yaml',
      schema: 'components.schemas.ai-gateway-chat-completion-request', parameter: 'max_completion_tokens',
      includesReasoning: true, legacyAlias: 'max_tokens', perModelParameterSupportConfirmed: false },
    remainingBlockers: ['DeepSeek alias version', 'Per-model temperature and reasoning parameters', 'MiMo token limits',
      'Cache and context-tier maximum prices', 'Exact or proven conservative input token count including framing',
      'Output headroom with chosen reasoning mode', 'Gateway fallback disabled confirmation'],
    scenarioHashesUnchanged: suite.hashes };
  await save(resolve(OUTPUT, 'readiness.json'), assessment);
  const proposal = makePlan(models, 2400, c.budgetRub, c.fallbacksDisabled);
  await save(resolve(OUTPUT, 'proposal-2400-plan.json'), proposal);
  console.log(JSON.stringify({ alternatives, proposedCap: 2400, proposalReady: proposal.ready, contextReservationInputOnlyRub }, null, 2));
  return assessment;
}
export async function runPaid(ownerHash: string | undefined, env: Readonly<Record<string, string | undefined>> = process.env) {
  const c = timewebConfig(env, true), models = await reviewedModels();
  const plan = makePlan(models, c.maxOutputTokens, c.budgetRub, c.fallbacksDisabled);
  const saved: unknown = JSON.parse(await readFile(resolve(OUTPUT, 'plan.json'), 'utf8'));
  if (!ownerHash || ownerHash !== plan.approvalHash || JSON.stringify(saved) !== JSON.stringify(plan)) throw Error('Explicit owner approval of the current prepared plan hash required');
  if (!plan.ready) throw Error('Unverified model IDs, capabilities or cost bounds: paid run blocked');
  const budget = new PersistentBudget(LEDGER, c.budgetRub);
  // Initialization is a separate explicit CLI step, never an automatic reset on resume.
  const previous = await budget.snapshot();
  if (previous.entries.some(e => e.status !== 'completed')) throw Error('Uncertain/interrupted reservation requires manual billing reconciliation before resuming');
  const runDir = resolve(OUTPUT, 'runs', plan.approvalHash);
  await executeComparison(plan, budget, runDir, (model, beforeRequest) => new TimewebProvider({ apiKey: c.apiKey, baseUrl: BASE_URL, model, beforeRequest }));
}
// Transport factory keeps orchestration testable without network or credentials. CLI authorization is above.
export async function executeComparison(plan: Plan, budget: PersistentBudget, runDir: string,
  providerFactory: (model: string, beforeRequest: (body: Readonly<Generation>) => Promise<void>) => TimewebProvider) {
  if (!plan.ready) throw Error('Comparison not ready');
  await mkdir(resolve(runDir, 'requests'), { recursive: true });
  const records: ResultRecord[] = [];
  let stopped: string | null = null;
  try {
    for (const row of plan.rows) for (const s of row.scenarios) {
      const requestKey = `${plan.approvalHash}:${row.name}:${s.scenario}`;
      const file = resolve(runDir, 'requests', `${MODELS.findIndex(m => m.name === row.name) + 1}-${s.scenario}.json`);
      try { records.push(JSON.parse(await readFile(file, 'utf8')) as ResultRecord); continue; }
      catch (e) { if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw Error('Existing result unreadable: manual review required'); }
      const request = parameters(row.verified, s.scenario, plan.maxOutputTokens);
      const reserved = s.guaranteedReservationMicros!;
      let didReserve = false;
      const provider = providerFactory(request.model, async body => {
          if (JSON.stringify(body) !== JSON.stringify(request)) throw Error('Unapproved request mutation');
          await budget.reserve(requestKey, reserved); didReserve = true;
        });
      const record: ResultRecord = { requestKey, modelName: row.name, apiModelId: request.model, scenario: s.scenario,
        at: new Date().toISOString(), parameters: request, response: null, error: null, reservedMaximumRub: reserved / 1e6,
        calculatedConservativeRub: null, apiCostRub: null, elapsedMs: 0, checks: [], humanScore: null };
      const start = performance.now();
      try {
        const response = await provider.chat(request); record.response = response;
        record.checks = checkAnswer(s.scenario, response.text, response.finishReason);
        if (response.model !== request.model) throw new GatewayError('unexpected_model_or_fallback');
        if (!response.usage.valid) throw new GatewayError('usage_missing_or_inconsistent');
        if (response.usage.inputTokens! > row.verified.inputTokenCeiling! || response.usage.outputTokens! > plan.maxOutputTokens) throw new GatewayError('verified_token_ceiling_violated');
        record.calculatedConservativeRub = maximumCost(Math.max(1, response.usage.inputTokens!), Math.max(1, response.usage.outputTokens!), row.verified.maximumInputRate!, row.verified.maximumOutputRate!) / 1e6;
        await budget.mark(requestKey, 'completed');
      } catch (e) {
        if (!didReserve) throw e; // No HTTP, budget/safety preflight stopped this request.
        record.error = e instanceof GatewayError ? { code: e.code, status: e.status } : { code: 'local_post_reservation_failure', status: null };
        await budget.mark(requestKey, 'uncertain'); stopped = 'Request failed or billing/capability mismatch; reservation retained, no automatic retry';
      }
      record.elapsedMs = Math.round(performance.now() - start);
      await save(file, record); records.push(record); await writeReports(plan, records, runDir, stopped);
      if (stopped) return;
    }
  } catch {
    stopped = 'Stopped by budget, existing reservation, or local integrity check. No automatic retry; inspect ledger and saved request files.';
    process.exitCode = 1;
  } finally { await writeReports(plan, records, runDir, stopped); }
}
async function main() {
  const command = process.argv[2] ?? 'prepare';
  if (command === 'prepare') await prepare();
  else if (command === 'catalog') await downloadCatalog();
  else if (command === 'metadata') await importCatalogMetadata();
  else if (command === 'assess') await assessReadiness();
  else if (command === 'run') await runPaid(process.argv.find(a => a.startsWith('--owner-approved='))?.slice('--owner-approved='.length));
  else if (command === 'init-ledger' && process.argv.includes('--new-experiment-approved')) {
    const c = timewebConfig(process.env); await new PersistentBudget(LEDGER, c.budgetRub).initialize(); console.log('Ledger initialized or preserved; never delete/reset after spending.');
  } else throw Error('Commands: prepare | init-ledger --new-experiment-approved | run --owner-approved=<reviewed-plan-hash>');
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main().catch(() => { console.error('Benchmark stopped. Check prepared report, local config and ledger. Secrets and raw provider errors are not printed.'); process.exitCode = 1; });
}
