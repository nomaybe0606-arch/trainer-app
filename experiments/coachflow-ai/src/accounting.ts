import type { AiProvider, PriceRate, TokenUsage, UsageRecord } from './contracts.ts';

export class UsageLedger {
  private readonly records: UsageRecord[] = [];
  private readonly rates:Readonly<Record<string,PriceRate>>;
  constructor(rates: Readonly<Record<string, PriceRate>> = {}) {
    this.rates=structuredClone(rates);
    for (const rate of Object.values(rates)) {
      if (!/^[A-Z]{3}$/.test(rate.currency) || ![rate.inputPerMillion, rate.outputPerMillion].every(n => Number.isFinite(n) && n >= 0)) throw Error('Invalid pricing configuration');
    }
  }
  record(requestId: string, provider: AiProvider, usage: TokenUsage, elapsedMs: number, outcome: UsageRecord['outcome']): UsageRecord {
    const validToken = (n: number | null) => n === null || Number.isSafeInteger(n) && n >= 0;
    if (!validToken(usage.inputTokens) || !validToken(usage.outputTokens) || !['provider', 'estimated', 'unknown'].includes(usage.source)) throw Error('Invalid provider usage');
    if (!Number.isFinite(elapsedMs) || elapsedMs < 0) throw Error('Invalid latency');
    const rate = this.rates[`${provider.id}/${provider.model}`];
    const estimate = rate && usage.inputTokens !== null && usage.outputTokens !== null
      ? (usage.inputTokens * rate.inputPerMillion + usage.outputTokens * rate.outputPerMillion) / 1_000_000 : null;
    if (estimate !== null && !Number.isFinite(estimate)) throw Error('Cost overflow');
    const record: UsageRecord = { requestId, provider: provider.id, model: provider.model, ...usage, elapsedMs,
      outcome, estimatedCost: estimate, currency: rate?.currency ?? null, pricingNote: rate?.note ?? null,
      pricing:rate?structuredClone(rate):null };
    this.records.push(record); return structuredClone(record);
  }
  list() { return structuredClone(this.records); }
  finalize(requestId: string, outcome: 'accepted' | 'rejected' | 'failed'): UsageRecord {
    const row = this.records.find(r => r.requestId === requestId);
    if (!row) throw Error('Usage receipt missing');
    row.outcome = outcome; return structuredClone(row);
  }
  totals() {
    const byCurrency: Record<string, number> = {};
    for (const record of this.records) if (record.estimatedCost !== null && record.currency) byCurrency[record.currency] = (byCurrency[record.currency] ?? 0) + record.estimatedCost;
    return { byCurrency, unpricedRequests: this.records.filter(r => r.estimatedCost === null).length };
  }
}
