> Исторический отчёт. Актуальное состояние на 14 октября 2026: Test v3 APK с Pro Trial + OTA установлен на отдельный package; основной native цикл на физическом телефоне прошёл, legacy-production upgrade остаётся непроверенным. См. [текущий отчёт](android-pro-trial-ota-results.md) и [инструкцию](android-pro-trial-ota-install.md).

# CoachFlow: Android debug build and web/PWA updates

## Status and boundaries

The APK bundles the locally built `dist/` in Capacitor, not a Vercel page.
Default provider remains Supabase. No production SQL, migration, deploy, OTA,
billing, or analytics integration is part of this change. Existing unfinished
public-site/Timeweb work remains separate in the working tree.

This machine currently has no accessible Java/Android SDK. `assembleDebug`
stops with `JAVA_HOME is not set and no 'java' command could be found`.
Android project generation and Capacitor sync do not prove native compilation.

## Build on Windows / VS Code

1. Install Android Studio with SDK Platform **36**, SDK build tools, platform
   tools, and a suitable emulator/device. Use **JDK 21** (the generated project
   compiles Java 21); set `JAVA_HOME` and add its `bin` to PATH.
2. Configure the SDK through Android Studio or local `android/local.properties`
   / `ANDROID_HOME`. `local.properties`, generated assets, APKs and keystores are
   ignored. Do not commit local `.env` files.
3. Existing local build env must use `VITE_DATA_PROVIDER=supabase` (or omit it),
   the existing Supabase URL and a publishable/anon-compatible browser key.
   Never use service-role/secret credentials. No backend migration is needed.
4. Run:

   ```powershell
   npm.cmd ci
   npm.cmd run icons:generate
   npm.cmd run android:debug
   ```

   This builds React, syncs native assets/plugins, then runs `assembleDebug`.
   Alternatively `npm.cmd run android:sync`, `npm.cmd run android:open`, and
   select the debug build in Android Studio. Gradle's standard local debug
   signing is used, not a production signing key.
5. Expected APK (only exists after successful Gradle compilation):
   `android/app/build/outputs/apk/debug/app-debug.apk`.
   Install with `adb install -r android/app/build/outputs/apk/debug/app-debug.apk`.

Minimum Android API is 24; target/compile API is 36. Keep Android System WebView
updated. `https://localhost` is the local asset origin; HTTPS requests to Supabase
still go to the existing project. There is no `server.url` or cleartext override.

## Native auth, navigation and viewport

- Password login, logout and stable remember-me storage reuse the existing
  Supabase client. Remember=true persists within this APK's private WebView;
  remember=false remains session-scoped. Browser/PWA and APK storage are separate.
- Native pause/resume stops/restarts Supabase token auto-refresh. It does not
  clear credentials or create a second client. Verify resume on a real device.
- Recovery emails return to the existing hosted HTTPS recovery flow, not APK
  localhost. Optional public `VITE_WEB_APP_URL` can change that web destination;
  default is `https://trainer-app-umber.vercel.app/`. Existing Supabase redirect
  allowlist must permit the destination. No settings are changed automatically;
  app deep links/OAuth are not introduced.
- Android Back first dismisses the focused input / a recognizable modal. An
  unknown modal consumes Back rather than guessing a destructive action. Active
  Workout reuses its save-queue-draining Back handler; Builder retains its dirty
  confirmation. Root Back minimizes, never discards the workout automatically.
- `adjustResize`, existing visual-viewport sheets and Capacitor 8 SystemBars CSS
  insets handle keyboard/system areas. System-bar icon contrast follows the app
  theme. Browser/iOS CSS retains the existing `env(safe-area-inset-*)` fallback.
- Native backup is disabled to avoid copying WebView private session/cache data
  into platform backups. No production account/data is modified.

## PWA findings and update mechanism

Repository and fetched current production JS contain no service-worker
registration. Production `/manifest.webmanifest` and `/sw.js` returned 404.
HTML and hashed assets returned `public, max-age=0, must-revalidate`.
Therefore a stale service-worker cache is not demonstrated. The concrete gap is
that an already-running/suspended Home Screen window has no release detection:
it can continue executing old JS without requesting fresh HTML. This is not an
auth/Supabase data update; the specific iPhone's state remains to be verified.

The new manifest/icon metadata is added without installing a service worker.
No offline caching of authenticated data is introduced. Each Vite build emits
`app-version.json` and embeds the same build ID in JS. The web client checks it
with `no-store` at start, `pageshow`, foreground/focus, network recovery and every
five minutes while visible (one request at a time; resume checks throttled to one
per minute). Missing endpoint, malformed HTML/JSON, offline and timeout retain
the current app. Native APK never performs these checks (no OTA).

A different build ID shows an explicit **Обновить / Позже** notice. There is no
automatic reload. Active Workout, Builder, retained workout drafts, editing
screens and query mutations block restart. Visible forms/modals are rechecked
at the actual button click. Save/finish first, close forms and return to a safe
screen. Reload does not remove storage, private caches, sessions or preferences.

Vercel config revalidates HTML/SPA/static metadata, uses `no-store` for the version
endpoint and long immutable caching only for fingerprinted `/assets/` files.
These headers become live only after a separately authorized deployment.
Backend changes with a compatible API do not require a frontend/PWA release.

An already-installed **older** build cannot run a detector it does not contain.
After the first authorized deployment of this fix, fully close/reopen the PWA
once to load it. Do not uninstall, clear website data or clear auth storage.

## Manual acceptance (not claimed as executed)

Use disposable accounts and test data; do not mutate real clients.

Android: login with remember on/off, force-stop/reopen, background/resume with
token refresh, offline error/retry, logout/account switch; Dashboard/Client/
Builder navigation; Back during a pending set/note save and save error; dirty
Builder Back; modal Back; keyboard inputs, search sheets, rotation, BottomNav,
status/navigation bars in light/dark. Exercise groups, continuations, retained
completed sets, copy/reschedule and history must behave as before. Native
process termination still has the existing save limitations; no async unload
guarantee is introduced.

iPhone Safari/Home Screen: keep release A open, publish B only after approval,
return to A and observe the update notice. During workout/Builder edits it must
not reload. Save/finish, navigate to Dashboard, tap Update; B should load with
auth/preferences/history intact. Check keyboard, BFCache return, offline,
long-lived background and repeated resume; no reload loop or data clearing.
Changes to a compatible backend should not trigger a frontend update notice.

Local non-production smoke: build release A, serve `dist`, leave a window open,
build release B into the same served directory and resume the first window.
No server deployment or Supabase writes are needed to test the notice itself.

## Checks

`npm.cmd run check:android-pwa` tests a real local HTTP release handover,
version parsing/fetch policy, offline and
malformed responses, restart guards, auth redirect, native asset/config contracts,
manifest/PNG sizes and migration hashes against HEAD. It is not a substitute for
real Android/iPhone runtime QA. Also run typecheck, lint, build, session-isolation,
Phase 2A.5 storage, workout-state, exercise-groups/history and diff checks.

### Executed in this pass

- PASS: typecheck, full ESLint, production build, Capacitor Android sync.
- PASS: Android/PWA regression including local HTTP release handover and
  matching embedded/served build IDs; existing Supabase ref verified in bundle.
- PASS: session-isolation A-D, Phase 2A.5 storage, public-site, workout-state,
  exercise groups, exercise history, parallel workouts, production-usage fixes,
  swipe gestures, exercise search/similarity, migration ordering/bundle.
- PASS: hashes of every committed migration against HEAD; M32 unchanged.
- PASS: `git diff --check`.
- KNOWN STALE CHECK: historical `check:migration32` expects
  `/template_id, updated_at/` in Builder; it is already absent in HEAD. Checker
  left unchanged; do not interpret this as native/PWA regression or hash failure.
- APK NOT BUILT: Gradle could not start because no Java/JAVA_HOME is available;
  SDK/JDK setup and native compilation remain required.
- NOT RUN: real Android/iPhone auth, keyboard, native Back and installed-PWA
  end-to-end smoke. No production Supabase mutation, commit/push or deployment.
- Build succeeds with the existing large-chunk (>500 kB) advisory; no unrelated
  code-splitting refactor is included.
