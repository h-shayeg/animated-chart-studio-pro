"""People who sign in, their sessions and the one-time links sent to them by email."""

import uuid
from datetime import datetime
from enum import StrEnum
from typing import TYPE_CHECKING

from sqlalchemy import ForeignKey, String, true
from sqlalchemy.orm import Mapped, mapped_column, relationship, validates

from chart_studio_api.db.base import Base, CreatedAt, Timestamps, UUIDPrimaryKey, utc_now
from chart_studio_api.db.types import enum_column

if TYPE_CHECKING:
    from chart_studio_api.db.models.billing import Subscription
    from chart_studio_api.db.models.workspace import Project


class UserRole(StrEnum):
    USER = "user"
    ADMIN = "admin"


class Locale(StrEnum):
    EN = "en"
    FA = "fa"


class TokenPurpose(StrEnum):
    VERIFY_EMAIL = "verify_email"
    RESET_PASSWORD = "reset_password"


class User(UUIDPrimaryKey, Timestamps, Base):
    __tablename__ = "users"

    # Kept in lower case, so the same address cannot sign up twice with other capitals.
    email: Mapped[str] = mapped_column(String(320), unique=True)
    password_hash: Mapped[str] = mapped_column(String(255))
    display_name: Mapped[str | None] = mapped_column(String(100))
    locale: Mapped[Locale] = mapped_column(
        enum_column(Locale, "locale", length=8), default=Locale.FA, server_default=Locale.FA.value
    )
    role: Mapped[UserRole] = mapped_column(
        enum_column(UserRole, "role"), default=UserRole.USER, server_default=UserRole.USER.value
    )
    is_active: Mapped[bool] = mapped_column(default=True, server_default=true())
    email_verified_at: Mapped[datetime | None]
    last_login_at: Mapped[datetime | None]

    sessions: Mapped[list[AuthSession]] = relationship(
        back_populates="user", cascade="all, delete-orphan", passive_deletes=True
    )
    tokens: Mapped[list[AccountToken]] = relationship(
        back_populates="user", cascade="all, delete-orphan", passive_deletes=True
    )
    subscriptions: Mapped[list[Subscription]] = relationship(
        back_populates="user", cascade="all, delete-orphan", passive_deletes=True
    )
    projects: Mapped[list[Project]] = relationship(
        back_populates="user", cascade="all, delete-orphan", passive_deletes=True
    )

    @validates("email")
    def _normalise_email(self, _key: str, value: str) -> str:
        return value.strip().lower()


class AuthSession(UUIDPrimaryKey, CreatedAt, Base):
    """A signed-in browser. The cookie holds a random token; only its SHA-256 hash is stored,
    so a copy of the database does not let anyone sign in."""

    __tablename__ = "sessions"

    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), index=True
    )
    token_hash: Mapped[str] = mapped_column(String(64), unique=True)
    expires_at: Mapped[datetime]
    last_seen_at: Mapped[datetime] = mapped_column(default=utc_now)
    revoked_at: Mapped[datetime | None]
    user_agent: Mapped[str | None] = mapped_column(String(255))
    ip_address: Mapped[str | None] = mapped_column(String(45))

    user: Mapped[User] = relationship(back_populates="sessions")


class AccountToken(UUIDPrimaryKey, CreatedAt, Base):
    """A one-time link sent by email: to confirm the address or to choose a new password."""

    __tablename__ = "account_tokens"

    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), index=True
    )
    purpose: Mapped[TokenPurpose] = mapped_column(enum_column(TokenPurpose, "purpose", length=32))
    token_hash: Mapped[str] = mapped_column(String(64), unique=True)
    expires_at: Mapped[datetime]
    used_at: Mapped[datetime | None]

    user: Mapped[User] = relationship(back_populates="tokens")
