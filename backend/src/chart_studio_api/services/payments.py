"""Payments: card-to-card transfers with a unique amount, confirmed by an admin.

What every way of paying shares lives here: opening a payment, cancelling it, and confirming it,
which adds the period of the plan. What belongs to card transfers is the unique amount: the price
plus 1 to 999 tomans, different from every other open transfer, so the deposit on the bank's
statement shows which payment it pays. A gateway added later reuses `confirm`.
See docs/adr/0004-card-transfer-payments.md.
"""

import random
from dataclasses import dataclass
from datetime import datetime, timedelta
from typing import Any

from sqlalchemy import Select, or_, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, selectinload

from chart_studio_api.config import Settings
from chart_studio_api.db.base import utc_now
from chart_studio_api.db.models import (
    CARD_TRANSFER,
    AuditEvent,
    Payment,
    PaymentStatus,
    PlanPrice,
    Subscription,
    SubscriptionSource,
    User,
)
from chart_studio_api.services import access

RIALS_PER_TOMAN = 10
# The extra tomans that make an amount unique: 1 to this many.
UNIQUE_STEPS = 999
MAX_OPEN_PER_USER = 3
# An amount is not given out again for this long after its payment was opened, so a transfer
# made late still points at a single payment.
AMOUNT_QUIET_DAYS = 7
# Tries when two buyers draw the same amount at the same moment.
ATTEMPTS = 5


class PaymentError(Exception):
    """A request about a payment that cannot be carried out; the message says why."""


class PaymentsClosed(PaymentError):
    def __init__(self) -> None:
        super().__init__("Payment is not open yet.")


class EmailNotVerified(PaymentError):
    def __init__(self) -> None:
        super().__init__("Confirm your email address before paying.")


class PriceNotOnSale(PaymentError):
    def __init__(self) -> None:
        super().__init__("This price is not on sale.")


class TooManyOpen(PaymentError):
    def __init__(self) -> None:
        super().__init__(
            f"You already have {MAX_OPEN_PER_USER} payments waiting. Finish or cancel one first."
        )


class NoFreeAmount(PaymentError):
    def __init__(self) -> None:
        super().__init__("Too many payments are waiting right now. Try again in a few hours.")


class NotWaiting(PaymentError):
    def __init__(self) -> None:
        super().__init__("This payment is no longer waiting.")


class NotPaid(PaymentError):
    def __init__(self) -> None:
        super().__init__("Only a paid payment can be refunded.")


class AlreadyPaid(PaymentError):
    def __init__(self) -> None:
        super().__init__("This payment is already confirmed.")


@dataclass(frozen=True)
class CardDetails:
    number: str
    holder: str
    bank: str | None


def card_details(settings: Settings) -> CardDetails | None:
    """The card buyers transfer to, or None while it is not set and buying is closed."""
    if not settings.card_number or not settings.card_holder:
        return None
    digits = "".join(character for character in settings.card_number if character.isdigit())
    return CardDetails(number=digits, holder=settings.card_holder, bank=settings.card_bank)


def expire_stale(db: Session, now: datetime | None = None) -> None:
    """Marks the open card transfers whose time is up as expired, which frees their amounts."""
    db.execute(
        update(Payment)
        .where(
            Payment.provider == CARD_TRANSFER,
            Payment.status == PaymentStatus.PENDING,
            Payment.expires_at <= (now or utc_now()),
        )
        .values(status=PaymentStatus.EXPIRED)
        .execution_options(synchronize_session="fetch")
    )


def _taken_amounts(db: Session, now: datetime) -> set[int]:
    return set(
        db.scalars(
            select(Payment.amount).where(
                Payment.provider == CARD_TRANSFER,
                or_(
                    Payment.status == PaymentStatus.PENDING,
                    Payment.created_at >= now - timedelta(days=AMOUNT_QUIET_DAYS),
                ),
            )
        )
    )


def unique_amount(db: Session, base: int, now: datetime, rng: random.Random) -> int:
    """The price plus 1 to 999 tomans, not asked of any other recent card transfer."""
    taken = _taken_amounts(db, now)
    free = [
        amount
        for step in range(1, UNIQUE_STEPS + 1)
        if (amount := base + step * RIALS_PER_TOMAN) not in taken
    ]
    if not free:
        raise NoFreeAmount
    return rng.choice(free)


def _open_payments(db: Session, user: User) -> list[Payment]:
    return list(
        db.scalars(
            select(Payment)
            .where(
                Payment.user_id == user.id,
                Payment.provider == CARD_TRANSFER,
                Payment.status == PaymentStatus.PENDING,
            )
            .order_by(Payment.created_at)
        )
    )


def open_card_payment(
    db: Session,
    user: User,
    price: PlanPrice,
    *,
    hours: int,
    now: datetime | None = None,
    rng: random.Random | None = None,
) -> Payment:
    """Opens a card transfer for `price` with a unique amount held for `hours` hours.

    Asking again for the same price gives back the payment already open, with its amount, so a
    second click does not leave two amounts waiting.
    """
    now = now or utc_now()
    rng = rng or random.SystemRandom()
    if user.email_verified_at is None:
        raise EmailNotVerified
    if not price.is_active or not price.plan.is_active:
        raise PriceNotOnSale
    expire_stale(db, now)
    waiting = _open_payments(db, user)
    for payment in waiting:
        if payment.plan_price_id == price.id:
            return payment
    if len(waiting) >= MAX_OPEN_PER_USER:
        raise TooManyOpen

    for _ in range(ATTEMPTS):
        payment = Payment(
            user=user,
            price=price,
            amount=unique_amount(db, price.amount, now, rng),
            currency=price.currency,
            provider=CARD_TRANSFER,
            # The same clock as the rest of the payment, so the week an amount stays taken
            # counts from the moment it was given out.
            created_at=now,
            expires_at=now + timedelta(hours=hours),
        )
        try:
            with db.begin_nested():
                db.add(payment)
                db.flush()
        except IntegrityError:
            # Another buyer drew the same amount at the same moment; draw again.
            continue
        return payment
    raise NoFreeAmount


def lock(db: Session, payment: Payment) -> None:
    """Reads the payment again and holds its row until the end of the transaction, so that of two
    requests at the same moment (a second click on "confirm", say) the later one sees what the
    first did. SQLite runs one writer at a time anyway."""
    # Changes not written yet would be lost in the reading.
    db.flush()
    db.refresh(payment, with_for_update=True)


def claim(payment: Payment, sender_card_last4: str | None, now: datetime | None = None) -> None:
    """The buyer says the money is sent."""
    if payment.status is not PaymentStatus.PENDING:
        raise NotWaiting
    payment.claimed_at = now or utc_now()
    payment.sender_card_last4 = sender_card_last4


def cancel(payment: Payment) -> None:
    if payment.status is not PaymentStatus.PENDING:
        raise NotWaiting
    payment.status = PaymentStatus.CANCELED


def confirm(
    db: Session,
    payment: Payment,
    *,
    actor: User | None,
    reference: str | None = None,
    now: datetime | None = None,
    ip: str | None = None,
) -> Subscription:
    """The money has arrived: marks the payment paid and adds the period of its plan.

    A payment whose time ran out, or that was turned down or cancelled, can still be confirmed:
    what counts is that the money came.
    """
    now = now or utc_now()
    lock(db, payment)
    if payment.status is PaymentStatus.PAID:
        raise AlreadyPaid
    if payment.status is PaymentStatus.REFUNDED:
        raise NotWaiting
    price = payment.price
    subscription = access.grant(
        db,
        payment.user,
        price.plan,
        days=price.period_days,
        source=SubscriptionSource.PAYMENT,
        now=now,
    )
    payment.status = PaymentStatus.PAID
    payment.paid_at = now
    payment.reference_id = reference
    payment.subscription = subscription
    db.add(
        AuditEvent(
            actor_id=None if actor is None else actor.id,
            action="payment.confirmed",
            ip_address=ip,
            target_type="payment",
            target_id=str(payment.id),
            details={
                "user": str(payment.user_id),
                "plan": price.plan.code,
                "days": price.period_days,
                "amount": payment.amount,
                "reference": reference,
            },
        )
    )
    db.flush()
    return subscription


def reject(db: Session, payment: Payment, *, actor: User | None, ip: str | None = None) -> None:
    """The money did not arrive."""
    lock(db, payment)
    if payment.status not in (PaymentStatus.PENDING, PaymentStatus.EXPIRED):
        raise NotWaiting
    payment.status = PaymentStatus.FAILED
    db.add(
        AuditEvent(
            actor_id=None if actor is None else actor.id,
            action="payment.rejected",
            ip_address=ip,
            target_type="payment",
            target_id=str(payment.id),
            details={"user": str(payment.user_id), "amount": payment.amount},
        )
    )


def refund(
    db: Session,
    payment: Payment,
    *,
    actor: User | None,
    reason: str | None = None,
    now: datetime | None = None,
    ip: str | None = None,
) -> timedelta:
    """The money of a paid payment has been given back (by the admin, outside the site). The
    payment is marked refunded and its period is taken back; see access.take_back. Returns the
    paid time removed."""
    now = now or utc_now()
    lock(db, payment)
    if payment.status is not PaymentStatus.PAID:
        raise NotPaid
    removed = (
        timedelta(0)
        if payment.subscription is None
        else access.take_back(db, payment.subscription, now)
    )
    payment.status = PaymentStatus.REFUNDED
    db.add(
        AuditEvent(
            actor_id=None if actor is None else actor.id,
            action="payment.refunded",
            ip_address=ip,
            target_type="payment",
            target_id=str(payment.id),
            details={
                "user": str(payment.user_id),
                "amount": payment.amount,
                "days_removed": round(removed.total_seconds() / 86400, 2),
                "reason": reason,
            },
        )
    )
    db.flush()
    return removed


def recent(db: Session, status: PaymentStatus, limit: int = 50) -> list[Payment]:
    """The latest card transfers and gateway payments with a status, newest first."""
    return list(
        db.scalars(
            _with_details(
                select(Payment)
                .where(Payment.status == status)
                .order_by(Payment.created_at.desc())
                .limit(limit)
            )
        )
    )


def _with_details(statement: Select[Any]) -> Select[Any]:
    """Loads each payment's user, price and plan along with it."""
    return statement.options(
        selectinload(Payment.user),
        selectinload(Payment.price).selectinload(PlanPrice.plan),
    )


def waiting(db: Session, now: datetime | None = None) -> list[Payment]:
    """The open card transfers, those the buyer says are paid first."""
    expire_stale(db, now)
    payments = db.scalars(
        _with_details(
            select(Payment).where(
                Payment.provider == CARD_TRANSFER, Payment.status == PaymentStatus.PENDING
            )
        )
    ).all()
    return sorted(payments, key=lambda item: (item.claimed_at is None, item.created_at))


def find_by_amount(db: Session, amount: int, now: datetime | None = None) -> list[Payment]:
    """The card transfers that asked for this amount recently: the open one first, then those
    that ran out or were turned down in the last days, for a transfer made late."""
    now = now or utc_now()
    expire_stale(db, now)
    payments = db.scalars(
        _with_details(
            select(Payment).where(
                Payment.provider == CARD_TRANSFER,
                Payment.amount == amount,
                Payment.created_at >= now - timedelta(days=AMOUNT_QUIET_DAYS),
            )
        )
    ).all()
    return sorted(
        payments,
        key=lambda item: (item.status is not PaymentStatus.PENDING, -item.created_at.timestamp()),
    )


def history(db: Session, user: User, now: datetime | None = None) -> list[Payment]:
    """A user's payments, newest first."""
    expire_stale(db, now)
    return list(
        db.scalars(
            _with_details(
                select(Payment)
                .where(Payment.user_id == user.id)
                .order_by(Payment.created_at.desc())
            ).limit(50)
        )
    )
