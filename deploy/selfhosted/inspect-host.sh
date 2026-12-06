#!/bin/sh
# Read-only preflight. Run through verified SSH before uploading configuration.
set -eu
printf '\n== OS / kernel / architecture ==\n'
cat /etc/os-release
uname -srmo
printf '\n== Resources ==\n'
nproc
free -m
df -h /
df -i /
uptime
printf '\n== Network / listeners / time ==\n'
ip -brief address
ip route
ss -lnt
timedatectl show -p NTPSynchronized -p Timezone
printf '\n== Existing services ==\n'
command -v docker >/dev/null 2>&1 && docker version --format '{{.Server.Version}}' || true
command -v docker >/dev/null 2>&1 && docker ps --format '{{.Names}} {{.Status}} {{.Ports}}' || true
printf '\n== Official repository reachability (registry 401 is expected) ==\n'
. /etc/os-release
for url in "https://download.docker.com/linux/ubuntu/dists/${VERSION_CODENAME}/Release" https://registry-1.docker.io/v2/ https://ghcr.io/v2/ https://raw.githubusercontent.com/supabase/supabase/HEAD/README.md; do
  curl --connect-timeout 10 --max-time 25 -sS -o /dev/null -w '%{http_code} %{time_total} %{url_effective}\n' "$url"
done
