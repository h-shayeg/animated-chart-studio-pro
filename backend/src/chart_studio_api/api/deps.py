"""What endpoints ask FastAPI for: the database session, the settings and the signed-in user."""

from typing import Annotated

from fastapi import Depends, HTTPException, Request, Response
from sqlalchemy.orm import Session

from chart_studio_api.config import Settings, get_settings
from chart_studio_api.db.engine import get_session
from chart_studio_api.db.models import AuthSession, User
from chart_studio_api.services import accounts

DbSession = Annotated[Session, Depends(get_session)]
AppSettings = Annotated[Settings, Depends(get_settings)]


def get_auth_session(request: Request, db: DbSession, settings: AppSettings) -> AuthSession | None:
    raw = request.cookies.get(settings.session_cookie_name)
    if not raw:
        return None
    session = accounts.resolve_session(db, raw)
    if session is not None and db.is_modified(session):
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
    return request.client.host if request.client else "unknown"
