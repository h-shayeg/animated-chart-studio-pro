"""The rules of accounts that need a clock: sessions and links run out, and are used once."""

from datetime import UTC, datetime, timedelta

import pytest
from argon2 import PasswordHasher
from sqlalchemy.orm import Session

from chart_studio_api.db.models import Locale, TokenPurpose, User
from chart_studio_api.services import accounts, passwords

pytestmark = pytest.mark.db

NOW = datetime(2026, 12, 6, 8, 0, tzinfo=UTC)
PASSWORD = "correct horse battery"


def _user(db: Session, email: str = "hadi@example.com") -> User:
    return accounts.register(
        db, email=email, password=PASSWORD, display_name=None, locale=Locale.EN
    )


def test_a_session_runs_out_after_its_days(db: Session) -> None:
    user = _user(db)
    token = accounts.start_session(db, user, days=30, user_agent=None, ip_address=None, now=NOW)

    assert accounts.resolve_session(db, token, now=NOW + timedelta(days=29)) is not None
    assert accounts.resolve_session(db, token, now=NOW + timedelta(days=30)) is None


def test_last_seen_is_written_only_now_and_then(db: Session) -> None:
    user = _user(db)
    token = accounts.start_session(db, user, days=30, user_agent=None, ip_address=None, now=NOW)

    soon = accounts.resolve_session(db, token, now=NOW + timedelta(minutes=5))
    assert soon is not None
    assert soon.last_seen_at == NOW
    later = accounts.resolve_session(db, token, now=NOW + timedelta(minutes=11))
    assert later is not None
    assert later.last_seen_at == NOW + timedelta(minutes=11)


def test_a_switched_off_account_loses_its_sessions_and_cannot_sign_in(db: Session) -> None:
    user = _user(db)
    token = accounts.start_session(db, user, days=30, user_agent=None, ip_address=None, now=NOW)
    user.is_active = False

    assert accounts.resolve_session(db, token, now=NOW) is None
    with pytest.raises(accounts.InvalidCredentials):
        accounts.authenticate(db, "hadi@example.com", PASSWORD)


def test_a_long_browser_name_is_cut_to_fit(db: Session) -> None:
    user = _user(db)
    token = accounts.start_session(
        db, user, days=1, user_agent="x" * 400, ip_address="203.0.113.7", now=NOW
    )

    session = accounts.resolve_session(db, token, now=NOW)
    assert session is not None
    assert session.user_agent == "x" * 255
    assert session.ip_address == "203.0.113.7"


def test_a_link_runs_out(db: Session) -> None:
    user = _user(db)
    token = accounts.issue_token(db, user, TokenPurpose.VERIFY_EMAIL, timedelta(hours=48), NOW)

    with pytest.raises(accounts.InvalidToken):
        accounts.verify_email(db, token, now=NOW + timedelta(hours=48))
    assert user.email_verified_at is None


def test_a_link_only_works_for_what_it_was_sent_for(db: Session) -> None:
    user = _user(db)
    token = accounts.issue_token(db, user, TokenPurpose.VERIFY_EMAIL, timedelta(hours=1), NOW)

    with pytest.raises(accounts.InvalidToken):
        accounts.reset_password(db, token, "a brand new passphrase", now=NOW)


def test_confirming_twice_keeps_the_first_time(db: Session) -> None:
    user = _user(db)
    first = accounts.issue_token(db, user, TokenPurpose.VERIFY_EMAIL, timedelta(hours=1), NOW)
    accounts.verify_email(db, first, now=NOW)
    second = accounts.issue_token(
        db, user, TokenPurpose.VERIFY_EMAIL, timedelta(hours=1), NOW + timedelta(minutes=5)
    )

    accounts.verify_email(db, second, now=NOW + timedelta(minutes=5))

    assert user.email_verified_at == NOW


def test_a_hash_made_with_older_settings_is_replaced_at_sign_in(db: Session) -> None:
    old_hash = PasswordHasher(time_cost=1, memory_cost=512, parallelism=1).hash(PASSWORD)
    user = User(email="old@example.com", password_hash=old_hash)
    db.add(user)
    db.flush()

    accounts.authenticate(db, "old@example.com", PASSWORD, now=NOW)

    assert user.password_hash != old_hash
    assert not passwords.needs_rehash(user.password_hash)
    assert passwords.verify_password(user.password_hash, PASSWORD)
    assert user.last_login_at == NOW


def test_two_sign_ups_at_the_same_moment_keep_one_account(
    db: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    _user(db)
    # The second sign-up does not see the first, as when both arrive at the same time.
    monkeypatch.setattr(accounts, "find_user", lambda _db, _email: None)

    with pytest.raises(accounts.EmailTaken):
        _user(db)
