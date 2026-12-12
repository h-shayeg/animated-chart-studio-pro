"""How often the heavier endpoints may be called, so one visitor cannot hold up the server.

Signing in, signing up and asking for emails have their own limits in api/auth.py. These cover
the rest: reading files and running analyses (per IP address, since they need no account), and
saving work and opening payments (per user). A request over a limit gets 429 with a Retry-After
header. The limits are generous for a person at a browser; a script hammering the API meets them.
See docs/adr/0006-admin-and-operations.md.
"""

from collections.abc import Callable

from fastapi import HTTPException, Request

from chart_studio_api.api.deps import CurrentUser, client_ip
from chart_studio_api.services.rate_limit import RateLimiter

MINUTE = 60
HOUR = 60 * MINUTE

# Reading an uploaded file, the heaviest free request.
READ_FILE_PER_IP = RateLimiter(60, 10 * MINUTE)
# Summaries and the XRD and Raman analyses and identifications.
ANALYSE_PER_IP = RateLimiter(240, 10 * MINUTE)
# Making or changing projects, saving files and analyses.
SAVE_PER_USER = RateLimiter(240, HOUR)
# Opening a card transfer.
PAYMENT_PER_USER = RateLimiter(10, HOUR)

TOO_MANY = "Too many requests. Wait a while and try again."


def _check(limiter: RateLimiter, key: str) -> None:
    if not limiter.hit(key):
        raise HTTPException(
            status_code=429, detail=TOO_MANY, headers={"Retry-After": str(int(limiter.window))}
        )


def per_ip(limiter: RateLimiter) -> Callable[[Request], None]:
    """A dependency that counts the request against the caller's IP address."""

    def check(request: Request) -> None:
        _check(limiter, client_ip(request))

    return check


def per_user(limiter: RateLimiter) -> Callable[[CurrentUser], None]:
    """A dependency that counts the request against the signed-in user (401 without one)."""

    def check(user: CurrentUser) -> None:
        _check(limiter, str(user.id))

    return check
