import type { EntitlementSnapshot } from './trialModel';
// This adapter is enabled only in an explicitly built transition candidate.
// A successful M37 response permanently pins that backend to the server contract.
let legacyTrainerId: string | null = null;
const betaId = '2e4e401d-e804-438e-ad89-40d616e3dda4';
export const hasVerifiedLegacyPro = (id: string | null | undefined) => Boolean(id && id === legacyTrainerId && id === betaId);
export const isVerifiedLegacyTrainer = (id: string) => Boolean(id && id === legacyTrainerId);
interface Result { data: unknown; error: { code?: string; message?: string } | null }
export async function negotiateServerContract(options: {
  trainerId: string; scope: string; enabled: boolean; storage: Pick<Storage, 'getItem' | 'setItem'>;
  current: () => boolean; read: () => PromiseLike<Result>; probeLegacy: () => PromiseLike<Result>;
}): Promise<EntitlementSnapshot | null> {
  const { trainerId, scope, enabled, storage, current, read, probeLegacy } = options;
  if (!trainerId) throw new Error('Authenticated trainer is required');
  const pinKey = 'coachflowServerContract:' + scope;
  try {
    const result = await read();
    if (!current()) throw new Error('Trainer session changed');
    if (!result.error) {
      const value = result.data as EntitlementSnapshot | null;
      if (!value || value.trainer_id !== trainerId || !['free','pro'].includes(value.plan)
        || !Number.isFinite(Date.parse(value.server_now))) throw new Error('Invalid server entitlement');
      if (enabled) storage.setItem(pinKey, 'trial-v1');
      legacyTrainerId = null;
      return value;
    }
    // Never treat denied/expired Auth, network errors or a missing cache alone as M35.
    if (!enabled || result.error.code !== 'PGRST202'
      || !result.error.message?.includes('get_my_entitlement')
      || storage.getItem(pinKey) === 'trial-v1') throw result.error;
    // Positive legacy grant proof. LIMIT 0 returns no Pro values. M37 revokes
    // color_label SELECT for every role, including beta, so a stale RPC cache
    // cannot silently downgrade this client after M37.
    const proof = await probeLegacy();
    if (!current()) throw new Error('Trainer session changed');
    if (proof.error || !Array.isArray(proof.data) || proof.data.length !== 0) throw new Error('Server transition is incomplete; legacy access refused');
    if (storage.getItem(pinKey) === 'trial-v1') throw new Error('Server upgraded during legacy probe');
    legacyTrainerId = trainerId;
    return null; // No invented Trial, entitlement or server clock for M35.
  } catch (error) {
    legacyTrainerId = null;
    throw error;
  }
}
