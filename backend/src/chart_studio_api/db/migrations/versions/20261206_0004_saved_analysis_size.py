"""Saved work: the size of each saved analysis, which counts against the plan's storage.

Adds analyses.size_bytes, the size of the settings and the result as JSON, with a check that it
is not negative. Rows saved before this have no size yet; nothing is saved before this version,
so 0 is right for all of them. See docs/adr/0005-saved-work-and-file-store.md.

Revision ID: 0004
Revises: 0003
Created: 2026-12-06
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0004"
down_revision: str | None = "0003"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    with op.batch_alter_table("analyses", schema=None) as batch_op:
        batch_op.add_column(
            sa.Column("size_bytes", sa.BigInteger(), server_default=sa.text("0"), nullable=False)
        )
        batch_op.create_check_constraint(op.f("ck_analyses_size_not_negative"), "size_bytes >= 0")


def downgrade() -> None:
    with op.batch_alter_table("analyses", schema=None) as batch_op:
        batch_op.drop_constraint(op.f("ck_analyses_size_not_negative"), type_="check")
        batch_op.drop_column("size_bytes")
