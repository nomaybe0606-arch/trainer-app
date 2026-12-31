export type CatalogLoadState = 'loading' | 'offline' | 'error' | 'ready';
type QueryReadState = { isPending: boolean; isError: boolean; fetchStatus: 'fetching' | 'paused' | 'idle'; data?: unknown };
/** A failed/paused lookup is not an empty catalog. Cached data remains available. */
export function catalogLoadState(catalog: QueryReadState, hidden: QueryReadState, enabled: boolean): CatalogLoadState {
  if (!enabled) return 'error';
  if ([catalog, hidden].some(q => q.fetchStatus === 'paused')) return 'offline';
  if ([catalog, hidden].some(q => q.isError && q.fetchStatus !== 'fetching')) return 'error';
  if ([catalog, hidden].some(q => q.isPending || (q.isError && q.fetchStatus === 'fetching'))) return 'loading';
  return 'ready';
}
export function retryCatalogRead(failureCount: number, error: unknown): boolean {
  if (failureCount >= 1) return false;
  const e=error as {message?:string;code?:string;status?:number}|null;
  return !!e && (error instanceof TypeError || /failed to fetch|network|timeout|load failed|connection|fetch failed/i.test(e.message??'') || (typeof e.status==='number' && e.status>=500));
}
