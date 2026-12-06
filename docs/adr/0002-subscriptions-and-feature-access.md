# 0002. Subscriptions, and which parts are free

- Status: Accepted
- Date: 2026-12-06

## Context

Version 2 is a paid service. The owner wants the animated charts and the XRD analysis to stay
free, and every other analysis (Raman now, then FTIR, UV-Vis and the rest) to need a
subscription. The site is meant first for users in Iran, where payments go through Iranian
gateways. These gateways take a single payment and send the user back to the site; they do not
charge a card again every month by themselves.

## Decision

- **Free, without an account:** animated charts and XRD analysis. Asking for an account before
  anything can be tried loses people, and these two are what brings them in.
- **Paid:** every other analysis tool. Saving work in projects needs an account; the free plan
  allows a little of it and the paid plan much more.
- **What a plan unlocks is data, not code.** Every tool is a row in `features`, and
  `plan_features` says which plan has which. Someone without an account, or without a paid
  plan, gets what the Free plan has.
- **The server enforces access.** Each paid endpoint checks the plan of the user who calls it
  and answers 401 (not signed in) or 403 (plan does not include it). The page also locks the
  tool and offers an upgrade, but that is only for convenience.
- **A subscription is a prepaid period** with a start and an end, bought for a number of days
  (`plan_prices.period_days`). Paying again before the end adds a new period after it. A
  subscription counts while the current time is inside its period, so nothing has to run on a
  timer to end it.
- **Payments are kept for good**, with the gateway's answer, and a user who has paid can be
  switched off but not deleted.
- **The gateway sits behind an interface** in the code, so a second gateway can be added
  without touching the rest. The first one is chosen in step 4 (ZarinPal is the working
  assumption).
- **Prices are in rials** and are set by the owner when payments go live; none are built in.

## Consequences

- Making a tool free or paid, or adding a plan, is a change of rows that an admin can make.
- Every new analysis tool must add its feature row in a migration and protect its endpoints.
  The checklist in `docs/roadmap.md` includes this for each tool.
- Raman, free today, becomes paid in step 3.
- Without automatic renewal, users must pay again when a period ends; the site reminds them by
  email before the end (step 6).
