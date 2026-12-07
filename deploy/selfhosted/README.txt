CoachMode — provider-independent self-hosted deployment / Beget
CURRENT PRODUCTION: PRODUCTION-MIGRATION-20261207.txt (actual cutover complete).
CURRENT ACCESS: PUBLIC-ACCESS-20261207.txt — no production IP whitelist.
Use public-production.compose.yml, never public-closed.compose.yml, on production.
The former acceptance-expiry timer/scripts are removed; Auth/RLS and disabled
signup/payments/paid-AI remain. The QA closed overlay below is historical QA only.
Owner device access/checklist: OWNER-ACCEPTANCE-20261207.txt.
Active /opt/coachmode/production-ready; QA stopped with its data retained.
The legacy Cloud source is write-frozen; do not unfreeze or start a second writer.
Public signup and paid AI remain disabled. No payment integration is active.
Production timers now use operations/backup-target.sh and operations/tls, with
independent offsite/restore proofs required before backup retention may delete.
The following describes the earlier QA preparation; it is NOT the active stack.
2026-12-06. Reuses deploy/timeweb and scripts/timeweb; no second application backend.
Actual deployment and measured results: BEGET-RESULT-20261206.txt.
Public closed HTTPS update: PUBLIC-HTTPS-20261207.txt.
SMTP/commercial preparation: COMMERCIAL-PREP-20261207.txt.
Migration/cutover/retention: PRODUCTION-CUTOVER.txt.
Billing candidate/provider boundaries: BILLING-PREPARATION.txt.
The synthetic QA stack now uses public Let's Encrypt and an exact-IP gate;
registration and paid AI remain disabled. SMTP delivery/confirmation/recovery have
been verified; DKIM/external SPF headers and real-data migration remain pending.
For this active stack use its persisted COMPOSE_FILE with `docker compose --env-file .env`
from /opt/coachmode/qa. Do not start it with only the old QA overlays: that would
omit the deliberate public-closed overlay and its registration/access restrictions.

Target: coachmode-production, 85.198.103.95, Moscow, 2 vCPU / 4 GB / 40 GB.
This target is an ISOLATED SYNTHETIC rehearsal. Vercel and Supabase Cloud stay intact.
Never copy production .env files, Auth users, financial journals or AI keys to QA.

Access gates
1. Compare ED25519 SHA-256 from the Beget browser console with the existing
   known_hosts entry. An SSH scan alone is not independent verification.
2. Unlock the existing encrypted key in an interactive local terminal/agent.
   Never write its passphrase to a script, env file, command line or chat.
3. Run inspect-host.sh over SSH. Record actual OS/resources/repository results.
4. Docker officially supports Ubuntu Resolute 26.04 LTS. Use only its native
   resolute repository; stop on mismatch/unavailable native packages.
   Reference: https://docs.docker.com/engine/install/ubuntu/
5. After host inspection, run prepare-host.sh on this new host. It installs
   signed official Docker packages at exact resolved versions, records them,
   enables restart/log rotation and retains SSH before enabling UFW.
   Docker port publication bypasses UFW: Compose must expose only 80/443.

Reuse and isolation
Upload tracked source only (git archive), not the working directory or output.
Use /opt/coachmode/source and /opt/coachmode/qa. Bootstrap the exact official
Supabase commit from deploy/timeweb/upstream.lock.json. Run the existing
configure.mjs with a new QA identity, app https://coachmode.ru and gateway
https://db.coachmode.ru. These hostnames can be tested using private DNS/SSH
tunnelling before public DNS changes. Do not initialize a migration import or
copy a production approval/financial ledger into this empty QA database.

Domain design / proposed DNS (OWNER ACTION ONLY, no change performed)
  A  @    85.198.103.95   TTL 300
  A  db   85.198.103.95   TTL 300
The existing application already sends backend requests to same-origin /api.
Therefore api.coachmode.ru is unnecessary: coachmode.ru/api/coachflow-ai uses
the existing Node host; db.coachmode.ru exposes only Auth/REST/Realtime/Storage
through HTTPS. It never exposes PostgreSQL, Studio or postgres-meta.
If the third hostname is required later, configure it explicitly; merely
adding DNS would not create a supported backend origin.
Do not add an AAAA record until actual IPv6 routing/listeners have been tested.
Check existing records/CAA before changes. No production DNS switch here.

TLS
Use deploy/timeweb/renew-certificate.sh for both names after DNS approval.
Until names resolve to this host, HTTP-01 issuance cannot be claimed working.
Use an isolated QA CA with curl --cacert/explicit host resolution for rehearsal;
never disable certificate verification or install a QA CA as public production.
Never commit private keys. Renewal requires a systemd timer and a tested dry run.

Functional qualification
Reuse init-target + apply-empty only for the empty, identity-marked QA target,
then scripts/timeweb/smoke-supabase.mjs for real GoTrue/PostgREST/RLS/RPC tests.
Also run the existing native M46 rehearsal for full entitlement/referral/archive
failure scenarios. Native mocks do not replace Docker/HTTP qualification.
Check admin/support and persistence after container restart on synthetic IDs.
No AI generation requests: owner-only status/gates can be tested without Luna.
Keep paid/external-data flags false and AI_API_KEY empty on this rehearsal.

Resources
Capture collect-metrics.sh before/after warmup, under bounded synthetic load,
and after restart. Inspect OOM/restart counters and p95 API latency. Do not
declare 4 GB sufficient from idle measurements. Measure build peak separately.
Keep all critical services. Studio/meta/edge functions/pooler can be considered
for opt-in profiles only if actual app dependency checks and measurements justify
it. Do not silently disable them before establishing a working baseline.
Swap, if justified, is only an emergency buffer; no tariff upgrade is authorized.

Backups
Reuse migrate.mjs export/restore/verify and AES-256-GCM in archive.mjs. Generate
a fresh QA backup key, keep it separate from encrypted archives, verify checksums
and actual restore into a NEW isolated database. Include Storage files when
objects exist. Copy encrypted archives off the host via verified SSH/SCP and
compare SHA-256 locally. Never restore over production or an occupied target.

SMTP (initial QA qualification; subsequently enabled on closed production)
Official settings: smtp.beget.com, port 2525 with STARTTLS or 465 implicit TLS,
login is the full mailbox address. Supabase Auth integration already has
SMTP_HOST/PORT/USER/PASS/ADMIN_EMAIL/SENDER_NAME; sender name is CoachMode.
Use an authenticated transactional mailbox e.g. noreply@coachmode.ru, not a
support mailbox. Do not assume port 587 or invent credentials/DKIM records.
The panel must confirm availability of free mail for this VPS account, allowed
automated sending and actual account limits before activation. Published generic
SMTP limits do not prove this account's entitlement.
Owner panel steps: Beget -> Mail -> add coachmode.ru -> create sender mailbox;
copy the exact MX/SPF/DKIM records shown there into Timeweb DNS after reviewing
existing records. Do not switch domain nameservers merely to add mail records.
Set mailbox password privately in the server stack .env (0600), recreate Auth,
then test confirmation and recovery delivery to an owner-controlled mailbox.
Delivery/redirects are now verified for the controlled technical account. Public
signup nevertheless remains disabled until commercial launch approval. Append
mail.compose.yml AFTER public-closed.compose.yml. Templates are served only on
the internal Docker 8081 listener; no host port and no public template proxy.
Run scripts/selfhosted/set-smtp.mjs interactively for hidden password input;
scripts/selfhosted/test-mail.py is guarded to the synthetic QA identity and uses
one temporary loopback-only Auth container, not another full Supabase stack.
The account is removed afterwards. DKIM and external SPF header checks remain
separate from successful internal delivery. Do not copy passwords into commands.
Reference: https://beget.com/ru/kb/how-to/mail/nastrojka-mail-na-mac-os-x

Completion requires measured results on the actual server. Local preparation,
config parsing or successful SSH are not a completed deployment.
