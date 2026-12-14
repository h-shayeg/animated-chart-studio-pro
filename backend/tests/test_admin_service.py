"""What admins do, in the services: accounts, plans and prices, refunds, the audit log and the
reminders before a paid period ends."""

import random
from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import select
from sqlalchemy.orm import Session

from chart_studio_api.db.models import (
    AuditEvent,
    AuthSession,
    Locale,
    Payment,
    PaymentStatus,
    PlanPrice,
    Subscription,
    SubscriptionSource,
    SubscriptionStatus,
    User,
    UserRole,
)
from chart_studio_api.services import access, accounts, admin, audit, payments, reminders
from conftest import RecordingMailer

pytestmark = pytest.mark.db

NOW = datetime(2026, 12, 12, 8, 0, tzinfo=UTC)


def make_user(
    db: Session, email: str, *, locale: Locale = Locale.EN, role: UserRole = UserRole.USER
) -> User:
    user = accounts.register(
        db, email=email, password="correct horse battery", display_name=None, locale=locale
    )
    user.role = role
    db.flush()
    return user


def period(db: Session, user: User, days: int, now: datetime = NOW) -> Subscription:
    pro = access.find_plan(db, "pro")
    assert pro is not None
    return access.grant(db, user, pro, days=days, source=SubscriptionSource.ADMIN, now=now)


def last_event(db: Session) -> AuditEvent:
    event = db.scalars(select(AuditEvent).order_by(AuditEvent.created_at.desc())).first()
    assert event is not None
    return event


# Accounts.


def test_accounts_are_found_by_address_or_name_newest_first(db: Session) -> None:
    older = make_user(db, "sara@example.com")
    older.created_at = NOW - timedelta(days=2)
    named = make_user(db, "x@example.com")
    named.display_name = "Sara Ahmadi"
    make_user(db, "hadi@example.com")
    db.flush()

    rows, total = admin.find_users(db, "  SARA ")

    assert total == 2
    assert [row.user.email for row in rows] == ["x@example.com", "sara@example.com"]
    assert rows[0].plan_code == "free"


def test_the_list_of_accounts_comes_in_pages(db: Session) -> None:
    for number in range(5):
        make_user(db, f"user{number}@example.com")

    rows, total = admin.find_users(db, offset=2, limit=2)

    assert total == 5
    assert len(rows) == 2


def test_a_role_change_is_recorded_with_the_admin_and_address(db: Session) -> None:
    boss = make_user(db, "boss@example.com", role=UserRole.ADMIN)
    user = make_user(db, "hadi@example.com")

    admin.set_role(db, user, UserRole.ADMIN, actor=boss, ip="203.0.113.7")

    assert user.role is UserRole.ADMIN
    event = last_event(db)
    assert (event.action, event.actor_id, event.ip_address) == (
        "user.role_changed",
        boss.id,
        "203.0.113.7",
    )
    assert event.details == {"role": "admin"}


def test_the_same_role_again_records_nothing(db: Session) -> None:
    user = make_user(db, "hadi@example.com")

    admin.set_role(db, user, UserRole.USER, actor=None)

    assert db.scalars(select(AuditEvent)).all() == []


def test_an_admin_cannot_lock_themself_out(db: Session) -> None:
    boss = make_user(db, "boss@example.com", role=UserRole.ADMIN)

    with pytest.raises(admin.OwnAccount):
        admin.set_role(db, boss, UserRole.USER, actor=boss)
    with pytest.raises(admin.OwnAccount):
        admin.set_active(db, boss, False, actor=boss)
    admin.set_role(db, boss, UserRole.USER, actor=None)
    assert boss.role is UserRole.USER


def test_switching_an_account_off_ends_its_sessions(db: Session) -> None:
    user = make_user(db, "hadi@example.com")
    accounts.start_session(db, user, days=1, user_agent=None, ip_address=None)

    admin.set_active(db, user, False, actor=None)
    db.flush()

    session = db.scalars(select(AuthSession)).one()
    assert session.revoked_at is not None
    assert last_event(db).action == "user.deactivated"
    admin.set_active(db, user, True, actor=None)
    assert (user.is_active, last_event(db).action) == (True, "user.activated")


def test_a_plan_is_granted_and_taken_back_with_the_log(db: Session) -> None:
    user = make_user(db, "hadi@example.com")

    granted = admin.grant(db, user, "pro", 30, actor=None)
    assert granted.ends_at - granted.starts_at == timedelta(days=30)
    event = last_event(db)
    assert event.details == {"source": "command line", "plan": "pro", "days": 30}

    assert admin.revoke(db, user, "pro", actor=None) == 1
    assert access.access_for(db, user).plan is not None
    assert access.access_for(db, user).ends_at is None


@pytest.mark.parametrize("days", [0, 3661])
def test_a_period_must_be_a_sensible_length(db: Session, days: int) -> None:
    user = make_user(db, "hadi@example.com")

    with pytest.raises(admin.BadNumber):
        admin.grant(db, user, "pro", days, actor=None)


def test_an_unknown_plan_is_refused(db: Session) -> None:
    user = make_user(db, "hadi@example.com")

    with pytest.raises(admin.NoSuchPlan, match="gold"):
        admin.grant(db, user, "gold", 30, actor=None)


def test_the_periods_and_payments_of_an_account_are_listed_newest_first(db: Session) -> None:
    user = make_user(db, "hadi@example.com")
    first = period(db, user, 30)
    second = period(db, user, 30)

    assert admin.subscriptions_of(db, user) == [second, first]
    assert admin.payments_of(db, user) == []


# Prices.


def test_a_price_is_set_changed_and_taken_off_sale(db: Session) -> None:
    price = admin.set_price(db, "pro", 30, 500_000, actor=None)
    assert (price.amount, price.is_active) == (5_000_000, True)

    again = admin.set_price(db, "pro", 30, 450_000, actor=None)
    assert again is price
    assert price.amount == 4_500_000

    admin.price_off(db, "pro", 30, actor=None)
    assert price.is_active is False
    assert last_event(db).action == "price.off"
    assert any(item.period_days == 30 for item in admin.plans(db)[1].prices)


@pytest.mark.parametrize(("days", "toman"), [(0, 100), (30, 0)])
def test_a_price_needs_a_period_and_an_amount(db: Session, days: int, toman: int) -> None:
    with pytest.raises(admin.BadNumber):
        admin.set_price(db, "pro", days, toman, actor=None)


def test_a_price_that_does_not_exist_cannot_be_taken_off(db: Session) -> None:
    with pytest.raises(admin.NoSuchPrice, match="pro has no price for 7 days"):
        admin.price_off(db, "pro", 7, actor=None)


def test_plans_list_every_plan_with_its_features(db: Session) -> None:
    found = admin.plans(db)

    assert [plan.code for plan in found] == ["free", "pro"]
    assert {feature.code for feature in found[0].features} == {"chart", "xrd"}


# Refunds.


def paid(db: Session, user: User, now: datetime) -> Payment:
    pro = access.find_plan(db, "pro")
    assert pro is not None
    price = PlanPrice(plan=pro, period_days=30, amount=5_000_000)
    db.add(price)
    db.flush()
    user.email_verified_at = now
    payment = payments.open_card_payment(db, user, price, hours=24, now=now, rng=random.Random(1))
    payments.confirm(db, payment, actor=None, now=now)
    return payment


def test_a_refund_takes_back_the_rest_of_the_period(db: Session) -> None:
    user = make_user(db, "hadi@example.com")
    payment = paid(db, user, NOW)
    later = NOW + timedelta(days=10)

    removed = payments.refund(db, payment, actor=None, reason="asked", now=later)

    assert removed == timedelta(days=20)
    assert payment.status is PaymentStatus.REFUNDED
    assert payment.subscription is not None
    assert payment.subscription.status is SubscriptionStatus.REVOKED
    assert access.access_for(db, user, now=later).ends_at is None
    event = last_event(db)
    assert event.action == "payment.refunded"
    assert event.details is not None
    assert (event.details["days_removed"], event.details["reason"]) == (20.0, "asked")


def test_periods_bought_after_a_refunded_one_move_earlier(db: Session) -> None:
    user = make_user(db, "hadi@example.com")
    payment = paid(db, user, NOW)
    next_period = period(db, user, 30)
    assert next_period.starts_at == NOW + timedelta(days=30)

    payments.refund(db, payment, actor=None, now=NOW + timedelta(days=10))

    assert next_period.starts_at == NOW + timedelta(days=10)
    assert next_period.ends_at == NOW + timedelta(days=40)


def test_refunding_a_period_that_has_ended_removes_no_time(db: Session) -> None:
    user = make_user(db, "hadi@example.com")
    payment = paid(db, user, NOW)

    removed = payments.refund(db, payment, actor=None, now=NOW + timedelta(days=45))

    assert removed == timedelta(0)
    assert payment.status is PaymentStatus.REFUNDED


def test_only_a_paid_payment_can_be_refunded(db: Session) -> None:
    user = make_user(db, "hadi@example.com")
    payment = paid(db, user, NOW)
    payments.refund(db, payment, actor=None, now=NOW)

    with pytest.raises(payments.NotPaid):
        payments.refund(db, payment, actor=None, now=NOW)
    assert payment.subscription is not None
    assert access.take_back(db, payment.subscription, NOW) == timedelta(0)


def test_the_latest_payments_of_a_status(db: Session) -> None:
    user = make_user(db, "hadi@example.com")
    payment = paid(db, user, NOW)

    assert payments.recent(db, PaymentStatus.PAID) == [payment]
    assert payments.recent(db, PaymentStatus.REFUNDED) == []


# The audit log.


def test_events_are_listed_newest_first_with_the_admin(db: Session) -> None:
    boss = make_user(db, "boss@example.com", role=UserRole.ADMIN)
    first = audit.record(
        db, actor=boss, action="price.set", target_type="plan", target_id="pro", days=30
    )
    first.created_at = NOW - timedelta(hours=1)
    audit.record(db, actor=None, action="payment.confirmed", target_type="payment", target_id="p1")
    db.flush()

    rows, total = audit.events(db)

    assert total == 2
    assert [(row.event.action, row.actor_email) for row in rows] == [
        ("payment.confirmed", None),
        ("price.set", "boss@example.com"),
    ]
    assert rows[0].event.details == {"source": "command line"}


def test_events_are_found_by_the_start_of_the_action_or_the_target(db: Session) -> None:
    for action, target in [
        ("payment.confirmed", "p1"),
        ("payment.refunded", "p2"),
        ("price.set", "pro"),
    ]:
        audit.record(db, actor=None, action=action, target_type="x", target_id=target)
    audit.record(db, actor=None, action="payment_x", target_type="x", target_id="p3")
    db.flush()

    payments_only, total = audit.events(db, action="payment.")
    by_target, _ = audit.events(db, target_id="pro")
    page, _ = audit.events(db, offset=1, limit=2)

    assert total == 2
    assert {row.event.target_id for row in payments_only} == {"p1", "p2"}
    assert [row.event.action for row in by_target] == ["price.set"]
    assert len(page) == 2


# Reminders.


def test_a_period_ending_within_three_days_is_due_once(db: Session) -> None:
    mailer = RecordingMailer()
    user = make_user(db, "hadi@example.com", locale=Locale.FA)
    ending = period(db, user, 30, now=NOW - timedelta(days=28))

    sent = reminders.send(db, mailer, days=3, pricing_link="https://x.test/pricing", now=NOW)

    assert [item.period for item in sent] == [ending]
    assert ending.reminded_at == NOW
    assert mailer.sent[0].to == "hadi@example.com"
    assert "به‌زودی تمام می‌شود" in mailer.sent[0].subject
    assert "https://x.test/pricing" in mailer.sent[0].text
    assert reminders.send(db, mailer, days=3, pricing_link="x", now=NOW) == []


def test_no_reminder_when_the_next_period_is_bought_or_the_end_is_far(db: Session) -> None:
    renewed = make_user(db, "renewed@example.com")
    period(db, renewed, 30, now=NOW - timedelta(days=28))
    period(db, renewed, 30, now=NOW - timedelta(days=28))
    far = make_user(db, "far@example.com")
    period(db, far, 30, now=NOW)

    assert reminders.due(db, 3, NOW) == []


def test_no_reminder_for_a_switched_off_account_or_a_period_taken_back(db: Session) -> None:
    off = make_user(db, "off@example.com")
    period(db, off, 30, now=NOW - timedelta(days=28))
    off.is_active = False
    taken = make_user(db, "taken@example.com")
    period(db, taken, 30, now=NOW - timedelta(days=28))
    # Taken back at the test's own time: by the real clock the period may already have ended.
    admin.revoke(db, taken, "pro", actor=None, now=NOW)
    db.flush()

    assert reminders.due(db, 3, NOW) == []


def test_a_dry_run_says_who_without_emailing(db: Session) -> None:
    mailer = RecordingMailer()
    user = make_user(db, "hadi@example.com")
    ending = period(db, user, 30, now=NOW - timedelta(days=28))

    found = reminders.send(db, mailer, days=3, pricing_link="x", now=NOW, dry_run=True)

    assert [item.user for item in found] == [user]
    assert mailer.sent == []
    assert ending.reminded_at is None


def test_the_free_plan_is_never_reminded_about(db: Session) -> None:
    user = make_user(db, "hadi@example.com")
    free = access.find_plan(db, access.FREE_PLAN)
    assert free is not None
    access.grant(
        db, user, free, days=30, source=SubscriptionSource.TRIAL, now=NOW - timedelta(days=29)
    )

    assert reminders.due(db, 3, NOW) == []
