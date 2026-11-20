// Real Dashboard, React Query, gesture hook and preview; deterministic read-only SDK.
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { JSDOM } from '../output/pro-trial-runtime/node_modules/jsdom/lib/api.js';
process.env.TZ='Europe/Moscow';
const RealDate=Date;globalThis.Date=class extends RealDate{constructor(...args){super(...(args.length?args:['2026-11-18T21:30:00Z']));}static now(){return new RealDate('2026-11-18T21:30:00Z').getTime();}};
const out=resolve('output/calendar-preview-20261119/react');mkdirSync(out,{recursive:true});
const dom=new JSDOM('<div id="root"></div>',{url:'https://coachflow.invalid',pretendToBeVisual:true});
for(const name of ['window','document','localStorage','sessionStorage','HTMLElement','Element','Node','Event','MouseEvent','KeyboardEvent'])globalThis[name]=dom.window[name];
Object.defineProperty(globalThis,'navigator',{value:dom.window.navigator,configurable:true});globalThis.IS_REACT_ACT_ENVIRONMENT=true;
globalThis.getComputedStyle=window.getComputedStyle.bind(window);window.matchMedia=()=>({matches:false,addEventListener(){},removeEventListener(){}});
let scrollCalls=0;window.scrollTo=()=>scrollCalls++;
HTMLElement.prototype.getBoundingClientRect=function(){return this.classList.contains('cf-calendar-preview-boundary')?{top:8,left:8,right:382,bottom:836,width:374,height:828}:{top:200,left:40,right:80,bottom:240,width:40,height:40};};
const clone=x=>structuredClone(x),requests=[],routes=[],checks=[],listeners=new Map(),deferred=new Map();let trainer='owner',fail=false;
const client={id:'client',first_name:'Анна',last_name:'Тест',access_locked:false,trainer_id:trainer};
const rows=new Map();
const row=(id,date,time=null,status='scheduled',name='Силовая',owner='owner')=>({id,trainer_id:owner,client_id:'client',client,status,name,scheduled_date:date,scheduled_time:time,workout_exercises:[]});
for(const value of [row('quick','2026-11-19'),row('afternoon','2026-11-19','14:30:00','completed','Жим'),row('midnight','2026-11-19','00:00:00','draft','Черновик'),row('foreign','2026-11-19',null,'scheduled','ЧУЖАЯ','other'),row('past','2026-11-05',null,'completed','Прошлая'),row('future','2026-11-30','18:00:00','scheduled','Будущая'),row('selected','2026-11-20',null,'draft','Другая дата'),row('december','2026-12-01',null,'scheduled','Декабрь')])rows.set(value.id,value);
const sdk={from(table){const filters=[],log={table,filters:[],columns:''};const query={
 select(value){log.columns=value;return query;},order(){return query;},limit(){return query;},or(){return query;},abortSignal(){return query;},
 eq(k,v){log.filters.push(['eq',k,v]);filters.push(r=>r[k]===v);return query;},neq(k,v){filters.push(r=>r[k]!==v);return query;},
 in(k,v){log.filters.push(['in',k,v]);filters.push(r=>v.includes(r[k]));return query;},gte(k,v){log.filters.push(['gte',k,v]);filters.push(r=>r[k]>=v);return query;},lte(k,v){log.filters.push(['lte',k,v]);filters.push(r=>r[k]<=v);return query;},
 then(yes,no){requests.push(clone(log));const data=clone(table==='workouts'?[...rows.values()].filter(r=>filters.every(f=>f(r))):[]);const date=log.filters.find(f=>f[0]==='eq'&&f[1]==='scheduled_date')?.[2];
  const result=async()=>{if(deferred.has(date))await new Promise(r=>deferred.set(date,r));return fail?{data:null,error:{message:'Injected offline'}}:{data,error:null};};return result().then(yes,no);},
 async maybeSingle(){return{data:null,error:null};}
 };return query;},rpc(){assert.fail('Calendar preview must never invoke a mutation RPC');}};
globalThis.__calendar={sdk,client,trainer:()=>trainer,listeners};
const mocks={
 supabase:"const f=globalThis.__calendar; export const supabase=f.sdk;export const getTrainerId=f.trainer;export const captureTrainerIdentity=()=>({trainerId:f.trainer()});export const isTrainerIdentityCurrent=id=>id.trainerId===f.trainer();export const ensureTrainerProfile=async()=>{};export const getTrainerProfile=async()=>({id:f.trainer(),first_name:'Тренер'});",
 clientAccess:'export const listAccessibleClients=async()=>[globalThis.__calendar.client];export const getAccessibleClient=async()=>globalThis.__calendar.client;',
 diagnostics:'export const recordSafeError=()=>{};',preferencesContext:"export const usePreferences=()=>({language:'ru',theme:'light'});",nativeRuntime:'export const getNativeRuntime=()=>null;',entitlementAccess:'export const loadEntitlement=async()=>null;',
 app:'export const App={addListener:async(name,callback)=>{globalThis.__calendar.listeners.set(name,callback);return{remove:async()=>globalThis.__calendar.listeners.delete(name)};}};',
};
const bundle=await build({stdin:{contents:"export {default as Dashboard} from './src/components/Dashboard';export * from './src/lib/hooks';export {QueryClient,QueryClientProvider} from '@tanstack/react-query';export {Capacitor} from '@capacitor/core';",resolveDir:process.cwd()},bundle:true,write:false,format:'esm',platform:'node',mainFields:['module','main'],jsx:'automatic',plugins:[{name:'fixtures',setup(b){
 b.onResolve({filter:/^react(?:\/jsx-runtime)?$/},a=>({path:pathToFileURL(resolve('output/pro-trial-runtime/node_modules/react',a.path==='react'?'index.js':'jsx-runtime.js')).href,external:true}));
 b.onResolve({filter:/^react-dom$/},()=>({path:pathToFileURL(resolve('output/pro-trial-runtime/node_modules/react-dom/index.js')).href,external:true}));
 b.onResolve({filter:/^@capacitor\/app$/},()=>({path:'app',namespace:'fixture'}));
 b.onResolve({filter:/\/(supabase|clientAccess|diagnostics|preferencesContext|nativeRuntime|entitlementAccess)$/},a=>({path:a.path.split('/').at(-1),namespace:'fixture'}));b.onLoad({filter:/.*/,namespace:'fixture'},a=>({contents:mocks[a.path]}));
}}]});
writeFileSync(resolve(out,'dashboard.mjs'),bundle.outputFiles[0].text);const m=await import(pathToFileURL(resolve(out,'dashboard.mjs')));
const React=(await import('../output/pro-trial-runtime/node_modules/react/index.js')).default,{act}=React;
const{createRoot}=await import('../output/pro-trial-runtime/node_modules/react-dom/client.js');const root=createRoot(document.getElementById('root'));
const cache=new m.QueryClient({defaultOptions:{queries:{retry:false},mutations:{retry:false}}});let key=0;
const check=(ok,label)=>{assert(ok,label);checks.push(label);};
const sleep=ms=>act(async()=>{await new Promise(r=>setTimeout(r,ms));});
const render=async()=>{await act(async()=>root.render(React.createElement(m.QueryClientProvider,{client:cache},React.createElement('div',{className:'cf-app'},React.createElement(m.Dashboard,{key:++key,onNavigate:(...v)=>routes.push(v)})))));await sleep(30);};
const click=async element=>{assert(element,'Missing click target');await act(async()=>element.click());await sleep(20);};
const date=value=>document.querySelector(`[data-calendar-date="${value}"]`),peek=()=>document.querySelector('[role=tooltip]');
const toggle=()=>click(document.querySelector('[data-calendar-toggle]'));
const pointer=async(element,type,extra={})=>{assert(element);const event=new window.MouseEvent(type,{bubbles:true,cancelable:true,clientX:60,clientY:220,button:0,buttons:type==='pointerup'?0:1,relatedTarget:null,...extra});for(const[k,v]of Object.entries({pointerType:'touch',pointerId:1,isPrimary:true,...extra}))if(!['clientX','clientY','button','buttons','relatedTarget'].includes(k))Object.defineProperty(event,k,{value:v});await act(async()=>element.dispatchEvent(event));return event;};
const keyPress=async(element,key,alt=false)=>act(async()=>element.dispatchEvent(new window.KeyboardEvent('keydown',{key,altKey:alt,bubbles:true,cancelable:true})));
const keyboard=async value=>{const element=date(value);assert(element,'Calendar date missing '+value);await act(async()=>element.focus());await keyPress(element,'ArrowDown',true);await sleep(20);};
const monthRequests=()=>requests.filter(r=>r.filters.some(f=>f[0]==='gte'));
const dayRequests=value=>requests.filter(r=>r.filters.some(f=>f[0]==='eq'&&f[1]==='scheduled_date'&&f[2]===value));
try{
 await render();await toggle();check(document.querySelectorAll('[data-calendar-date]').length===42,'Existing calendar still contains its normal 42 dates');
 check(monthRequests().length===1&&monthRequests()[0].columns.includes('client:clients'),'Existing month request now supplies summaries without a separate preview query');
 const twenty=date('2026-11-20');await pointer(twenty,'pointerdown');await sleep(100);check(!peek(),'Short touch never opens a preview');await pointer(twenty,'pointerup');await click(twenty);
 check(!document.querySelector('[data-dashboard-calendar]')&&dayRequests('2026-11-20').length===1&&document.body.textContent.includes('Анна Тест'),'Short tap keeps ordinary date selection and daily workouts');
 await toggle();const nineteen=date('2026-11-19'),beforeHold=requests.length;await act(async()=>date('2026-11-20').focus());await pointer(nineteen,'pointerdown');await act(async()=>nineteen.focus());await sleep(250);check(!peek(),'Hold threshold does not fire at 250 ms');await sleep(230);
 check(peek()?.querySelectorAll('[data-preview-workout]').length===3,'Long hold shows every owned workout on the local calendar day separately');
 check(peek().textContent.includes('Анна Тест')&&peek().textContent.includes('Жим')&&!peek().textContent.includes('ЧУЖАЯ'),'Summary uses current client/name and excludes another trainer');
 check([...peek().querySelectorAll('time')].map(x=>x.textContent).join()==='00:00,14:30'&&!peek().querySelector('[data-preview-workout="quick"] time'),'Null time is omitted while genuinely scheduled midnight remains visible');
 check(requests.length===beforeHold&&scrollCalls===0,'Holding an already loaded month date performs no query or programmatic page scroll');
 await pointer(nineteen,'pointermove',{clientX:180,clientY:360});
 await pointer(nineteen,'pointerout',{clientX:180,clientY:360,relatedTarget:document.body});
 check(!!peek()&&peek().textContent.includes('Жим'),'After activation the finger can leave the date without dismissing or changing its preview');
 const heldMove=new Event('touchmove',{bubbles:true,cancelable:true});Object.defineProperty(heldMove,'touches',{value:[{}]});
 await act(async()=>window.dispatchEvent(heldMove));
 check(heldMove.defaultPrevented&&!!peek(),'Only an activated hold prevents native panning while the finger moves out of the way');
 await pointer(nineteen,'pointerup');check(!peek(),'Releasing finger immediately closes the preview');await click(nineteen);
 check(!!document.querySelector('[data-dashboard-calendar]')&&routes.length===0,'Synthetic click after long hold cannot select a date or open a workout');
 await pointer(nineteen,'pointerdown');await pointer(nineteen,'pointercancel');await sleep(480);check(!peek(),'Pointer cancellation before threshold cancels its timer');
 await pointer(nineteen,'pointerdown');await sleep(480);await pointer(nineteen,'pointercancel');check(!peek(),'Pointer cancellation after activation closes the preview');
 await pointer(nineteen,'pointerdown');await sleep(480);await pointer(nineteen,'pointermove',{clientX:150,clientY:320});
 await act(async()=>window.dispatchEvent(new Event('touchend')));check(!peek(),'Touchend closes a moved preview even if Safari supplies no final pointerup');
 await pointer(nineteen,'pointerdown');await sleep(480);
 const secondFinger=new Event('touchstart',{bubbles:true,cancelable:true});Object.defineProperty(secondFinger,'touches',{value:[{},{}]});
 await act(async()=>window.dispatchEvent(secondFinger));check(!peek()&&!secondFinger.defaultPrevented,'A second finger cancels the preview without blocking multitouch gestures');
 await pointer(nineteen,'pointerdown');const moving=await pointer(nineteen,'pointermove',{clientY:235});await sleep(480);
 check(!peek()&&!moving.defaultPrevented,'Moving to scroll cancels pending preview and never prevents native pointer scrolling');
 const ordinaryMove=new Event('touchmove',{bubbles:true,cancelable:true});Object.defineProperty(ordinaryMove,'touches',{value:[{}]});
 await act(async()=>window.dispatchEvent(ordinaryMove));check(!ordinaryMove.defaultPrevented,'Ordinary touch scrolling remains unblocked before hold activation');
 await pointer(nineteen,'pointerdown');await sleep(480);await act(async()=>window.dispatchEvent(new Event('scroll')));check(!peek(),'Page scroll also dismisses an active held preview');
 await pointer(nineteen,'pointerdown');await pointer(nineteen,'pointermove',{clientX:81});await sleep(480);check(!peek(),'Leaving the date bounds cancels hold even without a browser pointerleave');
 const context=await pointer(nineteen,'contextmenu');check(context.defaultPrevented,'Date suppresses the iOS context menu');
 await pointer(nineteen,'pointerover',{pointerType:'mouse',buttons:0});await sleep(100);await pointer(nineteen,'pointerout',{pointerType:'mouse',buttons:0,relatedTarget:document.body});await sleep(300);check(!peek(),'Passing mouse over a date does not show transient previews');
 await pointer(nineteen,'pointerover',{pointerType:'mouse',buttons:0});await sleep(380);check(!!peek(),'Desktop stationary hover opens after its delay');await pointer(nineteen,'pointerout',{pointerType:'mouse',buttons:0,relatedTarget:document.body});check(!peek(),'Mouse leave closes the desktop preview');
 await keyboard('2026-11-19');check(!!peek()&&document.activeElement===nineteen&&nineteen.getAttribute('aria-describedby').includes(peek().id),'Alt+Down opens an accessible described preview without moving focus or selecting a date');await keyPress(nineteen,'Escape');check(!peek()&&document.activeElement===nineteen,'Escape closes preview and preserves keyboard focus');
 const cacheCount=requests.length;for(const value of ['2026-11-05','2026-11-22','2026-11-30']){await keyboard(value);check(peek().textContent.includes(value.endsWith('05')?'Прошлая':value.endsWith('22')?'Нет тренировок':'Будущая'),'Past, empty and future dates use the selected date '+value);}
 check(requests.length===cacheCount,'Repeated keyboard previews inside the month reuse loaded data');
 await keyPress(date('2026-11-30'),'Enter');await click(date('2026-11-30'));check(!document.querySelector('[data-dashboard-calendar]'),'Keyboard Enter preserves standard date selection');
 await toggle();await pointer(date('2026-11-19'),'pointerdown');await click(document.querySelector('[aria-label="Следующий месяц"]'));await sleep(480);
 check(!peek()&&!!date('2026-12-01')&&monthRequests().length===2,'Month change cancels old hold and loads the new month once');
 await keyboard('2026-12-01');check(peek().textContent.includes('Декабрь'),'New month preview uses the new monthly data');
 deferred.set('2027-01-01',null);await keyboard('2027-01-01');check(peek().textContent.includes('Загружаем'),'Missing adjacent-date cache shows loading rather than false empty data');
 await keyboard('2026-11-30');check(peek().textContent.includes('Будущая')&&dayRequests('2026-11-30').length===1,'Adjacent date reuses the previously selected daily cache without a new query');
 const release=deferred.get('2027-01-01');deferred.delete('2027-01-01');await act(async()=>release());await sleep(30);check(peek().textContent.includes('Будущая')&&!peek().textContent.includes('Нет тренировок'),'Late adjacent-day response cannot replace the current date preview');
 await keyboard('2027-01-01');check(peek().textContent.includes('Нет тренировок')&&dayRequests('2027-01-01').length===1,'Completed adjacent-date load is cached for subsequent previews');
 await keyboard('2026-12-01');rows.set('created',row('created','2026-12-01',null,'draft','Создана'));rows.get('december').status='completed';
 await act(async()=>cache.invalidateQueries({queryKey:m.dashboardMonthWorkoutsQueryKey(trainer,'2026-12'),exact:true}));await sleep(20);
 check(peek().querySelectorAll('[data-preview-workout]').length===2&&peek().querySelector('[data-preview-workout="december"]').textContent.includes('Завершена'),'Creation and status invalidation update the open preview reactively');
 rows.get('december').scheduled_date='2026-12-02';rows.delete('created');await act(async()=>cache.invalidateQueries({queryKey:m.dashboardMonthWorkoutsQueryKey(trainer,'2026-12'),exact:true}));await sleep(20);check(peek().textContent.includes('Нет тренировок'),'Deletion and date change remove workouts from their former date');
 await keyboard('2026-12-02');check(peek().textContent.includes('Декабрь'),'Moved workout appears at the new local date');
 Object.defineProperty(document,'visibilityState',{value:'hidden',configurable:true});await act(async()=>document.dispatchEvent(new Event('visibilitychange')));check(!peek(),'Backgrounding PWA closes preview and cancels gesture state');
 rows.get('december').name='После возврата';Object.defineProperty(document,'visibilityState',{value:'visible',configurable:true});await act(async()=>document.dispatchEvent(new Event('visibilitychange')));await sleep(30);await keyboard('2026-12-02');check(peek().textContent.includes('После возврата'),'PWA resume refreshes month data even within its staleTime');
 fail=true;const originalError=console.error;console.error=()=>{};try{await act(async()=>cache.invalidateQueries({queryKey:m.dashboardMonthWorkoutsQueryKey(trainer,'2026-12'),exact:true}));await sleep(30);}finally{console.error=originalError;}
 check(peek().textContent.includes('После возврата')&&peek().textContent.includes('Данные могли устареть'),'Offline refresh preserves cached summaries with a stale-data explanation');
 await keyboard('2027-01-02');check(peek().textContent.includes('Не удалось загрузить')&&!peek().textContent.includes('Нет тренировок'),'Unavailable uncached data is an error rather than a false empty day');fail=false;
 m.Capacitor.isNativePlatform=()=>true;await render();await toggle();await sleep(20);check(listeners.has('appStateChange'),'Native dashboard subscribes to existing Capacitor app lifecycle without configuration changes');
 await keyboard('2026-11-19');await act(async()=>listeners.get('appStateChange')({isActive:false}));check(!peek(),'Native background also closes preview without a browser blur event');rows.get('quick').name='Native resume';await act(async()=>listeners.get('appStateChange')({isActive:true}));await sleep(30);await keyboard('2026-11-19');check(peek().textContent.includes('Native resume'),'Native resume refreshes calendar summaries without relying on browser visibility events');
 trainer='other';await render();await toggle();await keyboard('2026-11-19');check(peek().textContent.includes('ЧУЖАЯ')&&!peek().textContent.includes('Native resume'),'Trainer switch has isolated query keys and never reuses previous trainer summaries');
 check(requests.every(r=>r.table!=='workouts'||r.filters.some(f=>f[0]==='eq'&&f[1]==='trainer_id')),'Every workout read keeps explicit trainer scoping in addition to existing server RLS');
 console.log('Calendar preview React checks PASS:',checks.length);
}finally{writeFileSync(resolve(out,'results.json'),JSON.stringify({checks,requests,backend:'in-memory read-only SDK; actual Dashboard and query cache',iphoneHardware:false,mutationCalls:0},null,2));await act(async()=>root.unmount());cache.clear();dom.window.close();}
