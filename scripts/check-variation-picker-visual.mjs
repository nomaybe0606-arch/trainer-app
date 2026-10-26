// Real React + production styles in a disposable Chromium. No backend or .env.
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import postcss from 'postcss';
import tailwindcss from 'tailwindcss';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const out = resolve('output/variation-picker-visual-20261026');
mkdirSync(out, { recursive: true });
const source = `import React, {useState} from 'react';
import {createRoot} from 'react-dom/client';
import Picker from './src/components/ExerciseVariationPicker';
import Swipe from './src/components/SwipeActionSurface';
const root=createRoot(document.getElementById('root'));
function Case({y,type,complete}) {
 const [values,setValues]=useState(['medium','medium',null]);
 return <div className="cf-app">
  <div className="sticky top-0" data-header style={{position:'fixed',top:0,left:0,right:0,height:84,zIndex:30,padding:16}}><b>Результаты</b><p>Тренировка · Сохранено</p></div>
  <div style={{padding:'0 16px',paddingTop:y-130}}>
   <Swipe onDelete={()=>{}}><div className="cf-exercise-composition" style={{padding:12}}>
    <b>Гакк-приседания</b><p>Квадрицепс · 3×10</p><p>Последний раз: 10 кг × 8</p>
    <div style={{height:60}}/>
    {values.map((v,i)=><div key={i} className="cf-set-row" data-completed={complete}>
     <button>{i+1}</button><input className="input-field" style={{width:58}} readOnly value="12,5"/><span>×</span><input className="input-field" style={{width:50}} readOnly value={i===2?'8':'10'}/>
     <Picker type={type} value={v} onChange={next=>{window.changes.push(next);setValues(xs=>xs.map((x,j)=>i===j?next:x));}}/>
    </div>)}
    <p style={{padding:16,borderTop:'1px solid var(--cf-divider)'}}>Комментарий</p><button style={{height:44}}>+ Добавить подход</button>
   </div></Swipe>
  </div>
  <nav className="cf-nav" style={{height:76,bottom:20}}><div className="cf-nav-items"><span>Сегодня</span><span>Клиенты</span><span>Создать</span><span>Настройки</span></div></nav>
 </div>;
}
window.renderCase=(y,type='stance_width',complete=true)=>{window.changes=[];root.render(<Case key={Math.random()} y={y} type={type} complete={complete}/>);};`;
const js = await build({ stdin: { contents: source, resolveDir: process.cwd(), loader: 'tsx' }, bundle: true, write: false, format: 'iife', platform: 'browser', jsx: 'automatic', define: { 'process.env.NODE_ENV': '"production"' } });
const css = (await postcss([tailwindcss()]).process(readFileSync('src/index.css', 'utf8').replace(/^@import[^\n]+/gm, ''), { from: resolve('src/index.css') })).css;
writeFileSync(resolve(out, 'fixture.js'), js.outputFiles[0].text);
writeFileSync(resolve(out, 'fixture.html'), `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; connect-src 'none'"><style>${css}\n${readFileSync('src/design-system.css', 'utf8')}</style><div id="root"></div><script src="fixture.js"></script>`);
const profile = resolve(out, 'chromium-' + randomUUID());
const browser = spawn(process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--disable-gpu', '--remote-debugging-port=0', '--user-data-dir=' + profile, 'about:blank'], { windowsHide: true, stdio: 'ignore' });
const checks = [], sleep = ms => new Promise(r => setTimeout(r, ms));
let ws;
try {
 let pages;
 for (let i=0;i<80;i++) { try { const port=readFileSync(resolve(profile,'DevToolsActivePort'),'utf8').split(/\r?\n/)[0]; pages=await (await fetch('http://127.0.0.1:'+port+'/json/list')).json(); if(pages.some(p=>p.type==='page'))break; }catch{} await sleep(100); }
 assert(pages?.length,'Dedicated browser started');
 ws=new WebSocket(pages.find(p=>p.type==='page').webSocketDebuggerUrl);
 await new Promise((r,j)=>{ws.onopen=r;ws.onerror=j;});
 const pending=new Map(); let sequence=0;
 ws.onmessage=e=>{const m=JSON.parse(e.data),p=pending.get(m.id);if(p){pending.delete(m.id);m.error?p.reject(Error(m.error.message)):p.resolve(m.result);}};
 const call=(method,params={})=>new Promise((resolve,reject)=>{const id=++sequence,timer=setTimeout(()=>{pending.delete(id);reject(Error('Timeout '+method));},15000);pending.set(id,{resolve:x=>{clearTimeout(timer);resolve(x);},reject:e=>{clearTimeout(timer);reject(e);}});ws.send(JSON.stringify({id,method,params}));});
 const evaluate=async expression=>{const r=await call('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description??r.exceptionDetails.text);return r.result.value;};
 const check=(ok,label,detail)=>{checks.push({label,status:ok?'PASS':'FAIL',detail});assert(ok,label+' '+JSON.stringify(detail??''));};
 await call('Runtime.enable'); await call('Page.navigate',{url:pathToFileURL(resolve(out,'fixture.html')).href});
 for(let i=0;i<80;i++){if(await evaluate(`typeof renderCase==='function'`))break;await sleep(50);}
 await call('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:1});
 for(const [width,height] of [[393,852],[390,844],[320,568],[844,390]]) for(const theme of ['light','sand','standard','olive','dusty-rose']) {
  await call('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:true});
  await evaluate(`document.documentElement.className=${JSON.stringify(theme==='light'?'':'dark')};document.documentElement.dataset.cfTheme=${JSON.stringify(theme==='light'?'standard':theme)};window.scrollTo(0,0);renderCase(${height-290})`); await sleep(80);
  await evaluate(`document.querySelector('[data-variation-trigger]').click()`);await sleep(180);
  const result=await evaluate(`(()=>{
   const m=document.querySelector('[data-variation-menu]'),r=m.getBoundingClientRect(),nav=document.querySelector('.cf-nav').getBoundingClientRect(),header=document.querySelector('[data-header]').getBoundingClientRect(),anchor=document.querySelector('[data-variation-trigger]').getBoundingClientRect(),s=getComputedStyle(m);
   const intersects=q=>r.left<q.right&&r.right>q.left&&r.top<q.bottom&&r.bottom>q.top;
   return {portal:m.parentElement===document.body,bounds:r.left>=8&&r.right<=innerWidth-8&&r.top>=8&&r.bottom<=innerHeight-8,navClear:!intersects(nav),headerClear:!intersects(header),anchorClear:!intersects(anchor),opaque:s.opacity==='1'&&s.backgroundColor===getComputedStyle(document.querySelector('.cf-exercise-composition')).backgroundColor,hit:[...m.querySelectorAll('button')].every(b=>{m.scrollTop=b.offsetTop;const q=b.getBoundingClientRect();return b.contains(document.elementFromPoint(q.left+q.width/2,Math.min(q.bottom-2,Math.max(r.top+5,q.top+q.height/2))));}),reset:m.querySelector('button').textContent.includes('Сбросить'),rect:{top:r.top,bottom:r.bottom,navTop:nav.top}};
  })()`);
  check(result.portal&&result.bounds&&result.navClear&&result.headerClear&&result.anchorClear&&result.opaque&&result.hit&&result.reset,`${width}x${height} ${theme}: opaque menu; no header/nav/anchor clipping; all options reachable`,result);
  const contrast=await evaluate(`(()=>{
   const m=document.querySelector('[data-variation-menu]'),selected=m.querySelector('[aria-checked="true"]');
   const color=s=>s.match(/[\\d.]+/g).map(Number),base=color(getComputedStyle(m).backgroundColor),fg=color(getComputedStyle(selected).color),raw=color(getComputedStyle(selected).backgroundColor),a=raw[3]??1,bg=raw.slice(0,3).map((x,i)=>x*a+base[i]*(1-a));
   const lum=c=>c.slice(0,3).map(x=>{x/=255;return x<=.04045?x/12.92:((x+.055)/1.055)**2.4;}).reduce((s,x,i)=>s+x*[.2126,.7152,.0722][i],0),l1=lum(fg),l2=lum(bg);
   return (Math.max(l1,l2)+.05)/(Math.min(l1,l2)+.05);
  })()`);
  check(contrast>=4.5,`${width} ${theme}: selected text contrast at least 4.5`,contrast);
  if(width===393&&theme==='sand') {const shot=await call('Page.captureScreenshot',{format:'png'});writeFileSync(resolve(out,'iphone-dark-sand.png'),Buffer.from(shot.data,'base64'));}
  // Genuine hit-tested pointer events, rather than HTMLElement.click() on hidden items.
  await evaluate(`document.querySelector('[data-variation-menu]').scrollTop=0`);
  const point=await evaluate(`(()=>{const r=document.querySelector('[data-variation-menu] button').getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2};})()`);
  await call('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[point]});await call('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await sleep(180);
  const resetResult=await evaluate(`({changes,open:!!document.querySelector('[data-variation-menu]'),label:document.querySelector('[data-variation-trigger]').textContent,active:document.activeElement?.outerHTML})`);
  check(resetResult.changes.length===1&&resetResult.changes[0]===null&&!resetResult.open&&!resetResult.label,`${width} ${theme}: one tap resets exactly once`,resetResult);
 }
 // The keyboard/zoom changes the visible viewport without a page resize.
 await call('Emulation.setDeviceMetricsOverride',{width:393,height:852,deviceScaleFactor:1,mobile:true});
 await evaluate(`renderCase(400,'grip_width',false)`);await sleep(80);await evaluate(`document.querySelector('[data-variation-trigger]').click()`);await sleep(180);
 await call('Emulation.setPageScaleFactor',{pageScaleFactor:1.5});await sleep(180);
 check(await evaluate(`(()=>{const m=document.querySelector('[data-variation-menu]');if(!m)return true;const r=m.getBoundingClientRect(),v=visualViewport;return r.top>=v.offsetTop&&r.bottom<=v.offsetTop+v.height&&r.left>=v.offsetLeft&&r.right<=v.offsetLeft+v.width;})()`),'Visual viewport resize repositions or dismisses safely');
 await call('Emulation.setPageScaleFactor',{pageScaleFactor:1});
 console.log('Variation picker visual checks PASS: '+checks.length);
} finally {
 writeFileSync(resolve(out,'results.json'),JSON.stringify({browser:'isolated Chromium; physical Safari/Android pending',productionRequests:0,checks},null,2));
 if(ws?.readyState===1){ws.send(JSON.stringify({id:999999,method:'Browser.close'}));await sleep(100);ws.close();}browser.kill();
}
