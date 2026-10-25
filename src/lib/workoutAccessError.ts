// Only confirmed server denials and explicit zero-row write failures are access errors.
export function isWorkoutAccessError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const value = error as { code?: unknown; message?: unknown };
  return value.code === '42501' || (typeof value.message === 'string' &&
    /^Workout access (?:expired(?: or unavailable)?|unavailable)$/.test(value.message));
}
