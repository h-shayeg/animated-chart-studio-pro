"""What endpoints ask FastAPI for: the database session, the settings and the signed-in user."""

from collections.abc import Callable
from typing import Annotated

from fastapi import Depends, HTTPException, Request, Response
from sqlalchemy.orm import Session

from chart_studio_api.config import Settings, get_settings
from chart_studio_api.db.engine import get_session
from chart_studio_api.db.models import AuthSession, User, UserRole
from chart_studio_api.services import access, accounts

DbSession = Annotated[Session, Depends(get_session)]
AppSettings = Annotated[Settings, Depends(get_settings)]


def get_auth_session(request: Request, db: DbSession, settings: AppSettings) -> AuthSession | None:
    raw = request.cookies.get(settings.session_cookie_name)
    if not raw:
        return None
    session = accounts.resolve_session(db, raw)
    if session is not None:
        # For the request's log line (observability.py).
        request.state.user_id = session.user_id
        if db.is_modified(session):
            # resolve_session moved last_seen_at forward.
            db.commit()
    return session


OptionalAuthSession = Annotated[AuthSession | None, Depends(get_auth_session)]


def require_auth_session(session: OptionalAuthSession) -> AuthSession:
    if session is None:
        raise HTTPException(status_code=401, detail="Sign in to continue.")
    return session


CurrentSession = Annotated[AuthSession, Depends(require_auth_session)]


def get_current_user(session: CurrentSession) -> User:
    return session.user


CurrentUser = Annotated[User, Depends(get_current_user)]


def require_admin(user: CurrentUser) -> User:
    if user.role is not UserRole.ADMIN:
        raise HTTPException(status_code=403, detail="This page is for admins.")
    return user


AdminUser = Annotated[User, Depends(require_admin)]


def set_session_cookie(response: Response, token: str, settings: Settings) -> None:
    # HttpOnly: page scripts cannot read it. SameSite=Lax: other sites cannot send it with a
    # form or a script, only with a plain link to the site.
    response.set_cookie(
        settings.session_cookie_name,
        token,
        max_age=settings.session_days * 24 * 60 * 60,
        path="/",
        httponly=True,
        samesite="lax",
        secure=settings.cookie_secure,
    )


def clear_session_cookie(response: Response, settings: Settings) -> None:
    response.delete_cookie(
        settings.session_cookie_name,
        path="/",
        httponly=True,
        samesite="lax",
        secure=settings.cookie_secure,
    )


def client_ip(request: Request) -> str:
    """The address the request came from. Behind nginx, uvicorn takes it from X-Forwarded-For
    (--proxy-headers in the Dockerfile), so each visitor is counted on their own."""
    return request.client.host if request.client else "unknown"


def require_feature(code: str) -> Callable[..., None]:
    """A dependency that lets a request through only if the caller's plan has the feature.

    401 tells the page to ask the person to sign in; 403 tells it to offer a better plan. Add it
    to the router of every paid tool: APIRouter(..., dependencies=[Depends(require_feature("x"))]).
    """

    def check(db: DbSession, session: OptionalAuthSession) -> None:
        user = None if session is None else session.user
        if code in access.access_for(db, user).features:
            return
        if user is None:
            raise HTTPException(status_code=401, detail="Sign in to use this tool.")
        raise HTTPException(status_code=403, detail="Your plan does not include this tool.")

    check.__name__ = f"require_{code}"
    return check
