import { loadEntitlement } from './entitlements';
import { LiveUpdate } from '@capawesome/capacitor-live-update';
import { getNativeRuntime, type NativeRuntime } from './nativeRuntime';
import { acquireUpdateLock, releaseUpdateLock } from './updateSafety';
export interface OtaRelease {
  format: 1; applicationId: string; environment: string; channel: string; supabaseRef: string;
  runtime: string; apiContract: 'trial-v1'; minVersionCode: number; maxVersionCode: number;
  bundleId: string; sequence: number; url: string; checksum: string; signature: string;
}
interface SignedRelease { payload: string; signature: string }
const bytes=(s:string)=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
export async function verifyOtaRelease(envelope: SignedRelease, shell: NativeRuntime): Promise<OtaRelease> {
  if(typeof envelope.payload!=='string'||envelope.payload.length>24000||typeof envelope.signature!=='string')throw new Error('Некорректный OTA-манифест');
  const der=bytes(shell.publicKey.replace(/-----[^-]+-----|\s/g,''));
  const key=await crypto.subtle.importKey('spki',der,{name:'RSASSA-PKCS1-v1_5',hash:'SHA-256'},false,['verify']);
  const payload=bytes(envelope.payload);
  if(!await crypto.subtle.verify('RSASSA-PKCS1-v1_5',key,bytes(envelope.signature),payload))throw new Error('Подпись OTA-манифеста недействительна');
  const r=JSON.parse(new TextDecoder().decode(payload)) as OtaRelease;
  const origin=new URL(shell.manifestUrl).origin;
  if(r.format!==1||r.applicationId!==shell.applicationId||r.environment!==shell.environment||r.channel!==shell.channel
    || r.supabaseRef!==shell.supabaseRef||r.runtime!==shell.runtime||r.apiContract!=='trial-v1'
    || !Number.isSafeInteger(r.minVersionCode)||!Number.isSafeInteger(r.maxVersionCode)
    || shell.versionCode<r.minVersionCode||shell.versionCode>r.maxVersionCode
    || !Number.isSafeInteger(r.sequence)||r.sequence<1||!/^cf-[a-zA-Z0-9-]{8,90}$/.test(r.bundleId)
    || !/^[a-f0-9]{64}$/.test(r.checksum)||typeof r.signature!=='string'||r.signature.length<256||r.signature.length>2048||! /^[A-Za-z0-9+/]+={0,2}$/.test(r.signature)
    || new URL(r.url).protocol!=='https:'||new URL(r.url).origin!==origin)throw new Error('OTA несовместимо с этой оболочкой/каналом');
  return r;
}
const stateKey='coachflowNativeOta:v1';
const readState=():{sequence?:number;bundleId?:string}=>{try{return JSON.parse(localStorage.getItem(stateKey)??'{}');}catch{return {};}};
export async function checkNativeRelease() {
  const shell=getNativeRuntime();if(!shell?.manifestUrl||shell.otaEnabled===false)return null;
  if(new URL(shell.manifestUrl).protocol!=='https:')throw new Error('OTA требует HTTPS');
  const response=await fetch(shell.manifestUrl,{cache:'no-store',credentials:'omit',redirect:'error',signal:AbortSignal.timeout(12000)});
  if(response.status===204||response.status===404)return null;
  if(!response.ok||!response.headers.get('content-type')?.includes('application/json'))throw new Error('OTA-манифест недоступен');
  const r=await verifyOtaRelease(await response.json(),shell);
  const {bundleId}=await LiveUpdate.getCurrentBundle();
  const blocked=await LiveUpdate.getBlockedBundles();
  if(blocked.bundleIds.includes(r.bundleId))return null;
  const state=readState();
  if(r.bundleId===bundleId||r.sequence<=(state.sequence??0))return null;
  return r;
}
export async function downloadNativeRelease(release: OtaRelease) {
  if(getNativeRuntime()?.otaEnabled===false)throw new Error('В этой версии обновления устанавливаются новым APK.');
  const recordKey='coachflowOtaDownload:'+release.bundleId;
  const cached=await LiveUpdate.getDownloadedBundles();
  if(cached.bundleIds.includes(release.bundleId)){
    if(localStorage.getItem(recordKey)===release.checksum)return;
    throw new Error('Идентификатор обновления уже использован с другим содержимым.');
  }
  localStorage.setItem(recordKey,release.checksum);
  // downloadBundle verifies RSA over the ZIP before unpacking and moving it into place.
  await LiveUpdate.downloadBundle({bundleId:release.bundleId,url:release.url,artifactType:'zip',checksum:release.checksum,signature:release.signature});
}
export async function applyNativeRelease(release: OtaRelease,isSafe:()=>boolean) {
  if(getNativeRuntime()?.otaEnabled===false)throw new Error('В этой версии обновления устанавливаются новым APK.');
  // Re-negotiate the live server contract before taking the lock. The lock then
  // rechecks all activity, so work begun during this probe prevents activation.
  const rights=await loadEntitlement();
  if(!rights)throw new Error('Для применения этого обновления требуется обновление сервера. Текущая версия и данные сохранены.');
  if(!['free','pro'].includes(rights.plan)||!rights.server_now||!rights.trainer_id)throw new Error('Несовместимый контракт прав сервера.');
  if(!acquireUpdateLock(isSafe))throw new Error('Сохраните изменения и завершите тренировку перед обновлением.');
  let previous: string|null=null;
  try {
    previous=(await LiveUpdate.getCurrentBundle()).bundleId;
    const shell=getNativeRuntime();
    if(!shell||release.channel!==shell.channel||release.environment!==shell.environment)throw new Error('OTA-окружение изменилось');
    await LiveUpdate.setNextBundle({bundleId:release.bundleId});
    localStorage.setItem(stateKey,JSON.stringify({sequence:release.sequence,bundleId:release.bundleId}));
    await LiveUpdate.reload();
    // The lock lasts until the new JavaScript context is mounted.
  } catch(error) {
    try { await LiveUpdate.setNextBundle({bundleId:previous}); releaseUpdateLock(); }
    catch { throw new Error('Не удалось отменить переключение. Перезапустите приложение; новые изменения временно запрещены.'); }
    throw error;
  }
}
