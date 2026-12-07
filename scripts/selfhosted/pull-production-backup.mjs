import {execFileSync} from 'node:child_process';
import {mkdir,writeFile,open,stat} from 'node:fs/promises';
import {createReadStream} from 'node:fs';
import {Writable} from 'node:stream';
import {pipeline} from 'node:stream/promises';
import {createDecipheriv} from 'node:crypto';
import assert from 'node:assert/strict';
import {resolve,join} from 'node:path';
import {fileHash} from '../timeweb/archive.mjs';
import {archiveTime} from './backup-retention.mjs';

const ssh='C:/Program Files/Git/usr/bin/ssh.exe',scp='C:/Program Files/Git/usr/bin/scp.exe';
const options=['-i','C:/Dev/ssh/timeweb_coachflow','-o','BatchMode=yes','-o','StrictHostKeyChecking=yes','-o','HostKeyAlgorithms=ssh-ed25519'];
const env={...process.env,SSH_AUTH_SOCK:'/tmp/coachmode-beget-agent.sock'},host='root@85.198.103.95';
const quote=s=>"'"+s.replaceAll("'","'\\''")+"'";
const remote=(code,input)=>execFileSync(ssh,['-T',...options,host,'python3 -c '+quote(code)],{env,input,windowsHide:true,stdio:['pipe','pipe','pipe'],maxBuffer:4e6}).toString().trim();
const root='/opt/coachmode/production-ready/backups';
let name=process.argv[2];
if(!name||name==='latest')name=remote(`from pathlib import Path; import re; p=Path('${root}'); print(sorted(x.name for x in p.iterdir() if x.is_dir() and not x.is_symlink() and re.fullmatch(r'scheduled-[0-9]{8}T[0-9]{6}Z',x.name) and (x/'package.json').is_file())[-1])`);
if(archiveTime(name)===null)throw Error('Use latest or an exact scheduled-YYYYMMDDTHHMMSSZ archive name');
const base=resolve(process.env.COACHMODE_OFFSITE_DIRECTORY??'output/production-cutover-20261207/offsite'),directory=join(base,name);await mkdir(directory,{recursive:true});
const envelope=JSON.parse(remote(`from pathlib import Path; print(Path('${root}/${name}/package.json').read_text())`));
if(envelope.format!=='coachflow-transfer/v1'||!/^[a-f0-9]{64}$/.test(envelope.manifestSha256))throw Error('Unexpected package');
const files=['manifest.json.aes',...Object.keys(envelope.files)];
if(!files.every(f=>/^[a-z-]+\.(?:dump|sql|tar|json)\.aes$/.test(f)))throw Error('Unsafe archive file name');
const dpapi=resolve(process.env.COACHMODE_BACKUP_KEY_DPAPI??'output/coachflow-ai-beta/activation/private/beget-production-backup-key.dpapi');
const program="$b=[Security.Cryptography.ProtectedData]::Unprotect([IO.File]::ReadAllBytes('"+dpapi.replaceAll("'","''")+"'),$null,[Security.Cryptography.DataProtectionScope]::CurrentUser);[Console]::Write([Convert]::ToBase64String($b))";
const powershell='C:/Users/Владик/.cache/codex-runtimes/codex-primary-runtime/dependencies/native/powershell/pwsh.exe';
const key=Buffer.from(execFileSync(powershell,['-NoProfile','-NonInteractive','-Command',program],{windowsHide:true,stdio:['ignore','pipe','pipe']}).toString(),'base64');
if(key.length!==32)throw Error('Protected backup key unavailable');
try{
 for(const f of files){
  const file=join(directory,f),expected=f==='manifest.json.aes'?envelope.manifestSha256:envelope.files[f];
  try{if(await fileHash(file)!==expected)throw Error('Existing offsite file has a different hash; not overwritten');}
  catch(e){if(e.code!=='ENOENT')throw e;execFileSync(scp,[...options,host+':'+root+'/'+name+'/'+f,file],{env,windowsHide:true,stdio:['ignore','pipe','pipe']});}
  if(await fileHash(file)!==expected)throw Error('Offsite ciphertext checksum mismatch');
  const size=(await stat(file)).size;if(size<33)throw Error('Truncated encrypted file');
  const handle=await open(file,'r'),header=Buffer.alloc(17),tag=Buffer.alloc(16);
  try{await handle.read(header,0,17,0);await handle.read(tag,0,16,size-16);}finally{await handle.close();}
  if(header.subarray(0,5).toString()!=='CFBK1')throw Error('Unexpected encryption format');
  const decipher=createDecipheriv('aes-256-gcm',key,header.subarray(5));decipher.setAAD(header);decipher.setAuthTag(tag);
  const chunks=[];
  await pipeline(createReadStream(file,{start:17,end:size-17}),decipher,new Writable({write(chunk,_encoding,done){if(f==='manifest.json.aes')chunks.push(chunk);else chunk.fill(0);done();}}));
  if(f==='manifest.json.aes'){const manifest=JSON.parse(Buffer.concat(chunks).toString());assert.equal(manifest.id,envelope.id);assert.deepEqual(manifest.files,envelope.files);}
 }
 await writeFile(join(directory,'package.json'),JSON.stringify(envelope,null,2),{flag:'w',mode:0o600});
 const proof={format:'coachmode-offsite-proof/v1',name,packageId:envelope.id,manifestSha256:envelope.manifestSha256,offsiteVerified:true,at:new Date().toISOString()};
 // Only ciphertext leaves the server. The server independently rechecks identity.
 remote(`import json,sys,re; from pathlib import Path; d=json.load(sys.stdin); assert re.fullmatch(r'scheduled-[0-9]{8}T[0-9]{6}Z',d['name']); root=Path('${root}').resolve(); p=root/d['name']; assert p.resolve().parent==root; e=json.loads((p/'package.json').read_text()); assert e['id']==d['packageId'] and e['manifestSha256']==d['manifestSha256']; f=p/'offsite-proof.json'; f.write_text(json.dumps(d)); f.chmod(0o600); print('offsite proof saved')`,JSON.stringify(proof));
 await writeFile(join(directory,'offsite-proof.json'),JSON.stringify(proof,null,2));
 console.log(JSON.stringify({verified:true,name,encryptedFiles:files.length,keyPrinted:false,plaintextFilesWritten:false}));
}finally{key.fill(0);}
