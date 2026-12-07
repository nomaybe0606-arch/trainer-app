import {readFile,mkdir,writeFile,copyFile,stat,chmod} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {resolve,dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
export const root=resolve(dirname(fileURLToPath(import.meta.url)),'../..');
export const blobHash=bytes=>createHash('sha1').update(Buffer.from(`blob ${bytes.length}\0`)).update(bytes).digest('hex');
export async function bootstrap(directory,{cache,fetcher=fetch}={}){
 const lock=JSON.parse((await readFile(join(root,'deploy/timeweb/upstream.lock.json'),'utf8')).replace(/^\uFEFF/,''));
 directory=resolve(directory);await mkdir(directory,{recursive:true});
 for(const item of lock.files){
  if(item.path.includes('..')||item.path.startsWith('/'))throw Error('Unsafe upstream path');
  const file=join(directory,item.path);await mkdir(dirname(file),{recursive:true,mode:0o755});
  // Official non-secret SQL/config mounts must be readable by the containers'
  // unprivileged users; active .env and generated keys stay 0600 separately.
  for(let parent=dirname(file);parent!==directory;parent=dirname(parent))await chmod(parent,0o755);
  let bytes;
  try{bytes=await readFile(file);}catch(e){if(e.code!=='ENOENT')throw e;}
  if(bytes){if(blobHash(bytes)!==item.gitBlobSha1)throw Error('Existing file differs from pinned upstream: '+item.path);await chmod(file,0o644);continue;}
  if(cache)bytes=await readFile(join(cache,item.path));
  else{const response=await fetcher(`https://raw.githubusercontent.com/supabase/supabase/${lock.commit}/docker/${item.path}`,{signal:AbortSignal.timeout(30000)});if(!response.ok)throw Error('Upstream download failed: '+item.path);bytes=Buffer.from(await response.arrayBuffer());}
  if(blobHash(bytes)!==item.gitBlobSha1||bytes.length!==item.bytes)throw Error('Pinned upstream integrity mismatch: '+item.path);
  await writeFile(file,bytes,{flag:'wx',mode:0o644});
 }
 for(const name of ['coachflow.compose.yml','coachflow-api.env.example','migration.compose.yml']){
  const source=await readFile(join(root,'deploy/timeweb',name)),to=join(directory,name);
  try{await stat(to);if(!(await readFile(to)).equals(source))throw Error('Existing app configuration differs: '+name);}catch(e){if(e.code!=='ENOENT')throw e;await copyFile(join(root,'deploy/timeweb',name),to);}
 }
 for(const path of ['certs','acme','volumes/storage','volumes/snippets'])await mkdir(join(directory,path),{recursive:true});
 // HTTP-01 files are public and must be readable by the Nginx worker.
 await chmod(join(directory,'acme'),0o755);
 await writeFile(join(directory,'.supabase-version'),`ref=${lock.tag}\n`,{mode:0o600});
 return{directory,commit:lock.commit,files:lock.files.length,postgresImage:lock.postgresImage};
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const directory=process.argv[2]??'deploy/timeweb/runtime';
 console.log(JSON.stringify(await bootstrap(directory,{cache:process.env.COACHFLOW_UPSTREAM_CACHE}),null,2));
}
