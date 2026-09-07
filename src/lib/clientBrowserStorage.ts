export interface ClientContactExtra {
  email?: string;
  phone?: string;
}

type BrowserStorage = Pick<Storage, 'length' | 'key' | 'getItem' | 'setItem' | 'removeItem'>;

const CLIENT_MEASUREMENTS_PREFIX = 'coachflowClientMeasurements:';
const CLIENT_MEASUREMENTS_CACHE_PREFIX = 'coachflowClientMeasurementsCache:';
const CLIENT_EXTRA_PREFIX = 'coachflowClientExtra:';

const legacyClientExtraKey = (clientId: string) => `${CLIENT_EXTRA_PREFIX}${clientId}`;

export const trainerClientExtraKey = (trainerId: string, clientId: string) =>
  `${CLIENT_EXTRA_PREFIX}${trainerId}:${clientId}`;

const storedKeys = (storage: BrowserStorage) => {
  const keys: string[] = [];
  for (let index = 0; index < storage.length; index += 1) {
    const key = storage.key(index);
    if (key) keys.push(key);
  }
  return keys;
};

const isLegacyClientExtraKey = (key: string) => {
  if (!key.startsWith(CLIENT_EXTRA_PREFIX)) return false;
  const suffix = key.slice(CLIENT_EXTRA_PREFIX.length);
  return suffix.length > 0 && !suffix.includes(':');
};

export function loadTrainerClientExtra(
  trainerId: string,
  clientId: string,
  storage: BrowserStorage = localStorage,
): ClientContactExtra {
  // Ownership of the old unscoped value cannot be established safely.
  storage.removeItem(legacyClientExtraKey(clientId));

  try {
    const raw = storage.getItem(trainerClientExtraKey(trainerId, clientId));
    return raw ? JSON.parse(raw) as ClientContactExtra : {};
  } catch {
    return {};
  }
}

export function saveTrainerClientExtra(
  trainerId: string,
  clientId: string,
  extra: ClientContactExtra,
  storage: BrowserStorage = localStorage,
) {
  storage.removeItem(legacyClientExtraKey(clientId));
  storage.setItem(trainerClientExtraKey(trainerId, clientId), JSON.stringify(extra));
}

export function clearClientBrowserData(
  trainerId: string,
  clientId: string,
  storage: BrowserStorage = localStorage,
) {
  storage.removeItem(`${CLIENT_MEASUREMENTS_PREFIX}${trainerId}:${clientId}`);
  storage.removeItem(`${CLIENT_MEASUREMENTS_CACHE_PREFIX}${trainerId}:${clientId}`);
  storage.removeItem(trainerClientExtraKey(trainerId, clientId));
  storage.removeItem(legacyClientExtraKey(clientId));
}

export function clearTrainerClientBrowserData(
  trainerId: string,
  storage: BrowserStorage = localStorage,
) {
  const trainerMeasurementPrefix = `${CLIENT_MEASUREMENTS_PREFIX}${trainerId}:`;
  const trainerCachePrefix = `${CLIENT_MEASUREMENTS_CACHE_PREFIX}${trainerId}:`;
  const trainerExtraPrefix = `${CLIENT_EXTRA_PREFIX}${trainerId}:`;

  for (const key of storedKeys(storage)) {
    if (
      key.startsWith(trainerMeasurementPrefix)
      || key.startsWith(trainerCachePrefix)
      || key.startsWith(trainerExtraPrefix)
      || isLegacyClientExtraKey(key)
    ) {
      storage.removeItem(key);
    }
  }
}
