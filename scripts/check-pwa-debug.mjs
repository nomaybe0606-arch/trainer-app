import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';
import { fetchWebRelease, pwaDebugEnabled, canRestartWebApp } from '../src/lib/webAppUpdate.ts';

const read = path => readFile(new URL(`../${path}`, import.meta.url), 'utf8');
assert.equal(pwaDebugEnabled(false, '?pwa-debug=1'), false, 'Production cannot enable diagnostics');
assert.equal(pwaDebugEnabled(true, ''), false);
assert.equal(pwaDebugEnabled(true, '?pwa-debug=0'), false);
assert.equal(pwaDebugEnabled(true, '?pwa-debug=1'), true);

const observeResponse = async response => {
  const reports = [];
  let release, failed = false;
  try { release = await fetchWebRelease(async () => response, new AbortController().signal, report => reports.push(report)); }
  catch { failed = true; }
  return { release, failed, reports };
};
const good = await observeResponse(Response.json({ app: 'coachflow', buildId: 'remote-build-id' }));
assert.equal(good.release.buildId, 'remote-build-id');
assert.equal(good.reports.at(-1).result, 'valid-release');
for (const status of [401, 403]) {
  const result = await observeResponse(new Response('', { status }));
  assert.equal(result.release, null); assert.equal(result.reports[0].status, status);
  assert.equal(result.reports[0].result, 'http-error');
}
const html = new Response('<html>private response must not be logged</html>', { headers: { 'Content-Type': 'text/html' } });
Object.defineProperties(html, { url: { value: 'https://vercel.com/login?secret=do-not-display' }, redirected: { value: true } });
const redirect = await observeResponse(html);
assert.equal(redirect.release, null);
assert.deepEqual(redirect.reports[0], { status: 200, redirected: true, responseOrigin: 'https://vercel.com', contentType: 'text/html', result: 'non-json' });
assert.doesNotMatch(JSON.stringify(redirect.reports), /do-not-display|private response|\/login/);
const invalid = await observeResponse(new Response('{', { headers: { 'Content-Type': 'application/json' } }));
assert.equal(invalid.failed, true); assert.equal(invalid.reports.at(-1).result, 'invalid-json');
const wrong = await observeResponse(Response.json({ app: 'other' }));
assert.equal(wrong.release, null); assert.equal(wrong.reports.at(-1).result, 'invalid-release');

// Real component callbacks, using a small React hook/JSX harness (no server or
// user storage). Manual checks bypass only the cooldown, never in-flight work.
const notice = await read('src/components/AppUpdateNotice.tsx');
const compiled = ts.transpileModule(notice.replace('import.meta.env.PROD', 'true'), {
  compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
}).outputText;
const jsx = (type, props) => ({ type, props });
const tick = () => new Promise(resolve => setImmediate(resolve));
const debugType = () => null;
const create = (preview, search = '') => {
  const state = [], effects = [], listeners = new Map();
  let index = 0, mounted = false, requests = 0, behavior = async () => Response.json({ app: 'coachflow', buildId: 'server-release' });
  const location = new URL(`https://preview.example/${search}`);
  const registry = { getSnapshot: () => ({ pending: 0, failed: 0, dirty: 0 }), subscribe() {} };
  const modules = {
    react: {
      useState(initial) {
        const i = index++;
        if (!(i in state)) state[i] = typeof initial === 'function' ? initial() : initial;
        return [state[i], value => { state[i] = typeof value === 'function' ? value(state[i]) : value; }];
      },
      useRef(value) { const i = index++; return state[i] ??= { current: value }; },
      useEffect(effect) { if (!mounted) effects.push(effect); },
      useSyncExternalStore: () => registry.getSnapshot(),
    },
    'react/jsx-runtime': { jsx, jsxs: jsx },
    '@tanstack/react-query': { useIsMutating: () => 0 },
    '@capacitor/core': { Capacitor: { isNativePlatform: () => false } },
    '../lib/webAppUpdate': { fetchWebRelease, pwaDebugEnabled, canRestartWebApp },
    '../lib/pwaSaveSafety': { pwaSaveSafety: registry },
    './PwaUpdateDebug': { default: debugType },
  };
  const exports = {};
  const document = { visibilityState: 'visible', querySelectorAll: () => [],
    addEventListener: (name, fn) => listeners.set(name, fn), removeEventListener() {} };
  runInNewContext(compiled, {
    exports, require: name => modules[name], __COACHFLOW_BUILD_ID__: 'installed-release', __COACHFLOW_PWA_PREVIEW__: preview,
    Date: { now: () => 100_000 }, URL, SyntaxError, AbortController,
    fetch: async () => { requests++; return behavior(); }, navigator: { onLine: true }, document,
    window: { location, history: { state: null, replaceState: (_state, _title, url) => { location.href = url.href; } },
      setTimeout, clearTimeout, setInterval: fn => { listeners.set('timer', fn); return 1; }, clearInterval() {},
      addEventListener: (name, fn) => listeners.set(name, fn), removeEventListener() {} },
  });
  const render = () => { index = 0; const tree = exports.default({ screen: 'settings' }); mounted = true; return tree; };
  render();
  const cleanup = effects.map(effect => effect());
  return { render, listeners, location, document, requests: () => requests,
    behavior: fn => { behavior = fn; }, cleanup: () => cleanup.forEach(fn => fn?.()) };
};
const find = (tree, predicate) => {
  if (!tree || typeof tree !== 'object') return undefined;
  if (predicate(tree)) return tree;
  for (const child of [tree.props?.children].flat(Infinity)) { const found = find(child, predicate); if (found) return found; }
};
const panel = tree => find(tree, node => node.type === debugType);
const app = create(true);
await tick();
assert.equal(panel(app.render()), undefined, 'No panel without explicit opt-in');
find(app.render(), node => node.props?.children === 'Диагностика PWA · Preview').props.onClick();
assert.equal(app.location.search, '?pwa-debug=1', 'Settings enables debug within the same standalone session without navigation');
assert.equal(panel(app.render()).props.diagnostics.result, 'update-available');
app.listeners.get('focus')({ type: 'focus' });
assert.equal(panel(app.render()).props.diagnostics.skip, 'throttled-60s');
let resolve;
app.behavior(() => new Promise(ok => { resolve = ok; }));
panel(app.render()).props.onCheck();
assert.equal(app.requests(), 2, 'Manual check bypasses 60s cooldown');
panel(app.render()).props.onCheck(); assert.equal(app.requests(), 2, 'No duplicate in-flight request');
resolve(Response.json({ app: 'coachflow', buildId: 'installed-release' })); await tick();
assert.equal(panel(app.render()).props.diagnostics.result, 'up-to-date');
app.behavior(async () => html); panel(app.render()).props.onCheck(); await tick();
assert.equal(panel(app.render()).props.diagnostics.result, 'non-json');
app.behavior(async () => { throw Error('private token must not appear'); });
panel(app.render()).props.onCheck(); await tick();
assert.equal(panel(app.render()).props.diagnostics.error, 'network-or-read-error');
assert.doesNotMatch(JSON.stringify(panel(app.render()).props.diagnostics), /private token|do-not-display/);
app.document.visibilityState = 'hidden'; app.listeners.get('visibilitychange')({ type: 'visibilitychange' });
assert.equal(panel(app.render()).props.diagnostics.skip, 'hidden');
panel(app.render()).props.onClose(); assert.equal(panel(app.render()), undefined);
assert.equal(app.location.search, ''); app.cleanup();
const opted = create(true, '?pwa-debug=1'); await tick(); assert.ok(panel(opted.render())); opted.cleanup();
const production = create(false, '?pwa-debug=1'); await tick();
assert.equal(panel(production.render()), undefined);
assert.equal(find(production.render(), node => node.props?.children === 'Диагностика PWA · Preview'), undefined);
production.cleanup();
assert.match(await read('vite.config.ts'), /process\.env\.VERCEL_ENV === 'preview'/);
const debugSource = await read('src/components/PwaUpdateDebug.tsx');
assert.doesNotMatch(debugSource, /document\.cookie|localStorage|sessionStorage|response\.text|location\.(href|search)/);
console.log('PASS: Preview-only opt-in, same-session Settings entry, HTTP/HTML redirect metadata, invalid JSON, sanitized errors, manual cooldown/in-flight guard, lifecycle skip reasons.');
