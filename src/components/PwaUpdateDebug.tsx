import type { WebReleaseResponse } from '../lib/webAppUpdate';

export interface PwaUpdateDiagnostics {
  trigger: string;
  eventAt: number | null;
  attemptAt: number | null;
  finishedAt: number | null;
  skip: string | null;
  result: string;
  error: string | null;
  inFlight: boolean;
  response: WebReleaseResponse | null;
  serverBuildId: string | null;
}

interface Props {
  diagnostics: PwaUpdateDiagnostics;
  noticeState: string;
  deferredBuildId: string | null;
  blocked: boolean;
  saves: { pending: number; failed: number; dirty: number };
  onCheck: () => void;
  onClose: () => void;
}

const time = (value: number | null) => value === null ? '—' : new Date(value).toISOString();

export default function PwaUpdateDebug({ diagnostics: d, noticeState, deferredBuildId, blocked, saves, onCheck, onClose }: Props) {
  const standalone = window.matchMedia('(display-mode: standalone)').matches
    || (navigator as Navigator & { standalone?: boolean }).standalone === true;
  const fields = [
    ['Local build ID', __COACHFLOW_BUILD_ID__],
    ['Server build ID', d.serverBuildId ?? '—'],
    ['Origin', window.location.origin],
    ['Standalone / visibility / online', `${standalone} / ${document.visibilityState} / ${navigator.onLine}`],
    ['Last event', `${d.trigger} · ${time(d.eventAt)}`],
    ['Last request started / finished', `${time(d.attemptAt)} / ${time(d.finishedAt)}`],
    ['In-flight / skip reason', `${d.inFlight} / ${d.skip ?? '—'}`],
    ['HTTP status / redirect', `${d.response?.status ?? '—'} / ${d.response?.redirected ?? '—'}`],
    ['Content-Type / response origin', `${d.response?.contentType ?? '—'} / ${d.response?.responseOrigin ?? '—'}`],
    ['Result / response result', `${d.result} / ${d.response?.result ?? '—'}`],
    ['Network/read error', d.error ?? '—'],
    ['Notice / deferred build / blocked', `${noticeState} / ${deferredBuildId ?? '—'} / ${blocked}`],
    ['Saves pending / error / dirty', `${saves.pending} / ${saves.failed} / ${saves.dirty}`],
  ];
  return <section className="cf-pwa-debug" aria-label="Диагностика обновлений PWA">
    <strong>PWA diagnostics · Preview only</strong>
    <p>Только технические метаданные. Нет cookies, токенов, содержимого ответов и пользовательских данных.</p>
    <dl>{fields.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
    <div className="flex flex-wrap gap-2 mt-3">
      <button className="btn-secondary text-xs" onClick={onCheck} disabled={d.inFlight}>Проверить сейчас</button>
      <button className="btn-ghost text-xs" onClick={onClose}>Закрыть диагностику</button>
    </div>
    <p>HTTP/HTML redirect может означать защиту Preview; network-or-read-error сам по себе не доказывает CORS или отсутствие cookie.</p>
  </section>;
}
