"""Refusing requests that another site makes in the name of a signed-in user (CSRF).

The session cookie is SameSite=Lax, so browsers already leave it off forms and scripts sent from
other sites. As a second line, a request that changes something is refused when the browser says
it comes from another site: its Origin header must be the site's own address. Programs such as
curl send no Origin header and are not affected; they cannot carry a browser's cookie anyway.
See docs/adr/0003-accounts-and-sessions.md.
"""

from collections.abc import Awaitable, Callable, Iterable
from urllib.parse import urlsplit

from fastapi import Request, Response
from fastapi.responses import JSONResponse

from chart_studio_api.config import get_settings

UNSAFE_METHODS = frozenset({"POST", "PUT", "PATCH", "DELETE"})


def _host(url: str) -> str:
    return urlsplit(url).netloc.lower()


def origin_allowed(origin: str, hosts: Iterable[str | None], public_url: str) -> bool:
    """The request comes from the page of this site: the host it was sent to (Host, or
    X-Forwarded-Host from a proxy that changed it), or the public address in the settings.

    Trusting X-Forwarded-Host is safe here: a page on another site cannot add that header to a
    request to this site without the site's permission (a CORS preflight), which it never gives.
    """
    origin_host = _host(origin)
    if not origin_host:
        # "null" and other values that are not an address.
        return False
    allowed = {host.lower() for host in hosts if host} | {_host(public_url)}
    return origin_host in allowed


async def check_origin(
    request: Request, call_next: Callable[[Request], Awaitable[Response]]
) -> Response:
    origin = request.headers.get("origin")
    if (
        request.method in UNSAFE_METHODS
        and origin is not None
        and not origin_allowed(
            origin,
            (request.headers.get("host"), request.headers.get("x-forwarded-host")),
            get_settings().public_url,
        )
    ):
        return JSONResponse(
            status_code=403, content={"detail": "This request came from another site."}
        )
    return await call_next(request)
