// Actual React in disposable Chromium. No .env, Supabase, or production requests.
// Default characterizes known defects; --verify-fixes asserts desired contracts.
import assert from 'node:assert/strict';
import {buildExerciseHistoryItems} from '../src/lib/exerciseHistoryModel.ts';
import {build} from 'esbuild';
import postcss from 'postcss';
import tailwindcss from 'tailwindcss';
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {spawn} from 'node:child_process';
import {randomUUID} from 'node:crypto';
const out=resolve(process.argv.includes('--catalog-6c')?'output/stage6c/ui':process.argv.includes('--active-fixture')?'output/stage4b/regression':process.argv.includes('--swipe-delete')?'output/swipe-deletion-fix':process.argv.includes('--builder-ui')?'output/builder-ux-20261217':process.argv.includes('--repeat')?'output/repeat-workouts-20261217/browser':'output/workout-editor-audit-20261025');mkdirSync(out,{recursive:true});
const pg=process.argv.includes('--postgres')?await (await import('./lib/workoutEditorAuditPostgres.mjs')).startAuditPostgres(out):null;
const serviceNames=['beginWorkouts','updateWorkoutSetValue','replaceWorkoutExercise','saveWorkoutSets','finishWorkout','addWorkoutSet','addWorkoutExerciseToPlan','deleteWorkoutSet','reorderWorkoutExercises','replaceRemainingWorkoutExerciseSets','rescheduleWorkout','saveWorkoutPlan','deleteWorkoutCompletely','readWorkoutEditSnapshot','changeWorkoutMeasurement','saveWorkoutSnapshot','updateWorkoutExerciseNote','resolveWorkoutPending','requireMeasurementContract','deleteWorkoutExercise'];
const mocks={
 supabase:`export const supabase={from:(...a)=>window.audit.supabase.from(...a)};export const getTrainerId=()=> 'fixture';export const ensureTrainerProfile=async()=>{};export const captureTrainerIdentity=()=>({trainerId:'fixture',epoch:1});export const isTrainerIdentityCurrent=()=>true;`,
 hooks:`const m=()=>window.audit;export const useClient=id=>({client:m().clients.find(c=>c.id===id)});export const useClients=()=>({clients:m().clients});export const useExercises=()=>({exercises:m().library,hiddenExercises:m().empty,loading:false,reload(){},showExercise(){}});export const useTemplates=()=>({templates:m().empty,reload(){}});const favorites=new Set();export const useFavoriteExercises=()=>({favoriteIds:favorites,toggleFavorite(){}});${['clientWorkoutsQueryKey','dashboardDayWorkoutsQueryKey','dashboardMonthWorkoutsQueryKey','scheduleSlotsQueryKey'].map(k=>`export const ${k}=(...x)=>['${k}',...x];`).join('')}`,
 workoutService:serviceNames.map(k=>`export const ${k}=(...a)=>window.audit.service.${k}(...a);`).join('\n'),
 workoutDetail:`export const loadWorkoutDetail=(t,id)=>window.audit.fetchWorkout(id);export const workoutDetailQueryKey=(t,id)=>['workouts',t,'detail',id];export const workoutDetailQueryOptions=(t,id)=>({queryKey:workoutDetailQueryKey(t,id),queryFn:()=>window.audit.fetchWorkout(id),staleTime:0,retry:false});`,
 exerciseHistoryService:`export const loadLatestExercisePerformances=a=>window.audit.batch(a);export const loadLatestExercisePerformance=a=>window.audit.latest(a);export const loadExerciseHistory=a=>window.audit.history(a);`,
 useAndroidBack:`export const useAndroidBack=()=>{};`,
 useVisualViewportStyle:`export const useVisualViewportStyle=()=>({});export const useKeyboardAwareSheetScroll=()=>({});`,
 preferences:`export const usePreferences=()=>({theme:'light',accentTheme:'standard',language:'ru'});`,
 ExerciseReplacementModal:`import React from 'react';export default function Replacement({onSelect}){return <div role="dialog">{window.audit.library.map(e=><button key={e.id} onClick={()=>onSelect(e)}>Use {e.id}</button>)}</div>}`,
 empty:`export default function Empty(){return null;}`,
};
const js=await build({entryPoints:[process.argv.includes('--swipe-delete')?'scripts/lib/swipeDeletionFixture.tsx':'scripts/lib/workoutEditorAuditFixture.tsx'],bundle:true,write:false,platform:'browser',format:'iife',jsx:'automatic',define:{'process.env.NODE_ENV':'"production"'},plugins:[{name:'isolated-audit-boundaries',setup(b){
 b.onResolve({filter:/\/(supabase|hooks|workoutService|workoutDetail|exerciseHistoryService|useAndroidBack|useVisualViewportStyle|preferences|preferencesContext|ExerciseReplacementModal)$/},a=>{if(process.argv.includes('--catalog-6c')&&(a.path.endsWith('/ExerciseReplacementModal')||a.path.endsWith('/useVisualViewportStyle')))return undefined;return {path:a.path.split('/').at(-1).replace('preferencesContext','preferences'),namespace:'fixture'}});
 b.onResolve({filter:(process.argv.includes('--repeat')||process.argv.includes('--builder-ui'))?/\/(SimilarExerciseField)$/:/\/(PreviousWorkoutsStrip|SimilarExerciseField)$/},()=>({path:'empty',namespace:'fixture'}));
 b.onLoad({filter:/.*/,namespace:'fixture'},a=>({contents:mocks[a.path],loader:'tsx',resolveDir:process.cwd()}));
}}]});
const css=(await postcss([tailwindcss()]).process(readFileSync('src/index.css','utf8').replace(/^@import[^\n]+/gm,''),{from:resolve('src/index.css')})).css;
writeFileSync(resolve(out,'fixture.js'),js.outputFiles[0].text);
writeFileSync(resolve(out,'fixture.html'),`<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'self' 'unsafe-inline'; style-src 'unsafe-inline'; connect-src ${pg?.url??"'none'"}; img-src data:"><meta name="viewport" content="width=device-width,initial-scale=1"><style>${css}\n${readFileSync('src/design-system.css','utf8')}</style><div id="root"></div><script>window.auditPgUrl=${JSON.stringify(pg?.url??null)}</script><script src="fixture.js"></script>`);
if(process.argv.includes('--active-fixture')) process.exit(0);
const chrome=process.env.CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe',profile=resolve(out,`chromium-${randomUUID()}`);
const browser=spawn(chrome,['--headless=new','--no-first-run','--no-default-browser-check','--disable-extensions','--disable-gpu','--remote-debugging-port=0',`--user-data-dir=${profile}`,'about:blank'],{windowsHide:true,stdio:'ignore'});
let ws;const results=[],sleep=ms=>new Promise(r=>setTimeout(r,ms)),verify=!process.argv.includes('--baseline'),stage=Number(process.argv.find(a=>a.startsWith('--stage='))?.split('=')[1]??4);
const check=(condition,label,detail={})=>{results.push({label,status:condition?'PASS':'FAIL',...detail});assert(condition,label);};
const defect=(observed,label,detail={})=>{results.push({label,status:observed?'REPRODUCED':'NOT_REPRODUCED',...detail});const issueStage=label.startsWith('Active microhistory')?4:label.startsWith('Picker menu')?3:/Late initial A|Failed variation reset/.test(label)?2:1;assert(verify&&issueStage<=stage?!observed:verify||observed,`${label} (${verify?'must be fixed':'baseline changed'})`);};
try{
 let pages;for(let i=0;i<80;i++){try{const port=readFileSync(resolve(profile,'DevToolsActivePort'),'utf8').split(/\r?\n/)[0];pages=await(await fetch(`http://127.0.0.1:${port}/json/list`)).json();if(pages.some(p=>p.type==='page'))break;}catch{}await sleep(100);}assert(pages?.length,'Dedicated Chrome did not start');
 ws=new WebSocket(pages.find(p=>p.type==='page').webSocketDebuggerUrl);await new Promise((r,j)=>{ws.onopen=r;ws.onerror=j;});
 const pending=new Map();let sequence=0;ws.onmessage=event=>{const msg=JSON.parse(event.data),p=pending.get(msg.id);if(p){pending.delete(msg.id);msg.error?p.reject(Error(msg.error.message)):p.resolve(msg.result);}};
 const call=(method,params={})=>new Promise((resolve,reject)=>{const id=++sequence,timer=setTimeout(()=>{pending.delete(id);reject(Error('CDP timeout '+method));},15000);pending.set(id,{resolve:x=>{clearTimeout(timer);resolve(x);},reject:e=>{clearTimeout(timer);reject(e);}});ws.send(JSON.stringify({id,method,params}));});
 const evaluate=async expression=>{const result=await call('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(result.exceptionDetails)throw Error(result.exceptionDetails.exception?.description??result.exceptionDetails.text);return result.result.value;};
 const until=async expression=>{for(let i=0;i<100;i++){if(await evaluate(expression))return;await sleep(20);}throw Error(`Timeout: ${expression}\n${await evaluate('document.body.innerText')}`);};
 const settle=()=>sleep(70);
 const clickText=async text=>{check(await evaluate(`(()=>{const b=[...document.querySelectorAll('button')].find(b=>b.textContent.trim()===${JSON.stringify(text)});b?.click();return !!b;})()`),`Button exists: ${text}`);await settle();};
 const expand=async()=>{await until(`!!document.querySelector('button[data-hold-source]')`);await evaluate(`document.querySelector('button[data-hold-source]').click()`);await settle();};
 const input='document.querySelector(\'input[placeholder="Вес"]\')';
 const enter=async(value,selector=input,delay=0)=>{await evaluate(`${selector}.focus();${selector}.select()`);for(const text of value){await call('Input.insertText',{text});if(delay)await sleep(delay);}await settle();};
 const reset=async(mode='progression',options={})=>{await evaluate(`window.audit.reset(${JSON.stringify(mode)},${JSON.stringify(options)})`);await settle();if(mode==='progression')await expand();};
 await call('Runtime.enable');await call('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});await call('Page.navigate',{url:pathToFileURL(resolve(out,'fixture.html')).href});await until('!!window.audit');await evaluate('window.audit.ready');
 if(process.argv.includes('--catalog-6c')){
  await (await import('./lib/catalogStage6cAssertions.mjs')).auditCatalogStage6c({call,evaluate,reset,until,settle,enter,clickText,check,out});
 }else if(process.argv.includes('--swipe-delete')){
 await (await import('./lib/swipeDeletionAssertions.mjs')).auditSwipeDeletion({call,evaluate,check,until,out});
 }else if(process.argv.includes('--builder-ui')){
 await (await import('./lib/builderUxAssertions.mjs')).auditBuilderUx({call,evaluate,reset,until,settle,enter,clickText,check,out});
 }else if(process.argv.includes('--repeat')){
  const path=resolve('output/repeat-workouts-20261217');mkdirSync(path,{recursive:true});
  const shot=async label=>{const screenshot=await call('Page.captureScreenshot',{format:'png'});writeFileSync(resolve(path,label+'.png'),Buffer.from(screenshot.data,'base64'));};
  for(const [width,height,theme] of [[440,956,'light'],[320,690,'dark']]){
   await call('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:true});await evaluate(`document.documentElement.classList.toggle('dark',${JSON.stringify(theme==='dark')})`);
   await reset('builder',{repeat:true});await until(`document.body.innerText.includes('Повторить')`);await clickText('Повторить');await expand();
   check(await evaluate(`window.audit.lastDraft.entries[0].initialSets.map(s=>s.weight).join()==='40,60,80,80'`),'Repeat preserves distinct set weights '+width);
   check(await evaluate(`window.audit.lastDraft.entries[0].initialSets.map(s=>s.reps).join()==='15,12,8,7'`),'Repeat preserves distinct repetitions '+width);
   check(await evaluate(`!document.body.innerText.includes('Old exercise comment')&&!document.body.innerText.includes('Old workout comment')`),'Old comments remain historical '+width);
   const sel=`document.querySelector('input[aria-label="Вес подхода 2"]')`;await enter('65',sel);await evaluate('document.activeElement.blur()');
   check(await evaluate(`window.audit.lastDraft.entries[0].initialSets.map(s=>s.weight).join()==='40,65,80,80'`),'One target can be edited independently '+width);
   await evaluate(`document.querySelector('input[aria-label="Вес подхода 1"]').closest('[data-planned-sets]').scrollIntoView({block:'start'})`);await shot('repeat-'+theme+'-'+width);
   const before=await evaluate('JSON.stringify(window.audit.lastDraft.entries)');
   await evaluate('window.confirm=()=>false');await clickText('Использовать прошлые показатели');
   check(await evaluate('JSON.stringify(window.audit.lastDraft.entries)')===before,'Cancel preserves manually entered draft '+width);
   await evaluate('window.confirm=()=>true');await clickText('Использовать прошлые показатели');
   check(await evaluate(`window.audit.lastDraft.entries[0].initialSets[0].weight===111&&JSON.stringify(window.audit.lastDraft.entries[1])===JSON.stringify(JSON.parse(${JSON.stringify(before)})[1])`),'Single exercise copy leaves other exercise unchanged '+width);
  }
  await reset('builder',{repeat:true});await evaluate(`[...document.querySelectorAll('summary')].find(s=>s.textContent==='Другие действия').click()`);await clickText('Только структура');
  check(await evaluate(`window.audit.lastDraft.entries[0].initialSets.every(s=>s.weight===null&&s.reps===0)`),'Structure mode clears load targets');
 }else{
 await reset();
 for(const delay of [0,100])for(const value of ['15','60','100','120','12.5']){await evaluate('window.audit.calls.length=0');await enter(value,input,delay);if(value==='12.5')check(await evaluate(`!window.audit.calls.some(c=>c.write&&c.value===0)`),'Partial decimal never writes zero');await evaluate('document.activeElement.blur()');await settle();check(await evaluate(`${input}.value===${JSON.stringify(value)}&&window.audit.persisted().workout_exercises[0].workout_exercise_sets[0].weight===${Number(value)}`),`Typing ${value}, delay ${delay}ms: UI and fixture backend agree`);if(pg){const row=(await pg.inspect()).find(r=>r.id==='set-a');check(Number(row.weight)===Number(value),`Independent PostgreSQL readback ${value}, delay ${delay}ms`,{sqlWeight:row.weight});}}
 await evaluate(`window.audit.hold('write')`);await enter('60');check(await evaluate(`${input}.value==='60'&&document.body.innerText.includes('Сохраняем')`),'Pending save preserves complete focused input');await evaluate(`window.audit.release('write')`);await settle();
 await evaluate('window.audit.rejectWrite=true');await evaluate(input+'.focus();'+input+'.select()');await call('Input.insertText',{text:'120'});await settle();check(await evaluate(`${input}.value==='120'&&document.body.innerText.includes('Не сохранено')&&window.audit.persisted().workout_exercises[0].workout_exercise_sets[0].weight===60`),'Rejected save retains draft, backend old value, and unsaved status');await enter('120');
 // Dirty refetch removes the focused field before the next native keystroke.
 await evaluate(`window.audit.calls.length=0;window.audit.hold('write')`);await enter('1');await evaluate(`window.audit.hold('read');window.audit.refetch()`);await settle();const removed=await evaluate(`${input}===null&&document.activeElement===document.body`);await call('Input.insertText',{text:'5'});await evaluate(`window.audit.release('read');window.audit.release('write')`);await settle();await until(`!!${input}`);
 defect(removed&&await evaluate(`window.audit.persisted().workout_exercises[0].workout_exercise_sets[0].weight===1&&!window.audit.calls.some(c=>c.write&&c.value===15)`),'Second digit of 15 never reaches handler when background refetch removes focus',{trigger:'dirty query refetch; second digit dispatched after loading unmount'});
 if(verify)check(await evaluate(`${input}.value==='15'&&window.audit.persisted().workout_exercises[0].workout_exercise_sets[0].weight===15`),'Focus survives refresh; latest full number is retained');
 if(pg){const row=(await pg.inspect()).find(r=>r.id==='set-a');check(Number(row.weight)===(verify?15:1),'Second digit result verified directly in PostgreSQL',{sqlWeight:row.weight});}
 // An older background snapshot returns after a newer write/readback completed.
 await reset();await enter('1');await evaluate(`window.audit.hold('read');window.audit.refetch()`);await settle();await enter('15');await until(`document.body.innerText.includes('Сохранено')`);await evaluate(`window.audit.release('read')`);await settle();await evaluate('document.activeElement.blur()');await settle();
 defect(await evaluate(`${input}.value==='1'&&window.audit.persisted().workout_exercises[0].workout_exercise_sets[0].weight===15&&document.body.innerText.includes('Сохранено')`),'Late background snapshot replaces newer confirmed UI value and leaves Saved status');

 if(verify)check(await evaluate(`${input}.value==='15'&&document.body.innerText.includes('Сохранено')`),'Old snapshot cannot change confirmed UI value or status');
 if(pg){const row=(await pg.inspect()).find(r=>r.id==='set-a');check(Number(row.weight)===15,'Stale UI=1 versus SQL=15 after confirmed save',{sqlWeight:row.weight});}
 await clickText('Завершить тренировку');await clickText('Завершить');await settle();
 defect(await evaluate(`window.audit.persisted().workout_exercises[0].workout_exercise_sets[0].weight===1&&window.audit.persisted().status==='completed'`),'Finishing after stale UI snapshot overwrites the newer saved weight');
 if(pg){const row=(await pg.inspect()).find(r=>r.id==='set-a');check(Number(row.weight)===(verify?15:1),'Full save SQL readback after stale response',{sqlWeight:row.weight});}
 await reset();defect(await evaluate(`document.body.innerText.includes('111 кг × 8')&&!document.body.innerText.includes('узкий')&&!document.body.innerText.includes('широкий')`),'Active microhistory has weight/reps but omits stored mixed grip variations');
 if(stage>=4){
  check(await evaluate(`document.querySelector('[data-variation-history]').textContent.includes('узкий, широкий')`),'Previous grip shows both performed variants');
  await evaluate(`document.querySelector('[data-variation-trigger]').click()`);await settle();await evaluate(`document.querySelector('[data-variation-menu] button:nth-child(3)').click()`);await settle();
  check(await evaluate(`document.querySelector('[data-variation-history]').textContent.includes('узкий, широкий')`),'Current unsaved grip does not replace previous grip');
  await clickText('История упражнения');check(await evaluate(`document.querySelector('[role="dialog"] [data-variation-history]')?.textContent.includes('узкий, широкий')`),'Full history sheet also shows previous grip variants');
  await evaluate(`document.querySelector('[role="dialog"] button[aria-label="Закрыть"]')?.click()`);await settle();
 }
 for(const id of ['B','A','C','A']){await clickText('Заменить');await clickText(`Use ${id}`);await until(`document.body.innerText.includes('Exercise ${id}')`);check(await evaluate(id==='C'?`document.body.innerText.includes('Ранее не выполнялось')&&!document.body.innerText.includes('111 кг × 8')`:`document.body.innerText.includes('${id==='A'?111:77} кг × 8')`),`Replacement ${id} resolves its exact own history`);}
 await evaluate(`(async()=>{await window.audit.reset('progression');window.audit.hold('batch')})()`);await settle();await expand();await clickText('Заменить');await clickText('Use B');await until(`document.body.innerText.includes('77 кг × 8')`);await evaluate(`window.audit.release('batch')`);await settle();
 defect(await evaluate(`document.body.innerText.includes('Exercise B')&&document.body.innerText.includes('Ранее не выполнялось')&&!document.body.innerText.includes('77 кг × 8')`),'Late initial A history batch erases valid replacement B history');

 await reset();await evaluate(`document.querySelector('[data-variation-trigger]').click()`);await settle();await evaluate(`document.querySelector('[data-variation-menu] button:nth-child(4)').click()`);await settle();
 await evaluate('window.audit.rejectWrite=true');await clickText('Заменить');await clickText('Use B');
 defect(await evaluate(`document.body.innerText.includes('Exercise A')&&document.body.innerText.includes('Не сохранено')&&window.audit.persisted().workout_exercises[0].exercise_id==='B'`),'Failed variation reset leaves replacement B persisted while UI still displays A');
 if(stage>=2){
  check(await evaluate(`document.body.innerText.includes('Exercise A')&&window.audit.persisted().workout_exercises[0].exercise_id==='A'&&window.audit.persisted().workout_exercises[0].workout_exercise_sets[0].variation_value==='wide'`),'Rejected reset preserves matching A identity and original grip in UI/backend');
  await reset();await evaluate('window.audit.rejectWrite=true');await evaluate(`document.querySelector('[data-variation-trigger]').click()`);await settle();await evaluate(`document.querySelector('[data-variation-menu] button:nth-child(4)').click()`);await settle();
  check(await evaluate(`document.body.innerText.includes('Не сохранено')`),'Failed parameter value is retained before replacement');
  await clickText('Заменить');await clickText('Use B');await evaluate('window.audit.retry()');await settle();
  check(await evaluate(`window.audit.persisted().workout_exercises[0].exercise_id==='B'&&window.audit.persisted().workout_exercises[0].workout_exercise_sets[0].variation_value===null`),'Replacement preflight retires old value retries; A grip cannot be replayed onto B stance');
 }

 if(stage>=2){
  await reset();await evaluate('window.audit.commitThenReject=true');await clickText('Заменить');await clickText('Use B');
  check(await evaluate(`document.body.innerText.includes('Exercise B')&&window.audit.persisted().workout_exercises[0].exercise_id==='B'&&!document.querySelector('input[placeholder="Вес"]').disabled`),'Lost success response reconciles committed B identity before allowing edits');
  await reset();await evaluate('window.audit.commitThenReject=true;window.audit.rejectReadAfterCommit=true');await clickText('Заменить');await clickText('Use B');
  check(await evaluate(`document.querySelector('input[placeholder="Вес"]').disabled&&document.body.innerText.includes('Проверить замену')`),'Unconfirmed replacement freezes input and retains a recovery action');
  await evaluate('window.audit.reopen()');await until(`document.body.innerText.includes('Exercise B')&&!!document.querySelector('button[data-hold-source]')`);await expand();
  check(await evaluate(`document.body.innerText.includes('Exercise B')&&!document.querySelector('input[placeholder="Вес"]').disabled`),'Restart resolves retained replacement marker before allowing writes');
  await reset();await evaluate('window.audit.commitThenReject=true;window.audit.rejectReadAfterCommit=true');await clickText('Заменить');await clickText('Use B');
  await clickText('Проверить замену');check(await evaluate(`document.body.innerText.includes('Exercise B')&&!document.querySelector('input[placeholder="Вес"]').disabled`),'Read-only retry resolves replacement without replaying structural RPC');
 }
 await reset('builder');await until(`document.body.innerText.includes('111 кг × 8')`);
 for(const value of ['15','60','100','120','12.5']){await enter(value,`document.querySelector('[data-shared-load] input')`);await evaluate('document.activeElement.blur()');await settle();check(await evaluate(`window.audit.lastDraft.entries[0].weight===${Number(value)}`),`Unsaved builder keeps ${value} in retained draft`);}
 await reset('builder',{collapsed:true});await evaluate(`window.audit.hold('history')`);await expand();
 await evaluate(`(()=>{const s=[...document.querySelectorAll('select')].find(s=>s.querySelector('option[value="client-b"]'));s.value='client-b';s.dispatchEvent(new Event('change',{bubbles:true}));})()`);await settle();await evaluate(`window.audit.release('history')`);await settle();
 defect(await evaluate(`document.querySelector('select').value==='client-b'&&document.body.innerText.includes('111 кг × 8')&&!document.body.innerText.includes('222 кг × 8')`),'Builder displays client A history under selected client B after delayed response');
 if(stage>=4)check(await evaluate(`document.querySelector('[data-variation-history]').textContent.includes('средний')&&!document.querySelector('[data-variation-history]').textContent.includes('широкий')`),'Client switch isolates parameter history too');
 if(verify)check(await evaluate(`document.body.innerText.includes('222 кг × 8')&&!document.body.innerText.includes('111 кг × 8')`),'Selected client shows only its own history');
 // Drive current React editor to completion, then feed persisted rows to the real history model.
 for(const [label,sets,mark,weight,reps] of [
  ['skipped',[{},{}],false,40,15],
  ['partial actual',[{},{}],true,45,13],
  ['bodyweight',[{weight:0}],true,0,15],
  ['unfilled',[{weight:null,reps:0}],false,null,0],
 ]){
  await reset('progression',{historySets:sets});
  if(mark){if(weight!==0)await enter(String(weight));await enter(String(reps),`document.querySelector('input[placeholder="Повт"]')`);await evaluate(`document.querySelector('.cf-set-row button').click()`);await settle();}
  await clickText('Завершить тренировку');await clickText('Завершить');await until(`window.audit.persisted().status==='completed'`);
  const persisted=await evaluate('window.audit.persisted()');const history=buildExerciseHistoryItems([persisted]);
  check(history.length===(mark?1:0),label+': completion preserves distinction between plan and fact');
  if(mark)check(history[0].setCount===1&&history[0].lastWeight===weight&&history[0].lastReps===reps,label+': history retains exact performed values');
 }
 for(const [width,height] of [[320,568],[390,844],[568,320]])for(const type of ['grip_width','stance_width']){
  await call('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:true});await evaluate(`window.audit.picker('${type}',true)`);await settle();await evaluate(`document.querySelector('[data-variation-trigger]').click()`);await settle();
  check(await evaluate(`(()=>{const m=document.querySelector('[data-variation-menu]'),r=m.getBoundingClientRect(),t=document.querySelector('[data-variation-trigger]').getBoundingClientRect();return m.parentElement===document.body&&r.left>=0&&r.right<=innerWidth&&r.top>=0&&r.bottom<=innerHeight&&t.width>=44&&t.height>=44;})()`),`${type} ${width}x${height}: portal, viewport, touch44`);
  await evaluate(`document.querySelector('[data-variation-menu] button').click()`);await settle();check(await evaluate(`!document.querySelector('[data-variation-menu]')&&!document.querySelector('[data-variation-trigger] span')`),'Full-width empty option clears selection and closes');
  await evaluate(`document.querySelector('[data-variation-trigger]').click()`);await settle();await call('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape'});await settle();check(await evaluate(`!document.querySelector('[data-variation-menu]')`),'Escape dismisses picker');
  await evaluate(`document.querySelector('[data-variation-trigger]').click()`);await settle();await call('Input.dispatchKeyEvent',{type:'keyDown',key:'Tab',code:'Tab'});await settle();check(await evaluate(`!document.querySelector('[data-variation-menu]')`),'Tab dismisses without trapping focus');
  await evaluate(`document.querySelector('[data-variation-trigger]').click()`);await settle();await evaluate(`document.querySelector('#outside').dispatchEvent(new PointerEvent('pointerdown',{bubbles:true}))`);await settle();check(await evaluate(`!document.querySelector('[data-variation-menu]')`),'Outside pointer dismisses picker');
 }
 await evaluate(`window.audit.picker('grip_width',false)`);await settle();await evaluate(`document.querySelector('[data-variation-trigger]').click()`);await settle();await call('Input.dispatchKeyEvent',{type:'keyDown',key:'ArrowDown',code:'ArrowDown'});await settle();
 defect(await evaluate(`document.activeElement.textContent==='Широкий'`),'Picker menu does not implement ArrowDown navigation');
 }
 const screenshot=await call('Page.captureScreenshot',{format:'png'});writeFileSync(resolve(out,'picker.png'),Buffer.from(screenshot.data,'base64'));
}finally{
 writeFileSync(resolve(out,verify?'verify-fixes.json':'audit.json'),JSON.stringify({mode:verify?'contract verification':'known-defect characterization',backend:pg?'native local PostgreSQL 18 via fixture HTTP adapter; not Supabase/Auth/RLS':'in-memory fixture; not PostgreSQL/Supabase',browser:'headless Chromium; not iOS/Android hardware',results},null,2));
 if(pg){console.log('PostgreSQL final rows',JSON.stringify(await pg.inspect()));console.log('Database cleanup',JSON.stringify(await pg.close()));}
 if(ws?.readyState===1){ws.send(JSON.stringify({id:999999,method:'Browser.close'}));await sleep(100);ws.close();}browser.kill();
}
console.log(JSON.stringify(results,null,2));
