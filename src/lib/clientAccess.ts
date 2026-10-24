import { hasVerifiedLegacyPro } from './serverCompatibility';
import { supabase, getTrainerId } from './supabase';
import { loadEntitlement } from './entitlementAccess';
import type { Client } from './types';
const legacyClientColumns = (id: string) => 'id,trainer_id,first_name,last_name,phone,email,photo_url,goal,notes,limitations,weight,measurement_notes,is_active,created_at' + (hasVerifiedLegacyPro(id) ? ',color_label' : '');
export async function listAccessibleClients(): Promise<Client[]> {
  const id = getTrainerId(), rights = import.meta.env?.VITE_ENABLE_M35_BRIDGE === 'true' ? await loadEntitlement() : true;
  const result = rights
    ? await supabase.rpc('list_my_clients')
    : await supabase.from('clients').select(legacyClientColumns(id)).eq('trainer_id', id).eq('is_active', true).order('created_at');
  if (result.error) throw result.error;
  if (id !== getTrainerId()) throw new Error('Trainer session changed');
  return (result.data ?? []) as Client[];
}
export async function getAccessibleClient(clientId: string): Promise<Client | null> {
  const id = getTrainerId(), rights = import.meta.env?.VITE_ENABLE_M35_BRIDGE === 'true' ? await loadEntitlement() : true;
  const result = rights
    ? await supabase.rpc('get_my_client', { p_client_id: clientId })
    : await supabase.from('clients').select(legacyClientColumns(id)).eq('trainer_id', id).eq('id', clientId).maybeSingle();
  if (result.error) throw result.error;
  if (id !== getTrainerId()) throw new Error('Trainer session changed');
  return result.data as Client | null;
}
export async function archiveAccessibleClient(clientId: string) {
  const id = getTrainerId(), rights = import.meta.env?.VITE_ENABLE_M35_BRIDGE === 'true' ? await loadEntitlement() : true;
  if (rights) {
    const { error } = await supabase.rpc('archive_my_client', { p_client_id: clientId });
    if (error) throw error;
  } else {
    const { data, error } = await supabase.from('clients').update({ is_active: false })
      .eq('trainer_id', id).eq('id', clientId).select('id').maybeSingle();
    if (error) throw error;
    if (!data) throw new Error('Client unavailable');
  }
}
