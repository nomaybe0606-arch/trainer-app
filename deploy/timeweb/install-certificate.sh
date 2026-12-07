#!/bin/sh
# Certbot deploy hook; also installs the first issued certificate.
set -eu
if test -f /etc/coachmode/public-tls.env; then
  set -a
  . /etc/coachmode/public-tls.env
  set +a
fi
: "${COACHFLOW_STACK:?required}"
: "${APP_HOST:?required}"
: "${API_HOST:?required}"
case "$APP_HOST:$API_HOST" in *[!a-zA-Z0-9.:-]*) exit 1;; esac
lineage=${RENEWED_LINEAGE:-/etc/letsencrypt/live/$APP_HOST}
test "$lineage" = "/etc/letsencrypt/live/$APP_HOST"
openssl x509 -in "$lineage/fullchain.pem" -noout -checkhost "$APP_HOST" >/dev/null
openssl x509 -in "$lineage/fullchain.pem" -noout -checkhost "$API_HOST" >/dev/null
openssl x509 -in "$lineage/fullchain.pem" -noout -checkend 0 >/dev/null
cert_key=$(openssl x509 -in "$lineage/fullchain.pem" -pubkey -noout | openssl sha256)
private_key=$(openssl pkey -in "$lineage/privkey.pem" -pubout | openssl sha256)
test "$cert_key" = "$private_key"
install -m 600 "$lineage/fullchain.pem" "$COACHFLOW_STACK/certs/fullchain.pem"
install -m 600 "$lineage/privkey.pem" "$COACHFLOW_STACK/certs/privkey.pem"
docker compose --project-directory "$COACHFLOW_STACK" --env-file "$COACHFLOW_STACK/.env" \
  -f "$COACHFLOW_STACK/docker-compose.yml" -f "$COACHFLOW_STACK/coachflow.compose.yml" exec -T coachflow-web nginx -t </dev/null
docker compose --project-directory "$COACHFLOW_STACK" --env-file "$COACHFLOW_STACK/.env" \
  -f "$COACHFLOW_STACK/docker-compose.yml" -f "$COACHFLOW_STACK/coachflow.compose.yml" exec -T coachflow-web nginx -s reload </dev/null
