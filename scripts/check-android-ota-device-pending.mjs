import assert from 'node:assert/strict';import {openTestCdp} from './android-test-cdp.mjs';import {record} from './android-ota-device-evidence.mjs';
const c=await openTestCdp();let paused;
try{
 await c.evaluate(`[...document.querySelectorAll('button')].find(x=>x.innerText==='Настройки').click();window.dispatchEvent(new Event('focus'));true`);
 let download;for(let i=0;i<20;i++){download=await c.evaluate(`!![...document.querySelectorAll('button')].find(x=>x.innerText==='Загрузить')`);if(download)break;await new Promise(r=>setTimeout(r,300));}
 if(download)await c.evaluate(`[...document.querySelectorAll('button')].find(x=>x.innerText==='Загрузить').click();true`);
 let ready=false;for(let i=0;i<30;i++){ready=await c.evaluate(`!![...document.querySelectorAll('button')].find(x=>x.innerText==='Применить'&&!x.disabled)`);if(ready)break;await new Promise(r=>setTimeout(r,300));}assert(ready);
 await c.evaluate(`[...document.querySelectorAll('button')].find(x=>x.innerText==='Клиенты').click();true`);await new Promise(r=>setTimeout(r,100));await c.evaluate(`[...document.querySelectorAll('button')].find(x=>x.innerText==='Добавить').click();true`);
 await c.evaluate(`(()=>{const setter=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set;for(const [placeholder,value] of [['Имя','Pending'],['Фамилия','Android OTA']]){const e=document.querySelector('input[placeholder="'+placeholder+'"]');setter.call(e,value);e.dispatchEvent(new Event('input',{bubbles:true}));}return true;})()`);
 c.onEvent(m=>{if(m.method==='Fetch.requestPaused'){if(m.params.request.method==='POST')paused=m.params;else void c.call('Fetch.continueRequest',{requestId:m.params.requestId});}});
 await c.call('Fetch.enable',{patterns:[{urlPattern:'https://njoazsdgeehxvaieyodw.supabase.co/rest/v1/clients*',requestStage:'Response'}]});
 await c.evaluate(`[...document.querySelectorAll('button')].find(x=>x.innerText==='Добавить клиента').click();true`);
 for(let i=0;i<30&&!paused;i++)await new Promise(r=>setTimeout(r,300));assert(paused);assert.equal(paused.request.method,'POST');assert(paused.responseStatusCode>=200&&paused.responseStatusCode<300);
 await c.evaluate(`[...document.querySelectorAll('button')].find(x=>x.innerText==='Настройки').click();true`);await new Promise(r=>setTimeout(r,150));
 const state=await c.evaluate(`(async()=>({disabled:[...document.querySelectorAll('button')].find(x=>x.innerText==='Применить')?.disabled,current:(await Capacitor.Plugins.LiveUpdate.getCurrentBundle()).bundleId,text:document.body.innerText}))()`);assert(state.disabled);assert.equal(state.current,'cf-d5cd3ed7-3b6a-4b07-be1c-0bf9ede67437');assert(state.text.includes('Настройки'));record('Real Supabase client-save response held pending; after navigating to idle Settings Apply stays disabled and native bundle unchanged');
 await c.call('Fetch.continueRequest',{requestId:paused.requestId});paused=null;await c.call('Fetch.disable');
 let enabled=false;for(let i=0;i<25;i++){enabled=await c.evaluate(`!![...document.querySelectorAll('button')].find(x=>x.innerText==='Применить'&&!x.disabled)`);if(enabled)break;await new Promise(r=>setTimeout(r,300));}assert(enabled);record('Completing actual held save releases update guard; safe Settings can Apply again');
}finally{if(paused)await c.call('Fetch.continueRequest',{requestId:paused.requestId}).catch(()=>{});await c.call('Fetch.disable').catch(()=>{});c.close();}
