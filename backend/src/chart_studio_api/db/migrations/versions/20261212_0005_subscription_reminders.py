"""Reminders: when the owner of a period was told that their paid time ends soon.

Adds subscriptions.reminded_at, so each period is reminded about once. Periods that ended before
this version need no reminder; they stay empty. See docs/adr/0006-admin-and-operations.md.

Revision ID: 0005
Revises: 0004
Created: 2026-12-12
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0005"
down_revision: str | None = "0004"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    with op.batch_alter_table("subscriptions", schema=None) as batch_op:
        batch_op.add_column(sa.Column("reminded_at", sa.DateTime(timezone=True), nullable=True))


def downgrade() -> None:
    with op.batch_alter_table("subscriptions", schema=None) as batch_op:
        batch_op.drop_column("reminded_at")
