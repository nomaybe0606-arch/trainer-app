export interface ParallelWorkoutParticipant {
  workoutId: string;
  clientId: string;
  clientName: string;
  workoutName: string;
  scheduledDate: string | null;
  scheduledTime: string | null;
}

export interface ParallelWorkoutGroup {
  id: string;
  participants: ParallelWorkoutParticipant[];
}

type GroupStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

const STORAGE_PREFIX = 'coachflowParallelWorkoutGroups:';

export const parallelWorkoutGroupsStorageKey = (trainerId: string) =>
  `${STORAGE_PREFIX}${trainerId}`;

const isParticipant = (value: unknown): value is ParallelWorkoutParticipant => {
  if (!value || typeof value !== 'object') return false;
  const participant = value as Partial<ParallelWorkoutParticipant>;
  return typeof participant.workoutId === 'string'
    && participant.workoutId.length > 0
    && typeof participant.clientId === 'string'
    && participant.clientId.length > 0
    && typeof participant.clientName === 'string'
    && typeof participant.workoutName === 'string'
    && (participant.scheduledDate === null || typeof participant.scheduledDate === 'string')
    && (participant.scheduledTime === null || typeof participant.scheduledTime === 'string');
};

const normalizeGroups = (value: unknown): ParallelWorkoutGroup[] => {
  if (!Array.isArray(value)) return [];
  const claimedWorkoutIds = new Set<string>();
  const result: ParallelWorkoutGroup[] = [];

  for (const candidate of value) {
    if (!candidate || typeof candidate !== 'object') continue;
    const group = candidate as Partial<ParallelWorkoutGroup>;
    if (typeof group.id !== 'string' || !Array.isArray(group.participants)) continue;
    const participants = group.participants.filter(isParticipant).filter(participant => {
      if (claimedWorkoutIds.has(participant.workoutId)) return false;
      claimedWorkoutIds.add(participant.workoutId);
      return true;
    });
    if (participants.length >= 2) result.push({ id: group.id, participants });
  }

  return result;
};

export function loadParallelWorkoutGroups(
  trainerId: string,
  storage: GroupStorage = sessionStorage,
): ParallelWorkoutGroup[] {
  if (!trainerId) return [];
  try {
    return normalizeGroups(JSON.parse(storage.getItem(parallelWorkoutGroupsStorageKey(trainerId)) ?? '[]'));
  } catch {
    return [];
  }
}

export function saveParallelWorkoutGroups(
  trainerId: string,
  groups: readonly ParallelWorkoutGroup[],
  storage: GroupStorage = sessionStorage,
) {
  if (!trainerId) return;
  const normalized = normalizeGroups(groups);
  const key = parallelWorkoutGroupsStorageKey(trainerId);
  try {
    if (normalized.length === 0) storage.removeItem(key);
    else storage.setItem(key, JSON.stringify(normalized));
  } catch {
    // Session persistence is optional; the in-memory group remains usable.
  }
}

export function clearParallelWorkoutGroups(
  trainerId: string,
  storage: GroupStorage = sessionStorage,
) {
  if (!trainerId) return;
  try {
    storage.removeItem(parallelWorkoutGroupsStorageKey(trainerId));
  } catch {
    // Storage may be unavailable in hardened/private browser modes.
  }
}

export const findParallelWorkoutGroup = (
  groups: readonly ParallelWorkoutGroup[],
  workoutId: string,
) => groups.find(group => group.participants.some(participant => participant.workoutId === workoutId)) ?? null;

export const groupedWorkoutIds = (groups: readonly ParallelWorkoutGroup[]) =>
  new Set(groups.flatMap(group => group.participants.map(participant => participant.workoutId)));

export function addParallelWorkoutParticipant(
  groups: readonly ParallelWorkoutGroup[],
  current: ParallelWorkoutParticipant,
  added: ParallelWorkoutParticipant,
  createId: () => string = () => crypto.randomUUID(),
): ParallelWorkoutGroup[] {
  if (current.workoutId === added.workoutId || current.clientId === added.clientId) return [...groups];
  const normalized = normalizeGroups(groups);
  const occupied = groupedWorkoutIds(normalized);
  const currentGroup = findParallelWorkoutGroup(normalized, current.workoutId);
  if (occupied.has(added.workoutId) && !currentGroup?.participants.some(participant => participant.workoutId === added.workoutId)) {
    return normalized;
  }

  if (!currentGroup) {
    return [...normalized, { id: createId(), participants: [current, added] }];
  }
  if (currentGroup.participants.some(participant => participant.clientId === added.clientId)) return normalized;

  return normalized.map(group => group.id === currentGroup.id
    ? { ...group, participants: [...group.participants, added] }
    : group);
}

export function removeParallelWorkoutParticipant(
  groups: readonly ParallelWorkoutGroup[],
  workoutId: string,
): ParallelWorkoutGroup[] {
  return normalizeGroups(groups.map(group => ({
    ...group,
    participants: group.participants.filter(participant => participant.workoutId !== workoutId),
  })));
}

export function updateParallelWorkoutParticipant(
  groups: readonly ParallelWorkoutGroup[],
  participant: ParallelWorkoutParticipant,
): ParallelWorkoutGroup[] {
  return normalizeGroups(groups.map(group => ({
    ...group,
    participants: group.participants.map(current => current.workoutId === participant.workoutId
      ? participant
      : current),
  })));
}
