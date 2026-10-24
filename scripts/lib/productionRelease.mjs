import {readFileSync,existsSync} from 'node:fs';
import {createPublicKey} from 'node:crypto';
import {resolve,sep} from 'node:path';
import {isIP} from 'node:net';
export const PRODUCTION_REF='hcmkxgdavtxeeekvucis';
export function productionConfig(file='release/coachflow-production.example.json'){
 const c=JSON.parse(readFileSync(file,'utf8').replace(/^\uFEFF/,'')),blockers=[];
 for(const [k,v] of Object.entries({applicationId:'com.coachflow.app',supabaseRef:PRODUCTION_REF,environment:'production',channel:'coachflow-production',runtime:'coachflow-cap8-ota1',apiContract:'trial-v1'}))if(c[k]!==v)throw Error('Invalid pinned production field: '+k);
 if(c.enableM35Bridge!==undefined&&typeof c.enableM35Bridge!=='boolean')throw Error('enableM35Bridge must be an explicit boolean');
 if(c.legacyCertificateSha256!=='b994befd4df16fccf5ca0fd3092a3ed6e703a4409b2c6011bf41fc9f79cfe8ed')throw Error('Unreviewed legacy certificate identity');
 if(!Number.isSafeInteger(c.versionCode)||c.versionCode<=1)throw Error('versionCode must exceed installed legacy version 1');
 try{const u=new URL(c.otaManifestUrl),host=u.hostname.replace(/^\[|\]$/g,'').replace(/\.$/,'');if(!host.includes('.')||isIP(host)||/(^|\.)example\.(com|org|net)$/.test(host)||u.protocol!=='https:'||u.username||u.password||u.search||u.hash||!u.pathname.endsWith('/channels/coachflow-production.json')||['localhost','127.0.0.1','::1'].includes(u.hostname)||/\.(invalid|test|example|localhost|local)$/.test(host))throw Error();}catch{blockers.push('Select a real separate production HTTPS manifest URL');}
 let publicKey=null;
 if(!c.otaPublicKeyPath||!existsSync(c.otaPublicKeyPath))blockers.push('Provide a durable production OTA RSA public key and backed-up private key');
 else{publicKey=readFileSync(c.otaPublicKeyPath,'utf8');if(publicKey.includes('PRIVATE KEY'))throw Error('Expected public key only');const key=createPublicKey(publicKey);if(key.asymmetricKeyType!=='rsa'||key.asymmetricKeyDetails.modulusLength<3072)throw Error('Production OTA requires RSA >=3072');const test='output/android-ota/keys/test-ota-public.pem';if(existsSync(test)&&createPublicKey(readFileSync(test)).export({type:'spki',format:'der'}).equals(key.export({type:'spki',format:'der'})))throw Error('Test OTA key cannot be used for production');}
 return {config:c,publicKey,blockers};
}
export function apkBlockers(c){const b=[];if(c.otaOriginApproved!==true)b.push('Approve the production HTTPS OTA address before pinning it in an APK');if(c.independentKeyBackupVerified!==true)b.push('Verify an independent key backup and recovery-phrase custody');if(c.signingStrategyApproved!==true)b.push('Approve Android certificate continuity and release key custody strategy');if(!c.androidKeystorePath||!existsSync(c.androidKeystorePath)||!c.androidKeyAlias)b.push('Provide a backed-up Android signing keystore and alias');for(const name of [c.androidStorePasswordEnv,c.androidKeyPasswordEnv])if(!/^[A-Z][A-Z0-9_]+$/.test(name??'')||!process.env[name])b.push('Supply signing credential through named process environment only');return [...new Set(b)];}
export const projectPath=p=>resolve(p);

export function productionOutput(args=process.argv){const requested=args.find(a=>a.startsWith('--out-dir='))?.slice(10);const root=resolve('output'),dir=resolve(requested??'output/release-preflight-20261015/production');if(!dir.startsWith(root+sep))throw Error('Production preparation output must be a child of project output');return dir;}
