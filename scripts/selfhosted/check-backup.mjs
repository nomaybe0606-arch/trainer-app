import assert from 'node:assert/strict';
import {readFile,mkdtemp,unlink,rmdir} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {decryptFile,readKey,fileHash} from '../timeweb/archive.mjs';
export async function checkBackup(directory,keyFile){
 directory=resolve(directory);const key=await readKey(keyFile),envelope=JSON.parse(await readFile(join(directory,'package.json'),'utf8'));
 assert.equal(envelope.format,'coachflow-transfer/v1');assert.equal(await fileHash(join(directory,'manifest.json.aes')),envelope.manifestSha256);
 const temp=await mkdtemp(join(directory,'.integrity-')),plain=join(temp,'manifest.json');
 try{
  await decryptFile(join(directory,'manifest.json.aes'),plain,key);
  const manifest=JSON.parse(await readFile(plain,'utf8'));assert.equal(manifest.id,envelope.id);assert.deepEqual(manifest.files,envelope.files);
  for(const[name,hash]of Object.entries(manifest.files)){assert.match(name,/^[a-z-]+\.(?:dump|sql|tar|json)\.aes$/);assert.equal(await fileHash(join(directory,name)),hash);}
  return{verified:true,id:manifest.id,encryptedFiles:Object.keys(manifest.files).length+1,authenticatedManifest:true,schemaVersion:manifest.state.migrations.length};
 }finally{await unlink(plain).catch(()=>{});await rmdir(temp).catch(()=>{});}
}
if(process.argv[1]&&resolve(process.argv[1])===resolve(import.meta.filename))console.log(JSON.stringify(await checkBackup(process.argv[2],process.env.COACHFLOW_BACKUP_KEY_FILE),null,2));
