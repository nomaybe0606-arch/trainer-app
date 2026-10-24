import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';

const windows = process.platform === 'win32';
const result = windows
  ? spawnSync('cmd.exe', ['/d', '/c', 'gradlew.bat assembleDebug'], { cwd: resolve('android'), stdio: 'inherit' })
  : spawnSync('./gradlew', ['assembleDebug'], { cwd: resolve('android'), stdio: 'inherit' });
if (result.error) console.error(result.error.message);
if (result.status === 0) console.log(`APK: ${resolve('android/app/build/outputs/apk/debug/app-debug.apk')}`);
process.exitCode = result.status ?? 1;
