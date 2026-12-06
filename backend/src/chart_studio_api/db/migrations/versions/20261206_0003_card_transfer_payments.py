"""Card transfer payments: when the amount runs out, the buyer's claim, and unique open amounts.

Adds the status "expired", the columns expires_at, claimed_at and sender_card_last4 to payments,
and an index that keeps the amounts of open card transfers unique. See
docs/adr/0004-card-transfer-payments.md.

Revision ID: 0003
Revises: 0002
Created: 2026-12-06
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0003"
down_revision: str | None = "0002"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

OLD_STATUSES = ("pending", "paid", "failed", "canceled", "refunded")
NEW_STATUSES = ("pending", "paid", "failed", "canceled", "expired", "refunded")
OPEN_TRANSFER = sa.text("status = 'pending' AND provider = 'card_transfer'")


def _status_check(statuses: tuple[str, ...]) -> str:
    return "status IN ({})".format(", ".join(f"'{status}'" for status in statuses))


def upgrade() -> None:
    with op.batch_alter_table("payments", schema=None) as batch_op:
        batch_op.add_column(sa.Column("expires_at", sa.DateTime(timezone=True), nullable=True))
        batch_op.add_column(sa.Column("claimed_at", sa.DateTime(timezone=True), nullable=True))
        batch_op.add_column(sa.Column("sender_card_last4", sa.String(length=4), nullable=True))
        batch_op.drop_constraint(op.f("ck_payments_status"), type_="check")
        batch_op.create_check_constraint(op.f("ck_payments_status"), _status_check(NEW_STATUSES))
        batch_op.create_index(
            "ix_payments_open_transfer_amount",
            ["amount"],
            unique=True,
            postgresql_where=OPEN_TRANSFER,
            sqlite_where=OPEN_TRANSFER,
        )


def downgrade() -> None:
    # The old list has no "expired": such payments count as canceled.
    op.execute("UPDATE payments SET status = 'canceled' WHERE status = 'expired'")
    with op.batch_alter_table("payments", schema=None) as batch_op:
        batch_op.drop_index(
            "ix_payments_open_transfer_amount",
            postgresql_where=OPEN_TRANSFER,
            sqlite_where=OPEN_TRANSFER,
        )
        batch_op.drop_constraint(op.f("ck_payments_status"), type_="check")
        batch_op.create_check_constraint(op.f("ck_payments_status"), _status_check(OLD_STATUSES))
        batch_op.drop_column("sender_card_last4")
        batch_op.drop_column("claimed_at")
        batch_op.drop_column("expires_at")
