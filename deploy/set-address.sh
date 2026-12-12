#!/usr/bin/env bash
# Says where the site answers (docs/deployment.md):
#   ./set-address.sh 185.0.0.10   plain HTTP on the server's own address, until there is a domain
#   ./set-address.sh example.ir   HTTPS on a domain whose DNS points at this server. Caddy gets
#                                 the certificate from Let's Encrypt and renews it by itself.
set -Eeuo pipefail
cd "$(dirname "$0")"
# shellcheck source=deploy/common.sh
source ./common.sh

address=${1:-}
address=${address,,}
if [[ $address =~ ^[0-9]{1,3}(\.[0-9]{1,3}){3}$ ]]; then
  set_env SITE_ADDRESS ":80"
  set_env CHART_STUDIO_PUBLIC_URL "http://$address"
  set_env CHART_STUDIO_COOKIE_SECURE false
  where="http://$address"
elif [[ $address =~ ^([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$ || $address == localhost ]]; then
  set_env SITE_ADDRESS "$address"
  set_env CHART_STUDIO_PUBLIC_URL "https://$address"
  # The sign-in cookie then travels over HTTPS only, and the API asks for HTTPS (HSTS).
  set_env CHART_STUDIO_COOKIE_SECURE true
  where="https://$address"
else
  fail "give the server's address or a domain, for example: ./set-address.sh example.ir"
fi

say "Restarting with the new address"
docker compose up --detach --wait --wait-timeout 180
say "${green}The site answers at $where${reset}"
[[ $where == https://* ]] && ok "the first certificate takes up to a minute; docker compose logs caddy shows it"
exit 0
