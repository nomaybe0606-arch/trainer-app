// Run after node scripts/check-workout-editor-audit.mjs --active-fixture
import assert from 'node:assert/strict';
import {writeFileSync,readFileSync,mkdirSync} from 'node:fs';
import {completionRate,validResult,workoutProgress,setSummary} from '../src/lib/activeWorkout.ts';
import {previousAtPosition} from '../src/lib/exerciseHistoryComparison.ts';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const dir='output/stage4b/regression/';
mkdirSync(dir+'shots',{recursive:true});
const rows=[40,60,80].map((weight,i)=>({id:String(i),weight,reps:[15,12,8][i],completed:false}));
assert.equal(completionRate(['draft','completed','scheduled'].map(status=>({status}))),50);
assert.equal(completionRate([{status:'draft'}]),0);
assert.equal(setSummary({sets:[rows[0],rows[0]]}),'2 × 15 повт. · 40 кг');
assert(validResult({measurementType:'time'},{duration_seconds:12,reps:0}));
assert(!validResult({measurementType:'time'},{duration_seconds:null,reps:12}));
assert(!validResult({},{reps:0}));
assert(validResult({},{weight:0,reps:10}));
const facts=rows.map((row,i)=>({...row,completed:i!==1}));
assert.deepEqual(workoutProgress([{sets:[...facts,facts[0]]}]),{done:2,total:3,remaining:1,kg:1240});
assert.equal(workoutProgress([{sets:facts.slice(1)}]).done,1);
const past={performedSets:[{setNumber:1,weight:40},{setNumber:3,weight:80}]};
assert.equal(previousAtPosition({set_number:2},past),null);
assert.equal(previousAtPosition({set_number:3},past).weight,80);
assert.equal(previousAtPosition({set_number:1,weightUnit:'lb'},past),null);
assert.equal(previousAtPosition({set_number:1},{performedSets:[...past.performedSets,past.performedSets[0]]}),null);
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH});
const p=await browser.newPage({isMobile:true,hasTouch:true,viewport:{width:440,height:956}});
p.setDefaultTimeout(3000);
const errors=[];
p.on('pageerror',e=>errors.push(e.message));
await p.route('**/*',r=>{
 const file=new URL(r.request().url()).pathname.slice(1);
 if(file==='fixture.html')return r.fulfill({contentType:'text/html',body:readFileSync(dir+file,'utf8').replace("img-src data:","font-src 'self'; img-src data:").replace('<style>','<style>'+readFileSync('src/assets/fonts/inter.css','utf8'))});
 if(file==='fixture.js')return r.fulfill({path:dir+file});
 if(file.endsWith('.woff2'))return r.fulfill({path:'src/assets/fonts/'+file.split('/').pop()});
 return r.abort();
});
const wait=async()=>p.waitForTimeout(190);
const shot=async n=>p.screenshot({path:dir+'shots/'+n+'.png',fullPage:true});
const tap=async l=>{await l.tap();await wait()};
const btn=name=>tap(p.getByRole('button',{name,exact:typeof name==='string'}).first());
const expand=()=>tap(p.locator('button[data-hold-source]').first());
const reset=async sets=>{await p.evaluate(historySets=>window.audit.reset('progression',{historySets}),sets);await wait();await expand()};
const mark=n=>tap(p.locator('.cf-set-row').nth(n).locator('button').first());
const text=()=>p.locator('body').innerText();
const top=()=>p.locator('.cf-set-row').evaluateAll(all=>all.map(e=>Math.round(e.getBoundingClientRect().top+scrollY)));
const field=name=>p.locator('input[placeholder="'+name+'"]').first();
const log=[];
try{
 await p.goto('http://localhost/fixture.html');await p.evaluate(()=>window.audit.ready);
 for(const width of [320,375,390,440]){
  await p.setViewportSize({width,height:width===440?956:812});
  await reset(rows);
  await expand(); // Summary is now in the collapsed header; expanded rows carry individual targets.
  assert.match(await text(),/40 кг × 15.*60 кг × 12.*80 кг × 8/);
  await expand();
  assert.deepEqual(await p.locator('.cf-set-row input').evaluateAll(nodes=>nodes.map(n=>n.value)),['40','15','60','12','80','8']);
  assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  const y=await top();
  await shot(width+'-start');
  await mark(2);await mark(0);
  assert.match(await text(),/2 из 3/);
  assert.deepEqual(await top(),y);
  assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await mark(0);await mark(2);
  await p.evaluate(()=>window.audit.rejectWrite=true);
  await field('Вес').fill('55');await wait();
  assert.match(await text(),/Не сохранено/);
  assert.deepEqual(await top(),y);
  assert(await field('Вес').evaluate(e=>e===document.activeElement));
  await shot(width+'-error');
  await btn('Повторить сохранение');
  assert.equal(await p.evaluate(()=>window.audit.persisted().workout_exercises[0].workout_exercise_sets[0].weight),55);
  assert.match(await text(),/Сохранено/);
  log.push({width,y,shift:0});
 }
 await reset(rows);await field('Повт').fill('2.5');await mark(0);assert.match(await text(),/0 из 3/);
 await reset([{weight:0,reps:0}]);
 assert(await p.locator('.cf-set-row button').first().isDisabled());
 await field('Повт').fill('10');await mark(0);assert.match(await text(),/1 из 1/);
 await btn('Добавить подход');assert.match(await text(),/1 из 2/);
 await tap(p.getByRole('button',{name:'Удалить подход'}).last());assert.match(await text(),/1 из 1/);
 await reset(rows);await mark(2);await mark(0);
 await p.evaluate(()=>sessionStorage.setItem('fixtureReload',JSON.stringify(window.audit.persisted())));
 await p.reload();await p.evaluate(()=>window.audit.ready);await wait();await expand();
 assert.match(await text(),/2 из 3/);
 for(const mode of ['light','dark'])for(const accent of ['standard','olive','sand','dusty-rose']){
  await p.evaluate(([mode,accent])=>{document.documentElement.classList.toggle('dark',mode==='dark');document.documentElement.dataset.cfTheme=accent},[mode,accent]);
  await p.waitForTimeout(350);
  const contrast=await p.locator('[data-previous]').first().evaluate(e=>{
   const lum=v=>v.slice(0,3).map(n=>n/255).map(n=>n<=.04045?n/12.92:((n+.055)/1.055)**2.4).reduce((a,v,i)=>a+v*[.2126,.7152,.0722][i],0);
   const color=s=>s.match(/[\d.]+/g).map(Number);
   let fg=lum(color(getComputedStyle(e).color)),bg=[255,255,255];
   for(let node of [...document.querySelectorAll('*')].filter(n=>n.contains(e))){
    const c=color(getComputedStyle(node).backgroundColor),a=c[3]??1;
    bg=bg.map((v,i)=>c[i]*a+v*(1-a));
   }
   const b=lum(bg);
   return (Math.max(fg,b)+.05)/(Math.min(fg,b)+.05);
  });
  assert(contrast>=4.5);log.push({mode,accent,contrast});
  await shot(mode+accent);
 }
 await btn('Заменить');await btn('Use B');
 assert.match(await text(),/сохранить исходные номера/);
 assert.equal(await p.getByRole('button',{name:/Заменить оставшиеся/}).count(),0);
 await btn('Отмена');
 await shot('partial-active');await btn('Завершить тренировку');await shot('warning');assert.match(await text(),/Осталось подходов: 1/);
 await btn('Отмена');await btn('Завершить тренировку');await btn('Завершить');
 await p.locator('[data-workout-summary]').waitFor();
 assert.match(await text(),/Тренировка завершена/);
 await p.evaluate(()=>window.audit.reopen());await wait();
 await p.locator('[data-results] summary').tap();
 assert.equal(await p.locator('input').count(),0);assert.match(await text(),/2. Пропущен/);
 await shot('partial');await btn('Исправить результаты');await expand();
 await mark(0);await field('Вес').fill('49');await mark(0);await btn('Сохранить исправления');
 await p.locator('[data-results] summary').tap();assert.match(await text(),/49 кг/);
 await p.evaluate(()=>window.audit.reopen());await wait();await p.locator('[data-results] summary').tap();assert.match(await text(),/49 кг/);
 await reset([{weight:40,reps:10},{weight:60,reps:12},{weight:80,reps:8}]);
 await mark(0);await btn('Заменить');await btn('Use B');await btn(/Заменить оставшиеся/);
 assert.match(await text(),/77 кг/);assert.notEqual(await field('Вес').inputValue(),'60');
 await field('Вес').fill('30');await field('Повт').fill('10');await mark(0);
 await btn('Заменить');await btn('Use A');await btn(/Заменить оставшиеся/);
 assert.equal(await field('Вес').inputValue(),'80');
 await p.evaluate(()=>window.audit.reopen());await wait();
 await btn('Завершить тренировку');await btn('Завершить');
 assert.match(await text(),/700 кг/);await shot('replacement');
 await reset([{}, {}, {}]);
 await btn('Заменить');await btn('Use B');
 await field('Вес').fill('30');await field('Повт').fill('10');await mark(0);
 await btn('Заменить');await btn('Use A');await btn(/Заменить оставшиеся/);
 await field('Вес').fill('40');await field('Повт').fill('10');await mark(0);
 await btn('Заменить');await btn('Use B');await btn(/Заменить оставшиеся/);
 await btn('Завершить тренировку');await btn('Завершить');
 assert.match(await text(),/700 кг/);
 assert.deepEqual(errors,[]);
 console.log('PASS',log);
} catch(error){console.log(await text(),errors);throw error}
finally{writeFileSync(dir+'measurements.json',JSON.stringify(log,null,2));await browser.close()}
