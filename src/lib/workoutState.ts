import { beginProtectedOperation } from './updateSafety.ts';
export interface WorkoutStateSet {
  id: string;
}

export interface WorkoutStateExercise<TSet extends WorkoutStateSet = WorkoutStateSet> {
  id: string;
  sets: TSet[];
}

export function updateWorkoutSetState<
  TSet extends WorkoutStateSet,
  TExercise extends WorkoutStateExercise<TSet>,
>(
  exercises: readonly TExercise[],
  exerciseId: string,
  setId: string,
  update: (set: TSet) => TSet,
): TExercise[] {
  return exercises.map(exercise => exercise.id === exerciseId
    ? { ...exercise, sets: exercise.sets.map(set => set.id === setId ? update(set) : set) }
    : exercise);
}

export function appendWorkoutSetState<
  TSet extends WorkoutStateSet,
  TExercise extends WorkoutStateExercise<TSet>,
>(exercises: readonly TExercise[], exerciseId: string, set: TSet): TExercise[] {
  return exercises.map(exercise => {
    if (exercise.id !== exerciseId || exercise.sets.some(current => current.id === set.id)) return exercise;
    return { ...exercise, sets: [...exercise.sets, set] };
  });
}

export function removeWorkoutSetState<
  TSet extends WorkoutStateSet & { set_number: number },
  TExercise extends WorkoutStateExercise<TSet>,
>(exercises: readonly TExercise[], exerciseId: string, setId: string): TExercise[] {
  return exercises.map(exercise => exercise.id === exerciseId
    ? { ...exercise, sets: exercise.sets.filter(set => set.id !== setId).map((set, index) => ({ ...set, set_number: index + 1 })) }
    : exercise);
}

export function removeWorkoutExerciseState<TExercise extends { id: string }>(
  exercises: readonly TExercise[],
  exerciseId: string,
): TExercise[] {
  return exercises.filter(exercise => exercise.id !== exerciseId);
}

export function updateWorkoutExerciseState<TExercise extends { id: string }>(
  exercises: readonly TExercise[],
  exerciseId: string,
  update: (exercise: TExercise) => TExercise,
): TExercise[] {
  return exercises.map(exercise => exercise.id === exerciseId ? update(exercise) : exercise);
}

/**
 * Serializes operations for the same entity while allowing unrelated entities
 * to save independently. drain() keeps waiting for work queued during a drain,
 * which is important before a full workout save or completion.
 */
export class KeyedAsyncQueue {
  private readonly pending = new Map<string, Promise<void>>();

  get size() {
    return this.pending.size;
  }

  enqueue(key: string, operation: () => Promise<void>): Promise<void> {
    const finishProtectedOperation = beginProtectedOperation();
    const previous = this.pending.get(key) ?? Promise.resolve();
    const execution = previous.catch(() => undefined).then(operation);
    const tracked = execution.finally(finishProtectedOperation).then(
      () => {
        if (this.pending.get(key) === tracked) this.pending.delete(key);
      },
      error => {
        if (this.pending.get(key) === tracked) this.pending.delete(key);
        throw error;
      },
    );
    this.pending.set(key, tracked);
    return tracked;
  }

  async drain(): Promise<void> {
    while (this.pending.size > 0) {
      const batch = [...new Set(this.pending.values())];
      const results = await Promise.allSettled(batch);
      const failed = results.find((result): result is PromiseRejectedResult => result.status === 'rejected');
      if (failed) throw failed.reason;
    }
  }
}
