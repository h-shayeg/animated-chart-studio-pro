"""Endpoints for buying a plan: open a card transfer, say it is sent, cancel it, see payments."""

import uuid
from typing import Annotated

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException
from sqlalchemy.orm import selectinload

from chart_studio_api.api.deps import AppSettings, CurrentUser, DbSession
from chart_studio_api.api.limits import PAYMENT_PER_USER, per_user
from chart_studio_api.config import Settings
from chart_studio_api.db.models import Payment, PaymentStatus, PlanPrice
from chart_studio_api.schemas import CardOut, PaymentClaim, PaymentCreate, PaymentOut, PlanSummary
from chart_studio_api.services import emails, payments
from chart_studio_api.services.mail import Mailer, get_mailer

router = APIRouter(prefix="/api/v1/payments", tags=["payments"])

MailerDep = Annotated[Mailer, Depends(get_mailer)]

# The HTTP status of each refusal.
STATUS = {
    payments.PaymentsClosed: 503,
    payments.NoFreeAmount: 503,
    payments.EmailNotVerified: 403,
    payments.PriceNotOnSale: 404,
    payments.TooManyOpen: 409,
    payments.NotWaiting: 409,
    payments.AlreadyPaid: 409,
    payments.NotPaid: 409,
}


def refuse(error: payments.PaymentError) -> HTTPException:
    return HTTPException(status_code=STATUS.get(type(error), 400), detail=str(error))


def payment_out(payment: Payment, settings: Settings) -> PaymentOut:
    plan = payment.price.plan
    card = payments.card_details(settings) if payment.status is PaymentStatus.PENDING else None
    return PaymentOut(
        id=payment.id,
        status=payment.status.value,
        amount=payment.amount,
        currency=payment.currency,
        plan=PlanSummary(code=plan.code, name_en=plan.name_en, name_fa=plan.name_fa),
        period_days=payment.price.period_days,
        created_at=payment.created_at,
        expires_at=payment.expires_at,
        claimed_at=payment.claimed_at,
        paid_at=payment.paid_at,
        card=None
        if card is None
        else CardOut(number=card.number, holder=card.holder, bank=card.bank),
    )


def _own_payment(db: DbSession, user: CurrentUser, payment_id: uuid.UUID) -> Payment:
    payment = db.get(Payment, payment_id)
    # Someone else's payment answers as if it did not exist.
    if payment is None or payment.user_id != user.id:
        raise HTTPException(status_code=404, detail="There is no such payment.")
    payments.expire_stale(db)
    db.refresh(payment)
    return payment


@router.post(
    "",
    status_code=201,
    dependencies=[Depends(per_user(PAYMENT_PER_USER))],
    responses={403: {}, 404: {}, 409: {}, 429: {}, 503: {}},
)
def open_payment(
    body: PaymentCreate, user: CurrentUser, db: DbSession, settings: AppSettings
) -> PaymentOut:
    """Opens a card transfer for a price, with an amount that only this payment asks for."""
    if payments.card_details(settings) is None:
        raise refuse(payments.PaymentsClosed())
    price = db.get(PlanPrice, body.price_id, options=[selectinload(PlanPrice.plan)])
    if price is None:
        raise refuse(payments.PriceNotOnSale())
    try:
        payment = payments.open_card_payment(db, user, price, hours=settings.payment_hours)
    except payments.PaymentError as exc:
        raise refuse(exc) from exc
    db.commit()
    return payment_out(payment, settings)


@router.get("")
def list_payments(user: CurrentUser, db: DbSession, settings: AppSettings) -> list[PaymentOut]:
    """The user's payments, newest first."""
    found = payments.history(db, user)
    db.commit()
    return [payment_out(payment, settings) for payment in found]


@router.get("/{payment_id}", responses={404: {}})
def read_payment(
    payment_id: uuid.UUID, user: CurrentUser, db: DbSession, settings: AppSettings
) -> PaymentOut:
    payment = _own_payment(db, user, payment_id)
    db.commit()
    return payment_out(payment, settings)


@router.post("/{payment_id}/claim", responses={404: {}, 409: {}})
def claim_payment(
    payment_id: uuid.UUID,
    body: PaymentClaim,
    user: CurrentUser,
    db: DbSession,
    settings: AppSettings,
    mailer: MailerDep,
    tasks: BackgroundTasks,
) -> PaymentOut:
    """The buyer says the money is sent. The admin is told, if an address for that is set."""
    payment = _own_payment(db, user, payment_id)
    # An admin may be confirming it at this moment.
    payments.lock(db, payment)
    try:
        payments.claim(payment, body.sender_card_last4)
    except payments.PaymentError as exc:
        raise refuse(exc) from exc
    db.commit()
    if settings.admin_email:
        link = f"{settings.public_url.rstrip('/')}/admin/payments"
        tasks.add_task(
            mailer.send, emails.payment_claimed_email(settings.admin_email, payment, link)
        )
    return payment_out(payment, settings)


@router.post("/{payment_id}/cancel", responses={404: {}, 409: {}})
def cancel_payment(
    payment_id: uuid.UUID, user: CurrentUser, db: DbSession, settings: AppSettings
) -> PaymentOut:
    payment = _own_payment(db, user, payment_id)
    # An admin may be confirming it at this moment.
    payments.lock(db, payment)
    try:
        payments.cancel(payment)
    except payments.PaymentError as exc:
        raise refuse(exc) from exc
    db.commit()
    return payment_out(payment, settings)
