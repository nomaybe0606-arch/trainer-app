// Run after node scripts/check-workout-editor-audit.mjs --active-fixture
import assert from 'node:assert/strict';
import {writeFileSync,readFileSync,mkdirSync} from 'node:fs';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const dir='output/stage4b/regression/';
mkdirSync(dir+'shots',{recursive:true});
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
import { resultChanges,resultRows,resultTotals } from '../src/lib/workoutResults.ts';
import { strictlyEarlier } from '../src/lib/workoutHistoryOrder.ts';
const current={id:'a',scheduled_date:'2026-10-25',completed_at:'2026-10-25T10:00:00Z'};
assert(strictlyEarlier({...current,id:'old',scheduled_date:'2026-10-22'},current));
assert(strictlyEarlier({...current,id:'old',completed_at:'2026-10-25T09:00:00Z'},current));
for(const other of [current,{id:'unknown'},{...current,id:'tie'},{...current,id:'future',scheduled_date:'2026-10-26'},{...current,id:'later',completed_at:'2026-10-25T11:00:00Z'}])assert(!strictlyEarlier(other,current));
const set=(id,weight,reps,completed=true)=>({id,weight,reps,completed,set_number:1});
const entry=(id,sets,attrs={})=>({id,exercise_id:id,weight_unit:'kg',measurement_type:'reps',exercise:{name:id},workout_exercise_sets:sets,...attrs});
const fact=resultRows({workout_exercises:[entry('A',[set('1',40,10),set('2',100,20,false)]),entry('B',[set('3',30,10)]),entry('A',[set('1',40,10),set('4',60,10,null)]),entry('lb',[set('5',20,8)],{weight_unit:'lb'}),entry('time',[{...set('6',50,0),duration_seconds:60}],{measurement_type:'time'})]});
assert.deepEqual(resultTotals(fact),{exercises:4,done:4,skipped:1,unknown:1,kg:700});
const a=entry('A',[{...set('s',80,8),set_number:3}]);
const past={date:'2026-10-10',workoutId:'previous',weightUnit:'kg',measurementType:'reps',performedSets:[{setNumber:3,weight:75,reps:8}]};
const changes=(h,row=a)=>resultChanges(resultRows({workout_exercises:[row]}),{A:h});
assert.equal(changes(past)[0].details[0].change,'+5 кг');
for(const variant of [{weightUnit:'lb'},{measurementType:'time'},{performedSets:[{setNumber:1,weight:70,reps:8}]},{performedSets:[{...past.performedSets[0],variation:'wide'}]}]) assert.deepEqual(changes({...past,...variant}),[]);
assert.equal(changes({...past,performedSets:[{setNumber:3,weight:90,reps:6}]})[0].details[0].change,'−10 кг · +2 повт.');
assert.equal(changes({...past,measurementType:'time',performedSets:[{setNumber:1,weight:0,reps:0,durationSeconds:30}]},entry('A',[{...set('t',0,0),duration_seconds:45}],{measurement_type:'time'}))[0].details[0].change,'+15 сек');
assert.deepEqual(changes(past,{...a,workout_id:'previous'}),[]);
assert.deepEqual(changes({...past,performedSets:[{...past.performedSets[0],sourceExerciseId:'A'},{...past.performedSets[0],sourceExerciseId:'B'}]}),[]);
assert.deepEqual(changes({...past,performedSets:[{...past.performedSets[0],weight:null}]}),[]);
assert.deepEqual(changes({...past,performedSets:[{...past.performedSets[0],weight:60}]},{...a,workout_exercise_sets:[{...a.workout_exercise_sets[0],completed:false}]}),[]);
const output='output/stage5/';
mkdirSync(output+'shots',{recursive:true});
const summary=p.locator('[data-workout-summary]');
const names=['Жим штанги лёжа','Тяга гантели в наклоне','Подтягивания','Боковая планка','Приседания со штангой','Жим гантелей сидя','Тяга верхнего блока'];
async function scenario(kind){
 await p.evaluate(async({kind,names})=>{
   const audit=window.audit;
   audit.library[0].name='Жим штанги сидя';audit.clients[0].first_name='Алина';audit.clients[0].last_name='Крылова';
   const w=structuredClone(audit.example);
   w.status=kind==='group'?'planned':'completed';w.name='Силовая · всё тело';w.completed_at='2026-10-25T15:40:00Z';
   w.notes=kind==='notes'?'На следующем занятии проверить самочувствие после разминки. '.repeat(7):'На следующей тренировке начать с техники приседа.';
   const base=w.workout_exercises[0];
   w.workout_exercises=names.map((name,i)=>{
     const id='r'+i,weight=[80,32.5,0,0,65,20,45][i];
     return {...base,id,order_index:i,exercise_id:id,exercise:{...base.exercise,id,name,variation_type:i===0?'grip_width':'none',equipment:i===2?'Без оборудования':'Штанга'},
       notes:i===1?'Работать без рывка. Сохранять паузу в верхней точке.':i===6&&kind==='notes'?'Сохранять контроль движения. '.repeat(11):'',
       is_substitution:kind==='swap'&&i===5,original_exercise_id:i===5?'A':null,weight_unit:'kg',measurement_type:i===3?'time':'reps',
       workout_exercise_sets:Array.from({length:3+i%3},(_,j)=>({...base.workout_exercise_sets[0],id:id+'-'+j,workout_exercise_id:id,set_number:j+1,weight:weight?weight+j*2.5:0,
         duration_seconds:i===3?40+j*5:null,reps:i===3?0:12-j*2,variation_value:i===0?'wide':null,completed:kind!=='zero'&&(kind==='full'||(i!==6&&!(i===1&&j===1)))}))};
   });
   audit.historyFailure=kind==='failure';
   audit.batch=async args=>{
     if(audit.historyFailure)throw Error('offline');
     return Object.fromEntries(args.targets.map(({id},i)=>{
       const ex=w.workout_exercises.find(e=>e.exercise_id===id);
       if(kind==='empty'||i>3)return [id,undefined];
       return [id,{workoutId:'older',date:'2026-10-18',measurementType:ex.measurement_type,weightUnit:'kg',performedSets:ex.workout_exercise_sets.map((s,j)=>({
         sourceExerciseId:ex.id,setNumber:s.set_number,weight:i===0?s.weight-5:s.weight,reps:i===3?0:s.reps+(i===1?2:i===2?-2:0),durationSeconds:i===3?s.duration_seconds-5:null,variation:s.variation_value
       }))}];
     }));
   };
   await audit.reset('progression',{reload:w,parallel:kind==='group'});
 },{kind,names});
 if(kind==='group'){
   await wait();
   assert.match(await text(),/Михаил/);
   await btn('Завершить тренировку');await btn('Завершить');
 }
 await summary.waitFor();await wait();
 assert.equal(await p.evaluate(()=>window.audit.calls.filter(c=>c.begin).length),kind==='group'?1:0);
}
const capture=async id=>{
 await p.evaluate(()=>document.fonts.ready);
 assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 await p.screenshot({path:output+'shots/'+id+'.png',fullPage:true});
};
const gallery=[];
try{
 await p.goto('http://localhost/fixture.html');await p.evaluate(()=>window.audit.ready);
 await reset([{weight:40,reps:10},{weight:30,reps:10}]);await mark(0);
 await p.evaluate(()=>window.audit.hold('finish'));await btn('Завершить тренировку');await btn('Завершить');
 assert.equal(await summary.count(),0);
 await p.evaluate(()=>window.audit.release('finish'));await summary.waitFor();await wait();
 assert.equal(await p.evaluate(()=>window.audit.calls.filter(c=>c.finish).length),1);
 await p.evaluate(()=>window.audit.reopen());await summary.waitFor();
 assert.equal(await p.evaluate(()=>window.audit.calls.filter(c=>c.begin).length),1);
 assert.equal(await p.evaluate(()=>window.audit.calls.filter(c=>c.finish).length),1);
 await reset([{weight:25,reps:10}]);await mark(0);await p.evaluate(()=>window.audit.rejectFinish=true);
 await btn('Завершить тренировку');await btn('Завершить');
 assert.equal(await summary.count(),0);
 assert.equal(await p.evaluate(()=>window.audit.persisted().status),'planned');
 await reset([{weight:20,reps:5}]);await mark(0);
 await p.evaluate(()=>{window.audit.failConfirmation=true;window.audit.hold('confirmation')});
 await btn('Завершить тренировку');await btn('Завершить');
 assert.equal(await summary.count(),0);
 await p.evaluate(()=>{window.audit.rejectRead=true;window.audit.release('confirmation')});
 await wait();assert.equal(await summary.count(),0);
 assert.equal(await p.evaluate(()=>window.audit.persisted().status),'completed');
 await reset([{}]);await p.evaluate(()=>window.audit.example=window.audit.persisted());
 const labels=['Полное выполнение','Частичное выполнение','Изменения нагрузки','Замена и пропуски','Первое занятие','Подходы подробно','Длинные комментарии','Групповое занятие','Без отметок','Ошибка истории'];
 const widths=[390,440,375,320,390,440,320,390,440,375];
 for(const [index,kind] of ['full','partial','changes','swap','empty','results','notes','group','zero','failure'].entries()){
  await p.setViewportSize({width:widths[index],height:844});
  await scenario(kind);
  if(kind==='changes'){await p.locator('summary').first().tap();assert.match(await text(),/75 кг.*80 кг/);assert.match(await text(),/\+5 кг/);}
  if(kind==='results')await p.locator('[data-results] summary').tap();
  if(kind==='notes'){await btn('Читать полностью');assert.match(await text(),/На следующем занятии[\s\S]+На следующем занятии/);}
  if(kind==='failure'){await capture('history-error');assert.match(await text(),/Не удалось загрузить историю/);await p.evaluate(()=>window.audit.historyFailure=false);await btn('Повторить');assert.match(await text(),/\+5 кг/)}
  if(kind==='zero')assert.doesNotMatch(await text(),/Тоннаж/);
  if(kind==='group')assert.match(await text(),/Далее в группе/);
  if(kind==='empty')assert.match(await text(),/Нет сопоставимых/);
  if(kind==='swap')assert.match(await text(),/Жим штанги сидя → Жим гантелей сидя/);
  if(kind==='full')assert.match(await text(),/27\nПодходов выполнено/);
  const items=[];
  for(const mode of ['light','dark']){
   await p.evaluate(m=>document.documentElement.classList.toggle('dark',m==='dark'),mode);await wait();
   await capture(kind+mode);items.push(kind+mode);
  }
  if(kind==='group'){await btn('Готово');assert.equal(await p.evaluate(()=>window.audit.calls.find(c=>c.navigate)?.args.workoutId),'b')}
  gallery.push([labels[index]+' · '+widths[index]+' px',items]);
 }
 await p.setViewportSize({width:1280,height:940});await scenario('partial');await capture('desktop');
 for(const mode of ['light','dark']){
 const items=[];
 for(const a of ['standard','olive','sand','dusty-rose']){
   await p.setViewportSize({width:390,height:844});await p.evaluate(([m,a])=>{document.documentElement.classList.toggle('dark',m==='dark');document.documentElement.dataset.cfTheme=a},[mode,a]);
   await wait();await capture(mode+a);items.push(mode+a);
 }
 gallery.push([mode==='dark'?'Тёмные темы':'Светлые темы',items]);
 }
 assert.deepEqual(errors,[]);
 console.log('PASS',gallery.length);
} catch(error){console.log((await text()).slice(0,420),errors);throw error}
finally{writeFileSync(output+'gallery.json',JSON.stringify(gallery));await browser.close()}
