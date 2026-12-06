# 0004. Card-to-card payments with a unique amount, confirmed by an admin

- Status: Accepted
- Date: 2026-12-06

## Context

Step 4 needs a way to take money. Iranian payment gateways (ZarinPal, Zibal and the other
"payment facilitators") require the site to hold an eNamad trust seal, and the owner has neither
a gateway account nor an eNamad yet; getting them takes time. Small Iranian sites often start
with card-to-card transfers: the buyer sends money to a card from their bank's app, and the shop
checks the deposit. The difficulty is knowing which deposit pays which order: a bank message
shows the amount and the time, not who sent it.

## Decision

- **The first way to pay is a card transfer.** The site shows the owner's card and an amount, the
  buyer transfers it, and an admin confirms the payment when the money arrives.
- **Each payment asks for a unique amount**: the price plus 1 to 999 tomans, so 500,000 tomans
  becomes, for example, 500,347 tomans. No other open transfer, and no transfer opened in the last
  7 days, asks for the same amount, so the amount on the bank message points at one payment. The
  extra is in whole tomans, because some bank apps take amounts in tomans.
- **The database enforces it**: a partial unique index allows each amount once among open card
  transfers, so two buyers starting at the same moment cannot get the same amount; the second
  draws again.
- **An amount is held for 24 hours** (`CHART_STUDIO_PAYMENT_HOURS`). After that the payment
  expires and its place is free. A transfer that arrives late can still be confirmed.
- **The buyer presses "I have paid"**, with the last four digits of their card if they like. The
  owner gets an email (`CHART_STUDIO_ADMIN_EMAIL`), and the payment goes to the top of the admin
  list.
- **An admin confirms** on `/admin/payments`, searching by the amount as the bank message shows
  it, or with `chart-studio-admin confirm RIALS`. Confirming marks the payment paid, adds the
  period of the plan (after any paid time left) and emails the buyer. Turning a payment down marks
  it failed. Both are written to the audit log.
- **Buying needs a signed-in account with a confirmed email address**, at most three open
  transfers per account, and asking again for the same price gives back the open payment.
- **The card details live in the server's settings** (`CHART_STUDIO_CARD_NUMBER`, `_HOLDER`,
  `_BANK`), never in the code. Until they are set, buying is closed and the page says so.
- **Prices are set with the admin command** (`chart-studio-admin price set pro 30 500000`, in
  tomans), not in the code.
- **Confirmation is by hand.** Banks give no API to private accounts. Reading the bank's text
  messages on a phone and passing them to the site could automate it, but such messages are easy
  to forge and the set-up is fragile, so it is left out until the number of payments calls for it.
- **The shared steps are separate from the card-transfer steps** in `services/payments.py`:
  `confirm` (paid, period added, audit) works for any way of paying. A gateway, once the site has
  an eNamad, becomes a second way to pay that calls the same `confirm` after its verification.

## Consequences

- No contract, fee or eNamad is needed to start selling.
- Someone has to look at the bank messages and confirm payments, usually within a few hours; the
  page tells buyers so. With many payments a day this becomes work, and a gateway pays off.
- Payments into a personal account count toward the rules for business accounts and are income
  for tax purposes. The owner should keep a separate account for the site and ask an accountant;
  this is not legal or tax advice.
- 999 extra amounts per price, held for up to 7 days, limit the site to about 140 open transfers
  of one price a day; past that, buyers are asked to try later. That is far above what is
  expected while confirming by hand.
