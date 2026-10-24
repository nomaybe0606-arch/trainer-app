# PWA, autosave, Trial and OTA integration — 24 October 2026

The main PWA commit5d68937 and backup97741df are reconciled in integration/pro-trial-pwa-20261024. Main/production are not updated or deployed. Both original branches remain available.

Main provided page-lifetime dirty/pending/failed save tracking, identity-guarded retries, compact Later behavior and same-origin release cookies. The backup provided synchronous PWA/native update locking, retained workout recovery, exact server snapshot confirmation, zero-row write rejection, Trial activity guards and the Samsung fixes. The integration preserves these guarantees together.

## Resulting behavior

- A single activation lock protects PWA reload and native OTA. In-flight operations and retained dirty/failed workout markers block it synchronously, including after screen unmount. A safe-looking caller cannot bypass a retained error by passing true.
- Registry entries remain scoped to trainer/workout/entity and carry tokens/owners. Another workout, another field or an old response cannot clear a newer unsaved value. Automatic structural retries are not added. Value retries require the same identity generation.
- A reviewed full save waits for old requests from that workout, writes current values, and reads the persisted snapshot back before completion. The existing finish operation must acknowledge the completed row. Only then can the old-screen markers be retired and participant navigation continue. Another parallel workout is not drained or acknowledged.
- Zero affected rows, failed reads and mismatched snapshots remain errors with local recovery retained. No indicator-only reset is used. An integration regression initially left a correctly saved comment's old marker after automatic participant navigation; moving exact confirmation into the full-save path resolved it. A negative test proves that failed confirmation does not complete the workout or remove the error.
- Later retains a compact update action for that build and does not nag on focus/poll. A new build may show a full notice. Apply checks current form/activity/storage/queue state and takes the shared lock before reload. No automatic reload, storage clearing or service-worker activation is added.
- The relative app-version.json probe uses same-origin credentials and rejects redirects. Existing deployment cookies work without sending backend credentials or adding bypass headers. Existing public routing and native safe-area styles are preserved.
- Trial notification claim/display waits for retained save markers as well as existing form/workout guards. Its own protected claim POST does not cancel delivery. A response already claimed by this account remains pending if editing begins in flight; it is displayed only after safe work resumes, with mounted/account identity checks. Server once-per-account/stage behavior and entitlement calculations are unchanged.

## Validation

| Area | Result |
|---|---|
| Shared state/lock, identity, scope/token races |18 PASS|
| Actual React Samsung autosave/group scenarios and added note/full-save failures |22 PASS|
| Actual React privacy/auth/back behavior |19 PASS|
| Native controller / real React with mocked native plugin |31 /20 PASS|
| Actual React PWA guards |14 PASS|
| Actual React Trial delivery guard |9 PASS|
| Main PWA suite: Later, queues, errors, retries, click checks, local HTTP/cache/cookies |PASS|
| Native PostgreSQL18.4 + PostgREST14.18 + real React M35→M37 rehearsal with verified Test Auth relay |36 PASS|
| Two actual built Test-only PWAs + real Test Auth/PostgREST, failed UI save/retry/readback/reload |12 PASS|
| M32 transactional / M33 groups / canonical37 migration bundle |PASS|
| Production release blockers |26 PASS; release remains blocked|
| Typecheck app/node, lint, Vite build |PASS|

These groups overlap; their counts are not a claim of independent end-to-end scenarios. The native plugin is mocked in controller/React tests. The API rehearsal uses real loopback PostgreSQL/PostgREST and a narrow identity relay verified against Test Auth; it is not hosted M35 or original-package Android E2E. Built PWA browser testing uses separate headless Chromium, not installed Safari/iOS PWA or physical Samsung.

The browser actually entered weight88 during a deliberate network rejection; PostgreSQL retained64. After tab switch/unmount, update remained blocked and exact local88 survived. Explicit retry persisted88, but reload stayed blocked until reopening confirmed the recovery snapshot. A second actual React build then loaded through explicit reload with the same Auth identity, same-tab state, exact acknowledged recovery bytes, history and set IDs. This controlled failure does not assert that networking caused the original Samsung reports.

Temporary Test accounts/clients/workouts were deleted after each real Auth run. Counts returned to Auth1/profile1/client0/workout0/set0. Existing owner's account and Trial were not reset. Dedicated browser sessions, temporary local PG data and own servers were removed/stopped. Production requests0. Early harness-only attempts are retained: Windows path normalization, waiting for all automatic retries, and handling the existing remembered tab route.

Evidence: supabase/attestation/evidence/pwa_integration_20261024/summary.json and its component/API/browser reports. Private build/diagnostic files remain in ignored output/pwa-integration-20261024/.

## Release boundary

M1–M37, RLS/RPC implementations, entitlement storage, existing workout deletion, Android native configuration, .env and Timeweb/payment/referral code are unchanged by this integration. Vercel Git deployment is disabled for the exact integration and backup branches. No production schema/application/channel or phone installation is changed.

Old local production staging build62e57e25/sequence1 predates this integration and is marked superseded; do not publish it. Rebuild APK/web/signed OTA from the reviewed integration commit after selecting the stable OTA address and verifying independent key backup. Those two decisions remain deferred by the owner. Original APK upgrade, new physical Samsung/Safari acceptance, production HTTPS OTA delivery/rollback and a fresh retained production backup remain release prerequisites. The prior Samsung Testv5 result applies to its earlier build, not automatically to this integration.
