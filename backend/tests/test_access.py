"""Who may use what, and how periods of a plan are added and taken back."""

from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import select
from sqlalchemy.orm import Session

from chart_studio_api.db.models import (
    Feature,
    Locale,
    Plan,
    SubscriptionSource,
    SubscriptionStatus,
    User,
    UserRole,
)
from chart_studio_api.services import access, accounts

pytestmark = pytest.mark.db

NOW = datetime(2026, 12, 6, 8, 0, tzinfo=UTC)
FREE = frozenset({"chart", "xrd"})


def _user(db: Session, role: UserRole = UserRole.USER) -> User:
    user = accounts.register(
        db,
        email="hadi@example.com",
        password="correct horse battery",
        display_name=None,
        locale=Locale.EN,
    )
    user.role = role
    return user


def _plan(db: Session, code: str) -> Plan:
    plan = access.find_plan(db, code)
    assert plan is not None
    return plan


def _every_feature(db: Session) -> frozenset[str]:
    return frozenset(db.scalars(select(Feature.code)))


def test_without_an_account_the_free_plan_applies(db: Session) -> None:
    result = access.access_for(db, None, NOW)

    assert result.plan is not None
    assert result.plan.code == "free"
    assert result.features == FREE
    assert result.ends_at is None


def test_an_account_without_a_subscription_has_the_free_plan(db: Session) -> None:
    result = access.access_for(db, _user(db), NOW)

    assert result.plan is not None
    assert result.plan.code == "free"
    assert result.features == FREE


def test_a_running_subscription_adds_its_features(db: Session) -> None:
    user = _user(db)
    access.grant(db, user, _plan(db, "pro"), days=30, source=SubscriptionSource.ADMIN, now=NOW)

    result = access.access_for(db, user, NOW + timedelta(days=1))

    assert result.plan is not None
    assert result.plan.code == "pro"
    assert result.features == _every_feature(db)
    assert result.ends_at == NOW + timedelta(days=30)


def test_a_subscription_counts_only_inside_its_period(db: Session) -> None:
    user = _user(db)
    access.grant(db, user, _plan(db, "pro"), days=30, source=SubscriptionSource.ADMIN, now=NOW)

    before = access.access_for(db, user, NOW - timedelta(seconds=1))
    after = access.access_for(db, user, NOW + timedelta(days=30))

    assert before.features == after.features == FREE


def test_a_revoked_subscription_no_longer_counts(db: Session) -> None:
    user = _user(db)
    pro = _plan(db, "pro")
    subscription = access.grant(db, user, pro, days=30, source=SubscriptionSource.ADMIN, now=NOW)

    taken = access.revoke(db, user, pro, now=NOW + timedelta(days=1))

    assert taken == 1
    assert subscription.status is SubscriptionStatus.REVOKED
    assert subscription.revoked_at == NOW + timedelta(days=1)
    assert access.access_for(db, user, NOW + timedelta(days=2)).features == FREE


def test_an_admin_may_use_every_feature(db: Session) -> None:
    result = access.access_for(db, _user(db, UserRole.ADMIN), NOW)

    assert result.features == _every_feature(db)
    assert result.plan is not None
    assert result.plan.code == "free"


def test_a_period_bought_early_starts_when_the_paid_time_ends(db: Session) -> None:
    user = _user(db)
    pro = _plan(db, "pro")
    first = access.grant(db, user, pro, days=30, source=SubscriptionSource.ADMIN, now=NOW)

    second = access.grant(
        db, user, pro, days=30, source=SubscriptionSource.PAYMENT, now=NOW + timedelta(days=20)
    )

    assert second.starts_at == first.ends_at
    assert second.ends_at == NOW + timedelta(days=60)
    # The paid time shown runs to the end of the later period.
    assert access.access_for(db, user, NOW + timedelta(days=25)).ends_at == second.ends_at


def test_the_highest_running_plan_is_the_one_shown(db: Session) -> None:
    user = _user(db)
    access.grant(db, user, _plan(db, "free"), days=90, source=SubscriptionSource.ADMIN, now=NOW)
    access.grant(db, user, _plan(db, "pro"), days=30, source=SubscriptionSource.ADMIN, now=NOW)

    result = access.access_for(db, user, NOW + timedelta(days=1))

    assert result.plan is not None
    assert result.plan.code == "pro"


def test_a_period_must_last_at_least_a_day(db: Session) -> None:
    with pytest.raises(access.AccessError):
        access.grant(db, _user(db), _plan(db, "pro"), days=0, source=SubscriptionSource.ADMIN)


def test_without_a_free_plan_nothing_is_free(db: Session) -> None:
    db.delete(_plan(db, "free"))
    db.flush()

    result = access.access_for(db, None, NOW)

    assert result.plan is None
    assert result.features == frozenset()
