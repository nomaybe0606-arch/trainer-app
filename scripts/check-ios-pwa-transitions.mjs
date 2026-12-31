// Isolated real-editor checks: explicit visualViewport geometry is not an iOS keyboard.
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import postcss from 'postcss';
import tailwindcss from 'tailwindcss';
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const out = resolve('output/ios-pwa-audit-20261125'); mkdirSync(out, { recursive: true });
const sleep = ms => new Promise(r => setTimeout(r, ms));
const checks = [], errors = [], samples = [];
const library = Array.from({ length: 65 }, (_, i) => ({ id: 'catalog-' + i, name: 'Тест упражнение ' + String(i).padStart(2, '0'), muscle_group: 'Грудь', category: 'Базовые', equipment: 'Штанга', variation_type: 'none', is_custom: false }));
let slow = false, offline = false, requests = 0;
const server = createServer(async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  if (req.url !== '/catalog') { res.writeHead(404); res.end(); return; }
  requests++; const fail = offline;
  if (slow) await sleep(2500);
  res.writeHead(fail ? 503 : 200, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(fail ? { error: 'Injected unavailable catalog' } : library));
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const catalogUrl = `http://127.0.0.1:${server.address().port}/catalog`;
const services = ['beginWorkouts','updateWorkoutSetValue','replaceWorkoutExercise','saveWorkoutSets','finishWorkout','addWorkoutSet','addWorkoutExerciseToPlan','deleteWorkoutSet','reorderWorkoutExercises','replaceRemainingWorkoutExerciseSets','rescheduleWorkout','saveWorkoutPlan','deleteWorkoutCompletely','readWorkoutEditSnapshot','changeWorkoutMeasurement','saveWorkoutSnapshot','updateWorkoutExerciseNote','resolveWorkoutPending','requireMeasurementContract'];
const mocks = {
  supabase: `export const supabase={from:(...a)=>window.audit.supabase.from(...a)};export const getTrainerId=()=> 'fixture';export const ensureTrainerProfile=async()=>{};export const captureTrainerIdentity=()=>({trainerId:'fixture',epoch:1});export const isTrainerIdentityCurrent=()=>true;`,
  hooks: `import {useQuery} from '@tanstack/react-query'; import {catalogLoadState} from './src/lib/catalogLoadState'; const m=()=>window.audit;export const useClient=id=>({client:m().clients.find(c=>c.id===id)});export const useClients=()=>({clients:m().clients});export const useExercises=()=>{const q=useQuery({queryKey:['catalog'],retry:false,staleTime:1800000,queryFn:async()=>{const r=await fetch(window.auditCatalogUrl);if(!r.ok)throw Error('Injected catalog unavailable');return r.json();}});return {exercises:q.data??m().empty,hiddenExercises:m().empty,loading:q.isLoading,reload:q.refetch,catalogState:catalogLoadState(q,{isPending:false,isError:false,fetchStatus:'idle'},true),retryCatalog:()=>void q.refetch(),showExercise(){}};};export const useTemplates=()=>({templates:m().empty,reload(){}});const favorites=new Set();export const useFavoriteExercises=()=>({favoriteIds:favorites,toggleFavorite(){}});${['clientWorkoutsQueryKey','dashboardDayWorkoutsQueryKey','dashboardMonthWorkoutsQueryKey','scheduleSlotsQueryKey'].map(k=>`export const ${k}=(...x)=>['${k}',...x];`).join('')}`,
  workoutService: services.map(k=>`export const ${k}=(...a)=>window.audit.service.${k}(...a);`).join('\n'),
  workoutDetail: `export const loadWorkoutDetail=(t,id)=>window.audit.fetchWorkout(id);export const workoutDetailQueryKey=(t,id)=>['workouts',t,'detail',id];export const workoutDetailQueryOptions=(t,id)=>({queryKey:workoutDetailQueryKey(t,id),queryFn:()=>window.audit.fetchWorkout(id),staleTime:0,retry:false});`,
  exerciseHistoryService: `export const loadLatestExercisePerformances=a=>window.audit.batch(a);export const loadLatestExercisePerformance=a=>window.audit.latest(a);export const loadExerciseHistory=a=>window.audit.history(a);`,
  useAndroidBack: `export const useAndroidBack=()=>{};`,
  preferences: `export const usePreferences=()=>({theme:'light',accentTheme:'standard',language:'ru'});`,
  empty: `export default function Empty(){return null;}`,
};
const source = `import './scripts/lib/workoutEditorAuditFixture';import {installPressFeedback} from './src/lib/pressFeedback';installPressFeedback();import React,{Profiler} from 'react';import {createRoot} from 'react-dom/client';import {flushSync} from 'react-dom';import Surface from './src/components/ClientWorkoutSurface';import Swipe from './src/components/SwipeActionSurface';import Nav from './src/components/BottomNav';
window.swipeStats={renders:0,deleted:0,opened:0};let swipeRoot;
window.showSwipes=()=>{swipeRoot?.unmount();document.querySelectorAll('body > .cf-app').forEach(el=>el.remove());document.getElementById('root').style.display='none';const el=document.createElement('div');el.className='cf-app';document.body.appendChild(el);swipeRoot=createRoot(el);flushSync(()=>swipeRoot.render(<Profiler id="swipe" onRender={()=>window.swipeStats.renders++}><div style={{padding:'80px 16px',height:1800}}><Surface onDelete={()=>window.swipeStats.deleted++}><button style={{height:100,width:'100%'}} onClick={()=>window.swipeStats.opened++}>Тренировка</button></Surface><div style={{marginTop:40}}><Swipe onDelete={()=>{}}><div style={{height:100}}>Другой свайп</div></Swipe></div></div></Profiler>));};
window.showGenericSwipe=(label,disabled=false)=>{swipeRoot?.unmount();document.getElementById('root').style.display='none';document.querySelectorAll('body > .cf-app').forEach(el=>el.remove());const el=document.createElement('div');el.className='cf-app';document.body.appendChild(el);swipeRoot=createRoot(el);window.swipeStats={renders:0,deleted:0,opened:0};flushSync(()=>swipeRoot.render(<Profiler id="generic" onRender={()=>window.swipeStats.renders++}><div style={{padding:'80px 16px',height:1800}}><Swipe disabled={disabled} requestOnly={label==='client'} deleteLabel={label==='dashboard'?'Убрать':'Удалить'} onDelete={()=>{window.swipeStats.deleted++;return false;}}><button style={{height:100,width:'100%'}} onClick={()=>window.swipeStats.opened++}>{label}</button></Swipe></div></Profiler>));};
window.addAuditNav=()=>{const el=document.createElement('div');el.className='cf-app';document.body.appendChild(el);createRoot(el).render(<Nav active="dashboard" onNavigate={()=>{}}/>);};
window.audit.service.addWorkoutExerciseToPlan=async(w,id)=>{window.audit.calls.push({add:id});await new Promise(r=>setTimeout(r,180));return {id:'added-'+id,sets:[1,2,3].map(n=>({id:'added-'+id+'-'+n,set_number:n,weight:null,reps:10,completed:false}))};};`;
const bundle = await build({ stdin:{contents:source,resolveDir:process.cwd(),loader:'tsx'},bundle:true,write:false,platform:'browser',format:'iife',jsx:'automatic',define:{'process.env.NODE_ENV':'"development"'},plugins:[{name:'isolated-backend',setup(b){
  b.onResolve({filter:/\/(supabase|hooks|workoutService|workoutDetail|exerciseHistoryService|useAndroidBack|preferences|preferencesContext)$/},a=>({path:a.path.split('/').at(-1).replace('preferencesContext','preferences'),namespace:'fixture'}));
  b.onResolve({filter:/\/(PreviousWorkoutsStrip|SimilarExerciseField)$/},()=>({path:'empty',namespace:'fixture'}));
  b.onLoad({filter:/.*/,namespace:'fixture'},a=>({contents:mocks[a.path],loader:'tsx',resolveDir:process.cwd()}));
}}] });
const css=(await postcss([tailwindcss()]).process(readFileSync('src/index.css','utf8').replace(/^@import[^\n]+/gm,''),{from:resolve('src/index.css')})).css;
writeFileSync(resolve(out,'fixture.js'),bundle.outputFiles[0].text);
writeFileSync(resolve(out,'fixture.html'),`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta http-equiv="Content-Security-Policy" content="default-src 'none';script-src 'self' 'unsafe-inline';style-src 'unsafe-inline';connect-src ${catalogUrl};img-src data:"><style>${css}\n${readFileSync('src/design-system.css','utf8')}</style><div id="root"></div><script>
window.auditCatalogUrl=${JSON.stringify(catalogUrl)};
window.vv=new EventTarget();Object.assign(vv,{height:844,width:390,offsetTop:0,offsetLeft:0,scale:1});
Object.defineProperty(window,'visualViewport',{value:vv});
window.vvListeners={resize:new Set(),scroll:new Set()};
const add=vv.addEventListener.bind(vv),remove=vv.removeEventListener.bind(vv);
vv.addEventListener=(type,fn,...args)=>{vvListeners[type]?.add(fn);add(type,fn,...args);};
vv.removeEventListener=(type,fn,...args)=>{vvListeners[type]?.delete(fn);remove(type,fn,...args);};
window.viewport=(height,top=0)=>{Object.assign(vv,{height,offsetTop:top});vv.dispatchEvent(new Event('resize'));vv.dispatchEvent(new Event('scroll'));};
window.setVisibility=state=>{Object.defineProperty(document,'visibilityState',{configurable:true,value:state});document.dispatchEvent(new Event('visibilitychange'));};
window.scrollCalls=0;const original=window.scrollTo;window.scrollTo=(...a)=>{window.scrollCalls++;return original.apply(window,a);};
</script><script src="fixture.js"></script>`);
const profile=resolve(out,'chrome-'+randomUUID());
const browser=spawn('C:/Program Files/Google/Chrome/Application/chrome.exe',['--headless=new','--no-first-run','--no-default-browser-check','--disable-extensions','--remote-debugging-port=0','--user-data-dir='+profile,'about:blank'],{windowsHide:true,stdio:'ignore'});
let ws,call;
const check=(value,label)=>{checks.push({label,passed:!!value});assert(value,label);};
try {
  let page;
  for(let i=0;i<80;i++){try{const port=readFileSync(resolve(profile,'DevToolsActivePort'),'utf8').split(/\r?\n/)[0];page=(await(await fetch('http://127.0.0.1:'+port+'/json/list')).json()).find(p=>p.type==='page');if(page)break;}catch{}await sleep(100);}
  assert(page);ws=new WebSocket(page.webSocketDebuggerUrl);await new Promise((r,j)=>{ws.onopen=r;ws.onerror=j;});
  const pending=new Map();let seq=0;
  ws.onmessage=e=>{const m=JSON.parse(e.data);if(m.method==='Runtime.exceptionThrown')errors.push(m.params.exceptionDetails);const p=pending.get(m.id);if(p){pending.delete(m.id);m.error?p.reject(Error(m.error.message)):p.resolve(m.result);}};
  call=(method,params={})=>new Promise((resolve,reject)=>{const id=++seq;pending.set(id,{resolve,reject});ws.send(JSON.stringify({id,method,params}));});
  const ev=async expression=>{let r;try{r=await call('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});}catch(e){throw Error(expression+': '+e.message);}if(r.exceptionDetails)throw Error(expression+': '+(r.exceptionDetails.exception?.description??r.exceptionDetails.text));return r.result.value;};
  const until=async exp=>{for(let i=0;i<100;i++){if(await ev(exp))return;await sleep(30);}throw Error('Timeout '+exp);};
  const settle=()=>sleep(80);
  await call('Runtime.enable');await call('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});await call('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:2});
  await call('Page.navigate',{url:pathToFileURL(resolve(out,'fixture.html')).href});await until('!!window.audit');await ev('window.audit.ready');await settle();
  const open=async()=>{await ev(`(()=>{const b=[...document.querySelectorAll('#root button')].find(b=>b.textContent.trim()==='Добавить упражнение');b.scrollIntoView({block:'center',behavior:'instant'});b.click();})()`);await until(`!!document.querySelector('input[placeholder="Поиск упражнений..."]')`);await settle();};
  const close=async()=>{await ev(`document.querySelector('input[placeholder="Поиск упражнений..."]').closest('.shrink-0').querySelector('button').click()`);await settle();};
  const search=async()=>{await ev(`var f=document.querySelector('input[placeholder="Поиск упражнений..."]');f.focus();f.select()`);await call('Input.insertText',{text:'Тест'});await settle();};
  const list=()=>ev(`(()=>{const input=document.querySelector('input[placeholder="Поиск упражнений..."]'),panel=input.closest('.flex-col'),list=panel.querySelector('.overflow-y-auto'),r=list.getBoundingClientRect();return {height:r.height,top:r.top,bottom:r.bottom,scroll:list.scrollHeight,client:list.clientHeight,buttons:list.querySelectorAll('[data-exercise-catalog-row] > button').length,keyboardBottom:vv.offsetTop+vv.height};})()`);
  for(const mode of ['progression','builder']) {
    slow=true;await ev(`window.viewport(844);window.audit.reset('${mode}')`);await until(`!!document.querySelector('#root [data-hold-source]')`);
    if(mode==='progression')await ev(`document.querySelector('#root [data-hold-source]').click()`);
    await settle();await ev('window.addAuditNav()');
    await ev(`window.mainField=document.querySelector('#root input[data-set-input]');mainField.focus();mainField.select()`);await call('Input.insertText',{text:'42'});
    const before=await ev('({field:mainField.value,scroll:scrollY,calls:scrollCalls})');
    const listenerBaseline=await ev('vvListeners.resize.size+vvListeners.scroll.size');
    for(let i=0;i<4;i++){await ev('window.viewport(470,90);window.setVisibility("hidden")');await settle();await ev('window.viewport(844);window.setVisibility("visible");window.dispatchEvent(new Event("pageshow"))');await settle();}
    check(await ev(`document.activeElement===mainField&&mainField.value==='42'&&scrollY===${before.scroll}&&scrollCalls===${before.calls}`),mode+': repeated viewport shrink/expand/resume keeps numeric field and page position');
    await ev(`window.numericFields=[...document.querySelectorAll('#root input[data-set-input]')];void 0`);
    await call('Input.dispatchKeyEvent',{type:'keyDown',key:'Enter',code:'Enter',windowsVirtualKeyCode:13});await call('Input.dispatchKeyEvent',{type:'keyUp',key:'Enter',code:'Enter',windowsVirtualKeyCode:13});
    check(await ev('document.activeElement===numericFields[1]'),mode+': one Enter advances exactly one field');
    await ev(`for(let i=0;i<15;i++)numericFields[i%numericFields.length].focus();window.viewport(844)`);await open();await search();
    check((await list()).buttons===0,mode+': query entered while delayed catalog is still pending');
    check(await ev('document.body.innerText.includes("Загружаем упражнения")'),mode+': pending catalog is not displayed as an empty result');
    await close();await open();await search();
    for(const [height,top] of [[470,90],[350,120],[844,0],[470,0]]){
      await ev(`window.viewport(${height},${top})`);await settle();await until(`document.querySelector('input[placeholder="Поиск упражнений..."]').closest('.flex-col').querySelectorAll('.overflow-y-auto button').length>50`);
      const r=await list();samples.push({mode,height,top,...r});
      check(r.height>44&&r.top>=top&&r.bottom<=r.keyboardBottom+1&&r.scroll>r.client,mode+': search list is scrollable inside visible viewport '+height+'/'+top);
    }
    const scrollPoint=await ev(`(()=>{const r=document.querySelector('input[placeholder="Поиск упражнений..."]').closest('.flex-col').querySelector('.overflow-y-auto').getBoundingClientRect();return {x:r.left+100,y:r.top+r.height/2,documentY:scrollY};})()`);
    await call('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:scrollPoint.x,y:scrollPoint.y}]});
    for(let distance=12;distance<=108;distance+=12){await call('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:scrollPoint.x,y:scrollPoint.y-distance}]});await sleep(18);}
    await call('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await sleep(300);
    samples.push({scrollPoint,afterTouchScroll:await ev(`({list:document.querySelector('input[placeholder="Поиск упражнений..."]').closest('.flex-col').querySelector('.overflow-y-auto').scrollTop,documentY:scrollY,hit:document.elementFromPoint(${scrollPoint.x},${scrollPoint.y})?.tagName})`)});
    check(await ev(`document.querySelector('input[placeholder="Поиск упражнений..."]').closest('.flex-col').querySelector('.overflow-y-auto').scrollTop>0&&scrollY===${scrollPoint.documentY}`),mode+': native touch scroll moves results without panning editor');
    await ev(`var list=document.querySelector('input[placeholder="Поиск упражнений..."]').closest('.flex-col').querySelector('.overflow-y-auto');list.scrollTop=list.scrollHeight;`);await settle();
    const point=await ev(`(()=>{const b=[...document.querySelector('input[placeholder="Поиск упражнений..."]').closest('.flex-col').querySelectorAll('.overflow-y-auto button.pressable')].at(-1),r=b.getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2,hit:b.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2))};})()`);
    check(point.hit,mode+': last search result remains hit-testable above keyboard');
    await call('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:point.x,y:point.y}]});await call('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await settle();await settle();await settle();
    check(await ev(`!document.querySelector('input[placeholder="Поиск упражнений..."]')&&document.querySelector('#root').textContent.includes('Тест упражнение 64')`),mode+': native touch selects scrolled result with keyboard geometry active');
    await ev('window.viewport(844)');await open();await search();await ev(`document.activeElement.blur();window.viewport(844)`);await settle();
    const r=await list();check(r.buttons>50&&r.height>44,mode+': blur and keyboard close retain results');await close();
    for(let i=0;i<3;i++){await open();await ev('window.viewport(470,80)');await settle();await close();await ev('window.viewport(844)');}
    check(await ev(`!document.querySelector('input[placeholder="Поиск упражнений..."]')&&document.body.style.overflow!=='hidden'`),mode+': repeated search open/close releases editor for use');
    check(await ev(`vvListeners.resize.size+vvListeners.scroll.size===${listenerBaseline}`),mode+': repeated picker mounts do not accumulate viewport listeners');
  }
  offline=true;slow=false;await ev(`window.audit.reset('builder')`);await settle();await open();await search();await settle();
  check((await list()).buttons===0,'Unavailable uncached catalog has no selectable result');
  check(await ev('document.body.innerText.includes("Не удалось загрузить каталог") && document.body.innerText.includes("Повторить загрузку")'),'Network error distinct from empty result, retry visible');
  offline=false;await ev(`window.dispatchEvent(new Event('offline'));window.dispatchEvent(new Event('online'));window.dispatchEvent(new Event('pageshow'))`);await sleep(1000);
  const recovered=(await list()).buttons;samples.push({networkRecoveryButtons:recovered});check(recovered>50,'Online event recovers delayed failed catalog without app reload');
  await close();await open();const reopened=(await list()).buttons;samples.push({reopenedAfterFailureButtons:reopened});check(reopened>50,'Reopening search after reconnect retains selectable results');await close();
  await ev('window.showSwipes();window.viewport(844)');await settle();
  const touch=async(type,x,y)=>{await call('Input.dispatchTouchEvent',{type,touchPoints:type==='touchEnd'||type==='touchCancel'?[]:[{x,y}]});await sleep(18);};
  const drag=async(from,to,y=130)=>{await touch('touchStart',from,y);for(let x=from;x>to;x-=8)await touch('touchMove',x,y+1);await touch('touchMove',to,y+1);};
  const swipeState=()=>ev(`(()=>{const s=document.querySelector('body > .cf-app [data-animated-reveal]'),f=s.querySelector('.cf-swipe-foreground'),a=s.querySelector('.cf-swipe-delete');return {x:new DOMMatrixReadOnly(getComputedStyle(f).transform).m41,opacity:Number(getComputedStyle(a).opacity),scale:new DOMMatrixReadOnly(getComputedStyle(a).transform).a,transition:getComputedStyle(f).transitionDuration,revealed:s.dataset.revealed,renders:swipeStats.renders,deleted:swipeStats.deleted,opened:swipeStats.opened};})()`);
  await ev('window.scrollTo(0,0)');await settle();
  samples.push(await ev(`(()=>{const r=document.querySelector('body > .cf-app [data-animated-reveal]').getBoundingClientRect();return {swipeBounds:r.toJSON(),hit:document.elementFromPoint(330,130)?.outerHTML.slice(0,300),overlays:[...document.querySelectorAll('.fixed')].map(x=>x.className)};})()`));
  await drag(300,276);const partial=await swipeState();await touch('touchMove',240,131);const more=await swipeState();samples.push({partial,more});
  check(partial.x<0&&more.x<partial.x&&partial.opacity>0&&more.opacity>partial.opacity&&more.scale>partial.scale,'Workout swipe follows finger; action progressively fades and scales in');
  check(partial.renders>0&&partial.renders===more.renders,'Pointer moves do not cause React commits');
  writeFileSync(resolve(out,'swipe-partial.png'),Buffer.from((await call('Page.captureScreenshot',{format:'png'})).data,'base64'));
  await touch('touchEnd');await sleep(300);check(Math.abs((await swipeState()).x+88)<1,'Release softly settles to existing 88px open position');
  await touch('touchStart',180,130);await touch('touchMove',270,130);await touch('touchEnd');await sleep(300);check((await swipeState()).revealed==='false','Reverse swipe closes action');
  await drag(300,278);await touch('touchEnd');await sleep(300);check((await swipeState()).revealed==='false'&&(await swipeState()).opened===0,'Short swipe closes without accidental workout tap');
  await touch('touchStart',80,130);await touch('touchEnd');check((await swipeState()).opened===1&&(await swipeState()).deleted===0,'Ordinary workout tap still opens the workout');await ev('swipeStats.opened=0');
  await touch('touchStart',300,130);await touch('touchMove',250,130);await touch('touchCancel');await sleep(300);check((await swipeState()).revealed==='false','Cancelled gesture returns closed');
  for(let i=0;i<3;i++){await drag(300,200);await touch('touchEnd');await sleep(20);await touch('touchStart',180,130);await touch('touchMove',300,130);await touch('touchEnd');await sleep(20);}
  await sleep(300);check((await swipeState()).revealed==='false'&&(await swipeState()).deleted===0,'Rapid interrupted settling never requests deletion');
  await touch('touchStart',200,130);await touch('touchMove',197,50);await touch('touchEnd');await sleep(300);check((await swipeState()).revealed==='false','Native vertical pan does not reveal Delete');
  await ev('window.scrollTo(0,0)');await drag(300,50);await touch('touchEnd');await sleep(300);check((await swipeState()).deleted===0,'Full workout swipe only reveals confirmation action');
  writeFileSync(resolve(out,'swipe-open.png'),Buffer.from((await call('Page.captureScreenshot',{format:'png'})).data,'base64'));
  const action=await ev(`(()=>{const r=document.querySelector('body > .cf-app [data-animated-reveal] .cf-swipe-delete').getBoundingClientRect();return{x:r.left+r.width/2,y:r.top+r.height/2};})()`);
  samples.push({beforeDelete:await swipeState(),action});await touch('touchStart',action.x,action.y);await touch('touchEnd');await sleep(300);samples.push({afterDelete:await swipeState()});check((await swipeState()).deleted===1&&(await swipeState()).opened===0,'Separate Delete tap requests existing confirmation once without opening workout');
  await call('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});check(['0s','1e-05s'].includes((await swipeState()).transition),'Reduced motion disables settling animation');
  await call('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'no-preference'}]});
  // Raw touch tap in this isolated fixture also fails to emit click with the published baseline.
  // Check generic action activation with trusted CDP mouse events; gestures stay touch-based.
  for(const label of ['client','dashboard','exercise']){
    await call('Page.navigate',{url:pathToFileURL(resolve(out,'fixture.html')).href});await until('!!window.audit');await ev('window.audit.ready');
    await call('Emulation.setTouchEmulationEnabled',{enabled:false});await call('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:2});
    await ev(`window.showGenericSwipe('${label}');window.scrollTo(0,0)`);await settle();
    await drag(300,276);const first=await swipeState();await touch('touchMove',240,131);const second=await swipeState();
    check(first.x<0&&second.x<first.x&&second.opacity>first.opacity&&second.scale>first.scale,label+': shared action follows finger, fades and scales progressively');
    check(first.renders>0&&first.renders===second.renders,label+': partial swipe movement causes no React commits');
    await touch('touchEnd');await sleep(300);
    check(Math.abs((await swipeState()).x+88)<1&&(await swipeState()).deleted===0,label+': partial release opens action without requesting deletion');
    const tap=await ev(`(()=>{const r=document.querySelector('body > .cf-app [data-animated-reveal] .cf-swipe-delete').getBoundingClientRect();return{x:r.left+r.width/2,y:r.top+r.height/2};})()`);
    await call('Input.dispatchMouseEvent',{type:'mousePressed',x:tap.x,y:tap.y,button:'left',buttons:1,clickCount:1});await call('Input.dispatchMouseEvent',{type:'mouseReleased',x:tap.x,y:tap.y,button:'left',buttons:0,clickCount:1});await sleep(300);
    check((await swipeState()).deleted===1&&(await swipeState()).opened===0,label+': button activation requests caller action once, without clicking foreground');
    if(label==='client'){await touch('touchStart',180,130);await touch('touchMove',270,130);await touch('touchEnd');await sleep(300);check((await swipeState()).revealed==='false','Close confirmation surface before next gesture');}
    await drag(300,50);await touch('touchEnd');await sleep(350);samples.push({generic:label,afterFullSwipe:await swipeState()});
    check((await swipeState()).deleted===2&&(await swipeState()).revealed===(label==='client'?'true':'false'),label+': callback fires once, confirmation surface remains exposed or canceled deletion restores row');
    if(label==='client'){await touch('touchStart',180,130);await touch('touchMove',270,130);await touch('touchEnd');await sleep(300);}
    await touch('touchStart',200,130);await touch('touchMove',197,50);await touch('touchEnd');await sleep(300);
    check((await swipeState()).deleted===2&&(await swipeState()).revealed==='false',label+': native vertical pan neither reveals action nor requests deletion');
  }
  await ev(`window.showGenericSwipe('disabled',true);window.scrollTo(0,0)`);await settle();await drag(300,50);await touch('touchEnd');await sleep(300);
  check((await swipeState()).x===0&&(await swipeState()).deleted===0,'Disabled shared surfaces cannot reveal or request deletion');
  check(errors.length===0,'No unhandled browser exceptions');
  writeFileSync(resolve(out,'swipe.png'),Buffer.from((await call('Page.captureScreenshot',{format:'png'})).data,'base64'));
  console.log('iOS PWA transition checks PASS:',checks.length,'catalog requests:',requests,'recovery:',samples.filter(x=>'networkRecoveryButtons'in x||'reopenedAfterFailureButtons'in x));
} finally {
  writeFileSync(resolve(out,'results.json'),JSON.stringify({checks,samples,errors,physicalIphone:false,engine:'Chromium with synthetic visualViewport and native CDP touch; actual editors/CSS; isolated delayed HTTP catalog, mocked backend services',productionRequests:0,genericActionActivation:'CDP mouse; raw touch tap emits no click on unchanged baseline either'},null,2));
  if(ws?.readyState===1){await Promise.race([call('Browser.close').catch(()=>{}),sleep(500)]);ws.close();}browser.kill();server.closeAllConnections();server.close();
}
