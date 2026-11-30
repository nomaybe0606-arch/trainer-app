// Snapshot: 2026-11-26. Numeric public catalog IDs are NOT Chat Completions IDs.
export interface ModelSpec {
  name: string; catalogId: number; apiModelId: string | null;
  input: number; output: number; publicInput: number; publicOutput: number;
  idSource: string | null;
}
const catalog = 'https://timeweb.cloud/services/ai-gateway';
export const CATALOG_SOURCE = catalog;
export const MODELS: readonly ModelSpec[] = [
  { name: 'Claude 5.5 Haiku', catalogId: 337, apiModelId: 'anthropic/claude-haiku-5-5', input: 14, output: 68, publicInput: 13.5, publicOutput: 67.5, idSource: 'https://timeweb.cloud/docs/ai-gateway/token-caching' },
  { name: 'GPT-6 Luna', catalogId: 287, apiModelId: 'openai/gpt-6-luna', input: 14, output: 68, publicInput: 13.5, publicOutput: 67.5, idSource: 'https://api.timeweb.ai/v1/models' },
  { name: 'MiMo V2.6 Flash', catalogId: 351, apiModelId: 'xiaomi/mimo-v2.6-flash', input: 19, output: 38, publicInput: 18.9, publicOutput: 37.8, idSource: 'https://api.timeweb.ai/v1/models' },
  { name: 'Qwen 3.8 Flash', catalogId: 343, apiModelId: 'dashscope/qwen3.8-flash', input: 20, output: 63, publicInput: 20.25, publicOutput: 63.45, idSource: 'https://api.timeweb.ai/v1/models' },
  { name: 'GLM 5.3 Flash', catalogId: 259, apiModelId: 'zai/glm-5.3-flash', input: 20, output: 68, publicInput: 20.25, publicOutput: 67.5, idSource: 'https://api.timeweb.ai/v1/models' },
  { name: 'DeepSeek V4.1 Flash', catalogId: 271, apiModelId: null, input: 41, output: 162, publicInput: 40.5, publicOutput: 162, idSource: null },
  { name: 'Gemini 3.1 Flash Lite', catalogId: 111, apiModelId: 'gemini/gemini-3.1-flash-lite', input: 34, output: 203, publicInput: 34, publicOutput: 203, idSource: 'https://api.timeweb.ai/v1/models' },
  { name: 'Qwen 3.7 Plus', catalogId: 185, apiModelId: 'dashscope/qwen3.7-plus', input: 54, output: 216, publicInput: 54, publicOutput: 216, idSource: 'https://api.timeweb.ai/v1/models' },
  { name: 'MiMo V2.6 Pro', catalogId: 349, apiModelId: 'xiaomi/mimo-v2.6-pro', input: 59, output: 117, publicInput: 58.725, publicOutput: 117.45, idSource: 'https://api.timeweb.ai/v1/models' },
];

// These fields require evidence from the actual Gateway model card. Null blocks POST.
export interface VerifiedModel {
  name: string; apiModelId: string | null; source: string | null; checkedAt: string | null;
  inputTokenCeiling: number | null; inputBoundSource: string | null;
  outputLimitParameter: 'max_tokens' | 'max_completion_tokens' | null;
  outputIncludesReasoning: boolean | null;
  temperature: 'supported' | 'unsupported' | null;
  reasoningParameters: Record<string, string | number | boolean> | null;
  reasoningSource: string | null;
  // Worst applicable rate including long-context tiers and cache writes, never a cache discount.
  maximumInputRate: number | null; maximumOutputRate: number | null; pricingSource: string | null;
  catalogMaxOutputTokens?: number | null;
}
export function unverifiedModels(): VerifiedModel[] {
  return MODELS.map(m => ({ name: m.name, apiModelId: m.apiModelId, source: m.idSource, checkedAt: m.idSource ? '2026-11-26' : null,
    inputTokenCeiling: null, inputBoundSource: null, outputLimitParameter: null, outputIncludesReasoning: null,
    temperature: null, reasoningParameters: null, reasoningSource: null, maximumInputRate: null, maximumOutputRate: null, pricingSource: null }));
}
const positive = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n) && n > 0;
const official = (s: unknown): s is string => typeof s === 'string' && /^https:\/\/(?:timeweb\.cloud|api\.timeweb\.ai)\//.test(s);
export function blockers(m: VerifiedModel): string[] {
  const base = MODELS.find(x => x.name === m.name);
  const errors: string[] = [];
  if (!base) errors.push('Model outside the nine-model allowlist');
  if (!m.apiModelId || !/^[\w.-]+\/[\w.-]+$/.test(m.apiModelId) || !official(m.source) || !m.checkedAt) errors.push('API ID not verified');
  if (base?.apiModelId && m.apiModelId !== base.apiModelId) errors.push('Confirmed model ID mismatch');
  if (m.apiModelId && /deepseek.*(?:v4[-.]?pro|v4[-.]?1[-.]?pro)/i.test(m.apiModelId)) errors.push('Unapproved DeepSeek Pro model');
  if (!Number.isSafeInteger(m.inputTokenCeiling) || !positive(m.inputTokenCeiling) || !official(m.inputBoundSource)) errors.push('Guaranteed input token ceiling not verified');
  if (!['max_tokens', 'max_completion_tokens'].includes(m.outputLimitParameter ?? '') || m.outputIncludesReasoning !== true) errors.push('Inclusive output/reasoning ceiling not verified');
  if (!['supported', 'unsupported'].includes(m.temperature ?? '')) errors.push('Temperature support not verified');
  if (m.reasoningParameters === null || !official(m.reasoningSource)) errors.push('Comparable reasoning mode not verified');
  if (!positive(m.maximumInputRate) || !positive(m.maximumOutputRate) || !official(m.pricingSource)
    || (base && (m.maximumInputRate! < Math.max(base.input, base.publicInput) || m.maximumOutputRate! < Math.max(base.output, base.publicOutput)))) errors.push('Maximum tariff including cache/tier not verified');
  const allowed = ['reasoning_effort', 'thinking', 'enable_thinking'];
  if (m.reasoningParameters && Object.entries(m.reasoningParameters).some(([k, v]) => !allowed.includes(k) || !['string', 'number', 'boolean'].includes(typeof v))) errors.push('Unreviewed generation parameter');
  return errors;
}
