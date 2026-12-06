"""Who may use what: the features of a user's plans, and adding subscription periods.

Someone without an account, or without a paid plan, gets what the free plan has. A subscription
counts while its status is active and the current time is inside its period. An admin may use
every feature. See docs/adr/0002-subscriptions-and-feature-access.md.
"""

from dataclasses import dataclass
from datetime import datetime, timedelta

from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from chart_studio_api.db.base import utc_now
from chart_studio_api.db.models import (
    Feature,
    Plan,
    Subscription,
    SubscriptionSource,
    SubscriptionStatus,
    User,
    UserRole,
)

FREE_PLAN = "free"


class AccessError(Exception):
    """A request about plans that cannot be carried out; the message says why."""


@dataclass(frozen=True)
class Access:
    """What a user (or someone without an account) may use right now."""

    plan: Plan | None
    # The end of the paid time of that plan, counting periods already bought after this one.
    ends_at: datetime | None
    features: frozenset[str]


def find_plan(db: Session, code: str) -> Plan | None:
    return db.scalars(
        select(Plan).where(Plan.code == code).options(selectinload(Plan.features))
    ).one_or_none()


def _codes(plan: Plan | None) -> frozenset[str]:
    return frozenset(feature.code for feature in plan.features) if plan else frozenset()


def _subscriptions(db: Session, user: User, now: datetime) -> list[Subscription]:
    """The user's active subscriptions that have not ended: running now or bought for later."""
    return list(
        db.scalars(
            select(Subscription)
            .where(
                Subscription.user_id == user.id,
                Subscription.status == SubscriptionStatus.ACTIVE,
                Subscription.ends_at > now,
            )
            .options(selectinload(Subscription.plan).selectinload(Plan.features))
        )
    )


def access_for(db: Session, user: User | None, now: datetime | None = None) -> Access:
    now = now or utc_now()
    free = find_plan(db, FREE_PLAN)
    if user is None:
        return Access(plan=free, ends_at=None, features=_codes(free))

    subscriptions = _subscriptions(db, user, now)
    running = [item for item in subscriptions if item.starts_at <= now]
    features = set(_codes(free))
    for item in running:
        features |= _codes(item.plan)
    if user.role is UserRole.ADMIN:
        features |= set(db.scalars(select(Feature.code)))

    if not running:
        return Access(plan=free, ends_at=None, features=frozenset(features))
    # The plan to show is the highest one running; its paid time runs to the end of its last period.
    plan = max((item.plan for item in running), key=lambda candidate: candidate.sort_order)
    ends_at = max(item.ends_at for item in subscriptions if item.plan_id == plan.id)
    return Access(plan=plan, ends_at=ends_at, features=frozenset(features))


def grant(
    db: Session,
    user: User,
    plan: Plan,
    *,
    days: int,
    source: SubscriptionSource,
    now: datetime | None = None,
) -> Subscription:
    """Adds a period of `days` days of `plan`. It starts now, or when the user's paid time of the
    same plan ends, so a period bought early is not lost."""
    if days <= 0:
        raise AccessError("A period must be at least one day long.")
    now = now or utc_now()
    ends = [item.ends_at for item in _subscriptions(db, user, now) if item.plan_id == plan.id]
    starts_at = max([now, *ends])
    subscription = Subscription(
        user=user,
        plan=plan,
        source=source,
        starts_at=starts_at,
        ends_at=starts_at + timedelta(days=days),
    )
    db.add(subscription)
    db.flush()
    return subscription


def revoke(db: Session, user: User, plan: Plan, now: datetime | None = None) -> int:
    """Takes back every period of `plan` that has not ended. Returns how many there were."""
    now = now or utc_now()
    taken = [item for item in _subscriptions(db, user, now) if item.plan_id == plan.id]
    for item in taken:
        item.status = SubscriptionStatus.REVOKED
        item.revoked_at = now
    return len(taken)
