import {execFileSync} from 'node:child_process';
import {readFileSync,writeFileSync,existsSync,mkdirSync,copyFileSync} from 'node:fs';
import {generateKeyPairSync,randomBytes,createHash} from 'node:crypto';
import {resolve} from 'node:path';
import {identityGate,apiKeys,BASE,TARGET} from './pro-trial-hosted-tools.mjs';

const directory=resolve('output/android-ota');mkdirSync(directory+'/keys',{recursive:true});
const label=process.argv[2]??'baseline';
if(!/^[a-zA-Z0-9-]{1,40}$/.test(label))throw new Error('Invalid local build label');
identityGate();const {anon}=apiKeys();
const privatePath=directory+'/keys/test-ota-private.pem',publicPath=directory+'/keys/test-ota-public.pem';
if(!existsSync(privatePath)){
 const pair=generateKeyPairSync('rsa',{modulusLength:3072,publicKeyEncoding:{type:'spki',format:'pem'},privateKeyEncoding:{type:'pkcs8',format:'pem'}});
 writeFileSync(privatePath,pair.privateKey,{mode:0o600});writeFileSync(publicPath,pair.publicKey);
}
const pfx=directory+'/keys/test-https.p12',passwordFile=directory+'/keys/test-https-password';
const javaHome='C:/Program Files/Eclipse Adoptium/jdk-21.0.12.101-hotspot';
if(!existsSync(pfx)){
 const password=randomBytes(24).toString('base64url');writeFileSync(passwordFile,password,{mode:0o600});
 const keyEnv={...process.env,COACHFLOW_NEW_TEST_TLS_PASSWORD:password};
 execFileSync(javaHome+'/bin/keytool.exe',['-genkeypair','-alias','coachflow-ota-test','-keyalg','RSA','-keysize','2048','-dname','CN=CoachFlow Local OTA Test','-validity','180','-ext','SAN=ip:127.0.0.1,dns:localhost','-ext','bc:c=ca:true','-ext','KU=digitalSignature,keyEncipherment,keyCertSign','-ext','EKU=serverAuth','-storetype','PKCS12','-keystore',pfx,'-storepass:env','COACHFLOW_NEW_TEST_TLS_PASSWORD','-noprompt'],{env:keyEnv,windowsHide:true,stdio:['ignore','ignore','pipe']});
 execFileSync(javaHome+'/bin/keytool.exe',['-exportcert','-rfc','-alias','coachflow-ota-test','-keystore',pfx,'-storepass:env','COACHFLOW_NEW_TEST_TLS_PASSWORD','-file',directory+'/keys/test-https-public.pem'],{env:keyEnv,windowsHide:true,stdio:['ignore','ignore','pipe']});
}
copyFileSync(directory+'/keys/test-https-public.pem','android/app/src/trialTest/res/raw/ota_test_ca.pem');
const publicKey=readFileSync(publicPath,'utf8');copyFileSync(publicPath,'android/app/src/trialTest/res/raw/coachflow_ota_public.pem');
const webDir=`output/android-ota/web/${label}`;
const env={...process.env,VITE_DATA_PROVIDER:'supabase',VITE_COACHFLOW_PROFILE:'test',VITE_SUPABASE_URL:BASE,VITE_SUPABASE_ANON_KEY:anon,VITE_WEB_APP_URL:'https://127.0.0.1:48761/auth',COACHFLOW_ANDROID_PROFILE:'test',COACHFLOW_ANDROID_WEB_DIR:webDir,COACHFLOW_OTA_PUBLIC_KEY_PATH:publicPath};
execFileSync(process.execPath,['node_modules/vite/bin/vite.js','build','--outDir',webDir,'--emptyOutDir'],{env,windowsHide:true,stdio:'inherit'});
if(process.argv.includes('--web-only')){console.log('Test web bundle: '+resolve(webDir));process.exit(0);}
// An OTA cannot replace this APK asset; it pins the native environment and key.
execFileSync(process.execPath,['node_modules/@capacitor/cli/bin/capacitor','sync','android'],{env,windowsHide:true,stdio:'inherit'});
writeFileSync('android/app/src/main/assets/coachflow-native.json',JSON.stringify({applicationId:'com.coachflow.app.test',environment:'test',supabaseRef:TARGET,runtime:'coachflow-cap8-ota1',channel:'coachflow-test',publicKey,manifestUrl:'https://127.0.0.1:48761/channels/coachflow-test.json'}));
const version=process.argv.find(v=>v.startsWith('--version-code='))?.split('=')[1]??'2';if(!/^\d{1,6}$/.test(version)||Number(version)<2)throw new Error('Invalid versionCode');
execFileSync('cmd.exe',['/d','/c',`gradlew.bat assembleTrialTestDebug --offline --console=plain -PcoachflowVersionCode=${version}`],{cwd:resolve('android'),env,windowsHide:true,stdio:'inherit'});
const from='android/app/build/outputs/apk/trialTest/debug/app-trialTest-debug.apk',to=directory+`/CoachFlow-Test-${label}-v${version}.apk`;
copyFileSync(from,to);const sha256=createHash('sha256').update(readFileSync(to)).digest('hex');
writeFileSync(to+'.json',JSON.stringify({file:to,sha256,profile:'test',applicationId:'com.coachflow.app.test',supabaseRef:TARGET,versionCode:Number(version),cloudRequired:false},null,2));
console.log(JSON.stringify({test_apk:to,sha256}));
