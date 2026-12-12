"""Admin endpoints: payments (confirm, turn down, refund), accounts, plans and prices, and the
audit log. Every endpoint needs an admin; every change is written to the audit log with the
admin and the address the request came from. See docs/adr/0006-admin-and-operations.md.
"""

import uuid
from typing import Annotated, Any

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query, Request

from chart_studio_api.api.deps import AdminUser, AppSettings, DbSession, client_ip, require_admin
from chart_studio_api.api.payments import MailerDep, payment_out, refuse
from chart_studio_api.config import Settings
from chart_studio_api.db.models import Payment, PaymentStatus, Plan, User, UserRole
from chart_studio_api.schemas import (
    AdminPaymentOut,
    AdminPlanOut,
    AdminPriceOut,
    AdminSubscriptionOut,
    AdminUserDetail,
    AdminUserPage,
    AdminUserRow,
    AdminUserUpdate,
    AuditEventOut,
    AuditPage,
    GrantRequest,
    PaymentConfirm,
    PriceSet,
    RefundRequest,
    RevokeRequest,
    UsageOut,
)
from chart_studio_api.services import access, admin, audit, emails, payments, workspace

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
    status: Annotated[
        PaymentStatus | None, Query(description="The latest 50 payments with this status")
    ] = None,
) -> list[AdminPaymentOut]:
    """The card transfers waiting for a look; or those that asked for `amount` recently; or the
    latest payments with a `status`."""
    if amount is not None:
        found = payments.find_by_amount(db, amount)
    elif status is not None:
        payments.expire_stale(db)
        found = payments.recent(db, status)
    else:
        found = payments.waiting(db)
    db.commit()
    return [admin_payment_out(payment, settings) for payment in found]


@router.post("/payments/{payment_id}/confirm", responses={404: {}, 409: {}})
def confirm_payment(
    payment_id: uuid.UUID,
    body: PaymentConfirm,
    request: Request,
    admin: AdminUser,
    db: DbSession,
    settings: AppSettings,
    mailer: MailerDep,
    tasks: BackgroundTasks,
) -> AdminPaymentOut:
    """The money has arrived: the plan's period is added and the buyer is told by email."""
    payment = _payment(db, payment_id)
    try:
        payments.confirm(db, payment, actor=admin, reference=body.reference, ip=client_ip(request))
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
    payment_id: uuid.UUID,
    request: Request,
    admin: AdminUser,
    db: DbSession,
    settings: AppSettings,
) -> AdminPaymentOut:
    """The money did not arrive."""
    payment = _payment(db, payment_id)
    try:
        payments.reject(db, payment, actor=admin, ip=client_ip(request))
    except payments.PaymentError as exc:
        raise refuse(exc) from exc
    db.commit()
    return admin_payment_out(payment, settings)


@router.post("/payments/{payment_id}/refund", responses={404: {}, 409: {}})
def refund_payment(
    payment_id: uuid.UUID,
    body: RefundRequest,
    request: Request,
    admin_user: AdminUser,
    db: DbSession,
    settings: AppSettings,
    mailer: MailerDep,
    tasks: BackgroundTasks,
) -> AdminPaymentOut:
    """The money has been given back to the buyer (outside the site): the payment is marked
    refunded, its period is taken back and the buyer is told by email."""
    payment = _payment(db, payment_id)
    try:
        payments.refund(db, payment, actor=admin_user, reason=body.reason, ip=client_ip(request))
    except payments.PaymentError as exc:
        raise refuse(exc) from exc
    db.commit()
    found = access.access_for(db, payment.user)
    ends_at = found.ends_at if found.plan and found.plan.id == payment.price.plan_id else None
    link = f"{settings.public_url.rstrip('/')}/account"
    tasks.add_task(mailer.send, emails.payment_refunded_email(payment.user, payment, ends_at, link))
    return admin_payment_out(payment, settings)


# Accounts.

# The HTTP status of each refusal; the detail is {"code": ..., "message": ...}.
ADMIN_STATUS: dict[type[admin.AdminError], int] = {
    admin.NoSuchPlan: 404,
    admin.NoSuchPrice: 404,
    admin.BadNumber: 422,
    admin.OwnAccount: 409,
}
REFUSALS: dict[int | str, dict[str, Any]] = {status: {} for status in (404, 409, 422)}


def refuse_admin(error: admin.AdminError) -> HTTPException:
    return HTTPException(
        status_code=ADMIN_STATUS.get(type(error), 400),
        detail={"code": error.code, "message": str(error)},
    )


def _user(db: DbSession, user_id: uuid.UUID) -> User:
    user = db.get(User, user_id)
    if user is None:
        raise HTTPException(
            status_code=404, detail={"code": "not_found", "message": "There is no such account."}
        )
    return user


def user_row(row: admin.UserRow) -> AdminUserRow:
    user = row.user
    return AdminUserRow(
        id=user.id,
        email=user.email,
        display_name=user.display_name,
        role=user.role.value,
        is_active=user.is_active,
        email_verified=user.email_verified_at is not None,
        created_at=user.created_at,
        last_login_at=user.last_login_at,
        plan=row.plan_code,
        ends_at=row.ends_at,
    )


def event_out(row: audit.EventRow) -> AuditEventOut:
    event = row.event
    return AuditEventOut(
        id=event.id,
        created_at=event.created_at,
        action=event.action,
        actor_email=row.actor_email,
        target_type=event.target_type,
        target_id=event.target_id,
        details=event.details,
        ip_address=event.ip_address,
    )


def user_detail(db: DbSession, user: User, settings: Settings) -> AdminUserDetail:
    found = access.access_for(db, user)
    usage = workspace.usage(db, user)
    events, _ = audit.events(db, target_id=str(user.id), limit=20)
    row = admin.UserRow(
        user=user, plan_code=found.plan.code if found.plan else None, ends_at=found.ends_at
    )
    return AdminUserDetail(
        **user_row(row).model_dump(),
        locale=user.locale.value,
        features=sorted(found.features),
        usage=UsageOut(
            projects=usage.projects,
            storage_bytes=usage.storage_bytes,
            max_projects=usage.max_projects,
            max_storage_bytes=usage.max_storage_bytes,
        ),
        subscriptions=[
            AdminSubscriptionOut(
                id=item.id,
                plan=item.plan.code,
                source=item.source.value,
                status=item.status.value,
                starts_at=item.starts_at,
                ends_at=item.ends_at,
                revoked_at=item.revoked_at,
                reminded_at=item.reminded_at,
            )
            for item in admin.subscriptions_of(db, user)
        ],
        payments=[admin_payment_out(item, settings) for item in admin.payments_of(db, user)],
        events=[event_out(item) for item in events],
    )


@router.get("/users")
def list_users(
    db: DbSession,
    q: Annotated[
        str | None, Query(max_length=200, description="Part of an address or name")
    ] = None,
    offset: Annotated[int, Query(ge=0)] = 0,
    limit: Annotated[int, Query(ge=1, le=100)] = admin.PAGE_SIZE,
) -> AdminUserPage:
    """Accounts, the newest first."""
    rows, total = admin.find_users(db, q, offset, limit)
    return AdminUserPage(items=[user_row(row) for row in rows], total=total)


@router.get("/users/{user_id}", responses={404: {}})
def get_user(user_id: uuid.UUID, db: DbSession, settings: AppSettings) -> AdminUserDetail:
    """An account with its plan, saved work, periods, payments and latest events."""
    return user_detail(db, _user(db, user_id), settings)


@router.patch("/users/{user_id}", responses=REFUSALS)
def update_user(
    user_id: uuid.UUID,
    body: AdminUserUpdate,
    request: Request,
    admin_user: AdminUser,
    db: DbSession,
    settings: AppSettings,
) -> AdminUserDetail:
    """Changes the role, or switches the account on or off (which ends its sessions)."""
    user = _user(db, user_id)
    ip = client_ip(request)
    try:
        if body.role is not None:
            admin.set_role(db, user, UserRole(body.role), actor=admin_user, ip=ip)
        if body.is_active is not None:
            admin.set_active(db, user, body.is_active, actor=admin_user, ip=ip)
    except admin.AdminError as exc:
        raise refuse_admin(exc) from exc
    db.commit()
    return user_detail(db, user, settings)


@router.post("/users/{user_id}/grant", responses=REFUSALS)
def grant_plan(
    user_id: uuid.UUID,
    body: GrantRequest,
    request: Request,
    admin_user: AdminUser,
    db: DbSession,
    settings: AppSettings,
) -> AdminUserDetail:
    """Adds days of a plan by hand, after any paid time left; for a gift or a fix."""
    user = _user(db, user_id)
    try:
        admin.grant(db, user, body.plan, body.days, actor=admin_user, ip=client_ip(request))
    except admin.AdminError as exc:
        raise refuse_admin(exc) from exc
    db.commit()
    return user_detail(db, user, settings)


@router.post("/users/{user_id}/revoke", responses=REFUSALS)
def revoke_plan(
    user_id: uuid.UUID,
    body: RevokeRequest,
    request: Request,
    admin_user: AdminUser,
    db: DbSession,
    settings: AppSettings,
) -> AdminUserDetail:
    """Takes back every period of a plan that has not ended."""
    user = _user(db, user_id)
    try:
        admin.revoke(db, user, body.plan, actor=admin_user, ip=client_ip(request))
    except admin.AdminError as exc:
        raise refuse_admin(exc) from exc
    db.commit()
    return user_detail(db, user, settings)


# Plans and prices.


def plan_out(plan: Plan) -> AdminPlanOut:
    return AdminPlanOut(
        code=plan.code,
        name_en=plan.name_en,
        name_fa=plan.name_fa,
        is_public=plan.is_public,
        is_active=plan.is_active,
        max_projects=plan.max_projects,
        max_storage_mb=plan.max_storage_mb,
        features=sorted(feature.code for feature in plan.features),
        prices=[
            AdminPriceOut(
                period_days=price.period_days,
                amount=price.amount,
                toman=price.amount // admin.RIALS_PER_TOMAN,
                is_active=price.is_active,
            )
            for price in sorted(plan.prices, key=lambda item: item.period_days)
        ],
    )


def _plan_after(db: DbSession, code: str) -> AdminPlanOut:
    db.expire_all()
    return plan_out(next(plan for plan in admin.plans(db) if plan.code == code))


@router.get("/plans")
def list_plans(db: DbSession) -> list[AdminPlanOut]:
    """Every plan, public or not, with its features, limits and all its prices."""
    return [plan_out(plan) for plan in admin.plans(db)]


@router.put("/plans/{code}/prices/{days}", responses=REFUSALS)
def set_price(
    code: str,
    days: int,
    body: PriceSet,
    request: Request,
    admin_user: AdminUser,
    db: DbSession,
) -> AdminPlanOut:
    """Sets the price of `days` days of the plan, in tomans, and puts it on sale."""
    try:
        admin.set_price(db, code, days, body.toman, actor=admin_user, ip=client_ip(request))
    except admin.AdminError as exc:
        raise refuse_admin(exc) from exc
    db.commit()
    return _plan_after(db, code)


@router.delete("/plans/{code}/prices/{days}", responses=REFUSALS)
def price_off(
    code: str, days: int, request: Request, admin_user: AdminUser, db: DbSession
) -> AdminPlanOut:
    """Stops selling the price. Payments already made for it stay as they are."""
    try:
        admin.price_off(db, code, days, actor=admin_user, ip=client_ip(request))
    except admin.AdminError as exc:
        raise refuse_admin(exc) from exc
    db.commit()
    return _plan_after(db, code)


# The audit log.


@router.get("/audit")
def list_events(
    db: DbSession,
    action: Annotated[
        str | None, Query(max_length=64, description='The start of an action, such as "payment."')
    ] = None,
    target: Annotated[str | None, Query(max_length=64, description="A target's id or code")] = None,
    offset: Annotated[int, Query(ge=0)] = 0,
    limit: Annotated[int, Query(ge=1, le=200)] = audit.PAGE_SIZE,
) -> AuditPage:
    """What admins and the command line changed, the newest first."""
    rows, total = audit.events(db, action=action, target_id=target, offset=offset, limit=limit)
    return AuditPage(items=[event_out(row) for row in rows], total=total)
