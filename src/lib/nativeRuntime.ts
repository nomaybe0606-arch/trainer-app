import { Capacitor, registerPlugin } from '@capacitor/core';
import { LiveUpdate } from '@capawesome/capacitor-live-update';
import { supabaseEnvironmentId } from './deploymentIdentity';
export interface NativeRuntime {
  applicationId: string; environment: 'test'|'production'; supabaseRef: string;
  runtime: string; channel: string; versionCode: number; publicKey: string; manifestUrl: string;
  otaEnabled?: boolean;
}
const Shell = registerPlugin<{getRuntime():Promise<NativeRuntime>}>('CoachFlowShell');
let runtime: NativeRuntime | null = null;
export const getNativeRuntime = () => runtime;
export async function prepareNativeRuntime() {
  if (!Capacitor.isNativePlatform()) return;
  const value=await Shell.getRuntime();
  const expected=import.meta.env.VITE_COACHFLOW_PROFILE === 'test' ? 'test' : 'production';
  const expectedId=expected==='test'?'com.coachflow.app.test':'com.coachflow.app';
  const ref=supabaseEnvironmentId(import.meta.env.VITE_SUPABASE_URL,import.meta.env.VITE_SUPABASE_PROJECT_ID);
  if(value.applicationId!==expectedId || value.environment!==expected || value.supabaseRef!==ref
    || value.runtime!=='coachflow-cap8-ota1' || !value.publicKey.includes('BEGIN PUBLIC KEY')) {
    throw new Error('Сборка несовместима с Android-оболочкой или окружением данных.');
  }
  if (value.otaEnabled !== false) {
    const config=await LiveUpdate.getConfig();
    if(config.autoUpdateStrategy!=='none') throw new Error('Автоматическое применение OTA должно быть отключено.');
  }
  runtime=value;
}
let readyPromise: Promise<unknown> | null = null;
export async function markNativeReady() {
  if (runtime && runtime.otaEnabled !== false) return readyPromise ??= LiveUpdate.ready();
}
