import { BASE_URL } from './adapter.ts';
export function timewebConfig(env: Readonly<Record<string, string | undefined>>, needKey = false) {
  if (Object.entries(env).some(([k, v]) => /^(VITE_|NEXT_PUBLIC_|PUBLIC_).*?(KEY|TOKEN|SECRET)/.test(k) && v && /AI|GATEWAY|OPENAI|DEEPSEEK|GEMINI/.test(k))) throw Error('Public AI secrets forbidden');
  if (env.AI_PROVIDER && env.AI_PROVIDER !== 'timeweb') throw Error('Set AI_PROVIDER=timeweb for benchmark');
  const apiKey = env.AI_API_KEY ?? '';
  if (needKey && !apiKey.trim()) throw Error('Add AI_API_KEY in ignored .env.timeweb.local');
  if (env.AI_BASE_URL && env.AI_BASE_URL !== BASE_URL) throw Error('Unexpected Gateway endpoint');
  const budgetRub = env.AI_BUDGET_RUB === undefined ? 18 : Number(env.AI_BUDGET_RUB);
  const maxOutputTokens = env.AI_MAX_OUTPUT_TOKENS === undefined ? 1200 : Number(env.AI_MAX_OUTPUT_TOKENS);
  if (!(budgetRub > 0 && budgetRub <= 18)) throw Error('Primary budget must be > 0 and <= 18 RUB');
  if (!Number.isSafeInteger(maxOutputTokens) || maxOutputTokens < 256 || maxOutputTokens > 2400) throw Error('Output cap must be 256..2400 tokens; regenerate comparison plan when changing');
  if (env.AI_MODEL && env.AI_MODEL !== 'all') throw Error('Primary comparison uses all nine models; subsets require a new agreed plan');
  return { apiKey, budgetRub, maxOutputTokens, fallbacksDisabled: env.AI_GATEWAY_FALLBACKS_DISABLED === 'true' };
}
