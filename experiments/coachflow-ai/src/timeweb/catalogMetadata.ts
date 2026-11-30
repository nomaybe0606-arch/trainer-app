import { MODELS, unverifiedModels } from './models.ts';
import type { VerifiedModel } from './models.ts';
import { BASE_URL } from './adapter.ts';
export interface CatalogRow { id: string; mode?: string; max_input_tokens?: number; max_output_tokens?: number }
export interface CatalogSnapshot { source: string; checkedAt: string; data: CatalogRow[] }
export function selectedCatalogEvidence(snapshot: CatalogSnapshot) {
  if (snapshot.source !== BASE_URL + '/models' || !Number.isFinite(Date.parse(snapshot.checkedAt)) || !Array.isArray(snapshot.data)) throw Error('Invalid catalog provenance');
  const ids = snapshot.data.map(m => m.id);
  if (new Set(ids).size !== ids.length || ids.some(id => typeof id !== 'string')) throw Error('Invalid or duplicated catalog IDs');
  return MODELS.map(m => {
    // An unversioned alias proves availability, not the V4.1 identity.
    const candidate = m.name === 'DeepSeek V4.1 Flash' ? 'deepseek/deepseek-flash' : m.apiModelId;
    const row = snapshot.data.find(r => r.id === candidate);
    if (!row) throw Error('Selected model missing in current catalog');
    const limit = (v: unknown): number | null => typeof v === 'number' && Number.isSafeInteger(v) && v > 0 ? v : null;
    return { name: m.name, apiModelId: m.apiModelId, candidateApiModelId: candidate, identityConfirmed: m.apiModelId !== null,
      source: snapshot.source, checkedAt: snapshot.checkedAt, maxInputTokens: limit(row.max_input_tokens),
      maxOutputTokens: limit(row.max_output_tokens), raw: row,
      temperature: null, reasoning: null, prices: null };
  });
}
export function mergeCatalogEvidence(snapshot: CatalogSnapshot, previous: VerifiedModel[] = unverifiedModels()): VerifiedModel[] {
  const facts = selectedCatalogEvidence(snapshot);
  if (previous.length !== 9 || previous.some((m, i) => m.name !== MODELS[i].name)) throw Error('Invalid local metadata order');
  return previous.map((m, i) => {
    const e = facts[i];
    if (e.identityConfirmed && m.apiModelId && m.apiModelId !== e.apiModelId) throw Error('Local model ID conflicts with confirmed catalog');
    return { ...m, ...(e.identityConfirmed ? { apiModelId: e.apiModelId, source: e.source, checkedAt: e.checkedAt } : {}),
      ...(e.identityConfirmed && m.inputTokenCeiling === null && e.maxInputTokens !== null ? { inputTokenCeiling: e.maxInputTokens, inputBoundSource: e.source } : {}),
      catalogMaxOutputTokens: e.maxOutputTokens };
  });
}
