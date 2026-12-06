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
    gateway["Payment gateway"]
    mail["Email service"]

    browser -- HTTPS --> nginx
    nginx -- "/api, /health" --> api
    api --> db
    api --> files
    api -- "start and verify a payment" --> gateway
    browser -- "pays on the gateway's page" --> gateway
    api -- "confirmation and password links" --> mail
```

| Part | What it does | Where |
| --- | --- | --- |
| Page | Charts, the summary and the analysis workspaces; sign-in, plans and saved work as they are built | `frontend/` |
| nginx | Serves the built page and passes `/api`, `/health`, `/docs` and `/openapi.json` to the backend | `frontend/nginx.conf` |
| API | Reads files, runs the analyses and, from step 2 on, handles accounts, plans, payments and saved work | `backend/` |
| Database | Accounts, plans, payments and saved work | `db` service, [database.md](database.md) |
| File store | The uploaded files that people save in projects (step 5) | to be chosen in step 5 |
| Payment gateway | Takes the money; the API never sees card numbers | step 4 |
| Email service | Sends confirmation and password links | step 2 |

The file store, the gateway and the email service are planned; the rest runs today.

## Inside the backend

```text
backend/src/chart_studio_api/
  main.py       builds the app and adds the routers
  config.py     settings from CHART_STUDIO_* environment variables
  schemas.py    request and response shapes of the analysis endpoints
  api/          HTTP only: read the request, call a service, shape the answer
  services/     the work: reading files, statistics, XRD and Raman analysis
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

## Free and paid parts

Charts and XRD are free and work without an account. Every other analysis needs a plan that
unlocks it ([ADR 0002](adr/0002-subscriptions-and-feature-access.md)). The rule:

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
