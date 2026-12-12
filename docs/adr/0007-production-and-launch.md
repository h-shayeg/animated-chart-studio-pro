# 0007. Production and launch: a server in Iran, images sent from CI, Caddy, backups and the legal pages

- Status: Accepted
- Date: 2026-12-12

## Context

Step 7 puts the site on a server and opens it. The owner chose a virtual server in Iran: it is
paid in rials, it is close to the people using the site, and it stays reachable when the
international internet is cut. That choice shapes the rest:

- **Docker Hub refuses addresses in Iran**, and so do Docker's own package servers. A server that
  builds or pulls its images there cannot even get PostgreSQL.
- There is **no domain yet**, so the site must work over plain HTTP on the server's address first
  and move to HTTPS later without changes to the code.
- Buyers pay by card transfer, so the site needs **terms, a privacy policy and a refund policy**
  with the seller's details. eNamad, needed later for a payment gateway, asks for the same.
- One person runs the site: updates, backups and renewals must happen by themselves, and going
  back from a bad update must be one command.

## Decision

### Images are built in GitHub Actions and sent over SSH

- The **Deploy** workflow builds the backend and frontend images on every push to `main`, pulls
  PostgreSQL and Caddy, and sends the server **only the images it does not have**, as compressed
  `docker save` archives over SSH. `deploy.sh` loads them.
- **No registry**: GitHub Container Registry's reach from Iranian servers is uncertain, and a
  registry on the server would be one more service to run. The price is that each update sends
  the whole backend image, about 200 MB compressed and most of it the scientific Python packages,
  rather than only its changed layers. PostgreSQL and Caddy
  are sent once, and again only when asked (**Send every image**).
- **Docker comes from Ubuntu's archive** (`docker.io`, `docker-compose-v2`), which Iranian hosts
  mirror.
- The workflow does nothing until the repository variable `DEPLOY_HOST` is set, so it stays
  green before there is a server. It signs in as a user that can run Docker and nothing else,
  and checks the server's own keys (`DEPLOY_KNOWN_HOSTS`, under a fixed name so the port does not
  matter).

### A production stack of its own

- `deploy/compose.yml` is a separate file, not an override of the development one: it builds
  nothing, names the images by the commit they were built from, publishes **only Caddy's ports**,
  and limits every container's log to 50 MB. Overrides add to lists such as `ports` rather than
  replace them, so closing the backend's port with one is easy to get wrong.
- **Caddy in front** gets a certificate from Let's Encrypt and renews it by itself once
  `SITE_ADDRESS` is a domain, sends HTTP to HTTPS, and adds HSTS. Until then `SITE_ADDRESS=:80`
  serves plain HTTP. nginx and certbot would do the same with more parts to keep working.
- `set-address.sh` changes the three settings that go together (`SITE_ADDRESS`,
  `CHART_STUDIO_PUBLIC_URL`, `CHART_STUDIO_COOKIE_SECURE`), so a domain cannot be half set.
- Caddy replaces any `X-Forwarded-For` a visitor sends, so the address the backend logs and
  limits by is the visitor's own.
- nginx looks the backend's address up again every 10 seconds through Docker's DNS, instead of
  once at start. A change to `.env` or `set-address.sh` recreates the backend alone, and it may
  come back with a new address; nginx would otherwise keep calling the old one.

### Deploying, and going back

- `deploy.sh` backs up, starts the new version with `docker compose up --wait`, then asks the API
  for the plans through nginx (which needs the page, the backend and the database). If that
  fails it starts the version before again and stops with an error.
- It keeps the version before and removes older ones, so going back by hand is `./deploy.sh TAG`.
- **Migrations only go forward.** Going back runs the old code; when an update changed the
  database in a way the old code cannot read, the backup made just before the update is restored
  too. Writing down-migrations for every change would cost more than it saves at this size.
- The first deploy writes `.env` from `env.example` with a random database password (48 hex
  digits, so it never needs escaping in the database URL), readable only by its owner. `.env` is
  never sent from CI: secrets live on the server, and the SSH key in GitHub's secrets.

### Backups

- `backup.sh` writes `pg_dump`'s custom format and a tar of the saved files, with checksums, into
  a folder per backup, readable only by `deploy`. cron runs it every night, `deploy.sh` before
  every update, and the newest 14 are kept.
- `restore.sh` checks the checksums, asks, stops the site, drops the `public` schema and loads
  the backup **in one transaction**, then puts the files back. Dropping the schema, rather than
  `pg_restore --clean`, also removes tables a newer migration added, so the old schema comes back
  whole and the next start migrates it again.
- A copy off the server is the owner's job for now ([deployment guide](../deployment.md#backups)).
  Object storage, such as an S3-compatible service, can take it over later.
- The CI job **Production stack** runs the real scripts on every pull request: a first deploy,
  saving work, a backup, a change, the restore and its check, an update to a second version, and
  HTTPS with Caddy's own certificate for `localhost`.

### Releases

- A release is published when `main` gets a version number with no tag yet: the workflow tags
  the commit, publishes the images and writes the GitHub release from the changelog. A tag pushed
  with GitHub's own token would not start another workflow, so tagging and publishing are one
  workflow.

### The legal pages

- `/terms`, `/privacy` and `/refunds` in English and Persian, and `/contact`. The texts are in
  `frontend/src/legal/content.ts`, with the same sections and paragraphs in both languages (a test
  checks it). They describe what the site actually does: what it keeps, the one cookie, the logs,
  card transfers confirmed by an admin, no automatic renewal, and refunds in full within 7 days as
  the owner chose. They are a starting point for a lawyer to check, not legal advice.
- **The seller's details and the refund period come from the server's settings**
  (`CHART_STUDIO_SELLER_*`, `CHART_STUDIO_REFUND_DAYS`) through `GET /api/v1/site`, so the same
  build serves any seller, and nothing personal is in the code. The pricing page gets the refund
  period with the plans it already loads.
- The footer only links to the pages and fetches nothing, so every page loads exactly as before.

## Consequences

- The server needs only Ubuntu, Docker from Ubuntu, and SSH. It never reaches Docker Hub.
- Every merge to `main` goes live within minutes, with a backup first and an automatic way back.
- Updates send about 200 MB from GitHub to the server, the first one about 350 MB. If that
  becomes slow, a registry on the server would send only the changed layers.
- The first certificate, and its renewals, need ports 80 and 443 reachable from outside Iran.
- The backups are on the same server until a copy is kept elsewhere.
- Changing what the legal pages say means changing `content.ts` and `LEGAL_UPDATED`, and a new
  release.
