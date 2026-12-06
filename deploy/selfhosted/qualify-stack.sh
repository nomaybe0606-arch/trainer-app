#!/bin/bash
set -euo pipefail
umask 077
source_dir=/opt/coachmode/source
stack=/opt/coachmode/qa
tools=/opt/coachmode/tools
cd "$source_dir"
install -d -m 0700 "$tools" "$tools/pg17" "$stack/backups"
node_image=$(sed -n 's/^ARG NODE_IMAGE=//p' deploy/timeweb/Dockerfile)
if test ! -x "$tools/node"; then
  container=$(docker create "$node_image")
  docker cp "$container:/usr/local/bin/node" "$tools/node"
  docker rm "$container" >/dev/null
fi
"$tools/node" --version
# Use exactly the pg17 clients in the pinned DB image, not Ubuntu's PG18 client.
# The backup mount has the same absolute path in both namespaces.
for name in pg_dump pg_dumpall pg_restore psql; do
  cat > "$tools/pg17/$name" <<'SH'
#!/bin/sh
set -eu
exec docker exec -i --user 0:0 -e PGHOST=127.0.0.1 -e PGPORT=5432 \
  -e PGUSER -e PGPASSWORD -e PGDATABASE -e PGCONNECT_TIMEOUT -e PGAPPNAME -e PGOPTIONS \
  supabase-db "${0##*/}" "$@"
SH
  chmod 0700 "$tools/pg17/$name"
done
export COACHFLOW_PG_BIN="$tools/pg17"
node=("$tools/node" --env-file="$stack/migration.env")
"${node[@]}" scripts/timeweb/migrate.mjs init-target beget-coachmode-qa
"${node[@]}" scripts/timeweb/apply-empty.mjs beget-coachmode-qa
"${node[@]}" --input-type=module -e 'import {connect} from "./scripts/timeweb/migrate.mjs";const c=await connect(process.env.TARGET_DATABASE_URL);await c.query("NOTIFY pgrst, '\''reload schema'\''");await c.end();'
"${node[@]}" --import ./experiments/coachflow-ai/node-loader.mjs scripts/selfhosted/qualify-qa.mjs
"$tools/node" --env-file="$stack/migration.env" scripts/timeweb/migrate.mjs key "$stack/backup.key"
echo 'QA M46/API qualification complete. No AI generation was called.'
