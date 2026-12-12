# deploy/

The site on its server. How to set the server up, and everything about running it there, is in
[docs/deployment.md](../docs/deployment.md); why it is built this way is in
[ADR 0007](../docs/adr/0007-production-and-launch.md).

| File | What it does |
| --- | --- |
| `compose.yml` | The production stack: PostgreSQL, the backend, the page and Caddy. Only Caddy is reachable from outside. |
| `Caddyfile` | HTTPS for the domain, or plain HTTP on the server's address until there is one. |
| `env.example` | Every setting of the site; the first deploy copies it to `.env` on the server. |
| `setup-server.sh` | Prepares a new Ubuntu 24.04 server, once. |
| `deploy.sh` | Puts a version live, after a backup, and starts the version before again if it fails. |
| `backup.sh` | Backs up the database and the saved files; cron runs it every night. |
| `restore.sh` | Puts a backup back. |
| `set-address.sh` | Moves the site to its domain with HTTPS, or to the server's address. |
| `common.sh` | Shared by the scripts: messages and the lines of `.env`. |

GitHub Actions sends these files and the images to `/opt/chart-studio` on every deploy
(`.github/workflows/deploy.yml`). The CI job **Production stack** runs them on every pull request.
