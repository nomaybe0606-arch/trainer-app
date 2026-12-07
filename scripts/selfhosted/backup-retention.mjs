import {readdir,readFile,realpath,rm,stat} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {checkBackup} from './check-backup.mjs';

export function archiveTime(name){
 const m=/^scheduled-(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$/.exec(name);
 if(!m)return null;
 const iso=`${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}Z`,time=Date.parse(iso);
 return Number.isFinite(time)&&new Date(time).toISOString().slice(0,19)===iso.slice(0,19)?time:null;
}
export function retentionPlan(entries,anchorName){
 const dated=entries.map(name=>({name,time:archiveTime(name)})).filter(e=>e.time!==null).sort((a,b)=>b.time-a.time);
 const anchor=dated.find(e=>e.name===anchorName),keep=new Set(anchor?[anchor.name]:[]);
 const week=t=>{const d=new Date(t);d.setUTCHours(0,0,0,0);d.setUTCDate(d.getUTCDate()-((d.getUTCDay()+6)%7));return d.toISOString().slice(0,10);};
 for(const [limit,key]of [[7,t=>new Date(t).toISOString().slice(0,10)],[4,week],[3,t=>new Date(t).toISOString().slice(0,7)]]){
  const seen=new Set();for(const e of dated){const k=key(e.time);if(!seen.has(k)&&seen.size<limit){seen.add(k);keep.add(e.name);}}
 }
 // No verified off-host restore anchor => no deletion, regardless of age.
 return {keep:dated.filter(e=>keep.has(e.name)).map(e=>e.name),remove:anchor?dated.filter(e=>!keep.has(e.name)&&e.time<anchor.time-7*86400000).map(e=>e.name):[],unclassified:entries.filter(n=>archiveTime(n)===null)};
}
export function validAnchor(envelope,offsite,restored){
 return envelope?.format==='coachflow-transfer/v1'&&[offsite,restored].every(p=>p?.packageId===envelope.id&&p.manifestSha256===envelope.manifestSha256)&&offsite.offsiteVerified===true&&restored.restoreVerified===true;
}

export async function pruneBackups(stack,{apply=false}={}){
 if(apply&&(process.platform!=='linux'||process.env.COACHMODE_BACKUP_LOCK_HELD!=='1'))throw Error('Pruning requires the serialized Linux backup job');
 if(resolve(stack)!=='/opt/coachmode/production-ready')throw Error('Explicit production directory required');
 const root=await realpath(join(stack,'backups')),entries=await readdir(root,{withFileTypes:true}),names=entries.filter(e=>e.isDirectory()&&!e.isSymbolicLink()).map(e=>e.name);
 const anchors=[];
 for(const name of names.filter(n=>archiveTime(n)!==null)){
  try{
   const envelope=JSON.parse(await readFile(join(root,name,'package.json'),'utf8'));
   const offsite=JSON.parse(await readFile(join(root,name,'offsite-proof.json'),'utf8'));
   const restored=JSON.parse(await readFile(join(root,name,'restore-proof.json'),'utf8'));
   if(validAnchor(envelope,offsite,restored))anchors.push(name);
  }catch(e){if(!['ENOENT'].includes(e.code)&&!(e instanceof SyntaxError))throw e;}
 }
 anchors.sort((a,b)=>archiveTime(b)-archiveTime(a));const anchor=anchors[0];
 if(anchor)await checkBackup(join(root,anchor),process.env.COACHFLOW_BACKUP_KEY_FILE);
 const plan=retentionPlan(names,anchor);
 const removed=[];
 for(const name of plan.remove){
  const directory=join(root,name);
  if(await realpath(directory)!==directory||!(await stat(directory)).isDirectory())throw Error('Unsafe archive path');
  await checkBackup(directory,process.env.COACHFLOW_BACKUP_KEY_FILE);
  if(apply){await rm(directory,{recursive:true});removed.push(name);}
 }
 return {policy:'7 daily / 4 weekly / 3 monthly; pre-cutover and unknown entries untouched',anchor:anchor??null,apply,...plan,removed};
}
if(process.argv[1]&&resolve(process.argv[1])===resolve(import.meta.filename))console.log(JSON.stringify(await pruneBackups(process.env.COACHFLOW_STACK,{apply:process.argv.includes('--apply')}),null,2));
