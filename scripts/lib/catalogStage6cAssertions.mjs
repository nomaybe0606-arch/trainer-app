import {readFileSync,writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
export async function auditCatalogStage6c({call,evaluate,reset,until,settle,enter,clickText,check,out}){
 const catalog=JSON.parse(readFileSync('scripts/fixtures/exercise-catalog-stage6c.json','utf8')).filter(e=>!e.catalog_meta.hidden);
 catalog.push({...catalog[0],id:'synthetic-custom',name:'Synthetic custom',is_custom:true,catalog_meta:null});
 await evaluate('window.audit.library.push(...'+JSON.stringify(catalog)+')');
 const query='document.querySelector(\'input[placeholder="Поиск упражнений..."]\')';
 const open=async()=>{await clickText('Добавить упражнение');await until('!!'+query);};
 const shot=async label=>{await settle();writeFileSync(resolve(out,label+'.png'),Buffer.from((await call('Page.captureScreenshot',{format:'png'})).data,'base64'));};
 const select=async(label,value)=>{await evaluate('(()=>{const el=document.querySelector('+JSON.stringify('select[aria-label="'+label+'"]')+');el.value='+JSON.stringify(value)+';el.dispatchEvent(new Event("change",{bubbles:true}));})()');await settle();};
 for(const [width,height] of [[320,740],[375,812],[390,844],[440,956],[1280,950]])for(const dark of [false,true]){
   await call('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:width<600});
   await evaluate('document.documentElement.classList.toggle("dark",'+dark+');document.documentElement.dataset.cfTheme="standard"');
   await reset('builder',{empty:true});await open();await enter('RDL',query);
   await until('document.body.innerText.includes("Румынская тяга")');
   check(await evaluate('document.querySelectorAll(\'button[aria-label^="Добавить упражнение: Румынская тяга"]\').length===6'),width+' RDL returns all variants '+dark);
   check(await evaluate('document.documentElement.scrollWidth<=innerWidth'),width+' no page overflow '+dark);
   await shot('builder-'+width+'-'+(dark?'dark':'light'));
   await select('Оборудование','Штанга');
   check(await evaluate('document.querySelectorAll(\'button[aria-label^="Добавить упражнение: Румынская тяга"]\').length===1'),width+' equipment + query');
   await select('Оборудование','all');
 }
 for(const theme of ['olive','sand','dusty-rose'])for(const dark of [false,true]){
   await call('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
   await evaluate('document.documentElement.classList.toggle("dark",'+dark+');document.documentElement.dataset.cfTheme='+JSON.stringify(theme));
   await reset('builder',{empty:true});await open();await enter('Сгибание ног',query);
   check(await evaluate('document.documentElement.scrollWidth<=innerWidth'),theme+' no horizontal overflow '+dark);
   await shot('theme-'+theme+'-'+(dark?'dark':'light'));
 }
 await reset('builder',{empty:true});await open();await enter('RDL',query);
 await evaluate('document.querySelector(\'input[type="checkbox"]\').click()');await settle();
 await evaluate('document.querySelector(\'button[aria-label="Добавить упражнение: Румынская тяга со штангой"]\').click()');await settle();
 check(await evaluate('!!'+query+'&&document.querySelector(\'input[placeholder="Поиск упражнений..."]\').value==="RDL"'),'multi-add preserves search and picker');
 await select('Источник упражнений','recent');
 check(await evaluate('document.querySelectorAll(\'button[aria-label^="Добавить упражнение: Румынская тяга"]\').length===1'),'recent scope and query compose');
 await select('Источник упражнений','custom');await enter('Synthetic custom',query);
 check(await evaluate('document.body.innerText.includes("Synthetic custom")'),'custom exercises remain searchable');
 await shot('builder-custom');
 await reset('progression');await open();await enter('Свинги',query);await until('document.body.innerText.includes("Махи гирей")');await shot('active-search');
 check(await evaluate('document.body.innerText.includes("Махи гирей")&&!document.body.innerText.includes("Тяга гантелей в наклоне на спину")'),'active exercise search correct');
 check(await evaluate('Array.from(document.querySelectorAll("button")).some(b=>b.textContent.includes("Махи гирей")&&b.getBoundingClientRect().bottom<=innerHeight&&b.getBoundingClientRect().top>=0)'),'active matching row actually in viewport');
 await call('Emulation.setDeviceMetricsOverride',{width:390,height:430,deviceScaleFactor:1,mobile:true});await settle();await shot('active-short-viewport');
 check(await evaluate('document.querySelector(\'input[placeholder="Поиск упражнений..."]\').getBoundingClientRect().bottom<=innerHeight'),'active search stays visible in reduced viewport');
 await call('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});await settle();await evaluate(query+'.parentElement.parentElement.querySelector("button").click()');await settle();await clickText('Заменить');const replacement='document.querySelector(\'input[aria-label="Поиск замены"]\')';await until('!!'+replacement);await enter('RDL штанга',replacement);await until('document.querySelector(\'[role="dialog"]\').innerText.includes("Румынская тяга со штангой")');await shot('replacement-search');check(await evaluate('document.querySelector(\'[role="dialog"]\').innerText.includes("Румынская тяга со штангой")'),'replacement search on real component');
}