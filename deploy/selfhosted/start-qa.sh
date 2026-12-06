#!/bin/bash
# Fresh synthetic target ONLY; never run this over an imported application.
set -euo pipefail
umask 077
source_dir=/opt/coachmode/source
stack=/opt/coachmode/qa
test ! -e "$stack/.env" || { echo 'QA already configured; refusing to replace keys/data'; exit 1; }
install -d -m 0755 "$source_dir"
install -d -m 0700 "$stack"
tar -xzf /root/coachmode-qa-source.tar.gz -C "$source_dir"
cd "$source_dir"
node_image=$(sed -n 's/^ARG NODE_IMAGE=//p' deploy/timeweb/Dockerfile)
case "$node_image" in node:*@sha256:*) ;; *) exit 1;; esac
docker pull "$node_image"
docker run --rm --network host -v "$source_dir:/app" -v "$stack:/stack" -w /app "$node_image" sh -ec '
  npm ci --no-audit --no-fund
  node scripts/timeweb/bootstrap.mjs /stack
  node scripts/timeweb/configure.mjs /stack https://coachmode.ru https://db.coachmode.ru beget-coachmode-qa
'
sed -i "s|^COACHFLOW_SOURCE_DIR=.*|COACHFLOW_SOURCE_DIR=$source_dir|" "$stack/.env"
cp deploy/selfhosted/qa.compose.yml "$stack/qa.compose.yml"
sed -i 's|^SUPABASE_PUBLIC_URL=.*|SUPABASE_PUBLIC_URL=http://127.0.0.1:55430|' "$stack/migration.env"
sed -i 's|^APP_PUBLIC_URL=.*|APP_PUBLIC_URL=http://127.0.0.1:55480|' "$stack/migration.env"
sed -i "s|^COACHFLOW_BACKUP_KEY_FILE=.*|COACHFLOW_BACKUP_KEY_FILE=$stack/backup.key|" "$stack/migration.env"
# Private short-lived QA CA. Public production TLS remains a separate DNS-gated step.
openssl req -x509 -newkey ec -pkeyopt ec_paramgen_curve:prime256v1 -nodes -days 7 \
  -keyout "$stack/qa-ca.key" -out "$stack/qa-ca.crt" -subj '/CN=CoachMode isolated QA CA'
openssl req -new -newkey ec -pkeyopt ec_paramgen_curve:prime256v1 -nodes \
  -keyout "$stack/certs/privkey.pem" -out "$stack/qa.csr" -subj '/CN=coachmode.ru'
printf 'subjectAltName=DNS:coachmode.ru,DNS:db.coachmode.ru\nextendedKeyUsage=serverAuth\n' > "$stack/qa.ext"
openssl x509 -req -in "$stack/qa.csr" -CA "$stack/qa-ca.crt" -CAkey "$stack/qa-ca.key" \
  -CAcreateserial -days 7 -extfile "$stack/qa.ext" -out "$stack/qa-leaf.crt"
cat "$stack/qa-leaf.crt" "$stack/qa-ca.crt" > "$stack/certs/fullchain.pem"
chmod 600 "$stack/"*.key "$stack/certs/privkey.pem" "$stack/.env" "$stack/coachflow-api.env" "$stack/migration.env"
compose=(docker compose --project-directory "$stack" --env-file "$stack/.env" -f "$stack/docker-compose.yml" -f "$stack/coachflow.compose.yml" -f "$stack/migration.compose.yml" -f "$stack/qa.compose.yml")
"${compose[@]}" config --quiet
"${compose[@]}" pull --ignore-buildable
# Build before starting the stack, keeping memory peaks separate on this 4 GB host.
"${compose[@]}" build coachflow-api
"${compose[@]}" build coachflow-web
"${compose[@]}" up -d
"${compose[@]}" ps --format json
echo 'QA containers started; M46 and functional qualification are still required.'
