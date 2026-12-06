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
        files[("file store<br/>uploaded files")]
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
| Page | Charts, the summary and the analysis workspaces; sign-in, plans and saved work as they are built | `frontend/` |
| nginx | Serves the built page and passes `/api`, `/health`, `/docs` and `/openapi.json` to the backend | `frontend/nginx.conf` |
| API | Reads files, runs the analyses and, from step 2 on, handles accounts, plans, payments and saved work | `backend/` |
| Database | Accounts, plans, payments and saved work | `db` service, [database.md](database.md) |
| File store | The uploaded files that people save in projects (step 5) | to be chosen in step 5 |
| Payment | Card-to-card transfers with a unique amount, confirmed by an admin; a gateway can be added later | [ADR 0004](adr/0004-card-transfer-payments.md) |
| Email service | Sends confirmation and password links | any SMTP server, set in the settings |

The file store is planned; the rest runs today. Without an SMTP server, emails
are printed in the backend's log.

## Inside the backend

```text
backend/src/chart_studio_api/
  main.py       builds the app and adds the routers
  config.py     settings from CHART_STUDIO_* environment variables
  schemas.py    request and response shapes of the analysis endpoints
  security.py   refuses requests that other sites send in a signed-in user's name
  api/          HTTP only: read the request, call a service, shape the answer
    deps.py     what endpoints ask for: the database session, the settings, the signed-in user
  services/     the work: reading files, statistics, XRD and Raman analysis, accounts,
                passwords, emails and rate limits
  data/         the XRD and Raman reference libraries (JSON)
  db/
    base.py     naming rules, UUID keys, UTC times, JSON type
    engine.py   the connection and one session per request
    models/     the tables, one module per group
    migrations/ Alembic: env.py and the numbered migrations
```

The layers only call downwards: `api` uses `services` and `db`, `services` never import
`api`. The analysis services do not touch the database, so they stay plain functions that are
easy to test.

## How a request runs

1. The browser calls `/api/v1/...` on the same address as the page; nginx passes it on.
2. FastAPI checks the request body against its schema and answers 422 with the reason if it
   does not fit.
3. An endpoint that needs the database gets a session from `get_session`. It commits what it
   changes; anything not committed is rolled back when the request ends.
4. The service does the work and the endpoint returns the answer as JSON.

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

## Health checks

| Path | Answers 200 when | Used by |
| --- | --- | --- |
| `/health` | the process is up | the page's status dot |
| `/health/ready` | the process is up and the database answers | Docker's health check of the backend |

The frontend container only starts once the backend is healthy, so the page is never served
before the API can work.

## Starting up

`docker compose up --build` starts three containers in order: `db`, then `backend`, then
`frontend`. When the backend starts, it first runs `alembic upgrade head`, so the database is
always at the newest migration before the API takes requests.

## Decisions

The important choices are written down as decision records in [adr/](adr/README.md).
