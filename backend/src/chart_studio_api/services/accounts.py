"""Accounts: signing up and in, sessions, and the one-time links sent by email.

These functions change the session they are given but do not commit; the endpoint that calls
them commits once the whole request has worked. Each takes `now`, so tests can move the clock.
"""

import hashlib
import secrets
from datetime import datetime, timedelta

from sqlalchemy import select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from chart_studio_api.db.base import utc_now
from chart_studio_api.db.models import AccountToken, AuthSession, Locale, TokenPurpose, User
from chart_studio_api.services import passwords

# last_seen_at is written at most this often, so a busy session does not write on every request.
SEEN_INTERVAL = timedelta(minutes=10)


class AccountError(Exception):
    """A request about an account that cannot be carried out; the message says why."""


class EmailTaken(AccountError):
    def __init__(self) -> None:
        super().__init__("An account with this email address already exists.")


class InvalidCredentials(AccountError):
    def __init__(self) -> None:
        super().__init__("The email address or the password is wrong.")


class WrongPassword(AccountError):
    def __init__(self) -> None:
        super().__init__("The current password is wrong.")


class InvalidToken(AccountError):
    def __init__(self) -> None:
        super().__init__("This link is not valid or has already been used. Ask for a new one.")


class AlreadyVerified(AccountError):
    def __init__(self) -> None:
        super().__init__("This email address is already confirmed.")


def hash_token(raw: str) -> str:
    return hashlib.sha256(raw.encode()).hexdigest()


def _new_token() -> tuple[str, str]:
    """A random token for a cookie or a link, and the hash that is stored instead of it."""
    raw = secrets.token_urlsafe(32)
    return raw, hash_token(raw)


def normalise_email(email: str) -> str:
    return email.strip().lower()


def find_user(db: Session, email: str) -> User | None:
    return db.scalars(select(User).where(User.email == normalise_email(email))).one_or_none()


def register(
    db: Session,
    *,
    email: str,
    password: str,
    display_name: str | None,
    locale: Locale,
) -> User:
    if find_user(db, email) is not None:
        raise EmailTaken
    user = User(
        email=email,
        password_hash=passwords.hash_password(password),
        display_name=display_name,
        locale=locale,
    )
    db.add(user)
    try:
        # Two sign-ups with the same address at the same moment: the database keeps one.
        with db.begin_nested():
            db.flush()
    except IntegrityError as exc:
        raise EmailTaken from exc
    return user


def authenticate(db: Session, email: str, password: str, now: datetime | None = None) -> User:
    user = find_user(db, email)
    if user is None:
        passwords.spend_the_same_time(password)
        raise InvalidCredentials
    if not passwords.verify_password(user.password_hash, password) or not user.is_active:
        raise InvalidCredentials
    if passwords.needs_rehash(user.password_hash):
        user.password_hash = passwords.hash_password(password)
    user.last_login_at = now or utc_now()
    return user


def start_session(
    db: Session,
    user: User,
    *,
    days: int,
    user_agent: str | None,
    ip_address: str | None,
    now: datetime | None = None,
) -> str:
    """Opens a session and returns the token for the cookie. Only its hash is stored."""
    now = now or utc_now()
    raw, token_hash = _new_token()
    db.add(
        AuthSession(
            user=user,
            token_hash=token_hash,
            expires_at=now + timedelta(days=days),
            last_seen_at=now,
            user_agent=user_agent[:255] if user_agent else None,
            ip_address=ip_address[:45] if ip_address else None,
        )
    )
    db.flush()
    return raw


def resolve_session(db: Session, raw: str, now: datetime | None = None) -> AuthSession | None:
    """The live session of a cookie token: not revoked, not expired, of an active user."""
    now = now or utc_now()
    session = db.scalars(
        select(AuthSession).where(AuthSession.token_hash == hash_token(raw))
    ).one_or_none()
    if (
        session is None
        or session.revoked_at is not None
        or session.expires_at <= now
        or not session.user.is_active
    ):
        return None
    if now - session.last_seen_at >= SEEN_INTERVAL:
        session.last_seen_at = now
    return session


def end_session(session: AuthSession, now: datetime | None = None) -> None:
    session.revoked_at = now or utc_now()


def revoke_sessions(
    db: Session, user: User, *, keep: AuthSession | None = None, now: datetime | None = None
) -> None:
    """Ends every session of the user, except `keep` if given."""
    statement = (
        update(AuthSession)
        .where(AuthSession.user_id == user.id, AuthSession.revoked_at.is_(None))
        .values(revoked_at=now or utc_now())
    )
    if keep is not None:
        statement = statement.where(AuthSession.id != keep.id)
    db.execute(statement)


def issue_token(
    db: Session,
    user: User,
    purpose: TokenPurpose,
    lifetime: timedelta,
    now: datetime | None = None,
) -> str:
    """A one-time token for a link. Earlier unused tokens of the same kind stop working."""
    now = now or utc_now()
    db.execute(
        update(AccountToken)
        .where(
            AccountToken.user_id == user.id,
            AccountToken.purpose == purpose,
            AccountToken.used_at.is_(None),
        )
        .values(used_at=now)
    )
    raw, token_hash = _new_token()
    db.add(
        AccountToken(user=user, purpose=purpose, token_hash=token_hash, expires_at=now + lifetime)
    )
    db.flush()
    return raw


def consume_token(
    db: Session, raw: str, purpose: TokenPurpose, now: datetime | None = None
) -> User:
    """Uses up a token and returns its user, or raises InvalidToken."""
    now = now or utc_now()
    token = db.scalars(
        select(AccountToken).where(AccountToken.token_hash == hash_token(raw))
    ).one_or_none()
    if (
        token is None
        or token.purpose != purpose
        or token.used_at is not None
        or token.expires_at <= now
        or not token.user.is_active
    ):
        raise InvalidToken
    token.used_at = now
    return token.user


def verify_email(db: Session, raw: str, now: datetime | None = None) -> User:
    now = now or utc_now()
    user = consume_token(db, raw, TokenPurpose.VERIFY_EMAIL, now)
    if user.email_verified_at is None:
        user.email_verified_at = now
    return user


def change_password(
    db: Session,
    user: User,
    *,
    current: str,
    new: str,
    session: AuthSession,
    now: datetime | None = None,
) -> None:
    """Sets a new password and signs out every other browser."""
    if not passwords.verify_password(user.password_hash, current):
        raise WrongPassword
    user.password_hash = passwords.hash_password(new)
    revoke_sessions(db, user, keep=session, now=now)


def reset_password(db: Session, raw: str, new: str, now: datetime | None = None) -> User:
    """Sets a new password from an emailed link and signs out every browser.

    Opening the link proves the address belongs to the user, so it also counts as confirmed.
    """
    now = now or utc_now()
    user = consume_token(db, raw, TokenPurpose.RESET_PASSWORD, now)
    user.password_hash = passwords.hash_password(new)
    if user.email_verified_at is None:
        user.email_verified_at = now
    revoke_sessions(db, user, now=now)
    return user
