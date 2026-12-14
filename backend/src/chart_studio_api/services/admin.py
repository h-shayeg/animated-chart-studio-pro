"""What admins do to accounts, plans and prices, for the admin pages and chart-studio-admin.

Each change writes an audit event naming the admin (none for the command line) and, on the
pages, the address the request came from. An admin cannot take away their own admin role or
switch off their own account, so the site is never left without someone who can run it.
See docs/adr/0006-admin-and-operations.md.
"""

from dataclasses import dataclass
from datetime import datetime

from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session, selectinload

from chart_studio_api.db.models import (
    Payment,
    Plan,
    PlanPrice,
    Subscription,
    SubscriptionSource,
    User,
    UserRole,
)
from chart_studio_api.services import access, accounts, audit

RIALS_PER_TOMAN = 10
PAGE_SIZE = 25


class AdminError(Exception):
    code = "admin_error"


class NoSuchPlan(AdminError):
    code = "no_such_plan"

    def __init__(self, code: str) -> None:
        super().__init__(f"There is no plan with the code {code}.")


class NoSuchPrice(AdminError):
    code = "no_such_price"

    def __init__(self, plan: str, days: int) -> None:
        super().__init__(f"{plan} has no price for {days} days.")


class BadNumber(AdminError):
    code = "bad_number"


class OwnAccount(AdminError):
    code = "own_account"

    def __init__(self) -> None:
        super().__init__("You cannot take away your own admin role or switch off your own account.")


@dataclass(frozen=True)
class UserRow:
    user: User
    plan_code: str | None
    ends_at: datetime | None


def find_plan(db: Session, code: str) -> Plan:
    plan = access.find_plan(db, code)
    if plan is None:
        raise NoSuchPlan(code)
    return plan


# Accounts.


def find_users(
    db: Session, query: str | None = None, offset: int = 0, limit: int = PAGE_SIZE
) -> tuple[list[UserRow], int]:
    """Accounts whose address or name holds `query`, the newest first, with how many match."""
    statement = select(User)
    count = select(func.count()).select_from(User)
    if query and query.strip():
        pattern = f"%{query.strip().lower()}%"
        matches = or_(User.email.like(pattern), func.lower(User.display_name).like(pattern))
        statement = statement.where(matches)
        count = count.where(matches)
    users = db.scalars(statement.order_by(User.created_at.desc()).offset(offset).limit(limit))
    rows = []
    for user in users:
        found = access.access_for(db, user)
        rows.append(
            UserRow(
                user=user,
                plan_code=found.plan.code if found.plan else None,
                ends_at=found.ends_at,
            )
        )
    return rows, db.scalar(count) or 0


def subscriptions_of(db: Session, user: User) -> list[Subscription]:
    """Every period the user has had, the latest first."""
    return list(
        db.scalars(
            select(Subscription)
            .where(Subscription.user_id == user.id)
            .order_by(Subscription.ends_at.desc())
            .options(selectinload(Subscription.plan))
        )
    )


def payments_of(db: Session, user: User) -> list[Payment]:
    return list(
        db.scalars(
            select(Payment)
            .where(Payment.user_id == user.id)
            .order_by(Payment.created_at.desc())
            .options(selectinload(Payment.price).selectinload(PlanPrice.plan))
        )
    )


def set_role(
    db: Session, user: User, role: UserRole, *, actor: User | None, ip: str | None = None
) -> None:
    if actor is not None and actor.id == user.id and role is not UserRole.ADMIN:
        raise OwnAccount
    if user.role is role:
        return
    user.role = role
    audit.record(
        db,
        actor=actor,
        action="user.role_changed",
        target_type="user",
        target_id=user.id,
        ip=ip,
        role=role.value,
    )


def set_active(
    db: Session, user: User, active: bool, *, actor: User | None, ip: str | None = None
) -> None:
    """Switches an account on or off. A switched-off account cannot sign in, and its sessions
    end at once; its saved work and payments are kept."""
    if actor is not None and actor.id == user.id and not active:
        raise OwnAccount
    if user.is_active is active:
        return
    user.is_active = active
    if not active:
        accounts.revoke_sessions(db, user)
    audit.record(
        db,
        actor=actor,
        action="user.activated" if active else "user.deactivated",
        target_type="user",
        target_id=user.id,
        ip=ip,
    )


def grant(
    db: Session,
    user: User,
    plan_code: str,
    days: int,
    *,
    actor: User | None,
    ip: str | None = None,
) -> Subscription:
    """Adds `days` days of a plan by hand, after any paid time left."""
    plan = find_plan(db, plan_code)
    if days <= 0 or days > 3660:
        raise BadNumber("A period must be from 1 to 3660 days long.")
    period = access.grant(db, user, plan, days=days, source=SubscriptionSource.ADMIN)
    audit.record(
        db,
        actor=actor,
        action="subscription.granted",
        target_type="user",
        target_id=user.id,
        ip=ip,
        plan=plan.code,
        days=days,
    )
    return period


def revoke(
    db: Session,
    user: User,
    plan_code: str,
    *,
    actor: User | None,
    ip: str | None = None,
    now: datetime | None = None,
) -> int:
    """Takes back every period of a plan that has not ended by `now`. Returns how many there
    were."""
    plan = find_plan(db, plan_code)
    taken = access.revoke(db, user, plan, now)
    audit.record(
        db,
        actor=actor,
        action="subscription.revoked",
        target_type="user",
        target_id=user.id,
        ip=ip,
        plan=plan.code,
        periods=taken,
    )
    return taken


# Plans and prices.


def plans(db: Session) -> list[Plan]:
    """Every plan, public or not, with its features and all its prices."""
    return list(
        db.scalars(
            select(Plan)
            .order_by(Plan.sort_order, Plan.code)
            .options(selectinload(Plan.prices), selectinload(Plan.features))
        )
    )


def set_price(
    db: Session,
    plan_code: str,
    days: int,
    toman: int,
    *,
    actor: User | None,
    ip: str | None = None,
) -> PlanPrice:
    """Sets the price of `days` days of a plan, in tomans, and puts it on sale."""
    plan = find_plan(db, plan_code)
    if days <= 0 or days > 3660:
        raise BadNumber("A period must be from 1 to 3660 days long.")
    if toman <= 0:
        raise BadNumber("A price must be more than nothing.")
    amount = toman * RIALS_PER_TOMAN
    price = _price(db, plan, days)
    if price is None:
        price = PlanPrice(plan=plan, period_days=days, amount=amount)
        db.add(price)
    price.amount = amount
    price.is_active = True
    audit.record(
        db,
        actor=actor,
        action="price.set",
        target_type="plan",
        target_id=plan.code,
        ip=ip,
        days=days,
        amount=amount,
    )
    db.flush()
    return price


def price_off(
    db: Session, plan_code: str, days: int, *, actor: User | None, ip: str | None = None
) -> PlanPrice:
    """Stops selling a price. Payments already made for it stay as they are."""
    plan = find_plan(db, plan_code)
    price = _price(db, plan, days)
    if price is None:
        raise NoSuchPrice(plan.code, days)
    price.is_active = False
    audit.record(
        db,
        actor=actor,
        action="price.off",
        target_type="plan",
        target_id=plan.code,
        ip=ip,
        days=days,
    )
    db.flush()
    return price


def _price(db: Session, plan: Plan, days: int) -> PlanPrice | None:
    return db.scalars(
        select(PlanPrice).where(PlanPrice.plan_id == plan.id, PlanPrice.period_days == days)
    ).one_or_none()
