#!/usr/bin/env bash
# Prepares a new Ubuntu 24.04 server for the site, once (docs/deployment.md). From the project
# folder on your computer, with the server's address and the public key GitHub Actions signs in
# with:
#   ssh root@SERVER "bash -s -- 'ssh-ed25519 AAAA... github-actions'" < deploy/setup-server.sh
#
# It installs Docker, makes the user "deploy" that GitHub Actions signs in as, makes the folder
# /opt/chart-studio, lets in only SSH, HTTP and HTTPS, and adds swap. Running it again is safe.
set -Eeuo pipefail

APP_DIR=/opt/chart-studio
DEPLOY_USER=deploy

say() { printf '\n\e[1m==> %s\e[0m\n' "$*"; }
fail() {
  printf '\n\e[31mSTOPPED: %s\e[0m\n' "$*" >&2
  exit 1
}
trap 'fail "the command on line $LINENO failed: $BASH_COMMAND"' ERR

KEY=${1:-}
[[ $KEY == ssh-* ]] || fail "give the public SSH key of GitHub Actions (it starts with ssh-)"
((EUID == 0)) || fail "run it as root"
grep -q '^ID=ubuntu' /etc/os-release || fail "this script is written for Ubuntu"

say "Installing Docker"
# From Ubuntu's own archive: Docker's servers refuse addresses in Iran, Ubuntu's mirrors do not.
export DEBIAN_FRONTEND=noninteractive
apt-get update -q
apt-get install -y -q docker.io docker-compose-v2 cron ufw unattended-upgrades
systemctl enable --now docker cron
docker compose version

say "Setting the clock to Tehran time"
# The nightly jobs run at Tehran times. The containers keep UTC.
timedatectl set-timezone Asia/Tehran

say "Adding swap"
# Memory to spare for the moments the server needs more than it has.
if [[ -z $(swapon --show --noheadings) ]]; then
  fallocate -l 2G /swapfile
  chmod 600 /swapfile
  mkswap /swapfile > /dev/null
  swapon /swapfile
  grep -q '^/swapfile ' /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab
fi
swapon --show

say "Making the user $DEPLOY_USER"
id "$DEPLOY_USER" > /dev/null 2>&1 || useradd --create-home --shell /bin/bash "$DEPLOY_USER"
# Running docker is all it needs.
usermod --append --groups docker "$DEPLOY_USER"
home=$(getent passwd "$DEPLOY_USER" | cut -d: -f6)
install -d -m 700 -o "$DEPLOY_USER" -g "$DEPLOY_USER" "$home/.ssh"
touch "$home/.ssh/authorized_keys"
grep -qxF "$KEY" "$home/.ssh/authorized_keys" || echo "$KEY" >> "$home/.ssh/authorized_keys"
chown "$DEPLOY_USER:$DEPLOY_USER" "$home/.ssh/authorized_keys"
chmod 600 "$home/.ssh/authorized_keys"

say "Making $APP_DIR"
install -d -m 750 -o "$DEPLOY_USER" -g "$DEPLOY_USER" "$APP_DIR" "$APP_DIR/incoming"
install -d -m 700 -o "$DEPLOY_USER" -g "$DEPLOY_USER" "$APP_DIR/backups"

say "Letting in only SSH, HTTP and HTTPS"
# Every port SSH listens on, and the one this session came in on, so the firewall can never
# lock you out.
ports=$(sshd -T 2> /dev/null | awk '$1 == "port" { print $2 }' || true)
ports="$ports ${SSH_CONNECTION##* }"
for port in $ports 22; do
  [[ $port =~ ^[0-9]+$ ]] && ufw allow "$port/tcp" > /dev/null
done
ufw allow 80/tcp > /dev/null
ufw allow 443/tcp > /dev/null
ufw allow 443/udp > /dev/null
ufw --force enable > /dev/null
ufw status

say "The server is ready"
echo "GitHub Actions can now sign in as $DEPLOY_USER and deploy to $APP_DIR."
# GitHub Actions checks that it reached this server, and not one pretending to be it, with the
# server's own keys. They are listed under the name the deploy workflow gives the server.
echo "Put these lines in the DEPLOY_KNOWN_HOSTS secret on GitHub (docs/deployment.md):"
echo
for file in /etc/ssh/ssh_host_*_key.pub; do
  echo "chart-studio-server $(cut -d' ' -f1,2 "$file")"
done
exit 0
