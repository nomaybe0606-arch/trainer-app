interface CachedWorkout {
  id: string;
  name: string;
  status: string;
  template_id: string | null;
  scheduled_date: string | null;
  scheduled_time: string | null;
}

/** Reflect M32's move/merge result before the network refetch completes. */
export function reconcileRescheduledWorkouts<T extends CachedWorkout>(
  workouts: T[] | undefined,
  sourceId: string,
  resultId: string,
  date: string | null,
  time: string | null,
): T[] | undefined {
  if (!workouts) return workouts;
  const source = workouts.find(workout => workout.id === sourceId);
  const normalizedTime = time ? `${time.substring(0, 5)}:00` : null;
  return workouts
    .filter(workout => sourceId === resultId || workout.id !== sourceId)
    .map(workout => workout.id === resultId ? {
      ...workout,
      name: source?.name ?? workout.name,
      status: source?.status ?? workout.status,
      template_id: source ? source.template_id : workout.template_id,
      scheduled_date: date,
      scheduled_time: normalizedTime,
    } : workout);
}
