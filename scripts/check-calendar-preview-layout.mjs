// Actual gesture hook, anchored shell, summary component, navigation and production CSS.
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import postcss from 'postcss';
import tailwindcss from 'tailwindcss';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
const out=resolve('output/calendar-preview-20261119/layout');mkdirSync(out,{recursive:true});
const source=`import React,{useState} from 'react';import{createRoot}from'react-dom/client';import{flushSync}from'react-dom';
import Preview from './src/components/CalendarDayPreview';import{useCalendarDayPreview}from'./src/lib/useCalendarDayPreview';import Nav from'./src/components/BottomNav';
function Case({count=3}={}){const [selected,setSelected]=useState(''),{preview,previewId,instructionsId,bindDatePreview}=useCalendarDayPreview('fixture');window.selectedDate=selected;const workouts=Array.from({length:count},(_,i)=>({id:'w'+i,scheduled_date:'2026-11-19',scheduled_time:i%2?'14:30:00':null,status:['scheduled','draft','completed'][i%3],name:i===0?'Силовая тренировка':'Тренировка '+(i+1),client_id:'c',client:{first_name:'Анна',last_name:i===2?'ДлиннаяФамилияБезПробеловДляПроверкиПереноса':'Иванова'}}));
return <div className="cf-app"><main style={{minHeight:2200}}><header className="p-4 text-lg font-semibold">Сегодня</header><div className="mx-4 rounded-xl bg-white border border-gray-100 p-3" style={{marginTop:16}}><p className="text-center text-sm font-semibold mb-3">Ноябрь 2026</p><p id={instructionsId} className="sr-only">Alt + стрелка вниз</p><div className="grid grid-cols-7 gap-1">{Array.from({length:42},(_,i)=>{const value='date-'+i;return<button type="button" key={value} {...bindDatePreview(value,()=>setSelected(value))} className="cf-calendar-date h-10 rounded-lg text-sm text-gray-900 hover:bg-gray-100">{i%30+1}<span className="block mx-auto h-1 w-1 rounded-full bg-primary-500"/></button>;})}</div></div><p className="p-4 text-sm text-gray-500">Тренировки выбранного дня</p></main><Nav active="dashboard" onNavigate={()=>{}}/><Preview id={previewId} preview={preview?{...preview,date:'2026-11-19'}:null} workouts={workouts} loading={false} error={false} language="ru"/></div>;}
const root=createRoot(document.getElementById('root'));let key=0;window.renderCase=props=>flushSync(()=>root.render(<Case {...props} key={++key}/>));window.renderCase({});`;
const bundle=await build({stdin:{contents:source,resolveDir:process.cwd(),loader:'tsx'},bundle:true,write:false,format:'iife',platform:'browser',jsx:'automatic',define:{'process.env.NODE_ENV':'"production"'}});
const css=(await postcss([tailwindcss()]).process(readFileSync('src/index.css','utf8').replace(/^@import[^\n]+/gm,''),{from:resolve('src/index.css')})).css;
writeFileSync(resolve(out,'fixture.js'),bundle.outputFiles[0].text);writeFileSync(resolve(out,'fixture.html'),`<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><style>${css}\n${readFileSync('src/design-system.css','utf8')}</style><div id="root"></div><script src="fixture.js"></script>`);
const profile=resolve(out,'chrome-'+randomUUID()),browser=spawn('C:/Program Files/Google/Chrome/Application/chrome.exe',['--headless=new','--no-first-run','--no-default-browser-check','--disable-extensions','--disable-gpu','--remote-debugging-port=0','--user-data-dir='+profile,'about:blank'],{windowsHide:true,stdio:'ignore'});
const delay=ms=>new Promise(r=>setTimeout(r,ms));const checks=[],measurements=[];let ws,call;
const check=(ok,label)=>{assert(ok,label);checks.push(label);};
try{
 let pages;for(let i=0;i<80;i++){try{const port=readFileSync(resolve(profile,'DevToolsActivePort'),'utf8').split(/\r?\n/)[0];pages=(await(await fetch('http://127.0.0.1:'+port+'/json/list')).json()).filter(p=>p.type==='page'&&p.url==='about:blank');if(pages.length)break;}catch{}await delay(100);}
 assert(pages?.length);ws=new WebSocket(pages[0].webSocketDebuggerUrl);await new Promise((r,j)=>{ws.onopen=r;ws.onerror=j;});let id=0;const pending=new Map();
 ws.onmessage=e=>{const result=JSON.parse(e.data),p=pending.get(result.id);if(!p)return;pending.delete(result.id);result.error?p.reject(Error(result.error.message)):p.resolve(result.result);};call=(method,params={})=>new Promise((resolve,reject)=>{const request=++id;pending.set(request,{resolve,reject});ws.send(JSON.stringify({id:request,method,params}));});
 const ev=async expression=>{const r=await call('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description??r.exceptionDetails.text);return r.result.value;};
 const settle=()=>ev('new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))');
 const metrics=(width,height,mobile=false)=>call('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile});
 const key=async(key,code,virtual,modifiers=0,text)=>{await call('Input.dispatchKeyEvent',{type:'keyDown',key,code,windowsVirtualKeyCode:virtual,modifiers,...text?{text}:{}});await call('Input.dispatchKeyEvent',{type:'keyUp',key,code,windowsVirtualKeyCode:virtual,modifiers});await settle();};
 const open=async index=>{await ev(`document.querySelectorAll('[data-calendar-date]')[${index}].focus({preventScroll:true})`);await key('ArrowDown','ArrowDown',40,1);};
 await call('Page.navigate',{url:pathToFileURL(resolve(out,'fixture.html')).href});for(let i=0;i<80;i++){if(await ev("typeof renderCase==='function'"))break;await delay(100);}
 for(const[width,height]of [[320,568],[390,844],[844,390],[390,320],[1440,900]])for(const dark of [false,true])for(const count of [0,3,24]){
  await metrics(width,height,width<500);await ev(`document.documentElement.classList.toggle('dark',${dark});document.documentElement.style.setProperty('--safe-area-inset-top','${width<500?47:0}px');document.documentElement.style.setProperty('--safe-area-inset-bottom','${width<500?34:0}px');renderCase({count:${count}});scrollTo(0,0)`);await settle();
  for(const index of [0,6,35,41]){
   const before=await ev(`({scroll:scrollY,calendar:document.querySelector('.grid').getBoundingClientRect().height})`);await open(index);
   const result=await ev(`(()=>{const card=document.querySelector('[role=tooltip]'),r=card.getBoundingClientRect(),nav=document.querySelector('.cf-nav').getBoundingClientRect(),list=card.querySelector('[data-preview-content]');return{left:r.left,right:r.right,top:r.top,bottom:r.bottom,navTop:nav.top,width:r.width,scroll:scrollY,calendar:document.querySelector('.grid').getBoundingClientRect().height,rows:card.querySelectorAll('[data-preview-workout]').length,background:getComputedStyle(card).backgroundColor,color:getComputedStyle(card).color,overflow:document.scrollingElement.scrollWidth>innerWidth,listClient:list.clientHeight,listScroll:list.scrollHeight};})()`);
   measurements.push({width,height,dark,count,index,...result});
   check(result.left>=8&&result.right<=width-8+.1&&result.top>=Math.max(8,width<500?47:0)&&result.bottom<=result.navTop-7.9&&!result.overflow,`Preview fits viewport/safe area/navigation ${width}x${height}/${dark}/${count}/${index}`);
   check(before.scroll===result.scroll&&before.calendar===result.calendar&&result.rows===count,`Popover changes neither calendar height nor page scroll and retains separate workouts ${width}/${dark}/${count}/${index}`);
   if(dark)check(result.background!=='rgb(255, 255, 255)'&&result.color==='rgb(229, 231, 235)',`Dark theme uses existing surface with readable text ${width}/${count}/${index}`);
   if(count===24){check(await ev("!!document.querySelector('.cf-calendar-preview-footer')"),'Long previews explain how to open the full ordinary day list');await key('PageDown','PageDown',34);check(await ev("document.querySelector('[data-preview-content]').scrollTop>0&&scrollY==="+before.scroll),`Keyboard can read overflow inside preview without scrolling page ${width}/${dark}/${index}`);}
   if(width===390&&height===844&&count===3&&index===6){await call('Page.captureScreenshot',{format:'png'}).then(r=>writeFileSync(resolve(out,dark?'mobile-dark.png':'mobile-light.png'),Buffer.from(r.data,'base64')));}
   await key('Escape','Escape',27);check(!await ev("!!document.querySelector('[role=tooltip]')"),'Escape closes anchored preview');
  }
 }
 await metrics(390,844,true);await call('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:5});await ev("document.documentElement.classList.remove('dark');renderCase({count:3});scrollTo(0,0)");await settle();
 const point=async()=>ev("(()=>{const r=document.querySelectorAll('[data-calendar-date]')[17].getBoundingClientRect();return{x:r.left+r.width/2,y:r.top+r.height/2};})()");
 let p=await point();await call('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[p]});await delay(150);check(!await ev("!!document.querySelector('[role=tooltip]')"),'Native Chromium touch does not preview on a short tap');await call('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await delay(100);check(await ev("selectedDate==='date-17'"),'Native short tap still selects the date');
 await ev('renderCase({count:3})');await settle();p=await point();await call('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[p]});await delay(500);check(await ev("!!document.querySelector('[role=tooltip]')"),'Native held touch opens preview after 450ms');
 const heldDate=await ev("document.querySelector('[role=tooltip]').textContent"),heldScroll=await ev('scrollY');
 for(const next of [{x:p.x+90,y:p.y-100},{x:p.x-35,y:p.y+150}]){
  await call('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[next]});await delay(70);
  check(await ev(`!!document.querySelector('[role=tooltip]')&&document.querySelector('[role=tooltip]').textContent===${JSON.stringify(heldDate)}&&scrollY===${heldScroll}`),'Native held finger can move beyond the date in either direction without closing the preview or panning the page');
 }
 await call('Page.captureScreenshot',{format:'png'}).then(r=>writeFileSync(resolve(out,'mobile-hold-moved.png'),Buffer.from(r.data,'base64')));
 await call('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await delay(100);check(await ev("!document.querySelector('[role=tooltip]')&&selectedDate===''") ,'Native release after moving closes preview and suppresses its generated click');
 await call('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[p]});await call('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await delay(100);
 check(await ev("selectedDate==='date-17'&&!document.querySelector('[role=tooltip]')"),'The next independent tap still selects the date normally');
 await ev('renderCase({count:3})');await settle();p=await point();
 await call('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[p]});await call('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:p.x,y:p.y-80}]});await delay(500);check(!await ev("!!document.querySelector('[role=tooltip]')"),'Native touch scroll cannot open a held preview');await call('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await delay(100);check(await ev('scrollY>0'),'Vertical touch scroll remains available');
 await call('Emulation.setTouchEmulationEnabled',{enabled:false});await metrics(1440,900);await ev('renderCase({count:3});scrollTo(0,0)');await settle();p=await point();await call('Input.dispatchMouseEvent',{type:'mouseMoved',x:p.x,y:p.y});await delay(390);check(await ev("!!document.querySelector('[role=tooltip]')"),'Physical mouse hover opens delayed preview');await call('Input.dispatchMouseEvent',{type:'mouseMoved',x:1,y:1});await settle();check(!await ev("!!document.querySelector('[role=tooltip]')"),'Physical mouse leave closes preview');
 await open(17);await key('Enter','Enter',13,0,'\r');check(await ev("selectedDate==='date-17'&&!document.querySelector('[role=tooltip]')"),'Physical keyboard Enter retains ordinary date action');
 console.log('Calendar preview layout checks PASS:',checks.length);
}finally{writeFileSync(resolve(out,'results.json'),JSON.stringify({checks,measurements,engine:'Chromium; real CDP touch/mouse/keyboard, not iOS hardware',backend:'none'},null,2));if(ws?.readyState===1){await Promise.race([call('Browser.close').catch(()=>{}),new Promise(resolve=>setTimeout(resolve,500))]);ws.close();}browser.kill();}
