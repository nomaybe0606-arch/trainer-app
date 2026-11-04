import { KeyedAsyncQueue } from './workoutState.ts';
import { setUpdateBlocker } from './updateSafety.ts';

type Retry = () => Promise<void>;
type Entry = { token: symbol; phase: 'dirty' | 'pending' | 'failed'; retry?: Retry; owner?: symbol };
export interface SaveSafetySnapshot { pending: number; failed: number; dirty: number }

/** Page-lifetime state, deliberately independent of mounted screens/tabMemory.
 * No browser persistence, payload copies, cancellation, or automatic retries.
 */
export class SaveSafetyRegistry {
  private readonly onChange?: (snapshot: SaveSafetySnapshot) => void;
  constructor(onChange?: (snapshot: SaveSafetySnapshot) => void) { this.onChange = onChange; }
  private entries = new Map<string, Entry>();
  private running = new Map<symbol, { key: string; settled: Promise<void> }>();
  private listeners = new Set<() => void>();
  private snapshot: SaveSafetySnapshot = { pending: 0, failed: 0, dirty: 0 };

  getSnapshot = () => this.snapshot;
  hasRetryableUnsaved = () => [...this.entries.values()].some(entry => entry.phase !== 'pending' && entry.retry);
  unsavedWorkoutIds(trainerId: string) {
    const ids = new Set<string>();
    for (const [key, entry] of this.entries) {
      const [trainer, workout] = key.split(':');
      if (trainer === trainerId && entry.phase !== 'pending' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(workout ?? '')) ids.add(workout);
    }
    return [...ids];
  }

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
    this.onChange?.(this.snapshot);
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

  /** Capture non-running markers before an explicit full snapshot overwrite.
   * Invoke only after fresh server readback confirms that reviewed snapshot.
   * Token checks preserve any newer edit; the prefix includes a workout delimiter.
   */
  captureReviewedSave(prefix: string) {
    const parts = prefix.split(':');
    if (parts.length !== 3 || !parts[0] || !parts[1] || parts[2] !== '') throw new Error('Exact trainer/workout scope required');
    const captured = [...this.entries].filter(([key, entry]) => key.startsWith(prefix) && entry.phase !== 'pending');
    return () => {
      for (const [key, entry] of captured) {
        if (this.entries.get(key)?.token === entry.token) this.entries.delete(key);
      }
      this.publish();
    };
  }

  async drainScope(prefix: string) {
    while (true) {
      const pending = [...this.running.values()].filter(entry => entry.key.startsWith(prefix));
      if (!pending.length) return;
      await Promise.all(pending.map(entry => entry.settled));
    }
  }

  track<T>(key: string, operation: () => Promise<T>, retry?: Retry, owner?: symbol): Promise<T> {
    const token = Symbol();
    this.entries.set(key, { token, phase: 'pending', retry, owner });
    let settle!: () => void;
    const settled = new Promise<void>(resolve => { settle = resolve; });
    this.running.set(token, { key, settled });
    this.publish(); // Synchronous: reload cannot race the first await.
    let execution: Promise<T>;
    try { execution = operation(); } catch (error) { execution = Promise.reject(error); }
    return execution.then(
      value => {
        this.running.delete(token);
        settle();
        if (this.entries.get(key)?.token === token) this.entries.delete(key);
        this.publish();
        return value;
      },
      error => {
        this.running.delete(token);
        settle();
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

const pageSaveBlocker = Symbol('page workout saves');
export const pwaSaveSafety = new SaveSafetyRegistry(snapshot =>
  setUpdateBlocker(pageSaveBlocker, snapshot.pending + snapshot.failed + snapshot.dirty > 0));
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
