#!/usr/bin/env bash
# Puts a version of the site live on its server (docs/deployment.md).
#
# GitHub Actions runs it after sending the images (.github/workflows/deploy.yml). It can also be
# run by hand with the tag of a version the server still has, for example to go back to the
# version before:
#   ./deploy.sh 1a2b3c4d5e6f
#
# A backup is made first. If the new version does not start, the one before is started again.
set -Eeuo pipefail
cd "$(dirname "$0")"
# shellcheck source=deploy/common.sh
source ./common.sh

TAG=${1:-}
[[ $TAG =~ ^[0-9A-Za-z._-]+$ ]] \
  || fail "give the tag of a version, for example: ./deploy.sh 1a2b3c4d5e6f"

say "Loading the images that were sent"
shopt -s nullglob
for archive in incoming/*.tar.gz; do
  gunzip --stdout "$archive" | docker load
  rm -f "$archive"
done
shopt -u nullglob
for part in backend frontend; do
  docker image inspect "chart-studio-$part:$TAG" > /dev/null 2>&1 \
    || fail "the server has no image chart-studio-$part:$TAG"
done
ok "chart-studio-backend:$TAG and chart-studio-frontend:$TAG are here"

if [[ ! -f .env ]]; then
  say "Writing .env, with a new database password"
  (umask 077 && cp env.example .env)
  set_env POSTGRES_PASSWORD "$(od -An -tx1 -N24 /dev/urandom | tr -d ' \n')"
  warn "fill in the seller, the card and email in $PWD/.env (docs/deployment.md)"
fi
chmod 600 .env
PREVIOUS=$(get_env IMAGE_TAG)

# While the old version still runs, since the new one may change the database.
if [[ -n $(docker compose ps --quiet --status running db 2> /dev/null) ]]; then
  say "Backing up before the update"
  ./backup.sh
fi

# Starts the stack and asks the API, through the page, for the plans: that answer needs nginx,
# the backend and the database.
start() {
  docker compose up --detach --wait --wait-timeout 180 --remove-orphans \
    && docker compose exec -T caddy wget -q -O /dev/null http://frontend:8080/api/v1/plans
}

say "Starting version $TAG"
set_env IMAGE_TAG "$TAG"
if ! start; then
  if [[ -n $PREVIOUS && $PREVIOUS != "$TAG" ]]; then
    say "Version $TAG did not start: going back to $PREVIOUS"
    set_env IMAGE_TAG "$PREVIOUS"
    start || warn "version $PREVIOUS did not start either"
  fi
  fail "version $TAG did not start. Its log: docker compose logs backend"
fi
ok "every part is running and answering"

say "Setting the nightly jobs"
install -d -m 700 backups
if command -v crontab > /dev/null; then
  {
    { crontab -l 2> /dev/null || true; } | sed '/^# chart-studio begin/,/^# chart-studio end/d'
    cat << CRON
# chart-studio begin: written by deploy.sh (docs/deployment.md). Times are the server's.
30 3 * * * $PWD/backup.sh >> $PWD/backups/backup.log 2>&1
0 9 * * * cd $PWD && docker compose exec -T backend chart-studio-admin remind >> $PWD/remind.log 2>&1
# chart-studio end
CRON
  } | crontab -
  ok "a backup at 03:30 and the reminders at 09:00"
else
  warn "cron is not installed, so the nightly backup and the reminders do not run"
fi

say "Removing old versions"
# The version before stays, to go back to it.
while read -r image; do
  case "${image##*:}" in
    "$TAG" | "$PREVIOUS") ;;
    *)
      if docker image rm "$image" > /dev/null 2>&1; then ok "removed $image"; else warn "could not remove $image"; fi
      ;;
  esac
done < <(docker image ls --format '{{.Repository}}:{{.Tag}}' | grep -E '^chart-studio-(backend|frontend):' || true)
docker image prune --force > /dev/null

say "${green}Version $TAG is live${reset}"
