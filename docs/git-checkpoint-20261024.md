# Git checkpoint: Pro Trial / Android OTA, 24 October 2026

This branch preserves local implementation and test evidence. It is not a production release. M36/M37, original-package Android upgrade, independent signing-key backup and production OTA delivery remain subject to the existing release checklist.

Branch: backup/pro-trial-ota-20261024. Its vercel.json disables Git-triggered Vercel deployments for this exact branch using git.deploymentEnabled. Other branches are not reconfigured. Do not merge this checkpoint into main as a release without the separately approved rollout.

Build output, APKs, local runtime state, credentials, database dumps and private signing/backup files remain outside Git. Public OTA/CA certificates are public verification material and may be versioned. Git backup does not replace independent signing-key backup or recovery-phrase custody.

Before commit, Gitleaks8.30.1 and additional private-key/non-public-JWT checks inspect the intended file set locally. A narrow Gitleaks exception covers only full SHA256 authIdentityHash/keyHash fields in sanitized evidence JSON. Canary tests prove that other secrets in the same file, hash-like fields outside evidence and private keys remain detected. Historical configured admin identity references are unchanged; no account/session export is included.

The local checkpoint starts from f60ca7e. A fresh fetch confirms origin/main at5d68937. A trial merge exposed five overlaps in App/PWA notice/workout autosave/web release probing/Vercel config. The trial merge was aborted without a merge commit, restoring the exact checkpoint tree. Both histories are intentionally preserved separately: main keeps its PWA commit, this branch keeps the Samsung-verified implementation. Reconcile the PWA/autosave differences with dedicated regression tests before any release merge; do not resolve these conflicts by blindly replacing either implementation.

Private scan diagnostics and preparation logs: output/git-checkpoint-20261024/ (ignored, not pushed). Current release status: docs/pro-trial-last-status.md.

Final local validation before push: typecheck app/node, lint, Vite build, exact37-migration bundle and26 release guards PASS. The actual staged checkpoint was scanned by Gitleaks and additional JWT/private-key checks; zero secrets, zero output files. Four canaries validate the narrow hash exception. Vercel read-only baseline confirms the existing trainer-app project/root and production branch main at5d68937, with no backup-branch deployments. Post-push verification must confirm the exact remote SHA and unchanged production target, with no active/published backup deployment.

Vercel branch deployment control: https://vercel.com/docs/project-configuration/git-configuration . Scanner: official Gitleaks8.30.1 Windows x64 archive, SHA256 d29144deff3a68aa93ced33dddf84b7fdc26070add4aa0f4513094c8332afc4e.

24 October follow-up: main/PWA source conflicts are reconciled and tested in integration/pro-trial-pwa-20261024. The original backup branch remains unchanged. See docs/pwa-autosave-integration-20261024.md for source/validation and remaining publication limits. Main/production is still not updated.
