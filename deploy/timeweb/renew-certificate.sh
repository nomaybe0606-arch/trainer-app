#!/bin/sh
# Install on the future Linux host. Run as root; values contain public hostnames only.
set -eu
: "${COACHFLOW_STACK:?absolute stack directory required}"
: "${APP_HOST:?required}"
: "${API_HOST:?required}"
: "${CERT_EMAIL:?required}"
case "$APP_HOST:$API_HOST" in *[!a-zA-Z0-9.:-]*) echo 'Invalid hostname' >&2; exit 1;; esac
certbot certonly --webroot -w "$COACHFLOW_STACK/acme" --cert-name "$APP_HOST" \
  -d "$APP_HOST" -d "$API_HOST" --keep-until-expiring --non-interactive --agree-tos --email "$CERT_EMAIL"
install -m 600 "/etc/letsencrypt/live/$APP_HOST/fullchain.pem" "$COACHFLOW_STACK/certs/fullchain.pem"
install -m 600 "/etc/letsencrypt/live/$APP_HOST/privkey.pem" "$COACHFLOW_STACK/certs/privkey.pem"
docker compose --project-directory "$COACHFLOW_STACK" --env-file "$COACHFLOW_STACK/.env" \
  -f "$COACHFLOW_STACK/docker-compose.yml" -f "$COACHFLOW_STACK/coachflow.compose.yml" exec -T coachflow-web nginx -t
docker compose --project-directory "$COACHFLOW_STACK" --env-file "$COACHFLOW_STACK/.env" \
  -f "$COACHFLOW_STACK/docker-compose.yml" -f "$COACHFLOW_STACK/coachflow.compose.yml" exec -T coachflow-web nginx -s reload
