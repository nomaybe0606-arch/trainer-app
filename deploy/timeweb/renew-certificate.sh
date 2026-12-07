#!/bin/sh
# Install on the future Linux host. Run as root; values contain public hostnames only.
set -eu
: "${COACHFLOW_STACK:?absolute stack directory required}"
: "${APP_HOST:?required}"
: "${API_HOST:?required}"
case "$APP_HOST:$API_HOST" in *[!a-zA-Z0-9.:-]*) echo 'Invalid hostname' >&2; exit 1;; esac
certbot renew --cert-name "$APP_HOST" --non-interactive \
  --deploy-hook "/bin/sh $(dirname "$0")/install-certificate.sh"
