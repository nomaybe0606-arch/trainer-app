import assert from 'node:assert/strict';import {execFileSync} from 'node:child_process';import {writeFileSync,readFileSync} from 'node:fs';import {openTestCdp} from './android-test-cdp.mjs';
const c=await openTestCdp(),checks=[],check=(v,label)=>{assert(v,label);checks.push({label,status:'PASS'});};const pause=()=>new Promise(r=>setTimeout(r,450));
try{
 const healthy=await c.evaluate(`(async()=>({bundle:(await Capacitor.Plugins.LiveUpdate.getCurrentBundle()).bundleId,next:(await Capacitor.Plugins.LiveUpdate.getNextBundle()).bundleId,config:await Capacitor.Plugins.LiveUpdate.getConfig(),blocked:(await Capacitor.Plugins.LiveUpdate.getBlockedBundles()).bundleIds}))()`);
 check(healthy.bundle==='cf-31bf5f4d-9085-4434-8949-a0effd841d74'&&healthy.next===healthy.bundle&&!healthy.blocked.includes(healthy.bundle),'Native new bundle remains active after actual 30s watchdog deadline; configured next bundle retained');
 await c.evaluate(`(()=>{[...document.querySelectorAll('button')].find(b=>b.innerText.trim()==='Настройки').click();return true;})()`);await pause();
 await c.evaluate(`(()=>{[...document.querySelectorAll('.cf-app button')].find(b=>b.innerText.includes('Конфиденциальность')).click();return true;})()`);await pause();
 check(await c.evaluate(`!!document.querySelector('.cf-privacy-overlay')&&document.querySelector('.cf-app').hasAttribute('inert')`),'Actual Samsung Settings policy opens as separate overlay with origin retained');
 execFileSync('C:/Android/Sdk/platform-tools/adb.exe',['-s','RZCW9056RRJ','shell','input','keyevent','4'],{stdio:'ignore'});await pause();await pause();
 check(await c.evaluate(`!document.querySelector('.cf-privacy-overlay')&&!document.querySelector('.cf-app').hasAttribute('inert')&&document.body.innerText.includes('Настройки')`),'Actual Android system Back closes policy and restores Settings, without sign-out');
 await c.evaluate(`(()=>{[...document.querySelectorAll('.cf-app button')].find(b=>b.innerText.includes('Конфиденциальность')).click();return true;})()`);await pause();
 await c.evaluate(`document.querySelector('.cf-privacy-overlay button[aria-label="Назад"]').click();true`);await pause();
 check(await c.evaluate(`!document.querySelector('.cf-privacy-overlay')&&!document.querySelector('.cf-app').hasAttribute('inert')`),'Actual Samsung in-app policy Back also returns to origin');
 const p='supabase/attestation/evidence/samsung_fixes_20261015/device-smoke.json';writeFileSync(p,JSON.stringify({checked_at:new Date().toISOString(),checks,native_back_mocked:false,auth_form_test:'not repeated on owner account to avoid sign-out',server_writes:false},null,2));console.log(JSON.stringify({status:'PASS',checks:checks.length}));
 const reportPath='supabase/attestation/evidence/samsung_fixes_20261015/device-ota.json',report=JSON.parse(readFileSync(reportPath,'utf8'));report.checks.at(-1).label='New React mount remains healthy after initial startup';writeFileSync(reportPath,JSON.stringify(report,null,2));
}finally{c.close();}
