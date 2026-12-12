"""The audit log: who did what to accounts, plans, prices and payments, and when.

Every change an admin makes, on the admin pages or with chart-studio-admin, writes one row. The
rows are never changed or deleted by the app.
"""

import uuid
from dataclasses import dataclass
from typing import Any

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from chart_studio_api.db.models import AuditEvent, User

PAGE_SIZE = 50


@dataclass(frozen=True)
class EventRow:
    event: AuditEvent
    # The address of the admin who did it; None for the command line or the system.
    actor_email: str | None


def record(
    db: Session,
    *,
    actor: User | None,
    action: str,
    target_type: str | None,
    target_id: str | uuid.UUID | None,
    ip: str | None = None,
    **details: Any,
) -> AuditEvent:
    """Writes one event. Without an actor, the change came from the command line, and the
    details say so."""
    if actor is None:
        details = {"source": "command line", **details}
    event = AuditEvent(
        actor_id=None if actor is None else actor.id,
        action=action,
        target_type=target_type,
        target_id=None if target_id is None else str(target_id),
        details=details or None,
        ip_address=ip,
    )
    db.add(event)
    return event


def events(
    db: Session,
    *,
    action: str | None = None,
    target_id: str | None = None,
    offset: int = 0,
    limit: int = PAGE_SIZE,
) -> tuple[list[EventRow], int]:
    """The newest events first, with how many match. `action` matches the start of the action,
    so "payment." finds every payment event."""
    query = select(AuditEvent, User.email).outerjoin(User, User.id == AuditEvent.actor_id)
    count = select(func.count()).select_from(AuditEvent)
    if action:
        query = query.where(AuditEvent.action.startswith(action, autoescape=True))
        count = count.where(AuditEvent.action.startswith(action, autoescape=True))
    if target_id:
        query = query.where(AuditEvent.target_id == target_id)
        count = count.where(AuditEvent.target_id == target_id)
    rows = db.execute(
        query.order_by(AuditEvent.created_at.desc(), AuditEvent.id).offset(offset).limit(limit)
    )
    return [EventRow(event=event, actor_email=email) for event, email in rows], (
        db.scalar(count) or 0
    )
