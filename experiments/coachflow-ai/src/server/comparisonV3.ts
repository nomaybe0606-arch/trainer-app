import { writeFile, mkdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildContext } from '../context.ts';
import type { ProviderRequest } from '../contracts.ts';
import { LayeredContextBuilder, EmptyContextSource } from './context.ts';
import { EXPLAINED_SCHEMA, EXPLAINED_SYSTEM, createExplainedFixtures } from './programV3.ts';
import { structuredChatRequest } from '../timeweb/adapter.ts';
import { LUNA_MODEL } from './runtime.ts';

export const V3_OUTPUT = fileURLToPath(new URL('../../../../output/coachflow-ai-contract-v3/', import.meta.url));
export async function buildComparisonPair() {
  const common: ProviderRequest = {requestId: 'comparison-v3-scenario-a', system: EXPLAINED_SYSTEM, kind: 'generate', dialogue: [],
    message: {source: 'text', text: 'Составь одну следующую тренировку синтетическому клиенту на указанную дату. Учитывай историю, ограничения, тип нагрузки и неизвестные данные. Объясни значимые решения по нагрузке, объёму, RIR и отдыху; укажи допущения и гипотезы. Верни только JSON coachflow.ai/v3.'},
    targets: [{draftId: 'draft-comparison-v3-a', clientId: 'demo-client-a', date: '2026-11-30', current: null}],
    context: buildContext(createExplainedFixtures(), ['demo-client-a']), responseContract: structuredClone(EXPLAINED_SCHEMA)};
  const scope = {trainerId: 'demo-trainer', clientIds: ['demo-client-a']};
  const withKnowledge = structuredClone(common), withoutKnowledge = structuredClone(common);
  withKnowledge.contextBlocks = await new LayeredContextBuilder().build(scope, common);
  withoutKnowledge.contextBlocks = await new LayeredContextBuilder(['knowledge', 'examples', 'methodology'].map(k => new EmptyContextSource(k as 'knowledge' | 'examples' | 'methodology'))).build(scope, common);
  const generation = {maxCompletionTokens: 8192, outputMode: 'local' as const};
  const variants = [{variant: 'without-knowledge', request: withoutKnowledge}, {variant: 'with-knowledge', request: withKnowledge}].map(v => {
    const httpBody = structuredChatRequest(v.request, LUNA_MODEL, generation);
    const inputBytes = Buffer.byteLength(JSON.stringify(httpBody.messages), 'utf8');
    return {...v, httpBody, inputBytes, inputTokensEstimate: Math.ceil(inputBytes / 4),
      estimatedRub: (Math.ceil(inputBytes / 4) * 17.5 + generation.maxCompletionTokens * 68) / 1e6, indicativeReserveRub: 2};
  });
  const plan = {version: 'coachflow-comparison-v3/v1', model: LUNA_MODEL, generation, syntheticOnly: true, paidCalls: 0,
    executionAuthorized: false, noAutomaticRetry: true, budgetRub: 18, requiredReservesRub: 4,
    methodology: 'Same system (including common Core Policy), date, message, context, schema, parameters and targets. Only knowledge/examples blocks differ. Tests thematic retrieval, not Core Policy contribution.',
    caveats: ['bytes/4 is not a guaranteed tokenizer or charge bound', 'Reasoning is included in completion cap',
      'One response each is not a definitive expert comparison', 'Existing uncertain budget entry and authorization gates are unchanged'], variants};
  return {...plan, approvalHash: createHash('sha256').update(JSON.stringify(plan)).digest('hex')};
}
export async function prepareComparisonV3() {
  const plan = await buildComparisonPair();
  await mkdir(V3_OUTPUT, {recursive: true});
  await writeFile(resolve(V3_OUTPUT,'comparison-plan.json'), JSON.stringify(plan, null, 2) + '\n');
  return plan;
}
