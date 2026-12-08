#!/usr/bin/env bash
set -euo pipefail
# Run after Vite build, before building the replacement web image.
# Existing hashed files remain available to open tabs during a release.
if [ "$#" -ne 2 ]; then
  echo 'Usage: preserve-web-assets.sh <current-web-container> <new-dist-directory>' >&2
  exit 2
fi
container="$1"
dist="$2"
test -f "$dist/index.html"
test -d "$dist/assets"
temporary="$(mktemp -d)"
trap 'rm -rf -- "$temporary"' EXIT
docker cp "$container:/usr/share/nginx/html/assets/." "$temporary/"
cp -a --update=none "$temporary/"* "$dist/assets/"
# docker cp copied from a mode-700 temporary directory must not change the
# destination directory permissions: the unprivileged Nginx worker reads it.
chmod 755 "$dist/assets"
echo 'Previous hashed web assets retained for open clients.'
