/// <reference types="@capawesome/capacitor-live-update" />
import type { CapacitorConfig } from '@capacitor/cli';
import { readFileSync } from 'node:fs';
const testing=process.env.COACHFLOW_ANDROID_PROFILE==='test';
const keyPath=process.env.COACHFLOW_OTA_PUBLIC_KEY_PATH;
const publicKey=keyPath?readFileSync(keyPath,'utf8'):undefined;
const config: CapacitorConfig = {
  appId: testing?'com.coachflow.app.test':'com.coachflow.app',
  appName: testing?'CoachMate Test':'CoachMate',
  webDir: process.env.COACHFLOW_ANDROID_WEB_DIR || 'dist',
  server: { hostname:'localhost',androidScheme:'https' },
  plugins:{SystemBars:{insetsHandling:'css'},LiveUpdate:{
    autoUpdateStrategy:'none',autoBlockRolledBackBundles:true,autoDeleteBundles:false,
    readyTimeout:30000,publicKey,defaultChannel:testing?'coachflow-test':'coachflow-production',
  }},
};
export default config;
