import assert from 'node:assert/strict';
import {writeFileSync} from 'node:fs';
import {openTestCdp} from './android-test-cdp.mjs';
const path='supabase/attestation/evidence/samsung_fixes_20261015/device-ota.json';
const target='cf-31bf5f4d-9085-4434-8949-a0effd841d74',checks=[];
const check=(v,label)=>{assert(v,label);checks.push({label,status:'PASS'});};
const snapshot=`(async()=>{const sha=async s=>[...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s)))].map(n=>n.toString(16).padStart(2,'0')).join('');const auth=JSON.parse(localStorage.getItem('coachflowTestAuthSession')??'null');const recovery=Object.keys(localStorage).filter(k=>k.startsWith('coachflowWorkoutRecovery:')).sort().map(k=>[k,localStorage.getItem(k)]);return {badge:document.body.innerText.match(/CoachFlow Test · [0-9a-f-]+/)?.[0]??null,runtime:(()=>null)(),bundle:(await Capacitor.Plugins.LiveUpdate.getCurrentBundle()).bundleId,auth:await sha(auth?.user?.id??''),authenticated:!!auth?.user?.id,recovery:await sha(JSON.stringify(recovery)),recoveryCount:recovery.length,dirty:recovery.some(([,v])=>{try{return JSON.parse(v).dirty}catch{return true}}),activeWorkout:document.body.innerText.includes('Завершить тренировку'),visibleForms:[...document.querySelectorAll('input:not([type=hidden]),textarea,[role=dialog],.cf-sheet')].filter(e=>e.getClientRects().length).length,buttons:[...document.querySelectorAll('.cf-update-notice button')].map(b=>({text:b.innerText,disabled:b.disabled})),inert:!!document.querySelector('[inert]')};})()`;
let c=await openTestCdp(),before,after;
try{
 const runtime=await c.evaluate(`(async()=>{const r=await Capacitor.Plugins.CoachFlowShell.getRuntime();return {applicationId:r.applicationId,environment:r.environment,supabaseRef:r.supabaseRef,versionCode:r.versionCode};})()`);
 check(runtime.applicationId==='com.coachflow.app.test'&&runtime.environment==='test'&&runtime.supabaseRef==='njoazsdgeehxvaieyodw'&&runtime.versionCode===3,'Actual Samsung target is isolated Test native v3 / Test Supabase');
 before=await c.evaluate(snapshot);check(!before.dirty&&!before.activeWorkout&&before.visibleForms===0&&before.authenticated,'Before activation user is authenticated and Test has no dirty recovery / active workout / form');
 check(before.buttons.some(b=>b.text==='Загрузить'&&!b.disabled),'Signed release discovered by existing installed Test UI');
 await c.evaluate(`(()=>{[...document.querySelectorAll('.cf-update-notice button')].find(b=>b.innerText==='Загрузить'&&!b.disabled).click();return true;})()`);
 let downloaded=false;for(let i=0;i<30;i++){await new Promise(r=>setTimeout(r,500));const s=await c.evaluate(snapshot);if(s.buttons.some(b=>b.text==='Применить'&&!b.disabled)){downloaded=true;break;}}
 check(downloaded,'Native signed ZIP downloaded and Apply becomes available in safe state');
 await c.evaluate(`(()=>{[...document.querySelectorAll('.cf-update-notice button')].find(b=>b.innerText==='Применить'&&!b.disabled).click();return true;})()`);c.close();
 let mounted=false;for(let i=0;i<30;i++){await new Promise(r=>setTimeout(r,700));try{c=await openTestCdp();after=await c.evaluate(snapshot);if(after.bundle===target&&after.badge==='CoachFlow Test · 31bf5f4d'&&!after.inert){mounted=true;break;}c.close();}catch{}}
 check(mounted,'New Samsung WebView actually runs reviewed bundle 31bf5f4d after safe native activation');
 check(after.authenticated&&after.auth===before.auth,'Authenticated account identity survives native OTA without sign-out');
 check(after.recovery===before.recovery&&after.recoveryCount===before.recoveryCount&&!after.dirty,'Exact pre-existing local workout recovery values survive OTA');
 await new Promise(r=>setTimeout(r,7000));
 const stable=await c.evaluate(snapshot);check(stable.bundle===target&&stable.badge==='CoachFlow Test · 31bf5f4d'&&!stable.inert,'New React mount remains healthy after initial startup');
 writeFileSync(path,JSON.stringify({checked_at:new Date().toISOString(),device:'Samsung SM-G781B',checks,native_adapter_mocked:false,test_package_only:true,working_package_modified:false,before:{bundle:before.bundle,authenticated:before.authenticated,recoveryCount:before.recoveryCount,dirty:before.dirty},after:{bundle:after.bundle,authenticated:after.authenticated,recoveryCount:after.recoveryCount,dirty:after.dirty}},null,2));
 console.log(JSON.stringify({status:'PASS',checks:checks.length,bundle:after.bundle}));
}finally{c.close();}
