import { getTrainerId, supabase } from './supabase';
import { normalizeNavigation, readNavigation, saveNavigation, type NavigationTab } from './bottomNavigation';

const metadataKey = 'coachmode_bottom_navigation';

export async function loadAccountNavigation(trainerId: string) {
  if (!trainerId) return;
  const before = readNavigation(trainerId);
  const { data, error } = await supabase.auth.getUser();
  if (error || data.user?.id !== trainerId || getTrainerId() !== trainerId) return;
  const remote = data.user.user_metadata?.[metadataKey];
  if (remote === undefined || JSON.stringify(readNavigation(trainerId)) !== JSON.stringify(before)) return;
  saveNavigation(trainerId, normalizeNavigation(remote));
}

export async function persistAccountNavigation(trainerId: string, tabs: NavigationTab[]) {
  if (!trainerId || getTrainerId() !== trainerId) throw new Error('Trainer session changed');
  const previous = readNavigation(trainerId);
  const next = normalizeNavigation(tabs);
  saveNavigation(trainerId, next);
  try {
    const { error } = await supabase.auth.updateUser({ data: { [metadataKey]: next } });
    if (error) throw error;
    if (getTrainerId() !== trainerId) throw new Error('Trainer session changed');
  } catch (error) {
    if (getTrainerId() === trainerId && JSON.stringify(readNavigation(trainerId)) === JSON.stringify(next)) saveNavigation(trainerId, previous);
    throw error;
  }
}
