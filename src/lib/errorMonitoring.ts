import { attachDiagnosticSink, type SafeDiagnostic } from './diagnostics';
import { LOADED_BUILD_ID } from './appBuildInfo';
// No SDK global init, replay, breadcrumbs, automatic networking or console interception.
export function sentryPayload(event: Readonly<SafeDiagnostic>) {
  return {
    message: `CoachFlow ${event.category}`, level: event.level,
    release: LOADED_BUILD_ID, environment: 'production',
    fingerprint: ['coachflow',event.component,event.category,event.code,String(event.httpStatus)],
    tags: { component:event.component,category:event.category,code:event.code,http_status:String(event.httpStatus) },
    extra: { event_id:event.eventId,runtime_id:event.runtimeId,occurrences:event.occurrences },
  };
}
export function createSentryPrivacyFilter() {
  const approved = new Map<string, ReturnType<typeof sentryPayload>>();
  return {
    approve(event: Readonly<SafeDiagnostic>) {
      const payload = sentryPayload(event);
      approved.set(event.eventId, structuredClone(payload));
      return payload;
    },
    filter(event: { event_id?: string; extra?: Record<string, unknown> }) {
      const id = event.extra?.event_id;
      if (typeof id !== 'string') return null;
      const payload = approved.get(id);
      if (!payload) return null;
      approved.delete(id);
      return { type: undefined, ...payload, event_id: event.event_id && /^[a-f0-9]{32}$/.test(event.event_id) ? event.event_id : undefined };
    },
  };
}
let configured = false;
export async function prepareErrorMonitoring() {
  if (configured || import.meta.env?.VITE_ENABLE_ERROR_MONITORING !== 'true' || !import.meta.env?.VITE_SENTRY_DSN) return;
  configured = true;
  try {
    const dsn = new URL(import.meta.env.VITE_SENTRY_DSN);
    if (dsn.protocol !== 'https:' || !dsn.hostname.endsWith('.ingest.sentry.io') && !dsn.hostname.endsWith('.ingest.us.sentry.io') && !dsn.hostname.endsWith('.ingest.de.sentry.io') || !/^\d+$/.test(dsn.pathname.slice(1)) || dsn.password || dsn.search || dsn.hash) return;
    const {BrowserClient,makeFetchTransport,defaultStackParser} = await import('@sentry/browser');
    const privacy = createSentryPrivacyFilter();
    const client = new BrowserClient({
      dsn:dsn.href,integrations:[],stackParser:defaultStackParser,
      transport:options=>makeFetchTransport({...options,fetchOptions:{credentials:'omit',referrerPolicy:'no-referrer'}}),
      dataCollection:{userInfo:false,cookies:false,httpHeaders:false,httpBodies:[],urlQueryParams:false,graphQL:{document:false,variables:false},genAI:{inputs:false,outputs:false},mcp:{inputs:false,outputs:false},databaseQueryData:false,queues:false,stackFrameVariables:false,frameContextLines:0},
      sendClientReports:false,maxBreadcrumbs:0,
      beforeSend:event=>privacy.filter(event),
    });
    client.init();
    attachDiagnosticSink(event=>{client.captureEvent(privacy.approve(event));});
  } catch { /* Monitoring must never prevent startup, Auth or workout saves. */ }
}
