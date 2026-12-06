#!/bin/sh
# Only for the new, isolated host after inspection and host-key verification.
# No application data, DNS, production endpoints or AI providers are accessed.
set -eu
test "$(id -u)" = 0
. /etc/os-release
test "$ID" = ubuntu
case "$VERSION_ID:$VERSION_CODENAME" in
  26.04:resolute|24.04:noble) ;;
  *) echo 'Unsupported OS: stop; use Ubuntu 24.04 LTS after owner action.' >&2; exit 1 ;;
esac
if command -v docker >/dev/null 2>&1 && test -n "$(docker ps -aq)"; then
  echo 'Existing containers found: inspect before changing host configuration.' >&2
  exit 1
fi
export DEBIAN_FRONTEND=noninteractive
apt-get update
apt-get install -y ca-certificates curl gnupg ufw openssl python3
install -d -m 0755 /etc/apt/keyrings
curl --fail --show-error --silent https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
fingerprint=$(gpg --show-keys --with-colons /etc/apt/keyrings/docker.asc | awk -F: '$1=="fpr" {print $10; exit}')
test "$fingerprint" = 9DC858229FC7DD38854AE2D88D81803C0EBFCD88
chmod 0644 /etc/apt/keyrings/docker.asc
printf 'Types: deb\nURIs: https://download.docker.com/linux/ubuntu\nSuites: %s\nComponents: stable\nArchitectures: %s\nSigned-By: /etc/apt/keyrings/docker.asc\n' "$VERSION_CODENAME" "$(dpkg --print-architecture)" > /etc/apt/sources.list.d/docker.sources
apt-get update
# Resolve a specific version once from the native release repository. Record it.
set -- docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
packages=''
for package in "$@"; do
  version=$(apt-cache policy "$package" | awk '/Candidate:/ {print $2}')
  test -n "$version" && test "$version" != '(none)'
  packages="$packages $package=$version"
done
printf '%s\n' "$packages" > /var/lib/coachmode-docker-packages.txt
# Intentional word splitting: apt package=version tokens, never user input.
# shellcheck disable=SC2086
apt-get install -y $packages
install -d -m 0755 /etc/docker
python3 - <<'PY'
import json, pathlib
p = pathlib.Path('/etc/docker/daemon.json')
d = json.loads(p.read_text()) if p.exists() else {}
d['log-driver'] = 'json-file'
d['log-opts'] = {'max-size': '10m', 'max-file': '3'}
p.write_text(json.dumps(d, indent=2) + '\n')
PY
systemctl enable docker containerd
systemctl restart docker
# Never reset existing firewall rules; retain the current SSH port first.
ssh_port=$(printf '%s' "${SSH_CONNECTION:-}" | awk '{print $4}')
test -n "$ssh_port" || ssh_port=22
ufw allow "$ssh_port/tcp" comment 'CoachMode administration'
ufw allow 80/tcp
ufw allow 443/tcp
ufw default deny incoming
ufw default allow outgoing
ufw --force enable
# Docker-published ports bypass UFW: the Compose overlays must publish ONLY
# 80/443, plus the explicitly loopback-bound QA PostgreSQL port.
docker version --format '{{.Server.Version}}'
docker compose version
ufw status
