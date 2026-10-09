import { KeyedAsyncQueue } from './workoutState.ts';

type Retry = () => Promise<void>;
type Entry = { token: symbol; phase: 'dirty' | 'pending' | 'failed'; retry?: Retry; owner?: symbol };
export interface SaveSafetySnapshot { pending: number; failed: number; dirty: number }

/** Page-lifetime state, deliberately independent of mounted screens/tabMemory.
 * No browser persistence, payload copies, cancellation, or automatic retries.
 */
export class SaveSafetyRegistry {
  private entries = new Map<string, Entry>();
  private running = new Set<symbol>();
  private listeners = new Set<() => void>();
  private snapshot: SaveSafetySnapshot = { pending: 0, failed: 0, dirty: 0 };

  getSnapshot = () => this.snapshot;
  hasRetryableUnsaved = () => [...this.entries.values()].some(entry => entry.phase !== 'pending' && entry.retry);
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  };

  private publish() {
    this.snapshot = {
      pending: this.running.size,
      failed: [...this.entries.values()].filter(entry => entry.phase === 'failed').length,
      dirty: [...this.entries.values()].filter(entry => entry.phase === 'dirty').length,
    };
    this.listeners.forEach(listener => listener());
  }

  markDirty(key: string, retry?: Retry, owner?: symbol) {
    this.entries.set(key, { token: Symbol(), phase: 'dirty', retry, owner });
    this.publish();
  }

  captureSavedValues(prefixes: string[], owner?: symbol) {
    const captured = [...this.entries].filter(([key, entry]) =>
      entry.owner === owner && entry.phase !== 'pending' && prefixes.some(prefix => key.startsWith(prefix)));
    return () => {
      for (const [key, entry] of captured) {
        if (this.entries.get(key)?.token === entry.token) this.entries.delete(key);
      }
      this.publish();
    };
  }

  track<T>(key: string, operation: () => Promise<T>, retry?: Retry, owner?: symbol): Promise<T> {
    const token = Symbol();
    this.entries.set(key, { token, phase: 'pending', retry, owner });
    this.running.add(token);
    this.publish(); // Synchronous: reload cannot race the first await.
    let execution: Promise<T>;
    try { execution = operation(); } catch (error) { execution = Promise.reject(error); }
    return execution.then(
      value => {
        this.running.delete(token);
        if (this.entries.get(key)?.token === token) this.entries.delete(key);
        this.publish();
        return value;
      },
      error => {
        this.running.delete(token);
        const entry = this.entries.get(key);
        if (entry?.token === token) entry.phase = 'failed';
        this.publish();
        throw error;
      },
    );
  }

  async retryUnsaved() {
    if (this.snapshot.pending) return;
    // Only explicit idempotent value writes have a retry; never replay a
    // structural insert/finish/reschedule with an ambiguous network outcome.
    const retries = [...this.entries.values()]
      .filter(entry => entry.phase !== 'pending' && entry.retry)
      .map(entry => entry.retry!);
    await Promise.allSettled(retries.map(retry => retry()));
  }

  acknowledgeUnsaved() {
    // Called only after an explicit loss warning/confirmation in the notice.
    // Never release a running write, even if one starts during confirmation.
    if (this.snapshot.pending) return false;
    this.entries.clear();
    this.publish();
    return true;
  }
}

export const pwaSaveSafety = new SaveSafetyRegistry();
let structuralSequence = 0;

/** Observes the existing queue; serialization/drain and write bodies stay intact. */
export class PwaTrackedSaveQueue extends KeyedAsyncQueue {
  private readonly owner = Symbol();
  private scope: string;
  private registry: SaveSafetyRegistry;
  private captureRetryGuard?: () => () => boolean;

  constructor(
    scope: string,
    registry = pwaSaveSafety,
    captureRetryGuard?: () => () => boolean,
  ) {
    super();
    this.scope = scope;
    this.registry = registry;
    this.captureRetryGuard = captureRetryGuard;
  }

  private retryFor(key: string, operation: () => Promise<void>): Retry | undefined {
    if (!this.captureRetryGuard) return undefined;
    const identityIsCurrent = this.captureRetryGuard();
    return async () => {
      // A failed A write must not be retried using B's session (or a new A session).
      if (!identityIsCurrent()) return;
      await this.enqueue(key, operation);
    };
  }

  markDirty(key: string, operation: () => Promise<void>) {
    this.registry.markDirty(`${this.scope}:${key}`, this.retryFor(key, operation), this.owner);
  }

  captureSavedValues() {
    // Reloaded server state in a NEW screen is not proof that the OLD screen's
    // unsaved values were persisted. Only acknowledge this instance's snapshot.
    return this.registry.captureSavedValues([`${this.scope}:`], this.owner);
  }

  enqueue(key: string, operation: () => Promise<void>) {
    // Structural actions share a serialization key but are NOT replacements
    // for earlier failed actions. A later success must not hide that failure.
    const trackedKey = this.captureRetryGuard ? key : `${key}:${++structuralSequence}`;
    return this.registry.track(
      `${this.scope}:${trackedKey}`,
      () => super.enqueue(key, operation),
      this.retryFor(key, operation),
      this.owner,
    );
  }
}
