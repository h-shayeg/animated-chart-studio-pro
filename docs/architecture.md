# Architecture

How the parts of Animated Chart Studio fit together, and the rules that hold across them. The
tables are on their own page, [database.md](database.md).

## The parts

```mermaid
flowchart LR
    browser["Browser<br/>React page"]
    subgraph server["Server (Docker Compose)"]
        nginx["frontend<br/>nginx: the page and /api"]
        api["backend<br/>FastAPI"]
        db[("db<br/>PostgreSQL")]
        files[("file store<br/>saved files, volume /data/files")]
    end
    bank["Bank: card-to-card transfer"]
    mail["Email service"]

    browser -- HTTPS --> nginx
    nginx -- "/api, /health" --> api
    api --> db
    api --> files
    browser -- "the buyer transfers the amount in their bank's app" --> bank
    api -- "confirmation and password links" --> mail
```

| Part | What it does | Where |
| --- | --- | --- |
| Page | Charts, the summary and the analysis workspaces; accounts, plans, payments and saved work | `frontend/` |
| nginx | Serves the built page and passes `/api`, `/health`, `/docs` and `/openapi.json` to the backend | `frontend/nginx.conf` |
| API | Reads files, runs the analyses, and handles accounts, plans, payments and saved work | `backend/` |
| Database | Accounts, plans, payments and saved work | `db` service, [database.md](database.md) |
| File store | The files people save in projects, kept apart from the database | a folder on the server (`CHART_STUDIO_STORAGE_DIR`), [ADR 0005](adr/0005-saved-work-and-file-store.md) |
| Payment | Card-to-card transfers with a unique amount, confirmed by an admin; a gateway can be added later | [ADR 0004](adr/0004-card-transfer-payments.md) |
| Email service | Sends confirmation and password links | any SMTP server, set in the settings |

Without an SMTP server, emails are printed in the backend's log.

## Inside the backend

```text
backend/src/chart_studio_api/
  main.py       builds the app and adds the routers
  config.py     settings from CHART_STUDIO_* environment variables
  schemas.py    request and response shapes of the analysis endpoints
  security.py   refuses requests that other sites send in a signed-in user's name, and adds
                the security headers to every answer
  observability.py  request ids and logs (text, or one JSON object per line)
  api/          HTTP only: read the request, call a service, shape the answer
    deps.py     what endpoints ask for: the database session, the settings, the signed-in user
  services/     the work: reading files, statistics, the shared spectrum steps (spectrum.py),
                XRD, Raman, FTIR, UV-Vis, PL, XPS, EDS, XAS, NMR, MS, TGA/DSC and TPD/TPR analysis, accounts,
                passwords, emails, rate limits, plans, payments, saved work (workspace.py) and
                the file store (storage.py)
  data/         the XRD and Raman reference libraries and the FTIR group table (JSON)
  db/
    base.py     naming rules, UUID keys, UTC times, JSON type
    engine.py   the connection and one session per request
    models/     the tables, one module per group
    migrations/ Alembic: env.py and the numbered migrations
```

The layers only call downwards: `api` uses `services` and `db`, `services` never import
`api`. The analysis services do not touch the database, so they stay plain functions that are
easy to test. Every spectrum tool chains the steps of `services/spectrum.py` and adds its own
science ([ADR 0008](adr/0008-shared-spectrum-engine.md)); on the page, every tool is a
description around one `SpectrumWorkspace`.

## How a request runs

1. The browser calls `/api/v1/...` on the same address as the page; nginx passes it on, with the
   visitor's address in `X-Forwarded-For`.
2. The request gets an id (`X-Request-ID`); a request from another site that would change
   something is refused; a heavy request over its limit gets 429.
3. FastAPI checks the request body against its schema and answers 422 with the reason if it
   does not fit.
4. An endpoint that needs the database gets a session from `get_session`. It commits what it
   changes; anything not committed is rolled back when the request ends.
5. The service does the work and the endpoint returns the answer as JSON, with the security
   headers and the request id; one log line records the method, path, status, time and user.

## Accounts and sessions

How accounts work, and why, is in [ADR 0003](adr/0003-accounts-and-sessions.md). In short:

```mermaid
sequenceDiagram
    participant B as Browser
    participant A as API
    participant D as Database
    participant M as Email
    B->>A: POST /api/v1/auth/register (email, password)
    A->>D: user with an Argon2id hash, session, confirmation token (hashes only)
    A-->>B: 201 and the session cookie (HttpOnly, SameSite=Lax)
    A->>M: link /verify-email?token=...
    B->>A: GET /api/v1/auth/me with the cookie
    A->>D: find the session by the hash of the cookie
    A-->>B: the user
```

- The cookie holds a random token; the database holds only its hash. Signing out, a new
  password or a switched-off account ends a session at once.
- Endpoints that need an account take `CurrentUser` (or `CurrentSession`) from `api/deps.py`; it
  answers 401 for anyone not signed in.
- A request that changes something is refused (403) when its `Origin` header names another site
  (`security.py`).
- Signing in, signing up and asking for emails are limited per address and per IP address.

On the page, `src/auth/store.ts` asks `/api/v1/auth/me` once when the page opens and keeps the
user; the header shows "Sign in" or the user's name from it.

## Buying a plan

```mermaid
sequenceDiagram
    participant B as Buyer
    participant A as API
    participant K as Bank
    participant O as Admin
    B->>A: POST /api/v1/payments (a price)
    A-->>B: a unique amount (500,347 toman), the card, held for 24 hours
    B->>K: card-to-card transfer of exactly that amount
    B->>A: POST .../claim ("I have paid", last 4 digits)
    A->>O: email: a payment is waiting
    K-->>O: bank message: 5,003,470 rials arrived
    O->>A: /admin/payments: find by amount, confirm
    A->>A: payment paid, period added, audit log
    A-->>B: email: confirmed, plan active until ...
```

`services/payments.py` holds both the shared steps (open, cancel, confirm, which adds the period)
and what belongs to card transfers (the unique amount and its time limit). A gateway, added once
the site has an eNamad, will call the same `confirm`. Why it is built this way is in
[ADR 0004](adr/0004-card-transfer-payments.md).

## Saving and opening work

```mermaid
sequenceDiagram
    participant B as Browser
    participant A as API
    participant D as Database
    participant F as File store
    Note over B: the first Save in a tool
    B->>A: POST /api/v1/projects (a new project, if chosen)
    B->>A: POST /api/v1/projects/{id}/datasets (the file)
    A->>D: lock the user's row, check the plan's storage
    A->>F: write the file under its key (datasets/ab/ID)
    A->>D: the file's row (name, size, checksum, columns)
    B->>A: POST /api/v1/projects/{id}/analyses (tool, settings, result)
    A->>D: check the tool is in the plan and it fits, save it
    Note over B: later, from My projects
    B->>A: GET /api/v1/analyses/{id}
    B->>A: GET /api/v1/datasets/{id}/file
    A->>F: read it, check the checksum
    B->>A: POST /api/v1/datasets/parse (the file, read again)
    Note over B: the tool shows the saved settings and result
```

- A project, its files and its analyses belong to one user; anyone else gets 404.
- The limits of the plan count the saved files and analyses together, and are checked with the
  user's row locked, so two saves at the same moment cannot both pass. Nothing is deleted when a
  plan ends; only new saves are refused until the work fits again.
- A file is written before its row is committed, and removed if the commit fails; a deleted file's
  row goes first. `chart-studio-admin storage --clean` removes what a crash leaves behind.
- On the page, `projects/restore.ts` turns saved settings back into each tool's state, field by
  field, so an old save still opens.

Why it is built this way is in [ADR 0005](adr/0005-saved-work-and-file-store.md).

## Free and paid parts

Charts and XRD are free and work without an account. Every other analysis needs a plan that
unlocks it ([ADR 0002](adr/0002-subscriptions-and-feature-access.md)). How it is built:

- `services/access.py` works out what a user may use: the features of the free plan, plus those
  of every subscription running now; an admin may use everything. Without an account it is the
  free plan.
- The router of a paid tool carries `Depends(require_feature("raman"))` (`api/deps.py`). It
  answers **401** to someone without an account and **403** to a plan without the feature. A
  test calls every endpoint of every paid tool without an account, so a new tool cannot forget it.
- `GET /api/v1/access` tells the page what the caller may use; the page puts a lock on the other
  tabs and shows an offer to sign up or see the plans instead of the tool.
- `GET /api/v1/plans` lists the public plans, their features and their prices for the pricing
  page (`/pricing`).
- `chart-studio-admin grant EMAIL pro --days 30` gives a plan by hand, without a payment, and
  writes it to the audit log.

The rules behind it:

- **The server decides.** Every paid endpoint checks the user's plan itself. The page hides or
  locks what a user cannot use, but that is only a convenience: a request sent by hand is
  checked the same way.
- **Plans are data.** What each plan unlocks is in the `plan_features` table, so a change of
  offer does not need a new release.
- **A subscription is a prepaid period.** It counts while the current time is between its start
  and its end.
- **Limits are data too.** Each plan's `max_projects` and `max_storage_mb` limit saved work; the
  most generous plan running counts.

## Running the site

How the site is run day to day, and why, is in [ADR 0006](adr/0006-admin-and-operations.md).

- **The admin area** (`/admin`): payments (confirm, turn down, refund), accounts (find, give or
  take back a plan, make admin, switch off), plans and prices, and the audit log. The pages and
  `chart-studio-admin` share `services/admin.py`, and every change is written to the audit log
  with the admin and their address.
- **Reminders**: `chart-studio-admin remind`, run once a day by the server's scheduler, emails
  those whose last paid period ends within three days.
- **Limits** on reading files, analyses, saving work and opening payments, besides those on
  signing in (`api/limits.py`, `api/auth.py`).
- **Security headers** on every answer: the API's in `security.py`, the page's in
  `frontend/security-headers.conf` (a Content-Security-Policy that allows only the site's own
  scripts).
- **Logs**: one line per request, as JSON in Docker (`docker compose logs backend`), with a
  request id that the answer carries too.

## On the server

The site runs on its server from `deploy/`, as the [deployment guide](deployment.md) describes
([ADR 0007](adr/0007-production-and-launch.md)). It differs from the development stack in a few
ways:

- **Caddy** stands in front of nginx, gets the HTTPS certificate and renews it, and is the only
  part reachable from outside. The backend's port is not published.
- The images are **built by GitHub Actions** and sent to the server over SSH, since Docker Hub
  refuses servers in Iran. Every merge into `main` goes live, after a backup, and the version
  before starts again if the new one does not.
- The settings, the seller's details among them, are in `/opt/chart-studio/.env` on the server.
- cron backs up the database and the saved files every night and runs the reminders every
  morning.
- `GET /api/v1/site` gives the seller's details and the refund period to the terms, privacy,
  refund and contact pages.

## Health checks

| Path | Answers 200 when | Used by |
| --- | --- | --- |
| `/health` | the process is up | the page's status dot |
| `/health/ready` | the process is up, the database answers and has every migration | Docker's health check of the backend |

The frontend container only starts once the backend is healthy, so the page is never served
before the API can work.

## Starting up

`docker compose up --build` starts three containers in order: `db`, then `backend`, then
`frontend`. Two volumes keep the data: `db-data` for PostgreSQL and `files` for the saved files. When the backend starts, it first runs `alembic upgrade head`, so the database is
always at the newest migration before the API takes requests.

## Decisions

The important choices are written down as decision records in [adr/](adr/README.md).
