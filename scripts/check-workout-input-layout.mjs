// Production CSS and real input/variation/navigation components, isolated Chrome.
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import postcss from 'postcss';
import tailwindcss from 'tailwindcss';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
const out = resolve('output/workout-inputs-20261119/layout');
mkdirSync(out, { recursive: true });
const source = `import React,{useState} from 'react';import {createRoot} from 'react-dom/client';import {flushSync} from 'react-dom';
import Input from './src/components/ZeroClearingNumberInput';import Flow from './src/components/WorkoutInputFlow';import Picker from './src/components/ExerciseVariationPicker';import Nav from './src/components/BottomNav';import {installMobileBehavior} from './src/lib/mobileBehavior';
import Heading from './src/components/MeasurementHeading';import {displayWeight,weightInKg} from './src/lib/exerciseMeasurements';
installMobileBehavior();window.actions={writes:[],submit:0,finish:0,added:0};
function Case({type='grip_width',value=null,builder=false,spacer=false}){
 const [values,setValues]=useState({w1:1234.5678,r1:1234,w2:100,r2:12,sets:3,rpe:8.5,rest:90}),[variation,setVariation]=useState(value),[comment,setComment]=useState('');
 const [unit,setUnit]=useState('kg'),[measurement,setMeasurement]=useState('reps');window.canonicalWeights=values;window.measurementMode=measurement;
 const heading=kind=><Heading kind={kind} weightUnit={unit} measurementType={measurement} hasSecondValues={!!values.r1||!!values.r2} onChange={choice=>{setUnit(choice.weightUnit);if(choice.measurementType!==measurement){setMeasurement(choice.measurementType);setValues(v=>({...v,r1:0,r2:0}));}}}/>;
 const input=(id,label,decimal=false)=><Input key={id} id={id} data-set-input value={id.startsWith('w')?displayWeight(values[id],unit):values[id]} onValueChange={value=>{window.actions.writes.push({id,value});setValues(v=>({...v,[id]:id.startsWith('w')?weightInKg(value===''?null:Number(value),unit):Number(value)}));}} className="input-field cf-number-input text-center" step={decimal?'any':1} aria-label={label}/>;
 return <div className="cf-app"><fieldset className="min-w-0 border-0 p-0 m-0"><main className="cf-workout-screen min-h-screen bg-gray-50"><header className="sticky top-0 z-30 bg-white p-3">Ввод подходов</header>{spacer&&<div style={{height:1000}}/>}<div className="px-4 pt-4"><form onSubmit={e=>{e.preventDefault();window.actions.submit++;}} className="cf-exercise-composition"><Flow className="cf-workout-inputs p-3 space-y-2">
 {builder?<div className="cf-builder-fields">{[['w1','Вес',true],['sets','Подходы'],['r1','Повторы'],['rpe','RPE',true],['rest','Отдых(с)']].map(([id,label,decimal])=><div key={id}>{id==='w1'?heading('weight'):id==='r1'?heading('second'):<label>{label}</label>}{input(id,label,decimal)}</div>)}</div>:['1','2'].map(n=><div className="cf-set-row" key={n}><button type="button">{n}</button><div className="cf-set-values"><div className="cf-set-numbers">{n==='1'&&<>{heading('weight')}<span/>{heading('second')}</>}{input('w'+n,'Вес',true)}<span>×</span>{input('r'+n,'Повторения')}</div><Picker type={type} value={variation} onChange={setVariation}/></div><button type="button" aria-label="Удалить подход">×</button></div>)}
 <textarea id="comment" className="input-field w-full" rows={3} value={comment} onChange={e=>setComment(e.target.value)}/><button type="button" className="btn-ghost" onClick={()=>window.actions.added++}>Добавить подход</button>
 </Flow><button type="submit">Submit</button><button type="button" onClick={()=>window.actions.finish++}>Завершить</button></form></div></main></fieldset><Nav active="dashboard" onNavigate={()=>{}}/></div>;
}
const root=createRoot(document.getElementById('root'));let key=0;window.renderCase=props=>flushSync(()=>root.render(<Case {...props} key={++key}/>));window.renderCase({});`;
const compiled = await build({ stdin: { contents: source, resolveDir: process.cwd(), loader: 'tsx' }, bundle: true, write: false, format: 'iife', platform: 'browser', jsx: 'automatic', define: { 'process.env.NODE_ENV': '"production"' } });
const css = (await postcss([tailwindcss()]).process(readFileSync('src/index.css','utf8').replace(/^@import[^\n]+/gm,''), { from: resolve('src/index.css') })).css;
writeFileSync(resolve(out,'fixture.js'), compiled.outputFiles[0].text);
writeFileSync(resolve(out,'fixture.html'), `<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><style>${css}\n${readFileSync('src/design-system.css','utf8')}</style><div id="root"></div><script src="fixture.js"></script>`);
const profile = resolve(out,'chrome-'+randomUUID());
const browser = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe',['--headless=new','--no-first-run','--no-default-browser-check','--disable-extensions','--disable-gpu','--remote-debugging-port=0','--user-data-dir='+profile,'about:blank'],{windowsHide:true,stdio:'ignore'});
const delay = ms => new Promise(resolve=>setTimeout(resolve,ms));
const checks=[],measurements=[];
let ws,call;
const check=(ok,label)=>{assert(ok,label);checks.push(label);};
try{
 let pages;
 for(let i=0;i<80;i++){try{const port=readFileSync(resolve(profile,'DevToolsActivePort'),'utf8').split(/\r?\n/)[0];pages=(await(await fetch('http://127.0.0.1:'+port+'/json/list')).json()).filter(p=>p.type==='page'&&p.url==='about:blank');if(pages.length)break;}catch{}await delay(100);}
 assert(pages?.length);ws=new WebSocket(pages[0].webSocketDebuggerUrl);await new Promise((r,j)=>{ws.onopen=r;ws.onerror=j;});
 let id=0;const pending=new Map();ws.onmessage=e=>{const m=JSON.parse(e.data),p=pending.get(m.id);if(!p)return;pending.delete(m.id);m.error?p.reject(Error(m.error.message)):p.resolve(m.result);};
 call=(method,params={})=>new Promise((resolve,reject)=>{const requestId=++id;pending.set(requestId,{resolve,reject});ws.send(JSON.stringify({id:requestId,method,params}));});
 const ev=async expression=>{const r=await call('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description??r.exceptionDetails.text);return r.result.value;};
 const settle=()=>ev('new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))');
 const metrics=(width,height,mobile=false)=>call('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile});
 const enter=async()=>{await call('Input.dispatchKeyEvent',{type:'keyDown',key:'Enter',code:'Enter',windowsVirtualKeyCode:13,text:'\r'});await call('Input.dispatchKeyEvent',{type:'keyUp',key:'Enter',code:'Enter',windowsVirtualKeyCode:13});await settle();};
 await call('Page.navigate',{url:pathToFileURL(resolve(out,'fixture.html')).href});
 for(let i=0;i<80;i++){if(await ev("typeof window.renderCase==='function'"))break;await delay(100);}
 for(const [width,height,zoom] of [[320,568,1],[375,667,1],[390,844,1],[430,932,1],[1024,768,1],[1440,900,1],[1440,900,1.25],[1440,900,2],[390,844,1.25]]){
  await metrics(width,height,width<500);
  await ev(`document.documentElement.style.zoom='${zoom}';document.documentElement.style.setProperty('--safe-area-inset-bottom','${width<500?34:0}px')`);
  for(const builder of [false,true])for(const type of builder?['grip_width']:['grip_width','stance_width'])for(const value of builder?[null]:[null,'narrow','medium','wide']){
   await ev(`window.renderCase(${JSON.stringify({builder,type,value})});window.scrollTo(0,0)`);await settle();
   const result=await ev(`(()=>{const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');const fields=[...document.querySelectorAll('[data-number-field]')].map(x=>{const s=getComputedStyle(x);ctx.font=s.font;return{id:x.id,width:x.getBoundingClientRect().width,content:x.clientWidth-parseFloat(s.paddingLeft)-parseFloat(s.paddingRight),text:ctx.measureText(x.value).width,value:x.value};});const selectors=[...document.querySelectorAll('[data-variation-trigger]')].map(x=>{const r=x.getBoundingClientRect();return{width:r.width,height:r.height};});return{fields,selectors,overflow:document.scrollingElement.scrollWidth>innerWidth};})()`);
   measurements.push({width,height,zoom,builder,type,value,...result});
   if(result.overflow||!result.fields.every(f=>f.text+1<=f.content))console.log(measurements.at(-1));
   check(!result.overflow&&result.fields.every(f=>f.text+1<=f.content),`${builder?'builder':'sets'} ${width} zoom${zoom} ${type} ${value}: full 1234.5678/1234 text and caret fit without horizontal page overflow`);
   if(!builder)check(result.selectors.every(s=>Math.abs(s.width-56*zoom)<1&&s.height>=44*zoom),`${width} zoom${zoom} ${type} ${value}: compact symmetric selector dimensions and accessible touch targets`);
  }
 }
 for(const [width,height] of [[320,568],[390,844],[844,390],[390,320]])for(const builder of [false,true]){
  await metrics(width,height,true);await ev(`document.documentElement.style.zoom='1';window.renderCase({builder:${builder}})`);await settle();
  check(await ev("document.querySelectorAll('[data-measurement-heading]').length===2"),`${width}x${height} ${builder?'builder':'sets'}: only two compact measurement headings`);
  check(await ev("(()=>{const h=document.querySelector('[data-measurement-heading=weight]').getBoundingClientRect(),f=document.getElementById('w1').getBoundingClientRect();return Math.abs(h.left+h.width/2-f.left-f.width/2)<1&&h.height<=32;})()"),'Weight heading aligns with existing numeric column without widening it');
  await ev("document.querySelector('[data-measurement-heading=weight]').scrollIntoView({block:'center'});window.beforeMeasurementMenu=scrollY;document.querySelector('[data-measurement-heading=weight]').click()");await settle();
  check(await ev("(()=>{const menu=document.querySelector('.cf-measurement-menu'),r=menu.getBoundingClientRect(),nav=document.querySelector('.cf-nav').getBoundingClientRect();return menu.parentElement===document.body&&r.left>=0&&r.right<=innerWidth&&r.top>=0&&r.bottom<=Math.min(innerHeight,nav.top-4)&&[...menu.querySelectorAll('button')].every(b=>{const q=b.getBoundingClientRect();return b.contains(document.elementFromPoint(q.left+q.width/2,q.top+q.height/2));});})()"),'Measurement menu escapes clipped card and stays hittable above navigation');
  await ev("document.querySelectorAll('.cf-measurement-menu button')[1].click()");await settle();
  check(await ev("window.canonicalWeights.w1===1234.5678&&document.getElementById('w1').value===String(Number((1234.5678/0.45359237).toFixed(2)))&&Math.abs(scrollY-window.beforeMeasurementMenu)<1"),'Selecting lb changes only display and does not jump document');
  await ev("document.querySelector('[data-measurement-heading=second]').scrollIntoView({block:'center'});document.querySelector('[data-measurement-heading=second]').click()");await settle();await ev("document.querySelectorAll('.cf-measurement-menu button')[1].click()");await settle();
  check(await ev("!!document.querySelector('[role=dialog]')&&window.measurementMode==='reps'&&window.canonicalWeights.r1===1234"),'Filled mode switch presents confirmation before clearing data');
  check(await ev("(()=>{const dialog=document.querySelector('[role=dialog]');return dialog.parentElement.parentElement===document.body&&[...dialog.querySelectorAll('button')].every(b=>{const r=b.getBoundingClientRect();return r.width>0&&r.height>0&&b.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2));});})()"),'Confirmation escapes the exercise card and both actions are visible and hittable above navigation');
  await ev("[...document.querySelectorAll('[role=dialog] button')].find(b=>b.textContent.trim()==='Отмена').click()");await settle();
  check(await ev("window.measurementMode==='reps'&&window.canonicalWeights.r1===1234&&!document.querySelector('[role=dialog]')"),'Cancel keeps mode and values in real browser');
  check(await ev("!document.querySelector('.cf-sheet-overlay')&&document.body.style.overflow!=='hidden'"),'Cancellation removes the overlay and releases scrolling');
 }
 await metrics(1440,900);await ev("document.documentElement.style.zoom='1';window.renderCase({spacer:true});document.getElementById('w1').focus();document.getElementById('w1').select()");await settle();
 await call('Input.insertText',{text:'1234,5678'});await settle();
 check(await ev("document.getElementById('w1').value==='1234,5678'&&window.actions.writes.at(-1).value==='1234.5678'"),'Real browser comma input preserves text and emits full normalized decimal');
 await ev("document.getElementById('w1').setSelectionRange(1,4)");
 check(await ev("document.getElementById('w1').selectionStart===1&&document.getElementById('w1').selectionEnd===4"),'Desktop selection and caret can address individual digits');
 for(const expected of ['r1','w2','r2']){await enter();check(await ev(`document.activeElement.id==='${expected}'`),'Physical Enter reaches '+expected+' exactly once');
  check(await ev("(()=>{const r=document.activeElement.getBoundingClientRect(),nav=document.querySelector('.cf-nav').getBoundingClientRect();return r.top>=0&&r.bottom<=Math.min(innerHeight,nav.top);})()"),'Focused '+expected+' stays visible above fixed navigation');}
 await enter();check(await ev("!document.activeElement.matches('[data-set-input]')&&window.actions.submit===0&&window.actions.finish===0&&window.actions.added===0"),'Last physical Enter does not submit, finish or add sets');
 await ev("document.getElementById('comment').focus()");await call('Input.insertText',{text:'Первая'});await enter();await call('Input.insertText',{text:'Вторая'});await settle();
 check(await ev("document.getElementById('comment').value==='Первая\\nВторая'"),'Physical Enter inserts newline in comment');
 await ev("document.querySelector('[data-variation-trigger]').scrollIntoView({block:'center'});document.querySelector('[data-variation-trigger]').focus()");await enter();
 check(await ev("!!document.querySelector('[data-variation-menu]')"),'Enter opens actual variation selector with native button behavior');
 await enter();check(await ev("!document.querySelector('[data-variation-menu]')&&document.activeElement.matches('[data-variation-trigger]')"),'Enter selects variation and restores selector focus');
 await metrics(390,844,true);await call('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:1});
 await ev("window.renderCase({spacer:true});document.getElementById('w1').focus()");await settle();
 check(await ev("getComputedStyle(document.querySelector('.cf-input-navigation')).display!=='none'"),'Touch keypad fallback is visible while entering a numeric value');
 await ev("document.querySelector('.cf-input-navigation button').scrollIntoView({block:'center'})");await settle();
 const point=await ev("(()=>{const r=document.querySelector('.cf-input-navigation button').getBoundingClientRect();return{x:r.left+r.width/2,y:r.top+r.height/2};})()");
 await call('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[point]});await call('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await settle();
 check(await ev("document.activeElement.id==='r1'"),'Actual touch Next keeps keyboard focus and advances one field');
 await ev("window.scrollBeforeViewport=scrollY;window.fieldBeforeViewport=document.activeElement;visualViewport.dispatchEvent(new Event('resize'));visualViewport.dispatchEvent(new Event('scroll'))");await settle();
 check(await ev('document.activeElement===window.fieldBeforeViewport&&Math.abs(scrollY-window.scrollBeforeViewport)<1'),'Viewport events do not replace focused field or jump page');
 await ev("window.renderCase({value:'wide'});window.scrollTo(0,0)");await settle();
 writeFileSync(resolve(out,'mobile-fields.png'),Buffer.from((await call('Page.captureScreenshot',{format:'png'})).data,'base64'));
 await metrics(1440,900);await ev("window.renderCase({type:'stance_width',value:'wide'});window.scrollTo(0,0)");await settle();
 writeFileSync(resolve(out,'desktop-fields.png'),Buffer.from((await call('Page.captureScreenshot',{format:'png'})).data,'base64'));
 console.log('Workout input layout checks PASS:',checks.length);
}finally{
 writeFileSync(resolve(out,'results.json'),JSON.stringify({checks,measurements,engine:'Chromium; CSS zoom 100/125/200%; touch emulation, not Safari hardware',backend:'none'},null,2));
 if(ws?.readyState===1){await Promise.race([call('Browser.close').catch(()=>{}),new Promise(resolve=>setTimeout(resolve,500))]);ws.close();}browser.kill();
}
