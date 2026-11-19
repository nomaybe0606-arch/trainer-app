import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { JSDOM } from '../output/pro-trial-runtime/node_modules/jsdom/lib/api.js';

const out = resolve('output/workout-viewport-20261119');
mkdirSync(out, { recursive: true });
const dom = new JSDOM('<div id="root"></div>', { url: 'https://coachflow.invalid', pretendToBeVisual: true });
for (const name of ['window', 'document', 'HTMLElement', 'HTMLInputElement', 'HTMLTextAreaElement', 'HTMLSelectElement', 'Event']) globalThis[name] = dom.window[name];
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const viewport = new window.EventTarget();
Object.assign(viewport, { height: 844, offsetTop: 0 });
Object.defineProperty(window, 'visualViewport', { value: viewport });
let nextFrame = 0;
const frames = new Map();
window.requestAnimationFrame = callback => { frames.set(++nextFrame, callback); return nextFrame; };
window.cancelAnimationFrame = id => frames.delete(id);
let measure, disconnected = 0;
globalThis.ResizeObserver = class {
  constructor(callback) { measure = callback; }
  observe() {}
  disconnect() { disconnected++; }
};
let navHeight = 62;
let sheetHeight = 300;
dom.window.HTMLElement.prototype.getBoundingClientRect = function () {
  if (this.matches('.cf-nav')) return { height: navHeight };
  if (this.matches('[data-sheet-scroll]')) return { top: 100, bottom: 100 + sheetHeight, height: sheetHeight };
  if (this.matches('[data-sheet-input]')) {
    const top = 410 - document.querySelector('[data-sheet-scroll]').scrollTop;
    return { top, bottom: top + 44, height: 44 };
  }
  return { top: 0, bottom: 0, width: 0, height: 0 };
};
let documentScrollCalls = 0;
window.scrollTo = () => { documentScrollCalls++; };
const compiled = await build({ stdin: { contents: "export * from './src/lib/useVisualViewportStyle'; export {default as BottomNav} from './src/components/BottomNav';", resolveDir: process.cwd() }, bundle: true, write: false, format: 'esm', platform: 'node', mainFields: ['module', 'main'], jsx: 'automatic', plugins: [{ name: 'one-react', setup(b) {
  b.onResolve({ filter: /^react(?:\/jsx-runtime)?$/ }, a => ({ path: pathToFileURL(resolve('output/pro-trial-runtime/node_modules/react', a.path === 'react' ? 'index.js' : 'jsx-runtime.js')).href, external: true }));
} }] });
writeFileSync(resolve(out, 'hooks.mjs'), compiled.outputFiles[0].text);
const m = await import(pathToFileURL(resolve(out, 'hooks.mjs')));
const React = (await import('../output/pro-trial-runtime/node_modules/react/index.js')).default;
const { act } = React;
const { createRoot } = await import('../output/pro-trial-runtime/node_modules/react-dom/client.js');
const root = createRoot(document.getElementById('root'));
let renders = 0, style;
const checks = [];
const check = (condition, label) => { assert(condition, label); checks.push(label); };
function Harness({ active = true, sheet = false }) {
  renders++;
  style = m.useVisualViewportStyle(active);
  const scroll = m.useKeyboardAwareSheetScroll(sheet);
  return React.createElement('div', { className: 'cf-app' },
    React.createElement('input', { 'data-main-input': true }),
    React.createElement('div', { ref: scroll.scrollerRef, onFocusCapture: scroll.onFocusCapture, 'data-sheet-scroll': true },
      React.createElement('input', { 'data-sheet-input': true }),
      React.createElement('button', { 'data-sheet-button': true }, 'Button')),
    React.createElement(m.BottomNav, { active: 'dashboard', onNavigate() {} }));
}
const render = props => act(async () => root.render(React.createElement(Harness, props)));
const flush = () => act(async () => {
  const callbacks = [...frames.values()]; frames.clear(); callbacks.forEach(callback => callback());
});
const fireViewport = async values => {
  await act(async () => { Object.assign(viewport, values); viewport.dispatchEvent(new Event('resize')); viewport.dispatchEvent(new Event('scroll')); });
  await flush();
};
try {
  await render({ active: false });
  const input = document.querySelector('[data-main-input]');
  await act(async () => input.focus({ preventScroll: true }));
  const before = renders;
  await fireViewport({ height: 480, offsetTop: 140 });
  check(renders === before && document.activeElement === input, 'Closed overlays do not rerender/remount editor input on keyboard viewport events');
  await render({ active: true });
  check(style.height === '480px' && style.top === '140px', 'Opening overlay reads current visual viewport before paint');
  const unchanged = renders;
  await fireViewport({ height: 480, offsetTop: 140 });
  check(renders === unchanged, 'Identical visual viewport events cause no rerender');
  await fireViewport({ height: 0, offsetTop: 0 });
  check(style.height === '480px' && style.top === '140px', 'Transient zero viewport cannot collapse overlay');
  await fireViewport({ height: NaN, offsetTop: -1 });
  check(style.height === '480px', 'Invalid viewport geometry preserves last usable bounds');
  Object.assign(viewport, { height: 390, offsetTop: 0 });
  await act(async () => window.dispatchEvent(new Event('orientationchange'))); await flush();
  check(style.height === '390px', 'Orientation change refreshes overlay bounds');
  viewport.height = 844;
  await act(async () => window.dispatchEvent(new Event('pageshow'))); await flush();
  check(style.height === '844px', 'PWA pageshow refreshes viewport without document scroll');
  viewport.height = 810;
  await act(async () => document.dispatchEvent(new Event('visibilitychange'))); await flush();
  check(style.height === '810px', 'Foreground visibility refreshes bounds after returning to installed PWA');
  const app = document.querySelector('.cf-app');
  check(app.style.getPropertyValue('--cf-nav-height') === '62px', 'Content clearance uses measured navigation border-box height');
  navHeight = 104; await act(async () => measure());
  check(app.style.getPropertyValue('--cf-nav-height') === '104px', 'Navigation resize updates reserve for larger labels and controls');
  await act(async () => { Object.defineProperty(window, 'scrollY', { value: 500, configurable: true }); window.dispatchEvent(new Event('scroll')); });
  check(document.querySelector('.cf-nav').dataset.compact === 'false', 'Keyboard focus scroll does not toggle compact navigation');
  await act(async () => { input.blur(); Object.defineProperty(window, 'scrollY', { value: 600, configurable: true }); window.dispatchEvent(new Event('scroll')); });
  check(document.querySelector('.cf-nav').dataset.compact === 'true', 'Normal user scrolling still compacts navigation');
  await render({ active: true, sheet: true });
  const sheetInput = document.querySelector('[data-sheet-input]');
  const scroller = document.querySelector('[data-sheet-scroll]');
  await act(async () => sheetInput.focus({ preventScroll: true })); await flush();
  check(scroller.scrollTop === 66, 'Clipped field moves only by required distance within its own sheet');
  await fireViewport({ height: 480 });
  check(scroller.scrollTop === 66, 'Already visible field is not realigned on every keyboard event');
  await act(async () => document.querySelector('[data-sheet-button]').focus({ preventScroll: true }));
  await fireViewport({ height: 470 });
  check(scroller.scrollTop === 66, 'Non-editable focused control never triggers field scrolling');
  sheetHeight = 40;
  await act(async () => sheetInput.focus({ preventScroll: true })); await flush();
  const tallFieldPosition = scroller.scrollTop;
  check(tallFieldPosition > 66, 'Field taller than remaining keyboard viewport can still reveal its top');
  await fireViewport({ height: 200 });
  check(scroller.scrollTop === tallFieldPosition, 'Oversized field does not oscillate between top and bottom alignment');
  await act(async () => sheetInput.focus({ preventScroll: true }));
  await render({ active: false, sheet: false });
  check(frames.size === 0 && document.body.style.overflow === '', 'Closing sheet cancels pending callbacks and releases body scroll lock');
  check(documentScrollCalls === 0, 'Viewport and keyboard guards never programmatically scroll the document');
  await act(async () => root.unmount());
  check(disconnected === 1 && app.style.getPropertyValue('--cf-nav-height') === '', 'Unmount disconnects navigation observer and clears its CSS override');
  console.log('Workout viewport checks PASS:', checks.length);
} finally {
  writeFileSync(resolve(out, 'hook-results.json'), JSON.stringify({ checks, engine: 'JSDOM with explicit visual viewport geometry', iphoneTested: false }, null, 2));
  dom.window.close();
}
