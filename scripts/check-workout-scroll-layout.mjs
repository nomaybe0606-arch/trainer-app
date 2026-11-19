// Real layout/hit-testing with production CSS and React navigation/number fields.
// Viewport/safe-area simulation in Chromium; does not emulate the iOS keyboard.
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import postcss from 'postcss';
import tailwindcss from 'tailwindcss';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const out = resolve('output/workout-viewport-20261119/layout');
mkdirSync(out, { recursive: true });
const fixture = `
import React,{useState} from 'react';
import {createRoot} from 'react-dom/client';
import {flushSync} from 'react-dom';
import BottomNav from './src/components/BottomNav';
import NumberInput from './src/components/ZeroClearingNumberInput';
import InputFlow from './src/components/WorkoutInputFlow';
import Heading from './src/components/MeasurementHeading';
import {useVisualViewportStyle} from './src/lib/useVisualViewportStyle';
import {installMobileBehavior} from './src/lib/mobileBehavior';
installMobileBehavior();
window.fetch=()=>{throw Error('Layout test must not access backend');};
function Card({index,expanded}) {
 const [open,setOpen]=useState(expanded),[weight,setWeight]=useState(20);
 return <section className="cf-exercise-composition" data-card={index}>
  <button className="btn-ghost w-full" onClick={()=>setOpen(!open)}>Упражнение {index+1}</button>
  {open&&<InputFlow className="cf-workout-inputs p-3 space-y-2">
   {Array.from({length:12},(_,set)=><div className="cf-set-row" key={set}>
    <button>{set+1}</button><div className="cf-set-values"><div className="cf-set-numbers">
    {set===0&&<><Heading kind="weight" hasSecondValues onChange={()=>{}}/><span/><Heading kind="second" hasSecondValues onChange={()=>{}}/></>}
    <NumberInput data-target={set===11?'weight':undefined} data-set-input value={weight} onValueChange={v=>setWeight(Number(v))} aria-label="Вес" className="input-field cf-number-input" step="0.5"/><span>×</span>
    <NumberInput data-set-input value={8} onValueChange={()=>{}} aria-label="Повторения" className="input-field cf-number-input"/>
    </div></div><button aria-label="Удалить подход">×</button>
   </div>)}
   <textarea className="input-field w-full" rows={3} data-target="comment" placeholder="Комментарий"/>
   <button className="btn-ghost w-full" data-target="add-set">Добавить подход</button>
   <button className="btn-ghost w-full" data-target="move">Переместить упражнение</button>
  </InputFlow>}
 </section>;
}
function Workout({expanded=true,legacy=false,screen='progression'}) {
 useVisualViewportStyle(false);
 const contents=<div className={(legacy?'pb-20':'cf-workout-screen')+' min-h-screen bg-gray-50'}>
  <header className="sticky top-0 z-30 bg-white p-3">Длинная тренировка</header>
  <div className="px-4 pt-4 space-y-3">{Array.from({length:24},(_,i)=><Card index={i} expanded={expanded} key={i}/>)}
   <button className="btn-secondary w-full" data-target="add-exercise">Добавить упражнение</button>
   <button className="btn-primary w-full py-3" data-target="finish">Завершить тренировку</button>
  </div>
 </div>;
 return <div className="cf-app">{screen==='progression'?<fieldset className="min-w-0 border-0 p-0 m-0">{contents}</fieldset>:contents}<BottomNav active="dashboard" onNavigate={()=>{}}/></div>;
}
const root=createRoot(document.getElementById('root'));
let key=0;
window.renderWorkout=props=>flushSync(()=>root.render(<Workout {...props} key={++key}/>));
window.renderWorkout({});
`;
const compiled = await build({ stdin: { contents: fixture, resolveDir: process.cwd(), loader: 'tsx' }, bundle: true, write: false, format: 'iife', platform: 'browser', jsx: 'automatic', define: { 'process.env.NODE_ENV': '"production"' } });
const css = (await postcss([tailwindcss()]).process(readFileSync('src/index.css', 'utf8').replace(/^@import[^\n]+/gm, ''), { from: resolve('src/index.css') })).css;
writeFileSync(resolve(out, 'fixture.js'), compiled.outputFiles[0].text);
writeFileSync(resolve(out, 'fixture.html'), `<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><style>${css}\n${readFileSync('src/design-system.css', 'utf8')}\n.cf-nav{transition:none}</style><div id="root"></div><script src="./fixture.js"></script>`);
for (const file of ['src/components/ProgressionView.tsx', 'src/components/WorkoutBuilder.tsx']) assert.match(readFileSync(file, 'utf8'), /className="cf-workout-screen min-h-screen bg-gray-50"/, 'Real editor must use the tested screen clearance');
const profile = resolve(out, 'chrome-' + randomUUID());
const browser = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--disable-gpu', '--remote-debugging-port=0', '--user-data-dir=' + profile, 'about:blank'], { windowsHide: true, stdio: 'ignore' });
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
const checks = [], measurements = [];
const check = (value, label) => { assert(value, label); checks.push(label); };
let ws, call;
try {
  let pages;
  for (let i = 0; i < 80; i++) {
    try {
      const port = readFileSync(resolve(profile, 'DevToolsActivePort'), 'utf8').split(/\r?\n/)[0];
      pages = (await (await fetch('http://127.0.0.1:' + port + '/json/list')).json()).filter(p => p.type === 'page' && p.url === 'about:blank');
      if (pages.length) break;
    } catch { /* Chrome is starting. */ }
    await delay(100);
  }
  assert(pages?.length, 'Disposable headless browser started');
  ws = new WebSocket(pages[0].webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
  let id = 0;
  const pending = new Map();
  ws.onmessage = event => {
    const message = JSON.parse(event.data), operation = pending.get(message.id);
    if (!operation) return;
    pending.delete(message.id);
    if (message.error) operation.reject(Error(message.error.message)); else operation.resolve(message.result);
  };
  call = (method, params = {}) => new Promise((resolve, reject) => {
    const requestId = ++id; pending.set(requestId, { resolve, reject }); ws.send(JSON.stringify({ id: requestId, method, params }));
  });
  const evaluate = async expression => {
    const result = await call('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (result.exceptionDetails) throw Error(result.exceptionDetails.exception?.description ?? result.exceptionDetails.text);
    return result.result.value;
  };
  const settle = () => evaluate('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))');
  const metrics = (width, height) => call('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: true });
  const expandNav = () => evaluate("document.querySelector('.cf-nav').dataset.compact='false'");
  await call('Page.navigate', { url: pathToFileURL(resolve(out, 'fixture.html')).href });
  for (let i = 0; i < 80; i++) { if (await evaluate("typeof window.renderWorkout==='function'")) break; await delay(100); }
  await metrics(390, 844);
  await evaluate("document.documentElement.style.setProperty('--safe-area-inset-bottom','34px');window.renderWorkout({legacy:true});window.scrollTo(0,document.scrollingElement.scrollHeight)");
  await settle(); await expandNav();
  check(await evaluate("document.querySelector('[data-target=finish]').getBoundingClientRect().bottom>document.querySelector('.cf-nav').getBoundingClientRect().top"), 'Before: fieldset-wrapped legacy editor footer overlaps expanded navigation with iPhone safe area');

  const cases = [[320,568,0],[375,667,0],[390,844,34],[430,932,34],[844,390,21],[932,430,21]];
  for (const [width, height, safe] of cases) for (const expanded of [false, true]) for (const screen of ['progression', 'builder']) {
    await metrics(width, height);
    await evaluate(`document.documentElement.style.setProperty('--safe-area-inset-bottom','${safe}px');window.renderWorkout(${JSON.stringify({ expanded, screen })});window.scrollTo(0,document.scrollingElement.scrollHeight)`);
    await settle(); await expandNav();
    const bounds = await evaluate(`(()=>{const end=document.querySelector('[data-target=finish]').getBoundingClientRect(),nav=document.querySelector('.cf-nav').getBoundingClientRect();return {gap:nav.top-end.bottom,padding:parseFloat(getComputedStyle(document.querySelector('.cf-workout-screen')).paddingBottom),navHeight:nav.height,overflow:document.scrollingElement.scrollWidth>innerWidth,scrollAtEnd:Math.abs(scrollY-(document.scrollingElement.scrollHeight-innerHeight))<=1};})()`);
    measurements.push({ width, height, safe, expanded, screen, ...bounds });
    check(bounds.gap >= 15.5 && bounds.gap <= 17 && !bounds.overflow && bounds.scrollAtEnd, `${screen} ${width}x${height} safe${safe} ${expanded?'expanded':'collapsed'}: footer clears full navigation with one gutter, no horizontal overflow or rubber band`);
    const targets = expanded ? ['weight','comment','add-set','move','add-exercise','finish'] : ['add-exercise','finish'];
    for (const target of targets) {
      await evaluate(`document.querySelectorAll('[data-target="${target}"]').item(document.querySelectorAll('[data-target="${target}"]').length-1).scrollIntoView({block:'center',behavior:'instant'})`);
      await settle(); await expandNav();
      check(await evaluate(`(()=>{const element=[...document.querySelectorAll('[data-target="${target}"]')].at(-1),r=element.getBoundingClientRect(),hit=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);return r.top>=0&&r.bottom<=innerHeight&&element.contains(hit);})()`), `${screen} ${width}x${height} ${expanded?'expanded':'collapsed'} ${target}: ordinary scroll reaches an unobscured clickable control`);
    }
  }
  await metrics(390, 844);
  await evaluate("document.documentElement.style.setProperty('--safe-area-inset-bottom','34px');window.renderWorkout({});document.querySelectorAll('.cf-nav-button').forEach(b=>b.style.minHeight='88px');window.scrollTo(0,document.scrollingElement.scrollHeight)");
  await settle(); await evaluate('window.scrollTo(0,document.scrollingElement.scrollHeight)'); await settle(); await expandNav();
  const enlarged = await evaluate("(()=>{const nav=document.querySelector('.cf-nav').getBoundingClientRect(),end=document.querySelector('[data-target=finish]').getBoundingClientRect();return {gap:nav.top-end.bottom,navHeight:nav.height,padding:getComputedStyle(document.querySelector('.cf-workout-screen')).paddingBottom,reserve:document.querySelector('.cf-app').style.getPropertyValue('--cf-nav-height'),scrollY,max:document.scrollingElement.scrollHeight-innerHeight};})()");
  measurements.push({ enlarged });
  if (Math.abs(enlarged.gap - 16) >= 1) console.log(enlarged);
  check(Math.abs(enlarged.gap - 16) < 1, 'ResizeObserver adapts footer reserve to enlarged navigation controls');
  await evaluate("const field=[...document.querySelectorAll('[aria-label=Вес]')].at(-1);field.scrollIntoView({block:'center'});field.focus({preventScroll:true});window.retainedInput=field;window.retainedScroll=scrollY");
  await call('Input.insertText', { text: '42.5' });
  await settle();
  check(await evaluate("document.activeElement===window.retainedInput&&window.retainedInput.value.includes('42.5')"), 'Numeric entry rerenders card without replacing focused input');
  await evaluate("window.visualViewport.dispatchEvent(new Event('resize'));window.visualViewport.dispatchEvent(new Event('scroll'));window.dispatchEvent(new Event('pageshow'))");
  await settle();
  check(await evaluate('document.activeElement===window.retainedInput&&Math.abs(scrollY-window.retainedScroll)<1'), 'Viewport/resume events preserve numeric focus and document position');
  await evaluate("window.retainedInput.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true}))");
  check(await evaluate("document.activeElement===window.retainedInput.parentElement.querySelectorAll('input')[1]"), 'Enter moves from weight to the next set field in the same card');
  await evaluate("document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true}))");
  check(await evaluate("!document.activeElement.matches('[data-set-input]')&&Math.abs(scrollY-window.retainedScroll)<2"), 'Enter at last set field blurs without wrapping to the top of the workout');
  await evaluate("window.retainedInput.blur();document.querySelectorAll('[data-card] > button').forEach(b=>b.click())");
  await settle(); await evaluate('window.scrollTo(0,document.scrollingElement.scrollHeight)'); await settle(); await expandNav();
  check(await evaluate("document.querySelector('[data-target=finish]').getBoundingClientRect().bottom<document.querySelector('.cf-nav').getBoundingClientRect().top"), 'Collapsing previously expanded long cards leaves footer reachable');
  const screenshot = await call('Page.captureScreenshot', { format: 'png' });
  writeFileSync(resolve(out, 'footer-portrait.png'), Buffer.from(screenshot.data, 'base64'));
  await metrics(844, 390);
  await evaluate("document.documentElement.style.setProperty('--safe-area-inset-bottom','21px');window.dispatchEvent(new Event('orientationchange'));window.scrollTo(0,document.scrollingElement.scrollHeight)");
  await settle(); await expandNav();
  check(await evaluate("document.querySelector('[data-target=finish]').getBoundingClientRect().bottom<document.querySelector('.cf-nav').getBoundingClientRect().top"), 'Rotation of the same mounted workout retains footer clearance');
  const landscape = await call('Page.captureScreenshot', { format: 'png' });
  writeFileSync(resolve(out, 'footer-landscape.png'), Buffer.from(landscape.data, 'base64'));
  console.log('Workout scroll layout checks PASS:', checks.length);
} finally {
  writeFileSync(resolve(out, 'results.json'), JSON.stringify({ checks, measurements, engine: 'Headless Chromium; actual production CSS and navigation/number input, structural long-workout fixture; not Safari/iPhone hardware', network: 'no backend', filesPreserved: true }, null, 2));
  if (ws?.readyState === 1) { await call('Browser.close').catch(() => {}); ws.close(); }
  browser.kill();
}
