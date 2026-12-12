#!/usr/bin/env bash
# Puts a backup back: the database and the saved files exactly as they were then
# (docs/deployment.md). What was saved after it is lost, so it asks first.
#   ./restore.sh backups/20261212-033000
set -Eeuo pipefail
cd "$(dirname "$0")"
# shellcheck source=deploy/common.sh
source ./common.sh

dir=${1:-}
dir=${dir%/}
[[ -n $dir && -f $dir/SHA256SUMS ]] \
  || fail "give a folder in backups/, for example: ./restore.sh backups/20261212-033000"
(cd "$dir" && sha256sum --check --quiet SHA256SUMS) || fail "the backup in $dir is damaged"

if [[ ${RESTORE_YES:-} != yes ]]; then
  read -r -p "The site's data will be replaced with $dir. Type yes to go on: " answer
  [[ $answer == yes ]] || fail "nothing was changed"
fi

say "Stopping the site"
docker compose stop caddy frontend backend

say "Putting the database back"
# In one transaction: the old tables are dropped and the backup's are made, or nothing changes.
docker compose exec -T db sh -c '
  { echo "SET client_min_messages = warning; DROP SCHEMA public CASCADE; CREATE SCHEMA public;"
    pg_restore --no-owner --file -; } |
    psql --quiet --username chart_studio --dbname chart_studio --set ON_ERROR_STOP=1 --single-transaction
' < "$dir/database.dump" > /dev/null

say "Putting the saved files back"
docker compose run --rm --no-deps -T --entrypoint sh backend \
  -c 'find /data/files -mindepth 1 -delete && tar --extract --gzip --directory /data/files' \
  < "$dir/files.tar.gz"

say "Starting the site"
docker compose up --detach --wait --wait-timeout 180
say "${green}The site runs again with the data of $dir${reset}"
