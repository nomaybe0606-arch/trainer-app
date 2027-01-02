// Preserve content-hashed public bundles across atomic static-host deployments.
// Fail the release if the current live asset graph cannot be retained. No credentials.
import { createHash } from 'node:crypto';
import { readFile, readdir, writeFile, mkdir } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { pathToFileURL } from 'node:url';
const ORIGIN='https://coachmode.ru';
const BOOTSTRAP='3c9283c5-d434-4890-bf09-8c14ad084a3d';
const MAX_BYTES=80*1024*1024, MAX_FILE=12*1024*1024, MAX_ASSETS=1200, MAX_RELEASES=12, MAX_AGE=14*86400_000;
const ASSET=/^\/assets\/[A-Za-z0-9_.-]+\.(?:js|css|woff2?|ttf|svg|png|jpe?g|webp|gif|avif|wasm)$/;
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const idOK=id=>typeof id==='string'&&/^[a-zA-Z0-9-]{8,80}$/.test(id);
const assetOK=path=>typeof path==='string'&&ASSET.test(path)&&!path.includes('..');
const mimeOK=(path,mime)=>path.endsWith('.js')?/\b(?:javascript|ecmascript)\b/i.test(mime):path.endsWith('.css')?/text\/css/i.test(mime):!/(?:text\/html|application\/json)/i.test(mime)&&!!mime;
export function assetReferences(text){
  const found=new Set();
  for(const match of text.matchAll(/(?:["'`(=])(?:\.\/|\/assets\/|assets\/)([A-Za-z0-9_.-]+\.(?:js|css|woff2?|ttf|svg|png|jpe?g|webp|gif|avif|wasm))(?=["'`),\s;])/g)){
    const path='/assets/'+match[1];if(assetOK(path))found.add(path);
  }
  return [...found];
}
const assert=(ok,message)=>{if(!ok)throw Error(message)};
function validManifest(m){
  assert(m?.format===1&&idOK(m.currentBuild)&&Array.isArray(m.releases)&&m.releases.length>0&&m.releases.length<=MAX_RELEASES,'Invalid live release manifest');
  assert(m.releases[0].buildId===m.currentBuild,'Live manifest ordering mismatch');
  const ids=new Set(), hashes=new Map();let total=0;
  for(const r of m.releases){
    assert(idOK(r.buildId)&&!ids.has(r.buildId)&&Number.isFinite(r.publishedAt)&&Array.isArray(r.assets)&&r.assets.length>0&&r.assets.length<=MAX_ASSETS,'Invalid release entry');ids.add(r.buildId);
    for(const a of r.assets){assert(assetOK(a.path)&&/^[0-9a-f]{64}$/.test(a.sha256)&&Number.isInteger(a.bytes)&&a.bytes>0&&a.bytes<=MAX_FILE,'Invalid asset entry');const prior=hashes.get(a.path);assert(!prior||prior===a.sha256,'Conflicting immutable path');if(!prior){hashes.set(a.path,a.sha256);total+=a.bytes;}}
  }
  assert(total<=MAX_BYTES&&hashes.size<=MAX_ASSETS,'Retention manifest exceeds bounds');return m;
}
async function snapshot({fetcher,origin,expectedBootstrap=BOOTSTRAP}){
  const get=async path=>{assert(path.startsWith('/')&&!path.startsWith('//'),'Invalid fetch path');return fetcher(new URL(path,origin),{cache:'no-store',redirect:'error',signal:AbortSignal.timeout(25000)});};
  const version=async()=>{const r=await get('/app-version.json');assert(r.ok&&r.headers.get('content-type')?.includes('application/json'),'Live version unavailable');const j=await r.json();assert(j.app==='coachflow'&&idOK(j.buildId),'Invalid live version');return j.buildId;};
  const current=await version();
  const response=await get('/web-release-assets.json');
  let releases, files=new Map(), bytes=0;
  async function fetchAsset(path,expected){assert(assetOK(path),'Unsafe asset path');if(files.has(path)){const item=files.get(path);assert(!expected||expected.sha256===item.sha256,'Asset hash conflict');return item;}
    assert(files.size<MAX_ASSETS,'Too many retained files');const r=await get(path);assert(r.ok&&mimeOK(path,r.headers.get('content-type')||''),`Missing or wrong MIME for ${path}`);
    const length=Number(r.headers.get('content-length'));assert(!length||length<=MAX_FILE,'Asset too large');const data=Buffer.from(await r.arrayBuffer());assert(data.length>0&&data.length<=MAX_FILE,'Invalid asset size');const item={path,sha256:sha(data),bytes:data.length,data};assert(!expected||(item.sha256===expected.sha256&&item.bytes===expected.bytes),`Asset changed: ${path}`);bytes+=data.length;assert(bytes<=MAX_BYTES,'Retained assets exceed bound');files.set(path,item);return item;}
  if(response.ok&&response.headers.get('content-type')?.includes('application/json')){
    const manifest=validManifest(await response.json());assert(manifest.currentBuild===current,'Live release changed during manifest fetch');const now=Date.now();
    releases=manifest.releases.filter((r,i)=>i<3||now-r.publishedAt<=MAX_AGE).slice(0,MAX_RELEASES-1);
    const unique=new Map();for(const r of releases)for(const a of r.assets)unique.set(a.path,a);
    const list=[...unique.values()];for(let i=0;i<list.length;i+=8)await Promise.all(list.slice(i,i+8).map(a=>fetchAsset(a.path,a)));
  }else{
    // One-time bootstrap only while the known live build predates the manifest.
    assert(current===expectedBootstrap&&(response.status===404||response.ok&&response.headers.get('content-type')?.includes('text/html')),'Live release manifest missing; refusing unsafe publish');
    const html=await get('/app');assert(html.ok&&html.headers.get('content-type')?.includes('text/html'),'Live shell unavailable');const queue=assetReferences(await html.text());assert(queue.some(a=>a.endsWith('.js')),'Live entry bundle missing');
    const seen=new Set();while(queue.length){const batch=queue.splice(0,8).filter(a=>!seen.has(a));for(const a of batch)seen.add(a);const loaded=await Promise.all([...new Set(batch)].map(a=>fetchAsset(a)));for(const a of loaded)if(/\.(js|css)$/.test(a.path))for(const dep of assetReferences(a.data.toString('utf8')))if(!seen.has(dep))queue.push(dep);}
    assert([...files.keys()].filter(a=>a.endsWith('.js')).length>=10,'Asset graph seems incomplete');
    releases=[{buildId:current,publishedAt:Date.now(),assets:[...files.values()].map(({path,sha256,bytes})=>({path,sha256,bytes}))}];
  }
  assert(await version()===current,'Live build changed during asset retention; retry build');return {releases,files,bytes};
}
export async function retainWebRelease({dist=resolve('dist'),origin=ORIGIN,fetcher=fetch,expectedBootstrap=BOOTSTRAP}={}){
  const version=JSON.parse(await readFile(resolve(dist,'app-version.json'),'utf8'));assert(version.app==='coachflow'&&idOK(version.buildId),'Invalid local build version');
  const root=resolve(dist,'assets');const own=[];const ownHashes=new Map();
  for(const entry of await readdir(root,{withFileTypes:true})){assert(entry.isFile(),'Unexpected directory in hashed assets');const path='/assets/'+entry.name;assert(assetOK(path),'Unexpected asset: '+path);const data=await readFile(resolve(root,entry.name));const item={path,sha256:sha(data),bytes:data.length};assert(item.bytes>0&&item.bytes<=MAX_FILE,'Local asset too large');own.push(item);ownHashes.set(path,item.sha256);}
  assert(own.some(a=>a.path.endsWith('.js')),'Local JS missing');
  const prior=await snapshot({fetcher,origin,expectedBootstrap});
  const releases=[{buildId:version.buildId,publishedAt:Date.now(),assets:own},...prior.releases.filter(r=>r.buildId!==version.buildId)];
  const manifest=validManifest({format:1,currentBuild:version.buildId,releases});
  for(const item of prior.files.values()){const same=ownHashes.get(item.path);if(same){assert(same===item.sha256,'Immutable asset collision: '+item.path);continue;}const dest=resolve(dist,item.path.slice(1));await mkdir(dirname(dest),{recursive:true});await writeFile(dest,item.data,{flag:'wx'});}
  await writeFile(resolve(dist,'web-release-assets.json'),JSON.stringify(manifest));
  console.log(`PWA retention: ${own.length} new, ${prior.files.size} prior assets, ${releases.length} releases (${(prior.bytes/1024/1024).toFixed(2)} MiB retained)`);return manifest;
}
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url)await retainWebRelease();