import { LOADED_BUILD_ID } from './appBuildInfo';
export type DiagnosticComponent = 'WorkoutEditor' | 'Entitlements' | 'Referrals' | 'Auth' | 'History' | 'PwaUpdate' | 'Startup' | 'Application';
export interface SafeDiagnostic {
  eventId: string; runtimeId: string; buildId: string; component: DiagnosticComponent;
  category: 'business_conflict' | 'serialization_retry' | 'access_denied' | 'network' | 'workout_save' | 'entitlement_error' | 'referral_error' | 'auth_error' | 'history_error' | 'pwa_error' | 'startup_error' | 'runtime_error';
  level: 'info' | 'warning' | 'error'; code: string; httpStatus: number; occurredAt: string; occurrences: number;
}
const components = new Set<DiagnosticComponent>(['WorkoutEditor','Entitlements','Referrals','Auth','History','PwaUpdate','Startup','Application']);
const allowedCodes = new Set(['PT409','40001','42501','23514','23502','23503','23505','P0001','PGRST202','PGRST301','PGRST303','CF_NETWORK','CF_OUTCOME_UNKNOWN','CF_PENDING','CF_STORAGE','CF_IDENTITY','CF_M42_REQUIRED','CF_BASELINE','over_email_send_rate_limit','email_not_confirmed','invalid_credentials','session_not_found','refresh_token_not_found']);
type Sink = (event: Readonly<SafeDiagnostic>) => unknown;
const uuid = () => { try { return crypto.randomUUID(); } catch { return 'unavailable'; } };
export function createDiagnostics({ monotonic = () => performance.now(), wall = () => new Date().toISOString(), buildId = LOADED_BUILD_ID }: { monotonic?: () => number; wall?: () => string; buildId?: string } = {}) {
  const runtimeId = uuid(), seen = new WeakSet<object>(), entries: { event: SafeDiagnostic; since: number; delivered: boolean }[] = [];
  const sent: { time: number; level: string }[] = [];
  let sink: Sink | null = null, failures = 0, dropped = 0;
  const deliver = (entry: (typeof entries)[number], now: number) => {
    if (!sink || entry.delivered || entry.event.level === 'info') return;
    while (sent.length && now-sent[0].time >= 3_600_000) sent.shift();
    const level = entry.event.level;
    const minute = sent.filter(x=>now-x.time<60_000 && (level==='error'||x.level!=='error')).length;
    if (sent.length >= 30 || minute >= (level==='error'?10:3)) { dropped++; return; }
    entry.delivered = true;
    sent.push({time:now,level}); const receiver=sink;
    queueMicrotask(()=>{try{Promise.resolve(receiver(Object.freeze({...entry.event}))).catch(()=>{failures++;});}catch{failures++;}});
  };
  const record = (component: DiagnosticComponent, error: unknown) => {
    try {
      if (!components.has(component)) return;
      if (error && typeof error === 'object') { if (seen.has(error)) return; seen.add(error); }
      const raw = error as { code?: unknown; status?: unknown; name?: unknown; message?: unknown } | null;
      const code = typeof raw?.code === 'string' && allowedCodes.has(raw.code) ? raw.code : 'OTHER';
      const httpStatus = typeof raw?.status === 'number' && Number.isInteger(raw.status) && raw.status >= 100 && raw.status <= 599 ? raw.status : 0;
      let category: SafeDiagnostic['category'], level: SafeDiagnostic['level'];
      if (code === 'PT409') { category = 'business_conflict'; level = 'info'; }
      else if (code === '40001') { category = 'serialization_retry'; level = 'warning'; }
      else if (component === 'Startup') { category = 'startup_error'; level = 'error'; }
      else if (httpStatus === 401 || code === 'invalid_credentials' || code === 'email_not_confirmed') { category = 'auth_error'; level = 'warning'; }
      else if (httpStatus === 403 || code === '42501') { category = 'access_denied'; level = 'warning'; }
      else if (code === 'CF_NETWORK' || raw?.name === 'AbortError' || ((raw?.name === 'TypeError' || code === 'OTHER' && httpStatus === 0) && typeof raw?.message === 'string' && /failed to fetch|fetch failed|networkerror|network request failed|offline/i.test(raw.message))) { category = 'network'; level = 'warning'; }
      else {
        const mapping = { WorkoutEditor:'workout_save',Entitlements:'entitlement_error',Referrals:'referral_error',Auth:'auth_error',History:'history_error',PwaUpdate:'pwa_error',Startup:'startup_error',Application:'runtime_error' } as const;
        category = mapping[component];
        level = ['WorkoutEditor','Entitlements','Referrals','Application'].includes(component) || httpStatus >= 500 || code === 'PGRST202' ? 'error' : 'warning';
      }
      const now = monotonic(), existing = entries.find(x => x.event.component === component && x.event.category === category && x.event.code === code && x.event.httpStatus === httpStatus && now - x.since < 60_000);
      if (existing) { existing.event.occurrences = Math.min(9999,existing.event.occurrences + 1); return existing.event.eventId; }
      const event: SafeDiagnostic = {eventId:uuid(),runtimeId,buildId:/^[a-zA-Z0-9-]{1,80}$/.test(buildId)?buildId:'unknown',component,category,level,code,httpStatus,occurredAt:wall(),occurrences:1};
      const entry = {event,since:now,delivered:false};
      entries.push(entry); if (entries.length > 50) entries.shift();
      deliver(entry,now);
      return event.eventId;
    } catch { failures++; return; }
  };
  return { record, attachSink: (next: Sink | null) => { sink=next; if(next) { const pending=entries.filter(x=>!x.delivered); for(const entry of [...pending.filter(x=>x.event.level==='error'),...pending.filter(x=>x.event.level!=='error')])deliver(entry,monotonic()); } }, recent: () => entries.slice(-10).map(x=>({...x.event})), stats: () => ({buffered:entries.length,sinkFailures:failures,rateLimited:dropped}) };
}
const diagnostics = createDiagnostics();
export const recordSafeError = diagnostics.record;
export const getSafeDiagnostics = diagnostics.recent;
export const getDiagnosticStats = diagnostics.stats;
export const attachDiagnosticSink = diagnostics.attachSink;
let installed = false;
export function installSafeDiagnostics() {
  if (installed || typeof window === 'undefined') return;
  installed = true;
  window.addEventListener('unhandledrejection', event => recordSafeError('Application', event.reason));
  window.addEventListener('error', event => recordSafeError('Application', event.error));
}
