# Running the site on a server

This guide takes the site from this repository to a server on the internet, and covers what
running it involves afterwards: updates, backups, the domain and HTTPS. The reasons behind the
choices are in [ADR 0007](adr/0007-production-and-launch.md).

- [How it fits together](#how-it-fits-together)
- [The server](#the-server)
- [Setting it up, once](#setting-it-up-once)
- [The domain and HTTPS](#the-domain-and-https)
- [Updates](#updates)
- [Backups](#backups)
- [Email](#email)
- [Where the secrets are](#where-the-secrets-are)
- [Everyday commands](#everyday-commands)
- [When something goes wrong](#when-something-goes-wrong)
- [Before the site opens](#before-the-site-opens)

## How it fits together

```mermaid
flowchart LR
    visitor([Visitor]) -->|"HTTPS 443, HTTP 80"| caddy
    subgraph server["Server: /opt/chart-studio"]
        caddy["Caddy<br/>HTTPS certificate"] --> frontend["nginx<br/>the page"]
        frontend -->|"/api/, /health"| backend["Backend<br/>FastAPI"]
        backend --> db[("PostgreSQL")]
        backend --> files[("Saved files")]
        cron["cron<br/>03:30 backup<br/>09:00 reminders"] -.-> backend
    end
    github["GitHub Actions<br/>builds the images"] -->|"SSH: images and deploy.sh"| server
```

- Only **Caddy** can be reached from outside, on ports 80 and 443. It gets a free certificate
  from Let's Encrypt and renews it by itself. The page, the backend and the database talk on the
  stack's own network; the backend's and the database's ports are not published.
- **Nothing on the server comes from Docker Hub**, which refuses servers in Iran. GitHub Actions
  builds the site's images, pulls PostgreSQL and Caddy, and sends the server over SSH only the
  images it does not have yet (`.github/workflows/deploy.yml`). Docker itself comes from Ubuntu's
  own archive.
- The files that run on the server are in [`deploy/`](../deploy):

| File | What it does |
| --- | --- |
| `compose.yml` | The four services, their volumes, log limits and health checks. |
| `Caddyfile` | HTTPS for the domain, or plain HTTP until there is one. |
| `env.example` | Every setting of the site, copied to `.env` on the first deploy. |
| `setup-server.sh` | Prepares a new Ubuntu server, once. |
| `deploy.sh` | Puts a version live: a backup, the new version, a check, and the version before if it fails. |
| `backup.sh`, `restore.sh` | Back up the database and the saved files, and put a backup back. |
| `set-address.sh` | Moves the site to its domain with HTTPS, or to the server's address. |

## The server

A virtual server (VPS) in Iran is a good fit: it is paid in rials, it is close to the people
using the site, and it stays reachable when the international internet is cut.

The site needs little. To start with:

- **2 CPU cores, 2 GB of memory, 40 GB of disk** (setup adds 2 GB of swap);
- **Ubuntu 24.04**;
- a **public IPv4 address**, with ports 22, 80 and 443 open.

A bigger server is not needed until many people use the site at once. The disk holds the
database, the saved files (up to 2 GB per professional account) and two weeks of backups;
`df -h` shows how full it is.

## Setting it up, once

These steps are done from your own computer, in the project's folder. `SERVER` is the server's
address, for example `185.0.0.10`.

**1. Make the key GitHub Actions signs in with.** It is used for nothing else.

```bash
ssh-keygen -t ed25519 -N "" -C github-actions -f ~/.ssh/chart-studio-deploy
```

**2. Prepare the server.** This installs Docker, makes the user `deploy`, makes
`/opt/chart-studio`, lets in only SSH, HTTP and HTTPS, sets the clock to Tehran time and adds
swap. Running it again is safe.

```bash
ssh root@SERVER "bash -s -- '$(cat ~/.ssh/chart-studio-deploy.pub)'" < deploy/setup-server.sh
```

At the end it prints a few lines that start with `chart-studio-server`: the server's own keys.

**3. Tell GitHub where the server is.** In the repository on GitHub, **Settings → Secrets and
variables → Actions**, or with `gh`:

| Name | Kind | Value |
| --- | --- | --- |
| `DEPLOY_SSH_KEY` | secret | the private key: `gh secret set DEPLOY_SSH_KEY < ~/.ssh/chart-studio-deploy` |
| `DEPLOY_KNOWN_HOSTS` | secret | the `chart-studio-server ...` lines from step 2: `gh secret set DEPLOY_KNOWN_HOSTS` and paste them |
| `DEPLOY_HOST` | variable | the server's address: `gh variable set DEPLOY_HOST --body SERVER` |
| `DEPLOY_PORT` | variable | only if SSH is not on port 22 |

Until `DEPLOY_HOST` is set, the deploy workflow does nothing.

**4. Deploy for the first time.** **Actions → Deploy → Run workflow**, or
`gh workflow run deploy.yml`. The first time sends every image, about 350 MB, so it takes a few
minutes; later updates send about 200 MB. `deploy.sh` writes `/opt/chart-studio/.env` with a
new random database password.

**5. Fill in the settings.** On the server:

```bash
ssh root@SERVER
cd /opt/chart-studio
nano .env                     # the seller, the card, email: see the comments in the file
./set-address.sh SERVER       # the site answers at http://SERVER until there is a domain
```

**6. Make your account an admin and set the prices.** Sign up on the site first, then:

```bash
docker compose exec backend chart-studio-admin role you@example.com admin
docker compose exec backend chart-studio-admin price set pro 30 500000
```

## The domain and HTTPS

1. Register a domain. A `.ir` domain is registered through IRNIC (nic.ir) or one of its
   resellers; eNamad also accepts other domains.
2. At the domain's DNS, add an **A record** for the domain with the server's address.
3. Once the name points at the server (`ping example.ir` shows its address), on the server:

```bash
cd /opt/chart-studio && ./set-address.sh example.ir
```

This sets three lines of `.env` (`SITE_ADDRESS`, `CHART_STUDIO_PUBLIC_URL`,
`CHART_STUDIO_COOKIE_SECURE=true`) and restarts the site. Caddy gets a certificate within a
minute and sends visitors who come over HTTP to HTTPS; `docker compose logs caddy` shows it.

Let's Encrypt checks the domain from outside Iran, so ports 80 and 443 must be reachable from
abroad when the certificate is first made. Caddy renews it 30 days before it ends, so a short
cut of the international internet does no harm.

## Updates

Every change merged into `main` goes live by itself: the **Deploy** workflow builds the images,
sends the ones the server does not have, and runs `deploy.sh`, which:

1. backs up the database and the saved files;
2. starts the new version, which brings the database up to date before the API starts;
3. checks that the page, the API and the database answer;
4. if they do not, starts the version before again and stops with an error, so the workflow
   turns red;
5. keeps the version before, to go back to it, and removes older ones.

**Going back to the version before**, by hand: `docker image ls chart-studio-backend` lists the
versions the server has, by tag; then `./deploy.sh TAG`. Database migrations only go forward: if
a new version changed the database in a way the old one cannot use, restore the backup made
before the update as well ([Backups](#backups)).

PostgreSQL and Caddy are sent once and then kept. To send them again, after their versions in
`deploy/compose.yml` change or for their security updates, run the Deploy workflow by hand with
**Send every image** ticked.

A release (the tag, the images on GitHub Container Registry and the GitHub release) is published
by itself when `main` gets a new version number ([release workflow](../.github/workflows/release.yml)).

## Backups

- **When**: every night at 03:30, and before every update.
- **What**: `backups/DATE-TIME/` holds `database.dump` (the whole database, from `pg_dump`),
  `files.tar.gz` (every saved file) and `SHA256SUMS` to check them. Only the user `deploy` can
  read them.
- **How many**: the newest 14 (`KEEP_BACKUPS` in `.env`). `backups/backup.log` lists each one.
- **By hand**: `./backup.sh`.
- **Putting one back** replaces everything with the backup, after asking:

```bash
./restore.sh backups/20261212-033000
```

The database is put back in one transaction: either the backup's data, or nothing changed.
The CI job **Production stack** backs up, changes things, restores and checks the result on every
pull request.

**Keep a copy somewhere else.** A backup on the server is lost with the server. From time to
time, copy the newest one to your computer:

```bash
scp -r root@SERVER:/opt/chart-studio/backups/20261212-033000 ~/chart-studio-backups/
```

## Email

Until email is set, `CHART_STUDIO_MAIL_BACKEND=console` only writes each message in the
backend's log (`docker compose logs backend`). Real emails (confirmations, new passwords,
payments, reminders) need an SMTP server: an email service, or the mail server of your host or
company. Set the `CHART_STUDIO_SMTP_*` lines of `.env`, set `CHART_STUDIO_MAIL_BACKEND=smtp`, and
run `docker compose up -d`.

## Where the secrets are

| Secret | Where it is |
| --- | --- |
| The database password, SMTP password, the card | `/opt/chart-studio/.env` on the server, readable only by `deploy` and root |
| The key GitHub Actions signs in with | the `DEPLOY_SSH_KEY` secret on GitHub, and `~/.ssh/chart-studio-deploy` on your computer |
| The server's own keys | the `DEPLOY_KNOWN_HOSTS` secret: GitHub Actions stops if another machine answers |

None of them is in the repository. `.env` is never sent by the deploy workflow; it is made once
on the server and kept.

## Everyday commands

On the server, in `/opt/chart-studio`:

| To | Run |
| --- | --- |
| See what runs | `docker compose ps` |
| Read the backend's log | `docker compose logs -f backend` |
| Use the admin command | `docker compose exec backend chart-studio-admin --help` |
| Apply a change to `.env` | `docker compose up -d` |
| See the nightly jobs | `crontab -u deploy -l` |
| See the reminders sent | `cat remind.log` |
| See how full the disk is | `df -h` |

## When something goes wrong

- **The Deploy workflow is red**: its log says which step. "Permission denied" means the key or
  `DEPLOY_HOST` is wrong; "Host key verification failed" means `DEPLOY_KNOWN_HOSTS` does not
  match the server. If `deploy.sh` stopped, the version before is running again; its log is in
  the workflow, and `docker compose logs backend` on the server says why the new one did not
  start.
- **The site does not answer**: `docker compose ps` shows which part is not healthy, and
  `docker compose logs PART` why.
- **No certificate**: `docker compose logs caddy`. The domain must point at the server, and ports
  80 and 443 must be open.
- **The disk is full**: `df -h`, then `du -sh backups /var/lib/docker`. Lower `KEEP_BACKUPS`, or
  move to a bigger disk.

## Before the site opens

- [ ] The seller's name, email, phone and address are set in `.env`: the terms, privacy and
      refund pages and eNamad need them.
- [ ] Have a lawyer read the terms, privacy and refund pages (`frontend/src/legal/content.ts`).
- [ ] The card for transfers is set, and the prices.
- [ ] Email is set, and a test message arrives (sign up with a new address).
- [ ] The domain shows the site over HTTPS.
- [ ] A backup has been restored once on purpose, and a copy kept off the server.
- [ ] SSH accepts keys only: once your own key works for `root`, set
      `PasswordAuthentication no` in `/etc/ssh/sshd_config` and run `systemctl reload ssh`.
- [ ] Apply for eNamad (enamad.ir) with the domain; once it is granted, a payment gateway can be
      added (see the [roadmap](roadmap.md)).
