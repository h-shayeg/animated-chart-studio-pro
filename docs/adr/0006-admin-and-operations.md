# 0006. Admin pages and running the site: refunds, reminders, limits, headers and logs

- Status: Accepted
- Date: 2026-12-12

## Context

Step 6 makes the site something one person can run day to day. Until now an admin could only
confirm card transfers on a page; everything else (giving a plan, setting prices) needed the
terminal, and some things (refunds, reminders, a view of the audit log) did not exist. The site
also needed the things any public site needs before launch: limits on heavy requests, security
headers, and logs that help find a problem a user reports.

## Decision

### Admin pages

- **One admin area** at `/admin`, with tabs: payments, accounts, plans and prices, and the audit
  log. Every endpoint under `/api/v1/admin` needs an admin (401 or 403 otherwise; a test checks
  every one).
- **The same code serves the pages and `chart-studio-admin`** (`services/admin.py`), so the two
  can never disagree. Every change writes an audit event with the admin and the address the
  request came from; a change from the terminal says "command line".
- **An admin cannot take away their own admin role or switch off their own account**, so the
  site is never left without someone who can run it.
- **Switching an account off** ends its sessions at once and stops it signing in; its saved work
  and payments are kept, and switching it on again restores everything.

### Refunds

- The money goes back **through the bank, outside the site**; the admin then marks the payment
  refunded, with a reason for the log. The payment's period is taken back: the time it still had
  is removed, and periods of the same plan bought to start after it move earlier by that much,
  so the buyer keeps exactly the time they still pay for. The buyer gets an email saying until
  when the plan now runs.
- Only a paid payment can be refunded, once.

### Reminders

- A few days (`CHART_STUDIO_REMIND_DAYS`, 3) before the **last** period of a paid plan ends, its
  owner gets an email with a link to the plans. Someone who already bought the next period is not
  reminded. `subscriptions.reminded_at` (migration 0005) makes it once per period.
- `chart-studio-admin remind` sends them. It is meant to run once a day from the server's
  scheduler (cron), set up with the server in step 7; it is safe to run more often. An email
  server that fails half way does not cause the first emails to go again: each period is marked
  as soon as its email is sent.

### Request limits

- On top of the limits on signing in, signing up and emails (ADR 0003): reading files (60 per 10
  minutes per IP address), the analyses (240 per 10 minutes per IP address), saving work (240 an
  hour per user) and opening a payment (10 an hour per user). Over a limit, the answer is 429 with
  `Retry-After`.
- Behind nginx every request seemed to come from nginx, so limits per IP address counted all
  visitors together. uvicorn now runs with `--proxy-headers` and takes the visitor's address from
  `X-Forwarded-For`, which only nginx can set once the backend port is closed (step 7).
- The counts are in the memory of the one backend process, which is right for one server.

### Security headers

- **The API** sends `nosniff`, `X-Frame-Options: DENY`, a referrer policy, a permissions policy
  and `Cross-Origin-Opener-Policy`/`-Resource-Policy` on every answer, a Content-Security-Policy
  of `default-src 'none'` (it serves data, never a page; the interactive docs are left out, as
  they load scripts from a CDN), `Cache-Control: no-store` for `/api/`, and HSTS when
  `CHART_STUDIO_COOKIE_SECURE` says the site has HTTPS.
- **The page** gets its headers from nginx (`frontend/security-headers.conf`), with a
  Content-Security-Policy that allows only the site's own scripts and server. Styles may be inline
  (the chart library sets them), and images, video and workers may come from `blob:` and `data:`
  for the chart export. The policy was tried in Chrome on the built page: charts, export, XRD,
  saving and the admin pages work with no violation.

### Logs

- **One line per request** with a request id, method, path, status, time in milliseconds, the
  signed-in user's id and the visitor's address. Query strings, bodies, cookies and headers are
  never logged, so passwords and tokens never reach the log. Health checks are logged only at
  DEBUG.
- The id comes from a proxy's `X-Request-ID` when it looks sensible, or is made, and is sent back
  in `X-Request-ID`, so a problem a user reports can be found.
- `CHART_STUDIO_LOG_FORMAT=json` (Docker Compose) writes one JSON object per line, uvicorn's own
  lines included, for a log collector; `text` is for a terminal.

### The database's version

- `/health/ready` answers 503 when the database is not at the newest migration, and
  `chart-studio-admin` says "run `uv run alembic upgrade head`" instead of failing on a missing
  column. The Docker image already migrates at each start; this is for a database run by hand.

## Consequences

- Day-to-day work (confirming, refunding, giving a plan, changing prices, answering "what
  happened to my account?") is done on the pages, with a record of who did what.
- The reminder emails need the scheduler of step 7 to run every day; until then
  `chart-studio-admin remind` can be run by hand.
- A new external resource on the page (a font from a CDN, an analytics script) needs the
  Content-Security-Policy changed first, on purpose.
- Limits kept in memory reset when the backend restarts, and would need a shared store (Redis)
  with more than one backend process.
