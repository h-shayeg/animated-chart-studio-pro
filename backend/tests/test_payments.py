"""Card transfers: unique amounts, their time limit, and confirming or turning them down."""

import random
from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from chart_studio_api.config import Settings
from chart_studio_api.db.models import (
    CARD_TRANSFER,
    AuditEvent,
    Locale,
    Payment,
    PaymentStatus,
    PlanPrice,
    SubscriptionSource,
    User,
)
from chart_studio_api.services import access, accounts, payments

pytestmark = pytest.mark.db

NOW = datetime(2026, 12, 6, 8, 0, tzinfo=UTC)
BASE = 5_000_000  # 500,000 toman


def _user(db: Session, email: str = "hadi@example.com", verified: bool = True) -> User:
    user = accounts.register(
        db, email=email, password="correct horse battery", display_name=None, locale=Locale.EN
    )
    if verified:
        user.email_verified_at = NOW - timedelta(days=1)
    return user


def _price(db: Session, days: int = 30, amount: int = BASE) -> PlanPrice:
    plan = access.find_plan(db, "pro")
    assert plan is not None
    price = PlanPrice(plan=plan, period_days=days, amount=amount)
    db.add(price)
    db.flush()
    return price


def _open(db: Session, user: User, price: PlanPrice, now: datetime = NOW, seed: int = 1) -> Payment:
    return payments.open_card_payment(db, user, price, hours=24, now=now, rng=random.Random(seed))


def test_the_amount_is_the_price_plus_a_few_whole_tomans(db: Session) -> None:
    payment = _open(db, _user(db), _price(db))

    extra = payment.amount - BASE
    assert 10 <= extra <= 9_990
    assert extra % 10 == 0
    assert payment.provider == CARD_TRANSFER
    assert payment.status is PaymentStatus.PENDING
    assert payment.expires_at == NOW + timedelta(hours=24)


def test_open_transfers_never_share_an_amount(db: Session) -> None:
    price = _price(db)
    amounts = {
        _open(db, _user(db, f"buyer{index}@example.com"), price, seed=7).amount
        for index in range(30)
    }

    assert len(amounts) == 30


def test_an_amount_is_not_given_out_again_for_a_week(db: Session) -> None:
    price = _price(db)
    first = _open(db, _user(db, "a@example.com"), price)
    payments.cancel(first)
    db.flush()

    taken = payments._taken_amounts(db, NOW + timedelta(days=6))
    free_again = payments._taken_amounts(db, NOW + timedelta(days=8))

    assert first.amount in taken
    assert first.amount not in free_again


def test_when_every_amount_is_taken_buying_waits(
    db: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(payments, "UNIQUE_STEPS", 1)
    price = _price(db)
    _open(db, _user(db, "a@example.com"), price)

    with pytest.raises(payments.NoFreeAmount):
        _open(db, _user(db, "b@example.com"), price)


def test_the_database_refuses_two_open_transfers_with_one_amount(db: Session) -> None:
    price = _price(db)
    first = _open(db, _user(db, "a@example.com"), price)
    db.add(
        Payment(
            user=_user(db, "b@example.com"),
            price=price,
            amount=first.amount,
            currency="IRR",
            provider=CARD_TRANSFER,
        )
    )

    with pytest.raises(IntegrityError):
        db.flush()


def test_a_buyer_who_draws_a_taken_amount_at_the_same_moment_draws_again(
    db: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    price = _price(db)
    first = _open(db, _user(db, "a@example.com"), price)
    draws = iter([first.amount, BASE + 20])
    # The check for taken amounts saw nothing, as when two buyers start at once.
    monkeypatch.setattr(payments, "unique_amount", lambda *_args: next(draws))

    second = _open(db, _user(db, "b@example.com"), price)

    assert second.amount == BASE + 20


def test_paying_needs_a_confirmed_email_address(db: Session) -> None:
    with pytest.raises(payments.EmailNotVerified):
        _open(db, _user(db, verified=False), _price(db))


def test_a_price_that_is_off_cannot_be_bought(db: Session) -> None:
    price = _price(db)
    price.is_active = False

    with pytest.raises(payments.PriceNotOnSale):
        _open(db, _user(db), price)


def test_asking_again_for_the_same_price_gives_the_same_payment(db: Session) -> None:
    user = _user(db)
    price = _price(db)

    first = _open(db, user, price)
    again = _open(db, user, price, seed=99)

    assert again.id == first.id
    assert again.amount == first.amount


def test_a_buyer_may_have_three_transfers_waiting(db: Session) -> None:
    user = _user(db)
    for days in (30, 90, 180):
        _open(db, user, _price(db, days=days))

    with pytest.raises(payments.TooManyOpen):
        _open(db, user, _price(db, days=365))


def test_a_transfer_not_confirmed_in_time_expires_and_frees_a_place(db: Session) -> None:
    user = _user(db)
    payment = _open(db, user, _price(db))

    payments.expire_stale(db, NOW + timedelta(hours=24))
    db.refresh(payment)

    assert payment.status is PaymentStatus.EXPIRED
    # A new one can be opened for the same price, with a new amount.
    again = _open(db, user, payment.price, now=NOW + timedelta(hours=25), seed=5)
    assert again.id != payment.id


def test_the_buyer_says_the_money_is_sent(db: Session) -> None:
    payment = _open(db, _user(db), _price(db))

    payments.claim(payment, "1234", now=NOW + timedelta(minutes=5))

    assert payment.claimed_at == NOW + timedelta(minutes=5)
    assert payment.sender_card_last4 == "1234"


def test_only_a_waiting_payment_can_be_claimed_or_cancelled(db: Session) -> None:
    payment = _open(db, _user(db), _price(db))
    payments.cancel(payment)

    assert payment.status is PaymentStatus.CANCELED
    with pytest.raises(payments.NotWaiting):
        payments.claim(payment, None)
    with pytest.raises(payments.NotWaiting):
        payments.cancel(payment)


def test_confirming_adds_the_period_and_writes_it_down(db: Session) -> None:
    user = _user(db)
    admin = _user(db, "admin@example.com")
    payment = _open(db, user, _price(db, days=30))

    subscription = payments.confirm(db, payment, actor=admin, reference="123456", now=NOW)

    assert payment.status is PaymentStatus.PAID
    assert payment.paid_at == NOW
    assert payment.reference_id == "123456"
    assert payment.subscription_id == subscription.id
    assert subscription.source is SubscriptionSource.PAYMENT
    assert subscription.ends_at == NOW + timedelta(days=30)
    assert "raman" in access.access_for(db, user, NOW + timedelta(days=1)).features
    event = db.scalars(select(AuditEvent)).one()
    assert event.action == "payment.confirmed"
    assert event.actor_id == admin.id
    assert event.details is not None
    assert event.details["amount"] == payment.amount


def test_a_payment_made_while_paid_time_remains_adds_after_it(db: Session) -> None:
    user = _user(db)
    pro = access.find_plan(db, "pro")
    assert pro is not None
    access.grant(db, user, pro, days=10, source=SubscriptionSource.ADMIN, now=NOW)
    payment = _open(db, user, _price(db, days=30))

    subscription = payments.confirm(db, payment, actor=None, now=NOW)

    assert subscription.starts_at == NOW + timedelta(days=10)
    assert subscription.ends_at == NOW + timedelta(days=40)


def test_a_late_transfer_can_still_be_confirmed(db: Session) -> None:
    payment = _open(db, _user(db), _price(db))
    payments.expire_stale(db, NOW + timedelta(days=2))
    db.refresh(payment)

    payments.confirm(db, payment, actor=None, now=NOW + timedelta(days=2))

    assert payment.status is PaymentStatus.PAID


def test_a_payment_is_confirmed_once(db: Session) -> None:
    payment = _open(db, _user(db), _price(db))
    payments.confirm(db, payment, actor=None, now=NOW)

    with pytest.raises(payments.AlreadyPaid):
        payments.confirm(db, payment, actor=None, now=NOW)


def test_turning_a_payment_down(db: Session) -> None:
    payment = _open(db, _user(db), _price(db))

    payments.reject(db, payment, actor=None)

    assert payment.status is PaymentStatus.FAILED
    with pytest.raises(payments.NotWaiting):
        payments.reject(db, payment, actor=None)


def test_finding_a_transfer_by_its_amount(db: Session) -> None:
    payment = _open(db, _user(db), _price(db))

    assert payments.find_by_amount(db, payment.amount, NOW) == [payment]
    assert payments.find_by_amount(db, payment.amount + 10, NOW) == []
    assert payments.find_by_amount(db, payment.amount, NOW + timedelta(days=8)) == []


def test_the_waiting_list_puts_claimed_transfers_first(db: Session) -> None:
    price = _price(db)
    quiet = _open(db, _user(db, "quiet@example.com"), price, now=NOW)
    claimed = _open(db, _user(db, "claimed@example.com"), price, now=NOW + timedelta(minutes=1))
    payments.claim(claimed, None, now=NOW + timedelta(minutes=2))

    assert payments.waiting(db, NOW + timedelta(minutes=3)) == [claimed, quiet]


def test_a_users_payments_newest_first(db: Session) -> None:
    user = _user(db)
    older = _open(db, user, _price(db, days=30), now=NOW)
    newer = _open(db, user, _price(db, days=90), now=NOW + timedelta(hours=1))

    assert payments.history(db, user, NOW + timedelta(hours=2)) == [newer, older]


def test_the_card_is_set_in_the_settings() -> None:
    assert payments.card_details(Settings()) is None
    card = payments.card_details(
        Settings(card_number="6037-9912 3456 7890", card_holder="Hadi Shayeg", card_bank="Melli")
    )
    assert card == payments.CardDetails(
        number="6037991234567890", holder="Hadi Shayeg", bank="Melli"
    )


def test_buying_gives_up_when_every_draw_collides(
    db: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    price = _price(db)
    first = _open(db, _user(db, "a@example.com"), price)
    monkeypatch.setattr(payments, "unique_amount", lambda *_args: first.amount)

    with pytest.raises(payments.NoFreeAmount):
        _open(db, _user(db, "b@example.com"), price)


def test_a_refunded_payment_cannot_be_confirmed_again(db: Session) -> None:
    payment = _open(db, _user(db), _price(db))
    payment.status = PaymentStatus.REFUNDED

    with pytest.raises(payments.NotWaiting):
        payments.confirm(db, payment, actor=None, now=NOW)


def test_a_payment_someone_else_just_confirmed_is_not_confirmed_again(db: Session) -> None:
    """Two admins open the same payment: the later one acts on what the database says, not on
    the state it read before."""
    user = _user(db)
    payment = _open(db, user, _price(db))
    db.commit()
    with Session(db.get_bind()) as other:
        same = other.get(Payment, payment.id)
        assert same is not None
        assert same.status is PaymentStatus.PENDING
        # End the read, keeping what was read, as when the other request is a moment ahead.
        other.expire_on_commit = False
        other.commit()
        payments.confirm(db, payment, actor=None, now=NOW)
        db.commit()

        with pytest.raises(payments.AlreadyPaid):
            payments.confirm(other, same, actor=None, now=NOW)
