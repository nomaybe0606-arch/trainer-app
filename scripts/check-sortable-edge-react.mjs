import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { JSDOM } from '../output/pro-trial-runtime/node_modules/jsdom/lib/api.js';

const rootPath = 'output/save-recovery-20261104';
const dom = new JSDOM('<div id="root"></div>', { url: 'https://drag.invalid', pretendToBeVisual: true });
for (const key of ['window','document','HTMLElement','Element','Node','Event','MouseEvent']) globalThis[key] = dom.window[key];
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
Object.defineProperty(globalThis, 'navigator', { value: dom.window.navigator, configurable: true });
window.scrollBy = () => {};
const frames = new Map();
let frameId = 0;
globalThis.requestAnimationFrame = callback => { frames.set(++frameId, callback); return frameId; };
globalThis.cancelAnimationFrame = id => frames.delete(id);
HTMLElement.prototype.setPointerCapture = function () { this.captured = true; };
HTMLElement.prototype.hasPointerCapture = function () { return Boolean(this.captured); };
HTMLElement.prototype.releasePointerCapture = function () { this.captured = false; };
const React = (await import('../output/pro-trial-runtime/node_modules/react/index.js')).default;
const { act } = React;
const { createRoot } = await import('../output/pro-trial-runtime/node_modules/react-dom/client.js');
const { Simulate } = await import('../output/pro-trial-runtime/node_modules/react-dom/test-utils.js');
const bundle = await build({
  stdin: { contents: "export { default as Sortable } from './src/components/SwipeSortableItem';", resolveDir: process.cwd(), loader: 'tsx' },
  write: false, bundle: true, platform: 'node', format: 'esm', jsx: 'automatic',
  plugins: [{ name: 'test-boundaries', setup(builder) {
    if (process.argv.includes('--before')) builder.onLoad({ filter: /SwipeSortableItem\.tsx$/ }, () => ({ contents: readFileSync(rootPath+'/before/SwipeSortableItem.tsx','utf8'), loader: 'tsx' }));
    builder.onResolve({ filter: /^react(?:\/jsx-runtime)?$/ }, arg => ({ path: pathToFileURL(resolve('output/pro-trial-runtime/node_modules/react', arg.path==='react'?'index.js':'jsx-runtime.js')).href, external: true }));
    builder.onResolve({ filter: /\/haptics$/ }, () => ({ path: 'haptics', namespace: 'test' }));
    builder.onLoad({ filter: /.*/, namespace: 'test' }, () => ({ contents: 'export const triggerLightHaptic=()=>{};', loader: 'js' }));
  } }],
});
writeFileSync(rootPath+'/drag-test.mjs', bundle.outputFiles[0].text);
const { Sortable } = await import(pathToFileURL(resolve(rootPath+'/drag-test.mjs')));
const root = createRoot(document.getElementById('root'));
let order = [], moves = [], finishes = 0, heights = {}, key = 0;
const checks = [];
const check = (ok, label) => { checks.push({ status:ok?'PASS':'FAIL', label }); if (!process.argv.includes('--before')) assert(ok,label); };
HTMLElement.prototype.getBoundingClientRect = function () {
  const container = this.closest('[data-sortable-item]');
  if (!container) return { top:0, bottom:0, left:0, right:360, width:360, height:0 };
  const rows = [...container.parentElement.children];
  const id = container.querySelector('[data-row]').dataset.row;
  const top = 100 + rows.slice(0,rows.indexOf(container)).reduce((sum,row) => sum+heights[row.querySelector('[data-row]').dataset.row],0);
  return { top, bottom:top+heights[id], left:0, right:360, width:360, height:heights[id] };
};
function Harness() {
  const [rows,setRows] = React.useState(['a','b','c','d']);
  order=rows;
  return React.createElement('div',{},...rows.map(id => React.createElement(Sortable,{
    key:id, onMove:direction=>{ moves.push(direction); setRows(current=>{ const next=[...current],i=next.indexOf(id),j=i+(direction==='up'?-1:1); [next[i],next[j]]=[next[j],next[i]]; return next; }); }, onDragEnd:()=>{finishes++;},
  },React.createElement('section',{'data-row':id},React.createElement('span',{'data-drag-handle':true},id)))));
}
async function show(height) {
  moves=[]; finishes=0; heights={a:100,b:100,c:height,d:100};
  await act(async()=>root.render(React.createElement(Harness,{key:++key})));
}
const container = () => document.querySelector('[data-row="c"]').closest('[data-sortable-item]');
async function start(touch=false) {
  const row=container(),y=row.getBoundingClientRect().top+40;
  await act(async()=>{
    if(touch) Simulate.touchStart(row,{target:row.querySelector('[data-drag-handle]'),touches:[{clientX:20,clientY:y}]});
    else Simulate.pointerDown(row,{target:row.querySelector('[data-drag-handle]'),pointerType:'mouse',button:0,pointerId:1,clientX:20,clientY:y});
    await new Promise(resolve=>setTimeout(resolve,200));
  });
  return y;
}
async function move(y,touch=false) {
  await act(async()=>{
    if(touch) Simulate.touchMove(container(),{touches:[{clientX:20,clientY:y}]});
    else Simulate.pointerMove(container(),{pointerType:'mouse',pointerId:1,clientX:20,clientY:y});
  });
}
async function flush() { for(let i=0;i<2;i++)await act(async()=>{const callbacks=[...frames.values()];frames.clear();callbacks.forEach(callback=>callback());}); }
try {
  for(const touch of [false,true]) {
    await show(800);let y=await start(touch);
    await move(y-49,touch);check(moves.length===0,'Up waits until top edge reaches half of previous card '+touch);
    await move(y-50,touch);check(order.join()==='a,c,b,d','Tall card moves up at top-edge midpoint '+touch);
    await flush();await move(y-49,touch);check(order.join()==='a,c,b,d','Tiny reverse jitter cannot bounce tall card '+touch);
    await act(async()=>touch?Simulate.touchEnd(container()):Simulate.pointerUp(container(),{pointerType:'mouse'}));
    check(finishes===1,'Reordered drag persists exactly once on release '+touch);
    await show(800);y=await start(touch);await move(y+50,touch);
    check(order.join()==='a,b,d,c','Tall card moves down at bottom-edge midpoint '+touch);
    await show(100);y=await start(touch);await move(y+50,touch);
    check(order.join()==='a,b,d,c','Collapsed card uses the same edge threshold '+touch);
  }
  writeFileSync(rootPath+'/drag-'+(process.argv.includes('--before')?'before':'after')+'.json',JSON.stringify({checks,actualReactComponent:true,simulatedLayout:true},null,2));
  console.log(JSON.stringify(checks));
} finally { await act(async()=>root.unmount());dom.window.close(); }
