import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {mkdir,readFile,writeFile,mkdtemp} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import {retainWebRelease,assetReferences} from './retain-web-release.mjs';
const out=resolve('output/stage11c');await mkdir(out,{recursive:true});
const dist=resolve('dist');const manifest=JSON.parse(await readFile(join(dist,'web-release-assets.json'),'utf8'));
assert(manifest.releases.length>=2,'Build must retain prior assets');
const current=manifest.releases[0],prior=manifest.releases[1];assert(current.assets.length>=60&&prior.assets.length>=60);
const hash=buffer=>createHash('sha256').update(buffer).digest('hex');
for(const r of manifest.releases)for(const asset of r.assets){const body=await readFile(join(dist,asset.path.slice(1)));assert.equal(hash(body),asset.sha256);assert.equal(body.length,asset.bytes);}
assert(assetReferences('import("./SettingsScreen-test.js");"assets/style-a.css";url(/assets/inter-abc.woff2)').length===3);
const oldShell=await (await fetch('https://coachmode.ru/app',{cache:'no-store',redirect:'error'})).text();
const oldEntry=assetReferences(oldShell).find(v=>v.endsWith('.js'));assert(prior.assets.some(a=>a.path===oldEntry),'Live old entry is retained');
let older=true,missing=false,servedVersion=prior.buildId;
const requests=[];
const types={js:'text/javascript',css:'text/css',json:'application/json',woff2:'font/woff2',html:'text/html',png:'image/png',svg:'image/svg+xml'};
const srv=createServer(async(req,res)=>{try{const path=new URL(req.url,'http://127.0.0.1').pathname;requests.push(path);res.setHeader('Cache-Control','no-store');if(path==='/app-version.json'){res.setHeader('Content-Type','application/json');return res.end(JSON.stringify({app:'coachflow',buildId:servedVersion}));}if(path==='/app'||path==='/'){res.setHeader('Content-Type','text/html');return res.end(older?oldShell:await readFile(join(dist,'index.html')));}if(missing&&path===oldEntry){res.setHeader('Content-Type','text/html');return res.end('<!doctype html>Missing old asset');}const full=resolve(dist,path.slice(1));assert(full.startsWith(dist));const body=await readFile(full);res.setHeader('Content-Type',types[path.split('.').at(-1)]||'application/octet-stream');res.end(body);}catch{res.statusCode=404;res.end();}});
await new Promise(r=>srv.listen(0,'127.0.0.1',r));const origin=`http://127.0.0.1:${srv.address().port}`;
const {chromium}=await import(pathToFileURL(join(process.env.USERPROFILE,'.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs')).href);
const browser=await chromium.launch({executablePath:'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',headless:true,args:['--disable-gpu']});
try{
  const context=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true});await context.route('**/*',route=>route.request().url().startsWith(origin)?route.continue():route.abort());
  const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto(origin+'/app',{waitUntil:'domcontentloaded'});await page.waitForFunction(()=>document.querySelector('input[type=email]'),{timeout:30000});
  // Keep the old document open while the server atomically swaps to new HTML.
  older=false;servedVersion=current.buildId;const legacy=prior.assets.filter(a=>/\/(?:ClientsScreen|SettingsScreen|WorkoutBuilder|ProgressionView|ClientProfile)-[^/]+\.js$/.test(a.path));assert.equal(legacy.length,5);
  for(const a of legacy){await page.evaluate(async path=>{const mod=await import(path);if(!('default' in mod))throw Error('Lazy component missing default export');},a.path);}
  assert.equal(errors.length,0);assert(legacy.every(a=>requests.includes(a.path)));console.log('PASS: existing 11B document imports five real lazy sections after 11C shell swap');
  // Same browsing context, exact local draft and unrelated session bytes across update.
  const raw=JSON.stringify({dirty:true,exercises:[{weight:88}]});await page.evaluate(raw=>{localStorage.setItem('coachflowWorkoutRecovery:test:workout',raw);sessionStorage.setItem('coachflowDraftPointer:test','test-pointer');},raw);
  await page.goto(origin+'/app?cm_update=stage11c-regression',{waitUntil:'domcontentloaded'});await page.waitForFunction(()=>document.querySelector('input[type=email]'),{timeout:30000});
  const state=await page.evaluate(()=>({draft:localStorage.getItem('coachflowWorkoutRecovery:test:workout'),pointer:sessionStorage.getItem('coachflowDraftPointer:test')}));assert.deepEqual(state,{draft:raw,pointer:'test-pointer'});console.log('PASS: fresh same-origin navigation preserves exact local draft and tab pointer');
  await context.close();
  // Run the next release path from a real prior manifest, then simulate a missing file.
  const newDist=await mkdtemp(join(out,'next-'));await mkdir(join(newDist,'assets'));await writeFile(join(newDist,'app-version.json'),JSON.stringify({app:'coachflow',buildId:'future-build-regression'}));await writeFile(join(newDist,'assets','index-future.js'),'export const example=1;');
  const result=await retainWebRelease({dist:newDist,origin});assert.equal(result.releases.length,manifest.releases.length+1);for(const r of manifest.releases)for(const a of r.assets)assert.equal(hash(await readFile(join(newDist,a.path.slice(1)))),a.sha256);
  console.log('PASS: next deployment retains every prior manifest asset exactly');
  const badDist=await mkdtemp(join(out,'failure-'));await mkdir(join(badDist,'assets'));await writeFile(join(badDist,'app-version.json'),JSON.stringify({app:'coachflow',buildId:'broken-build-regression'}));await writeFile(join(badDist,'assets','index-future.js'),'export const example=1;');missing=true;
  await assert.rejects(retainWebRelease({dist:badDist,origin}),/Missing or wrong MIME/);console.log('PASS: missing old JS / HTML fallback aborts build');
  await writeFile(join(out,'retention-result.json'),JSON.stringify({status:'PASS',currentBuild:current.buildId,priorBuild:prior.buildId,priorFiles:prior.assets.length,currentFiles:current.assets.length,legacyModules:legacy.map(a=>a.path),oldShellAfterSwitch:true,exactDraft:true,secondGeneration:true,missingAssetFails:true,realProductionWrites:0},null,2));
}finally{await browser.close();await new Promise(r=>srv.close(r));}