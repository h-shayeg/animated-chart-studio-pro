"""Admin endpoints: the card transfers waiting for a look, and confirming or turning them down."""

import uuid
from typing import Annotated

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query

from chart_studio_api.api.deps import AdminUser, AppSettings, DbSession, require_admin
from chart_studio_api.api.payments import MailerDep, payment_out, refuse
from chart_studio_api.config import Settings
from chart_studio_api.db.models import Payment
from chart_studio_api.schemas import AdminPaymentOut, PaymentConfirm
from chart_studio_api.services import access, emails, payments

router = APIRouter(prefix="/api/v1/admin", tags=["admin"], dependencies=[Depends(require_admin)])


def admin_payment_out(payment: Payment, settings: Settings) -> AdminPaymentOut:
    return AdminPaymentOut(
        **payment_out(payment, settings).model_dump(),
        user_email=payment.user.email,
        sender_card_last4=payment.sender_card_last4,
        reference_id=payment.reference_id,
    )


def _payment(db: DbSession, payment_id: uuid.UUID) -> Payment:
    payment = db.get(Payment, payment_id)
    if payment is None:
        raise HTTPException(status_code=404, detail="There is no such payment.")
    return payment


@router.get("/payments")
def list_payments(
    db: DbSession,
    settings: AppSettings,
    amount: Annotated[
        int | None, Query(gt=0, description="An amount in rials, from the bank")
    ] = None,
) -> list[AdminPaymentOut]:
    """The card transfers waiting for a look, or those that asked for `amount` recently."""
    found = payments.waiting(db) if amount is None else payments.find_by_amount(db, amount)
    db.commit()
    return [admin_payment_out(payment, settings) for payment in found]


@router.post("/payments/{payment_id}/confirm", responses={404: {}, 409: {}})
def confirm_payment(
    payment_id: uuid.UUID,
    body: PaymentConfirm,
    admin: AdminUser,
    db: DbSession,
    settings: AppSettings,
    mailer: MailerDep,
    tasks: BackgroundTasks,
) -> AdminPaymentOut:
    """The money has arrived: the plan's period is added and the buyer is told by email."""
    payment = _payment(db, payment_id)
    try:
        payments.confirm(db, payment, actor=admin, reference=body.reference)
    except payments.PaymentError as exc:
        raise refuse(exc) from exc
    db.commit()
    ends_at = access.access_for(db, payment.user).ends_at
    if ends_at is not None:
        link = f"{settings.public_url.rstrip('/')}/account"
        tasks.add_task(
            mailer.send,
            emails.payment_confirmed_email(payment.user, payment.price.plan, ends_at, link),
        )
    return admin_payment_out(payment, settings)


@router.post("/payments/{payment_id}/reject", responses={404: {}, 409: {}})
def reject_payment(
    payment_id: uuid.UUID, admin: AdminUser, db: DbSession, settings: AppSettings
) -> AdminPaymentOut:
    """The money did not arrive."""
    payment = _payment(db, payment_id)
    try:
        payments.reject(db, payment, actor=admin)
    except payments.PaymentError as exc:
        raise refuse(exc) from exc
    db.commit()
    return admin_payment_out(payment, settings)
