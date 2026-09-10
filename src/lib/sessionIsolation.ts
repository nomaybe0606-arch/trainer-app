export type StorageLike = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

export type AuthStorageMode = 'persistent' | 'session';

export interface TrainerIdentitySnapshot {
  trainerId: string;
  generation: number;
}

interface AuthSessionLike {
  access_token?: string;
  user?: { id?: string };
}

export class TrainerIdentityState {
  private trainerId = '';
  private generation = 0;

  transition(trainerId: string, forceBoundary = false) {
    if (forceBoundary || trainerId !== this.trainerId) {
      this.generation += 1;
    }
    this.trainerId = trainerId;
  }

  capture(): TrainerIdentitySnapshot | null {
    return this.trainerId
      ? { trainerId: this.trainerId, generation: this.generation }
      : null;
  }

  isCurrent(snapshot: TrainerIdentitySnapshot) {
    return snapshot.trainerId === this.trainerId
      && snapshot.generation === this.generation;
  }
}

export const authStorageModeFromPreference = (storedPreference: string | null): AuthStorageMode =>
  storedPreference === 'false' ? 'session' : 'persistent';

export const resolveAuthStorageMode = (
  tabMode: string | null,
  storedPreference: string | null,
): AuthStorageMode => tabMode === 'persistent' || tabMode === 'session'
  ? tabMode
  : authStorageModeFromPreference(storedPreference);

const parseStoredSession = (value: string | null): AuthSessionLike | null => {
  if (!value) return null;
  try {
    return JSON.parse(value) as AuthSessionLike;
  } catch {
    return null;
  }
};

export function createStableAuthStorageController(
  persistentStorage: StorageLike,
  sessionStorage: StorageLike,
  initialMode: AuthStorageMode,
) {
  let mode = initialMode;
  let writesEnabled = true;
  const selectedStorage = () => mode === 'persistent' ? persistentStorage : sessionStorage;

  return {
    storage: {
      getItem: (key: string) => selectedStorage().getItem(key),
      setItem: (key: string, value: string) => {
        if (writesEnabled) selectedStorage().setItem(key, value);
      },
      removeItem: (key: string) => selectedStorage().removeItem(key),
    },
    getMode: () => mode,
    selectModeForLocalAuthentication: (nextMode: AuthStorageMode) => {
      mode = nextMode;
      writesEnabled = true;
    },
    resumeWrites: () => { writesEnabled = true; },
    suspendWrites: () => { writesEnabled = false; },
    matchesAuthEvent: (storageKey: string, session: AuthSessionLike | null) => {
      const storedSession = parseStoredSession(selectedStorage().getItem(storageKey));
      if (!session) return storedSession === null;
      return storedSession?.access_token === session.access_token
        && storedSession?.user?.id === session.user?.id;
    },
  };
}

export function writeIdentityScopedStorage(
  identityState: TrainerIdentityState,
  snapshot: TrainerIdentitySnapshot,
  storage: StorageLike,
  key: string,
  value: string,
) {
  if (!identityState.isCurrent(snapshot)) return false;
  storage.setItem(key, value);
  return true;
}

export function removeIdentityScopedStorage(
  identityState: TrainerIdentityState,
  snapshot: TrainerIdentitySnapshot,
  storage: StorageLike,
  key: string,
) {
  if (!identityState.isCurrent(snapshot)) return false;
  storage.removeItem(key);
  return true;
}
