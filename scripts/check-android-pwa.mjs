import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { createServer } from 'node:http';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { canRestartWebApp, fetchWebRelease, parseWebRelease } from '../src/lib/webAppUpdate.ts';
import { passwordRecoveryRedirect } from '../src/lib/authRedirect.ts';

const read = path => readFile(new URL(`../${path}`, import.meta.url), 'utf8');
const release = { app: 'coachflow', buildId: 'test-release-2' };
assert.deepEqual(parseWebRelease(release), release);
for (const malformed of [null, {}, '<html>', { app: 'other', buildId: 'test-release-2' }, { app: 'coachflow', buildId: '' }]) {
  assert.equal(parseWebRelease(malformed), null);
}
let request;
const fetcher = async (url, options) => { request = { url, options }; return Response.json(release); };
assert.deepEqual(await fetchWebRelease(fetcher, new AbortController().signal), release);
assert.equal(request.url, '/app-version.json');
assert.equal(request.options.cache, 'no-store');
assert.equal(request.options.credentials, 'same-origin');
assert.equal(request.options.redirect, 'error');
assert.equal(await fetchWebRelease(async () => new Response('<html>'), new AbortController().signal), null);
assert.equal(await fetchWebRelease(async () => new Response('', { status: 404 }), new AbortController().signal), null);
await assert.rejects(fetchWebRelease(async () => { throw new TypeError('offline'); }, new AbortController().signal));
for (const screen of ['progression', 'workout-builder', 'client', 'trainer-profile', 'register', 'reset-password']) {
  assert.equal(canRestartWebApp(screen, false, 0, false), false, screen);
}
for (const screen of ['dashboard', 'clients', 'settings', 'templates', 'login', 'public']) {
  assert.equal(canRestartWebApp(screen, false, 0, false), true);
  assert.equal(canRestartWebApp(screen, true, 0, false), false);
  assert.equal(canRestartWebApp(screen, false, 1, false), false);
  assert.equal(canRestartWebApp(screen, false, 0, true), false);
}
assert.equal(passwordRecoveryRedirect('https://localhost/', true), 'https://trainer-app-umber.vercel.app/?password-recovery=1');
assert.equal(passwordRecoveryRedirect('https://example.com/app?old=1#token', false), 'https://example.com/app?password-recovery=1');
assert.throws(() => passwordRecoveryRedirect('https://localhost/', true, 'http://example.com/'));

const config = await read('capacitor.config.ts');
assert.match(config, /webDir:.*'dist'/);
assert.doesNotMatch(config, /url:\s*['"]https?:/);
const nativeConfig = JSON.parse(await read('android/app/src/main/assets/capacitor.config.json'));
assert.equal(nativeConfig.server.url, undefined);
assert.equal(nativeConfig.server.androidScheme, 'https');
const manifest = await read('android/app/src/main/AndroidManifest.xml');
assert.match(manifest, /android.permission.INTERNET/);
assert.match(manifest, /windowSoftInputMode="adjustResize"/);
assert.match(manifest, /allowBackup="false"/);
const notice = await read('src/components/AppUpdateNotice.tsx');
assert.match(notice, /Capacitor.isNativePlatform\(\)/);
assert.match(notice, /visibilitychange/);
assert.match(notice, /pageshow/);
assert.equal((notice.match(/window.location.reload\(\)/g) ?? []).length, 1);
assert.doesNotMatch(notice, /\.(?:clear|removeItem|setItem)\(|sessionStorage|indexedDB|caches\.delete|serviceWorker/);
assert.match(await read('src/components/ProgressionView.tsx'), /useAndroidBack\(goBack\)/);
assert.match(await read('src/components/WorkoutBuilder.tsx'), /useAndroidBack\(handleBack\)/);
const headers = JSON.parse(await read('vercel.json')).headers;
assert.equal(headers.find(rule => rule.source === '/app-version.json').headers[0].value, 'no-store');
assert.match(headers.find(rule => rule.source === '/assets/(.*)').headers[0].value, /immutable/);
const buildDir=nativeConfig.webDir||'dist';
assert.ok(!buildDir.includes('..')&&!/^(?:[A-Za-z]:|\\|\/)/.test(buildDir),'Build directory must remain project-local');
const webManifest = JSON.parse(await read(`${buildDir}/manifest.webmanifest`));
assert.equal(webManifest.display, 'standalone');
const built = JSON.parse(await read(`${buildDir}/app-version.json`));
const bundled = JSON.parse(await read('android/app/src/main/assets/public/app-version.json'));
assert.deepEqual(built, bundled, 'Android must bundle the current local build');
const assets = await readdir(new URL(`../${buildDir}/assets/`, import.meta.url));
const indexJs = (await Promise.all(assets.filter(name=>name.endsWith('.js')).map(name=>read(`${buildDir}/assets/${name}`)))).join('\n');
assert.ok(indexJs.includes(built.buildId), 'JS and the release endpoint must have the same ID');
const projectRefs = [...new Set([...indexJs.matchAll(/https:\/\/([a-z0-9]+)\.supabase\.co/g)].map(match => match[1]))];
const expectedRef=nativeConfig.appId==='com.coachflow.app.test'?'njoazsdgeehxvaieyodw':'hcmkxgdavtxeeekvucis';
assert.deepEqual(projectRefs,[expectedRef],'APK must use exactly its pinned Supabase project');
console.log('Bundled Supabase project:',expectedRef,'(browser credentials are not printed).');

// Actual local HTTP handover, not an iPhone/browser-device runtime claim.
let servedRelease = built;
const server = createServer((_request, response) => {
  response.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
  response.end(JSON.stringify(servedRelease));
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
try {
  const origin = `http://127.0.0.1:${server.address().port}`;
  const localFetch = (path, options) => fetch(new URL(path, origin), options);
  assert.equal((await fetchWebRelease(localFetch, new AbortController().signal)).buildId, built.buildId);
  servedRelease = { app: 'coachflow', buildId: 'simulated-next-release' };
  assert.equal((await fetchWebRelease(localFetch, new AbortController().signal)).buildId, 'simulated-next-release');
  assert.notEqual(servedRelease.buildId, built.buildId);
} finally { await new Promise(resolve => server.close(resolve)); }
for (const icon of webManifest.icons) {
  const bytes = await readFile(new URL(`../${buildDir}${icon.src}`, import.meta.url));
  assert.equal(bytes.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
  assert.equal(bytes.readUInt32BE(16), parseInt(icon.sizes, 10));
}
// Verify every historical migration against the already-committed baseline.
const migrationPaths = execFileSync('git', ['ls-files', 'supabase/migrations'], { encoding: 'utf8' }).trim().split(/\r?\n/);
for (const path of migrationPaths) {
  const baseline = execFileSync('git', ['show', `HEAD:${path}`]);
  const current = await readFile(new URL(`../${path}`, import.meta.url));
  const digest = value => createHash('sha256').update(value).digest('hex');
  // Git text files can have a checkout-only CRLF conversion on Windows.
  assert.equal(digest(current.toString().replaceAll('\r\n', '\n')), digest(baseline.toString().replaceAll('\r\n', '\n')), `${path} changed`);
}
console.log('PASS: local HTTP release handover, offline/malformed responses, safe restart guards, native redirect/config/assets, manifest/icons, frozen migration hashes.');
console.log('Native device, iPhone installed-PWA, auth and live save scenarios still require manual testing.');
