import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { JSDOM } from '../output/pro-trial-runtime/node_modules/jsdom/lib/api.js';

const out = resolve('output/iphone-interactions-20261120'); mkdirSync(out, { recursive: true });
const dom = new JSDOM('<button id="origin">Origin</button><div id="root"></div>', { pretendToBeVisual: true, url: 'https://coachflow.invalid' });
for (const name of ['window','document','HTMLElement','Element','Node','HTMLInputElement','Event','CustomEvent','KeyboardEvent','MouseEvent']) globalThis[name] = dom.window[name];
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
globalThis.getComputedStyle = window.getComputedStyle.bind(window);
// JSDOM has no CSS transforms/DOMMatrix; real interpolation is covered in Chromium.
globalThis.DOMMatrixReadOnly = class { m41 = 0; };
window.HTMLElement.prototype.getBoundingClientRect = () => ({ top: 100, bottom: 140, left: 20, right: 370, width: 350, height: 40 });
window.HTMLElement.prototype.getClientRects = () => [1];
Object.defineProperty(window.HTMLElement.prototype, 'clientWidth', { get: () => 350 });
window.HTMLElement.prototype.hasPointerCapture = () => false;
window.HTMLElement.prototype.setPointerCapture = () => {};
const bundle = await build({ stdin: { contents: "export {default as Surface} from './src/components/ClientWorkoutSurface'; export {default as Sheet} from './src/components/BottomSheet';", resolveDir: process.cwd() }, bundle: true, write: false, platform: 'node', format: 'esm', mainFields: ['module','main'], jsx: 'automatic', plugins: [{ name: 'react', setup(b) {
  b.onResolve({ filter: /^react-dom$/ }, () => ({ path: pathToFileURL(resolve('output/pro-trial-runtime/node_modules/react-dom/index.js')).href, external: true }));
  b.onResolve({ filter: /^react(?:\/jsx-runtime)?$/ }, a => ({ path: pathToFileURL(resolve('output/pro-trial-runtime/node_modules/react', a.path === 'react' ? 'index.js' : 'jsx-runtime.js')).href, external: true }));
} }] });
writeFileSync(resolve(out, 'ui.mjs'), bundle.outputFiles[0].text);
const m = await import(pathToFileURL(resolve(out, 'ui.mjs')));
const React = (await import('../output/pro-trial-runtime/node_modules/react/index.js')).default;
const { act, createElement: h, useState } = React;
const { createRoot } = await import('../output/pro-trial-runtime/node_modules/react-dom/client.js');
const { Simulate } = await import('../output/pro-trial-runtime/node_modules/react-dom/test-utils.js');
const root = createRoot(document.getElementById('root')), checks = [];
const check = (value, label) => { assert(value, label); checks.push(label); };
let opened = 0, requests = 0;
function Fixture() {
  const [outer, setOuter] = useState(true), [inner, setInner] = useState(false);
  return h('div', { style: { transform: 'translate3d(0,0,0)', overflow: 'hidden', opacity: .8 } },
    h(m.Surface, { onDelete: () => requests++ }, h('button', { onClick: () => opened++ }, 'Open workout')),
    outer && h(m.Sheet, { title: 'Parent', onClose: () => setOuter(false) },
      h('button', { id: 'child-opener', onClick: () => setInner(true) }, 'Open child'),
      inner && h(m.Sheet, { title: 'Confirmation', onClose: () => setInner(false) }, h('button', { id: 'cancel', onClick: () => setInner(false) }, 'Cancel'), h('button', { id: 'change' }, 'Change'))));
}
const click = async element => act(async () => element.click());
const key = async (key, shiftKey = false) => act(async () => document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key, shiftKey, bubbles: true, cancelable: true })));
try {
  document.getElementById('origin').focus();
  await act(async () => root.render(h(Fixture)));
  const parent = document.querySelector('[role="dialog"]');
  check(parent.parentElement.parentElement === document.body, 'Sheet escapes transformed, clipped and translucent workout ancestors');
  await act(async () => document.getElementById('child-opener').focus()); await click(document.getElementById('child-opener'));
  const dialogs = [...document.querySelectorAll('[role="dialog"]')], inner = dialogs[1];
  check(dialogs.length === 2 && Number(inner.parentElement.style.zIndex) > Number(parent.parentElement.style.zIndex), 'Nested confirmation uses a higher body portal');
  await key('Tab', true);
  check(document.activeElement.id === 'change', 'Only the top sheet traps Shift+Tab');
  await key('Escape');
  check(document.querySelectorAll('[role="dialog"]').length === 1 && document.activeElement.id === 'child-opener' && document.body.style.overflow === 'hidden', 'Escape closes only confirmation and restores parent focus while keeping its scroll lock');
  await click(document.getElementById('child-opener')); await click(document.getElementById('cancel'));
  check(document.querySelectorAll('[role="dialog"]').length === 1, 'Repeated open and Cancel retire the nested overlay');
  await key('Escape');
  check(!document.querySelector('.cf-sheet-overlay') && document.body.style.overflow === '' && document.activeElement.id === 'origin', 'Closing the last sheet releases scrolling and restores original focus');
  const surface = document.querySelector('.cf-swipe-foreground'), shell = surface.parentElement;
  const pointer = async (type, x, y) => act(async () => Simulate[type](surface, { pointerType: 'touch', pointerId: 1, button: 0, clientX: x, clientY: y, cancelable: true }));
  await pointer('pointerDown', 330, 100); await pointer('pointerMove', 20, 101); await pointer('pointerUp', 20, 101);
  check(shell.dataset.revealed === 'true' && shell.dataset.fullReady === 'false' && requests === 0, 'Even a full client-workout swipe only reveals Delete and never requests deletion');
  await click(surface.querySelector('button'));
  check(opened === 0, 'Synthetic click from a completed swipe cannot open the workout');
  const action = shell.querySelector('.cf-swipe-delete');
  await act(async () => action.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true })));
  await click(action);
  check(requests === 1 && shell.dataset.revealed === 'false', 'A separate Delete tap requests parent confirmation exactly once');
  await pointer('pointerDown', 330, 100); await pointer('pointerMove', 326, 180); await pointer('pointerUp', 326, 180);
  check(shell.dataset.revealed === 'false' && requests === 1, 'Vertical scrolling neither reveals Delete nor triggers its action');
  await click(surface.querySelector('button[aria-label="Удалить тренировку"]'));
  check(requests === 2, 'Visible keyboard and desktop Delete uses the same confirmation path');
  console.log('iPhone interaction checks PASS:', checks.length);
} finally {
  await act(async () => root.unmount());
  check(document.body.style.overflow === '' && !document.querySelector('.cf-sheet-overlay'), 'Unmount leaves no blocking overlay or body scroll lock');
  writeFileSync(resolve(out, 'results.json'), JSON.stringify({ checks, physicalIphone: false, productionWrites: 0 }, null, 2)); dom.window.close();
}
