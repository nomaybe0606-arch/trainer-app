# Git checkpoint: Pro Trial / Android OTA, 24 October 2026

This branch preserves local implementation and test evidence. It is not a production release. M36/M37, original-package Android upgrade, independent signing-key backup and production OTA delivery remain subject to the existing release checklist.

Branch: backup/pro-trial-ota-20261024. Its vercel.json disables Git-triggered Vercel deployments for this exact branch using git.deploymentEnabled. Other branches are not reconfigured. Do not merge this checkpoint into main as a release without the separately approved rollout.

Build output, APKs, local runtime state, credentials, database dumps and private signing/backup files remain outside Git. Public OTA/CA certificates are public verification material and may be versioned. Git backup does not replace independent signing-key backup or recovery-phrase custody.

Before commit, Gitleaks8.30.1 and additional private-key/non-public-JWT checks inspect the intended file set locally. A narrow Gitleaks exception covers only full SHA256 authIdentityHash/keyHash fields in sanitized evidence JSON. Canary tests prove that other secrets in the same file, hash-like fields outside evidence and private keys remain detected. Historical configured admin identity references are unchanged; no account/session export is included.

The local checkpoint starts from f60ca7e. The separate origin/main PWA save-safety commit must be integrated without losing the newer verified autosave, Trial and OTA behavior. Fetch/merge and final validation results are recorded after this checkpoint is created.

Private scan diagnostics and preparation logs: output/git-checkpoint-20261024/ (ignored, not pushed). Current release status: docs/pro-trial-last-status.md.
