"""Reminding people by email a few days before the paid time of their plan ends.

`chart-studio-admin remind` runs this; a scheduler on the server runs that once a day (step 7,
see docs/adr/0006-admin-and-operations.md). A user is reminded when the last period they have of
a paid plan ends within `remind_days` days, so someone who already bought the next period is not
bothered. Each period is reminded about once: its reminded_at is set when the email goes out.
"""

from dataclasses import dataclass
from datetime import datetime, timedelta

from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from chart_studio_api.db.base import utc_now
from chart_studio_api.db.models import Subscription, SubscriptionStatus, User
from chart_studio_api.services import access, emails
from chart_studio_api.services.mail import Mailer


@dataclass(frozen=True)
class Reminder:
    user: User
    period: Subscription


def due(db: Session, days: int, now: datetime | None = None) -> list[Reminder]:
    """The last periods of paid plans that end within `days` days and were not reminded about,
    of accounts that are switched on, the soonest first."""
    now = now or utc_now()
    running = db.scalars(
        select(Subscription)
        .join(User, User.id == Subscription.user_id)
        .where(
            Subscription.status == SubscriptionStatus.ACTIVE,
            Subscription.ends_at > now,
            User.is_active.is_(True),
        )
        .options(selectinload(Subscription.user), selectinload(Subscription.plan))
    ).all()
    last: dict[tuple[object, object], Subscription] = {}
    for period in running:
        if period.plan.code == access.FREE_PLAN:
            continue
        key = (period.user_id, period.plan_id)
        if key not in last or period.ends_at > last[key].ends_at:
            last[key] = period
    found = [
        Reminder(user=period.user, period=period)
        for period in last.values()
        if period.ends_at <= now + timedelta(days=days) and period.reminded_at is None
    ]
    return sorted(found, key=lambda item: item.period.ends_at)


def send(
    db: Session,
    mailer: Mailer,
    *,
    days: int,
    pricing_link: str,
    now: datetime | None = None,
    dry_run: bool = False,
) -> list[Reminder]:
    """Emails everyone who is due and marks their period. With `dry_run`, only says who."""
    now = now or utc_now()
    reminders = due(db, days, now)
    if dry_run:
        return reminders
    for item in reminders:
        mailer.send(
            emails.plan_ending_email(item.user, item.period.plan, item.period.ends_at, pricing_link)
        )
        item.period.reminded_at = now
        # Saved one by one, so an email server that fails half way does not send the first
        # ones again tomorrow.
        db.commit()
    return reminders
