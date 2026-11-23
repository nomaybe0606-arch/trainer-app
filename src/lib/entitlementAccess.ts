import { recordSafeError } from './diagnostics';
import * as auth from './supabase';
import { negotiateServerContract } from './serverCompatibility';
import { setEntitlementSnapshot } from './entitlementState';
import type { EntitlementSnapshot } from './trialModel';
export async function loadEntitlement(): Promise<EntitlementSnapshot | null> {
  const identity = auth.captureTrainerIdentity();
  const data = await negotiateServerContract({
    trainerId: identity.trainerId,
    scope: new URL(import.meta.env.VITE_SUPABASE_URL).hostname,
    enabled: import.meta.env?.VITE_ENABLE_M35_BRIDGE === 'true',
    storage: localStorage,
    current: () => auth.isTrainerIdentityCurrent(identity),
    read: () => auth.supabase.rpc('get_my_entitlement'),
    probeLegacy: async () => {
      const verified = await auth.supabase.auth.getUser();
      if (verified.error || verified.data.user?.id !== identity.trainerId) return { data: null, error: { code: '42501', message: 'Verified trainer identity required' } };
      return auth.supabase.from('clients').select('id,color_label').eq('trainer_id', identity.trainerId).limit(0);
    },
  }).catch(error => { recordSafeError('Entitlements',error); throw error; });
  setEntitlementSnapshot(data);
  return data;
}
