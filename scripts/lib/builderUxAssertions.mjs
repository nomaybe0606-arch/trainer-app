import {writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
export async function auditBuilderUx({call,evaluate,reset,until,settle,enter,clickText,check,out}){
 const shot=async label=>{await settle();writeFileSync(resolve(out,label+'.png'),Buffer.from((await call('Page.captureScreenshot',{format:'png'})).data,'base64'));};
 const click=async expression=>{await evaluate(`${expression}.click()`);await settle();};
 const expand=async index=>click(`document.querySelectorAll('button[data-hold-source]')[${index}]`);
 const source=index=>`document.querySelectorAll('button[aria-label^="Посмотреть тренировку"]')[${index}]`;
 const touch=async expr=>{
  await evaluate(`${expr}.scrollIntoView({block:'center',inline:'center'})`);await settle();
  const point=await evaluate(`(()=>{const b=${expr},r=b.getBoundingClientRect(),x=r.x+r.width/2,y=r.y+r.height/2;return {x,y,hit:b.contains(document.elementFromPoint(x,y))};})()`);
  check(point.hit,'History card is not covered');
  await call('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:point.x,y:point.y}]});await call('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await settle();
 };
 await call('Emulation.setTouchEmulationEnabled',{enabled:true});
 for(const width of [320,375,390,440,1280])for(const dark of [false,true]){
  const height=width===1280?1000:width===320?740:956,key=`${width}-${dark?'dark':'light'}`;
  await call('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:width<600});await evaluate(`document.documentElement.classList.toggle('dark',${dark})`);
  await reset('builder',{ux:true,empty:true});await until(`document.body.innerText.includes('Силовая · всё тело')`);
  check(await evaluate(`!document.body.innerText.includes('Начните создавать тренировку')&&document.body.innerText.includes('12 декабря')&&document.body.innerText.includes('6 упр.')`),key+' empty prioritizes real history counts and readable dates');
  if(width===440||width===320)await shot('empty-'+key);
  for(const index of [0,1,2]){
   await touch(source(index));await until(`!!document.querySelector('[role=dialog]')`);
   if(index===0){await click(`document.querySelector('[role=dialog] summary')`);if(width===440||width===320)await shot('preview-'+key);}
   await click(`document.querySelector('[role=dialog] button')`);
  }
  await reset('builder',{ux:true});await until(`document.querySelectorAll('[data-hold-source]').length===6`);
  check(await evaluate(`document.documentElement.scrollWidth<=innerWidth`),key+' no page overflow');
  if(width===440||width===320||width===1280){await shot('six-exercises-'+key);await evaluate(`document.querySelectorAll('button[data-hold-source]')[5].scrollIntoView({block:'end'})`);await shot('six-exercises-bottom-'+key);}
  if(width===440||width===320){await evaluate(`document.querySelectorAll('button[data-hold-source]')[0].scrollIntoView({block:'center'})`);await shot('collapsed-uniform-'+key);await evaluate(`document.querySelectorAll('button[data-hold-source]')[1].scrollIntoView({block:'center'})`);await shot('collapsed-individual-'+key);}
  await expand(0);await until(`document.body.innerText.includes('Прошлый раз')`);
  check(await evaluate(`document.querySelector('[aria-label="Предыдущее выполнение"]').getBoundingClientRect().top<document.querySelector('[aria-label="Новая нагрузка"]').getBoundingClientRect().top`),key+' history precedes editing');
  if(width===440||width===320)await shot('expanded-history-'+key);
  await click(`document.querySelector('[aria-label="Предыдущее выполнение"] details summary')`);check(await evaluate(`document.body.innerText.includes('напомнить о контроле темпа движения')`),key+' long comment expands completely');
  await click(`document.querySelector('[aria-label="Предыдущее выполнение"] details summary')`);
  await click(`document.querySelector('[aria-label="Предыдущее выполнение"] button[aria-expanded]')`);
  check(await evaluate(`document.body.innerText.includes('10 декабря')&&document.body.innerText.includes('8 декабря')`),key+' full history opens with one tap');
  await click(`document.querySelector('[aria-label="Предыдущее выполнение"] button[aria-expanded]')`);
  await expand(1);await until(`!!document.querySelector('input[aria-label="Вес подхода 2"]')`);
  const values=await evaluate(`JSON.stringify(window.audit.lastDraft.entries[1].initialSets)`);
  await clickText('Одинаковые');
  check(await evaluate(`JSON.stringify(window.audit.lastDraft.entries[1].initialSets)`)===values,key+' representation switch preserves individual targets');
  await enter('55',`document.querySelector('input[aria-label="Вес, кг"]')`);
  check(await evaluate(`JSON.stringify(window.audit.lastDraft.entries[1].initialSets)`)===values,key+' shared inputs do not change mixed targets implicitly');
  await evaluate('window.confirm=()=>false');await clickText('Применить ко всем подходам');
  check(await evaluate(`JSON.stringify(window.audit.lastDraft.entries[1].initialSets)`)===values,key+' rejected bulk change keeps values');
  await clickText('По подходам');
  if(width===440||width===320)await shot('individual-'+key);
  await clickText('Добавить подход');check(await evaluate(`window.audit.lastDraft.entries[1].initialSets.length===4`),key+' adds one independent approach');
  await click(`document.querySelector('button[aria-label="Удалить подход 4"]')`);
  check(await evaluate(`window.audit.lastDraft.entries[1].initialSets.length===3`),key+' removes just selected approach');
  await clickText('Одинаковые');await evaluate('window.confirm=()=>true');await clickText('Применить ко всем подходам');
  check(await evaluate(`window.audit.lastDraft.entries[1].initialSets.every(s=>s.weight===35)`),key+' explicit shared application confirmed');
 }
 const draft=await evaluate('structuredClone(window.audit.lastDraft)');await reset('builder',{ux:true,restore:draft});await settle();check(await evaluate('JSON.stringify(window.audit.lastDraft.entries[1].initialSets)')===JSON.stringify(draft.entries[1].initialSets),'Reopening retained draft preserves every approach');
 await reset('builder',{ux:true,manySets:12});await expand(1);check(await evaluate(`document.querySelectorAll('[data-planned-sets] input[aria-label^="Вес подхода"]').length===12&&document.documentElement.scrollWidth<=innerWidth`),'Twelve approaches remain individually editable without page overflow');
 await reset('builder',{ux:true,empty:true,noHistory:true});await until(`document.body.innerText.includes('Завершённых тренировок пока нет')`);check(true,'Client without history has a compact actionable empty state');
}
