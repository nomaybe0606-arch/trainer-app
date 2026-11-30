import type { TokenUsage } from './contracts.ts';
/** Transport errors may still carry paid usage; never discard it during parsing. */
export class ProviderFailure extends Error {
  readonly usage?: TokenUsage;
  constructor(message: string, usage?: TokenUsage) { super(message); this.usage = usage; }
}
