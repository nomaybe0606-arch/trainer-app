import type { PriceRate, ProviderId } from './contracts.ts';
import { MockProvider } from './mockProvider.ts';
import { TimewebProvider } from './timeweb/adapter.ts';
import type { AdapterOptions } from './timeweb/adapter.ts';

export function loadServerConfig(environment: Readonly<Record<string, string | undefined>>) {
  if (Object.keys(environment).some(k => /^(VITE_|NEXT_PUBLIC_|PUBLIC_)(AI_API_KEY|OPENAI_API_KEY|DEEPSEEK_API_KEY|GEMINI_API_KEY)$/.test(k) && environment[k])) throw Error('AI keys must not be public environment variables');
  const provider = environment.AI_PROVIDER ?? 'mock';
  if (!['mock', 'openai', 'deepseek', 'gemini', 'timeweb'].includes(provider)) throw Error('Unknown provider');
  const model = environment.AI_MODEL ?? (provider==='timeweb'?'openai/gpt-6-luna':'mock-coach-v1');
  if (!model.trim()) throw Error('Model is required');
  const input = environment.AI_PRICE_INPUT_PER_MILLION, output = environment.AI_PRICE_OUTPUT_PER_MILLION;
  const rates: Record<string, PriceRate> = {};
  if ((input === undefined) !== (output === undefined)) throw Error('Configure both input and output prices');
  if (input !== undefined && output !== undefined) {
    if (!input.trim() || !output.trim()) throw Error('Empty prices are unknown, not zero');
    rates[`${provider}/${model}`] = { inputPerMillion: Number(input), outputPerMillion: Number(output),
      currency: environment.AI_PRICE_CURRENCY ?? 'USD', note: 'Owner-configured estimate, not a billing or credit policy' };
  }
  // Intentionally return no key. Future server adapters receive secrets separately.
  return { provider: provider as ProviderId, model, rates };
}
export function createProvider(config: ReturnType<typeof loadServerConfig>, server?:AdapterOptions) {
  if(config.provider==='timeweb'&&server){
    if(server.model!==config.model)throw Error('Provider model configuration mismatch');
    return new TimewebProvider(server);
  }
  if (config.provider !== 'mock') throw Error('Real provider adapters are not enabled in stage 1; owner approval and a server-only key are required');
  return new MockProvider(config.model);
}
