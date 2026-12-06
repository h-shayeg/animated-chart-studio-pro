# 0003. Accounts: cookie sessions, Argon2id and refusing other sites

- Status: Accepted
- Date: 2026-12-06

## Context

Step 2 adds accounts. The page and the API are served from one address (nginx passes `/api` to
the backend), and later steps need to end sessions on demand: signing out, changing the
password, an admin switching an account off. Passwords and session tokens must stay safe even
if a copy of the database leaks. Most users are in Iran and use email; there is no SMS provider
yet.

## Decision

- **Sign-in with email and password.** Phone numbers and one-time SMS codes can be added later
  as a second way in; the tables allow it.
- **Sessions live on the server**, in the `sessions` table, and the browser holds only a random
  token in a cookie. JSON Web Tokens were not chosen: they cannot be taken back before they run
  out without a list of revoked tokens, which is a server table again, and keeping them in the
  page exposes them to scripts.
- **The cookie** is `HttpOnly` (scripts cannot read it), `SameSite=Lax` (other sites cannot send
  it with forms or scripts), `Path=/`, lasts 30 days, and is `Secure` once the site runs on
  HTTPS (`CHART_STUDIO_COOKIE_SECURE`). The table holds only the SHA-256 hash of the token.
- **Passwords are hashed with Argon2id** (`argon2-cffi`, its defaults from RFC 9106). A hash made
  with older settings is replaced when its owner next signs in. The rules follow NIST SP 800-63B:
  8 to 128 characters, no rules about kinds of characters.
- **Requests from other sites (CSRF) are refused twice:** by `SameSite=Lax`, and by a check that
  a request which changes something, when it carries an `Origin` header, comes from the site's
  own address (`Host`, `X-Forwarded-Host` or `CHART_STUDIO_PUBLIC_URL`). Requests without
  `Origin`, such as from curl, are not affected; they carry no browser cookie.
- **Links sent by email** (confirming the address, choosing a new password) carry a one-time
  random token, stored as a hash in `account_tokens`. A confirmation link lasts 48 hours, a
  password link 60 minutes. Asking for a new link makes the old ones stop working.
- **A new password ends sessions:** changing it signs out every other browser; setting it from an
  emailed link signs out every browser, and also counts as confirming the address.
- **Guessing is limited** in the memory of the process: 10 sign-in attempts per address and 50
  per IP address in 15 minutes, 10 sign-ups per IP address an hour, and 3 emails per address
  (20 per IP address) an hour. Step 6 adds limits for the rest of the API.
- **What gives nothing away and what does:** a wrong password and an unknown address get the same
  answer and take the same time, and "forgot my password" answers the same for every address.
  Signing up with an address that already has an account says so (409); hiding that would make
  signing up confusing, and the limit on sign-ups keeps it from being used to test many
  addresses.
- **Email** is sent after the answer has gone out, by an SMTP server set in the settings
  (STARTTLS, TLS or none). Without one, messages are printed in the backend's log, which is
  enough while developing.
- **Signing up does not wait for the email to be confirmed.** The account can be used at once;
  paying (step 4) will need a confirmed address.

## Consequences

- Every request that needs an account reads one row from `sessions`. That is cheap, and it is
  what makes signing out everywhere possible.
- The limits are per process. With one backend container they are exact; with several they
  would need a shared store (step 6 or later), and this record would be replaced.
- The development proxy of Vite had to be told to keep the page's address (`changeOrigin:
  false`, `xfwd: true`), or the origin check would refuse the page's own requests.
- Production must set `CHART_STUDIO_COOKIE_SECURE=true`, `CHART_STUDIO_PUBLIC_URL` and the SMTP
  settings (step 7 adds them to the deployment).
