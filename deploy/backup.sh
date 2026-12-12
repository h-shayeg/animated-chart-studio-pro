#!/usr/bin/env bash
# Backs up the database and the saved files into backups/DATE-TIME (docs/deployment.md), and
# keeps the newest KEEP_BACKUPS of them (14 unless .env says otherwise). cron runs it every night
# and deploy.sh before every update.
#   ./backup.sh
#
# A backup on the server is lost with the server: copy one somewhere else from time to time.
set -Eeuo pipefail
cd "$(dirname "$0")"
# shellcheck source=deploy/common.sh
source ./common.sh
# The backups hold people's data: only this user may read them.
umask 077

keep=$(get_env KEEP_BACKUPS)
[[ $keep =~ ^[1-9][0-9]*$ ]] || keep=14

mkdir -p backups
# What a backup that stopped half way left behind.
rm -rf backups/*.partial
name=$(date +%Y%m%d-%H%M%S)
work=backups/$name.partial
mkdir "$work"

docker compose exec -T db pg_dump --username chart_studio --dbname chart_studio --format custom \
  > "$work/database.dump"
docker compose exec -T backend tar --create --gzip --directory /data/files . > "$work/files.tar.gz"
(cd "$work" && sha256sum database.dump files.tar.gz > SHA256SUMS)
mv "$work" "backups/$name"

shopt -s nullglob
all=(backups/2*[0-9])
if ((${#all[@]} > keep)); then
  rm -rf "${all[@]:0:${#all[@]}-keep}"
fi

echo "$(date '+%F %T') backup written: backups/$name ($(du -sh "backups/$name" | cut -f1))"
