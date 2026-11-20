import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { JSDOM } from '../output/pro-trial-runtime/node_modules/jsdom/lib/api.js';
const out = resolve('output/workout-inputs-20261119');
mkdirSync(out, { recursive: true });
const dom = new JSDOM('<div id="root"></div>', { url: 'https://coachflow.invalid', pretendToBeVisual: true });
for (const name of ['window','document','HTMLElement','Element','Node','HTMLInputElement','HTMLSelectElement','HTMLTextAreaElement','Event','KeyboardEvent']) globalThis[name] = dom.window[name];
globalThis.getComputedStyle = dom.window.getComputedStyle.bind(dom.window);
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
dom.window.HTMLElement.prototype.getBoundingClientRect = function () { return this.closest('[hidden]') ? { width: 0, height: 0 } : { width: 120, height: 44 }; };
let forcedScrolls = 0;
window.scrollTo = () => forcedScrolls++;
const viewport = Object.assign(new window.EventTarget(), { height: 320, width: 390, offsetTop: 80, offsetLeft: 0 });
Object.defineProperty(window, 'visualViewport', { value: viewport, configurable: true });
const compiled = await build({ stdin: { contents: "export {default as Input} from './src/components/ZeroClearingNumberInput';export {default as Flow} from './src/components/WorkoutInputFlow';export * from './src/lib/mobileBehavior';export * from './src/lib/workoutNumberInput';", resolveDir: process.cwd() }, bundle: true, write: false, format: 'esm', platform: 'node', mainFields: ['module','main'], jsx: 'automatic', plugins: [{ name: 'one-react', setup(b) {
  b.onResolve({ filter: /^react-dom$/ }, () => ({ path: pathToFileURL(resolve('output/pro-trial-runtime/node_modules/react-dom/index.js')).href, external: true }));
  b.onResolve({ filter: /^react(?:\/jsx-runtime)?$/ }, a => ({ path: pathToFileURL(resolve('output/pro-trial-runtime/node_modules/react', a.path === 'react' ? 'index.js' : 'jsx-runtime.js')).href, external: true }));
} }] });
writeFileSync(resolve(out, 'components.mjs'), compiled.outputFiles[0].text);
const m = await import(pathToFileURL(resolve(out, 'components.mjs')));
const React = (await import('../output/pro-trial-runtime/node_modules/react/index.js')).default;
const { act, useState, createElement: h } = React;
const { createRoot } = await import('../output/pro-trial-runtime/node_modules/react-dom/client.js');
const { Simulate } = await import('../output/pro-trial-runtime/node_modules/react-dom/test-utils.js');
const writes = [], checks = [];
let submit = 0, finish = 0, added = 0;
function Fixture() {
  const [values, setValues] = useState({ w1: 100, r1: 8, w2: 200, r2: 12, duration: 60 });
  const [comment, setComment] = useState('');
  const number = (id, props = {}) => h(m.Input, { key: id, id, 'data-set-input': true, step: id.startsWith('w') ? 'any' : 1, value: values[id] ?? 0,
    onValueChange: value => { writes.push({ id, value }); setValues(v => ({ ...v, [id]: Number(value) })); }, ...props });
  return h('form', { onSubmit: event => { event.preventDefault(); submit++; } },
    h(m.Flow, { className: 'first' }, number('w1'), number('r1'),
      h('fieldset', { disabled: true }, number('fieldset-disabled')), number('disabled', { disabled: true }), number('readonly', { readOnly: true }),
      h('div', { hidden: true }, number('hidden')), h('div', { inert: '' }, number('inert')),
      h('select', { id: 'native-select' }, h('option', {}, 'Хват')), h('button', { id: 'variation', type: 'button' }, 'Постановка ног'),
      number('w2'), number('r2'), number('duration'), h('textarea', { id: 'comment', value: comment, onChange: event => setComment(event.target.value) }),
      h('button', { type: 'button', onClick: () => added++ }, 'Добавить подход')),
    h(m.Flow, { className: 'builder' }, number('builder-weight'), number('builder-sets'), number('builder-rest')),
    h('button', { type: 'button', onClick: () => finish++ }, 'Завершить'), h('button', { type: 'submit' }, 'Submit'));
}
const root = createRoot(document.getElementById('root'));
const check = (condition, label) => { assert(condition, label); checks.push(label); };
const field = id => document.getElementById(id);
const focus = id => act(async () => field(id).focus());
const enter = async (id, options = {}) => { const event = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true, ...options }); await act(async () => field(id).dispatchEvent(event)); return event; };
const change = (id, value) => act(async () => Simulate.change(field(id), { target: { value } }));
try {
  await act(async () => root.render(h(Fixture)));
  await focus('w1'); await enter('w1');
  check(document.activeElement === field('r1'), 'Local field handler restores Enter even without global installer');
  m.installMobileBehavior();
  await focus('w1'); await enter('w1');
  check(document.activeElement === field('r1'), 'Global and local handlers advance exactly once and include filled fields');
  await enter('r1');
  check(document.activeElement === field('w2'), 'Set order skips disabled, fieldset-disabled, readonly, hidden, inert and nonnumeric controls');
  await enter('w2'); await enter('r2');
  check(document.activeElement === field('duration'), 'Actual seconds field participates without assuming weight/reps pairs');
  check(field('duration').enterKeyHint === 'done', 'Last available field advertises Done');
  await enter('duration');
  check(!document.activeElement.matches('[data-set-input]'), 'Last Enter blurs without adding a set or wrapping to another exercise');
  await focus('builder-weight'); await enter('builder-weight');
  check(document.activeElement === field('builder-sets'), 'Builder uses sequential order instead of searching for empty values');
  await enter('builder-sets');
  check(document.activeElement === field('builder-rest'), 'Builder rest-seconds field is included');
  await focus('w1'); await enter('w1', { repeat: true });
  check(document.activeElement === field('w1'), 'Held Enter cannot race across multiple fields');
  const composition = await enter('w1', { isComposing: true });
  check(!composition.defaultPrevented && document.activeElement === field('w1'), 'IME composition retains native Enter behavior');
  const select = await enter('native-select'), button = await enter('variation');
  check(!select.defaultPrevented && !button.defaultPrevented, 'Native selects and variation buttons retain standard keyboard behavior');
  await focus('comment'); const commentEnter = await enter('comment'); await change('comment', 'Строка 1\nСтрока 2');
  check(!commentEnter.defaultPrevented && field('comment').value === 'Строка 1\nСтрока 2', 'Comments retain multiline Enter and exact line breaks');
  await focus('w1');
  for (const value of ['123','1234','1234.5678','1234,5678','0,125']) {
    await change('w1', value);
    check(field('w1').value === value && writes.at(-1).value === value.replace(',', '.'), `Preserves visible ${value} and sends normalized number to existing callback`);
  }
  field('w1').setSelectionRange(1, 3);
  check(field('w1').selectionStart === 1 && field('w1').selectionEnd === 3, 'Numeric text supports cursor and partial selection');
  const previousWrites = writes.length; await change('w1', '-');
  check(writes.length === previousWrites && field('w1').value === '-' && field('w1').getAttribute('aria-invalid') === 'true', 'Incomplete number never overwrites saved value with zero');
  await act(async () => field('w1').blur());
  check(field('w1').value === '-', 'Blur does not erase invalid draft');
  await focus('w1'); await change('w1', '321,875'); await enter('w1');
  check(writes.at(-1).value === '321.875' && document.activeElement === field('r1'), 'Comma decimal reaches existing callback before Enter transition');
  await focus('r1'); const beforeFraction = writes.length; await change('r1', '8.5');
  check(writes.length === beforeFraction && field('r1').value === '8.5', 'Integer field does not silently truncate fractional text');
  await change('r1', '8'); await focus('duration');
  await act(async () => document.querySelector('.cf-input-navigation button').click());
  check(!document.activeElement.matches('[data-set-input]'), 'Touch Done closes last field when iOS keypad lacks Return');
  await focus('w1'); await act(async () => document.querySelector('.cf-input-navigation button').click());
  check(document.activeElement === field('r1'), 'Touch Next follows the same sequence as Enter');
  const toolbar = document.querySelector('.cf-input-navigation');
  check(toolbar.parentElement === document.body && toolbar.style.height === '320px' && toolbar.style.top === '80px', 'iOS keypad action is portaled into the actual visible viewport instead of the bottom of the exercise');
  const focusedBeforeViewport = document.activeElement;
  viewport.height = 280; viewport.offsetTop = 110;
  await act(async () => { viewport.dispatchEvent(new Event('resize')); await new Promise(resolve => setTimeout(resolve, 30)); });
  check(toolbar.style.height === '280px' && toolbar.style.top === '110px' && document.activeElement === focusedBeforeViewport, 'Keyboard resize and viewport panning move the action without replacing the focused input');
  await act(async () => { Simulate.pointerDown(toolbar.querySelector('button'), { button: 0 }); });
  check(document.activeElement === field('w2'), 'Touch pointerdown advances synchronously within the trusted keyboard gesture');
  await act(async () => { Simulate.click(toolbar.querySelector('button'), { detail: 1 }); });
  check(document.activeElement === field('w2'), 'Following touch click cannot advance twice');
  check(submit === 0 && finish === 0 && added === 0, 'Navigation never submits, completes or automatically adds sets');
  check(forcedScrolls === 0, 'Navigation introduces no programmatic document scroll');
  for (const invalid of ['1,2,3','abc','Infinity','1e999']) assert.equal(m.normalizeWorkoutNumber(invalid), null);
  check(m.normalizeWorkoutNumber('1e3', true) === '1000', 'Scientific number cannot be truncated by legacy parseInt callback');
  console.log('Workout input checks PASS:', checks.length);
} finally {
  writeFileSync(resolve(out, 'input-results.json'), JSON.stringify({ checks, backend: 'none; real fields and navigation', iphoneHardware: false }, null, 2));
  await act(async () => root.unmount()); dom.window.close();
}
