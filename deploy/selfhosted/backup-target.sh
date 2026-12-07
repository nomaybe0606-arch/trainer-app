#!/bin/bash
set -euo pipefail
umask 077
: "${COACHFLOW_STACK:?required}"
: "${COACHFLOW_SOURCE_DIR:?required}"
: "${COACHFLOW_NODE:?required}"
: "${COACHFLOW_PG_BIN:?required}"
exec 9>"$COACHFLOW_STACK/.backup.lock"
flock -n 9 || exit 0
available=$(df -Pk "$COACHFLOW_STACK" | awk 'NR==2 {print $4}')
test "$available" -gt 4194304 || { echo 'Backup refused: less than 4 GiB free'; exit 1; }
cd "$COACHFLOW_SOURCE_DIR"
export COACHFLOW_CONFIG_DIRECTORY="$COACHFLOW_STACK"
if test "$COACHFLOW_STACK" = /opt/coachmode/production-ready; then
  "$COACHFLOW_NODE" --env-file="$COACHFLOW_STACK/migration.env" "${COACHMODE_CAPACITY_SCRIPT:-scripts/selfhosted/backup-capacity.mjs}"
fi
directory="$COACHFLOW_STACK/backups/scheduled-$(date -u +%Y%m%dT%H%M%SZ)"
"$COACHFLOW_NODE" --env-file="$COACHFLOW_STACK/migration.env" scripts/timeweb/migrate.mjs export "$directory"
"$COACHFLOW_NODE" --env-file="$COACHFLOW_STACK/migration.env" scripts/selfhosted/check-backup.mjs "$directory"
# Only production uses retention; QA and pre-cutover archives stay untouched.
if test "$COACHFLOW_STACK" = /opt/coachmode/production-ready; then
  export COACHMODE_BACKUP_LOCK_HELD=1
  "$COACHFLOW_NODE" --env-file="$COACHFLOW_STACK/migration.env" "${COACHMODE_RETENTION_SCRIPT:-scripts/selfhosted/backup-retention.mjs}" --apply
fi
# Off-host copies and isolated restore are separate mandatory procedures. Without
# an authenticated offsite+restore proof retention never deletes any archive.
