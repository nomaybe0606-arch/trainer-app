import {createCipheriv,createDecipheriv,randomBytes,createHash} from 'node:crypto';
import {createReadStream,createWriteStream} from 'node:fs';
import {readFile,open,stat} from 'node:fs/promises';
import {pipeline} from 'node:stream/promises';
const magic=Buffer.from('CFBK1');
export const sha256=bytes=>createHash('sha256').update(bytes).digest('hex');
export async function fileHash(path){const hash=createHash('sha256');for await(const chunk of createReadStream(path))hash.update(chunk);return hash.digest('hex');}
export async function readKey(path){if(!path)throw Error('COACHFLOW_BACKUP_KEY_FILE required');const bytes=await readFile(path),key=bytes.length===32?bytes:Buffer.from(bytes.toString().trim(),'hex');if(key.length!==32)throw Error('Backup key must be 32 bytes or 64 hex characters');return key;}
export async function encryptFile(source,target,key){
 const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',key,iv),header=Buffer.concat([magic,iv]);cipher.setAAD(header);
 const file=await open(target,'wx',0o600);await file.write(header);await file.close();
 await pipeline(createReadStream(source),cipher,createWriteStream(target,{flags:'a'}));
 const tail=await open(target,'a');try{await tail.write(cipher.getAuthTag());}finally{await tail.close();}
}
export async function decryptFile(source,target,key){
 const length=(await stat(source)).size;if(length<33)throw Error('Invalid encrypted archive');
 const file=await open(source,'r'),header=Buffer.alloc(17),tag=Buffer.alloc(16);
 try{await file.read(header,0,17,0);await file.read(tag,0,16,length-16);}finally{await file.close();}
 if(!header.subarray(0,5).equals(magic))throw Error('Invalid backup format');
 const decipher=createDecipheriv('aes-256-gcm',key,header.subarray(5));decipher.setAAD(header);decipher.setAuthTag(tag);
 await pipeline(createReadStream(source,{start:17,end:length-17}),decipher,createWriteStream(target,{flags:'wx',mode:0o600}));
}
