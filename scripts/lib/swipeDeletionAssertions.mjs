import {writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
export async function auditSwipeDeletion({call,evaluate,check,until,out}){
 const sleep=ms=>new Promise(r=>setTimeout(r,ms));
 const reset=async mode=>{await evaluate(`window.audit.reset({mode:${JSON.stringify(mode)}})`);await until(`!!document.querySelector('[data-card="1"]')`);await sleep(30);};
 const shell=`document.querySelector('[data-card="1"]').closest('.cf-swipe-shell')`;
 const state=()=>evaluate(`(()=>{const s=${shell},f=s.querySelector('.cf-swipe-foreground'),v=getComputedStyle(f),matrix=new DOMMatrixReadOnly(v.transform);return {offset:parseFloat(s.style.getPropertyValue('--cf-swipe-offset'))||0,renderedOffset:matrix.m41,opacity:Number(v.opacity),scale:matrix.a,actionOpacity:Number(getComputedStyle(s.querySelector('.cf-swipe-delete')).opacity),height:s.getBoundingClientRect().height,removing:s.dataset.removing,calls:window.audit.calls.length};})()`);
 const shot=async n=>writeFileSync(resolve(out,n+'.png'),Buffer.from((await call('Page.captureScreenshot',{format:'png'})).data,'base64'));
 const gesture=async(distance=290,vertical=false)=>{
  const p=await evaluate(`(()=>{const r=document.querySelector('[data-card="1"]').getBoundingClientRect();return {x:r.right-14,y:r.top+r.height/2};})()`);
  await call('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[p]});
  for(const delta of [15,70,distance])await call('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:vertical?p.x-3:p.x-delta,y:vertical?p.y+delta:p.y}]});
 };
 const end=()=>call('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
 await call('Emulation.setTouchEmulationEnabled',{enabled:true});
 for(const width of [320,390,440]){
  await call('Emulation.setDeviceMetricsOverride',{width,height:844,deviceScaleFactor:1,mobile:true});
  await reset('async');await gesture(90);const near=await state();await call('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:width-30-290,y:130}]});const far=await state();
  check(far.opacity<near.opacity&&far.scale<near.scale&&far.offset<near.offset,width+' fade and scale follow drag distance continuously');
  if(width===390)await shot('during-drag');
  await end();const frames=[];
  for(let i=0;i<8;i++){await sleep(40);frames.push(await state());}
  check(frames.every(s=>s.renderedOffset<-200&&s.removing==='true'),width+' committed card never returns to its starting position');
  check(frames.at(-1).height<1&&frames.at(-1).calls===1,width+' pending delete collapses once and keeps one request');
  check(frames.at(-1).opacity===0&&frames.at(-1).actionOpacity===0,width+' removed card and action finish fading out');
  await evaluate(`document.querySelectorAll('.cf-swipe-delete')[1].focus()`);await sleep(220);
  check((await state()).height<1&&(await state()).offset<-200,width+' another open surface cannot resurrect pending deletion');
  await evaluate('window.audit.resolve()');await until(`!document.querySelector('[data-card="1"]')`);
  check(await evaluate('window.audit.calls.length===1'),width+' acknowledged delete removes exactly once');
  if(width===390)await shot('after-delete');
 }
 await reset('async');await gesture();await end();await until('!!window.audit.reject');await evaluate('window.audit.reject()');await sleep(260);
 check((await state()).height>40&&(await state()).offset===0,'Network rejection restores a usable card');
 check(await evaluate(`!!document.querySelector('[role="alert"]')`),'Unconfirmed deletion reports failure instead of silently hiding data');
 await reset('false');await gesture();await end();await sleep(460);check((await state()).height>40&&(await state()).offset===0,'Refused operation restores the card');
 await reset('throw');await gesture();await end();await sleep(460);check((await state()).height>40&&(await state()).offset===0,'Synchronous callback failure also restores the card');
 await reset('async');await evaluate(`(()=>{const b=${shell}.querySelector('.cf-swipe-delete');b.focus();b.click();b.click();})()`);await until('!!window.audit.resolve');
 check((await state()).calls===1&&(await state()).height<1,'Delete button uses the same exit and prevents repeated requests');await evaluate('window.audit.resolve()');await until(`!document.querySelector('[data-card="1"]')`);
 await reset('sync');await gesture();await end();await sleep(45);check(await evaluate(`!!document.querySelector('[data-card="1"]')&&window.audit.calls.length===0`),'Synchronous removal waits for the exit animation');await until(`!document.querySelector('[data-card="1"]')`);
 await reset('request');await gesture();await end();await sleep(250);check((await state()).height>40,'Confirmation request keeps the card present');check((await state()).calls===1,'Existing full-swipe confirmation flow is invoked once');
 await reset('reveal');await gesture();await end();await sleep(250);check((await state()).offset===-88&&(await state()).calls===0,'Reveal-only surfaces preserve their confirmation policy');
 await reset('disabled');await gesture();await end();await sleep(250);check((await state()).offset===0&&(await state()).calls===0,'Disabled deletion cannot mutate data');
 await reset('sync');await gesture(120,true);await end();check((await state()).calls===0,'Vertical scroll never becomes deletion');
 await reset('sync');await gesture();await call('Input.dispatchTouchEvent',{type:'touchCancel',touchPoints:[]});await sleep(260);check((await state()).offset===0&&(await state()).calls===0,'Cancelled gesture restores position without deleting');
 await reset('sync');await gesture();await end();await reset('disabled');await sleep(260);check((await state()).calls===0,'Unmount before exit cancels deferred mutation');
 await call('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});await reset('sync');await gesture();await end();await until(`!document.querySelector('[data-card="1"]')`);check(true,'Reduced motion still completes deletion without a fixed animation delay');
 await call('Emulation.setEmulatedMedia',{features:[]});
}
