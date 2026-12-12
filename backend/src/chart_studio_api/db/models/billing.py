"""What can be bought: features, plans, their prices, subscriptions and payments.

Iranian payment gateways do not renew a subscription by themselves, so a subscription is a
prepaid period with a start and an end. Paying again adds a new period. Whether a subscription
counts right now follows from its dates; no background job has to mark it as expired.
"""

import uuid
from datetime import datetime
from enum import StrEnum
from typing import TYPE_CHECKING, Any

from sqlalchemy import (
    BigInteger,
    CheckConstraint,
    Column,
    ForeignKey,
    Index,
    String,
    Table,
    UniqueConstraint,
    Uuid,
    text,
    true,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from chart_studio_api.db.base import Base, Timestamps, UUIDPrimaryKey
from chart_studio_api.db.types import enum_column

if TYPE_CHECKING:
    from chart_studio_api.db.models.accounts import User

# Money is a whole number in the smallest unit of its currency: rials for IRR.
DEFAULT_CURRENCY = "IRR"


class SubscriptionStatus(StrEnum):
    ACTIVE = "active"
    # Taken back before its end, for example after a refund.
    REVOKED = "revoked"


class SubscriptionSource(StrEnum):
    PAYMENT = "payment"
    ADMIN = "admin"
    TRIAL = "trial"


class PaymentStatus(StrEnum):
    PENDING = "pending"
    PAID = "paid"
    # The money did not arrive (an admin said so), or the gateway refused the payment.
    FAILED = "failed"
    # The buyer gave up before paying.
    CANCELED = "canceled"
    # A card transfer that was not confirmed in time; its amount can be given out again.
    EXPIRED = "expired"
    REFUNDED = "refunded"


# A payment by card-to-card transfer, confirmed by an admin; see
# docs/adr/0004-card-transfer-payments.md.
CARD_TRANSFER = "card_transfer"


plan_features = Table(
    "plan_features",
    Base.metadata,
    Column("plan_id", Uuid, ForeignKey("plans.id", ondelete="CASCADE"), primary_key=True),
    Column(
        "feature_code",
        String(32),
        ForeignKey("features.code", ondelete="CASCADE"),
        primary_key=True,
    ),
)


class Feature(Base):
    """Something a plan can unlock. The code of an analysis tool is the id of its tab."""

    __tablename__ = "features"

    code: Mapped[str] = mapped_column(String(32), primary_key=True)
    name_en: Mapped[str] = mapped_column(String(100))
    name_fa: Mapped[str] = mapped_column(String(100))
    sort_order: Mapped[int] = mapped_column(default=0, server_default="0")


class Plan(UUIDPrimaryKey, Timestamps, Base):
    __tablename__ = "plans"

    code: Mapped[str] = mapped_column(String(32), unique=True)
    name_en: Mapped[str] = mapped_column(String(100))
    name_fa: Mapped[str] = mapped_column(String(100))
    # Shown on the pricing page. A plan given only by hand is not public.
    is_public: Mapped[bool] = mapped_column(default=True, server_default=true())
    is_active: Mapped[bool] = mapped_column(default=True, server_default=true())
    sort_order: Mapped[int] = mapped_column(default=0, server_default="0")
    # Limits on saved work; empty means no limit.
    max_projects: Mapped[int | None]
    max_storage_mb: Mapped[int | None]

    features: Mapped[list[Feature]] = relationship(secondary=plan_features)
    prices: Mapped[list[PlanPrice]] = relationship(
        back_populates="plan", cascade="all, delete-orphan", passive_deletes=True
    )


class PlanPrice(UUIDPrimaryKey, Timestamps, Base):
    """One way to buy a plan: a period of so many days for an amount of money."""

    __tablename__ = "plan_prices"
    __table_args__ = (
        UniqueConstraint("plan_id", "period_days", "currency"),
        CheckConstraint("period_days > 0", name="period_days_positive"),
        CheckConstraint("amount > 0", name="amount_positive"),
    )

    plan_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("plans.id", ondelete="CASCADE"))
    period_days: Mapped[int]
    amount: Mapped[int] = mapped_column(BigInteger)
    currency: Mapped[str] = mapped_column(
        String(3), default=DEFAULT_CURRENCY, server_default=DEFAULT_CURRENCY
    )
    is_active: Mapped[bool] = mapped_column(default=True, server_default=true())

    plan: Mapped[Plan] = relationship(back_populates="prices")


class Subscription(UUIDPrimaryKey, Timestamps, Base):
    __tablename__ = "subscriptions"
    __table_args__ = (
        CheckConstraint("ends_at > starts_at", name="ends_after_start"),
        Index("ix_subscriptions_user_id_ends_at", "user_id", "ends_at"),
    )

    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    # A plan that people have held cannot be deleted; it is switched off instead.
    plan_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("plans.id", ondelete="RESTRICT"), index=True
    )
    status: Mapped[SubscriptionStatus] = mapped_column(
        enum_column(SubscriptionStatus, "status"),
        default=SubscriptionStatus.ACTIVE,
        server_default=SubscriptionStatus.ACTIVE.value,
    )
    source: Mapped[SubscriptionSource] = mapped_column(enum_column(SubscriptionSource, "source"))
    starts_at: Mapped[datetime]
    ends_at: Mapped[datetime]
    revoked_at: Mapped[datetime | None]
    # When its owner was told by email that the paid time ends soon (services/reminders.py).
    reminded_at: Mapped[datetime | None]

    user: Mapped[User] = relationship(back_populates="subscriptions")
    plan: Mapped[Plan] = relationship()


class Payment(UUIDPrimaryKey, Timestamps, Base):
    """One attempt to pay, kept for good as a financial record.

    For a card transfer, the amount is the price plus a few tomans that make it unique among the
    open transfers, so the deposit on the bank statement shows which payment it is. The amount is
    fixed when the payment starts, so a later change of price does not change what was paid. A
    user with payments cannot be deleted; the account is switched off.
    """

    __tablename__ = "payments"
    __table_args__ = (
        UniqueConstraint("provider", "authority"),
        CheckConstraint("amount > 0", name="amount_positive"),
        # No two open card transfers may ask for the same amount, even when two buyers start at
        # the same moment.
        Index(
            "ix_payments_open_transfer_amount",
            "amount",
            unique=True,
            postgresql_where=text(f"status = 'pending' AND provider = '{CARD_TRANSFER}'"),
            sqlite_where=text(f"status = 'pending' AND provider = '{CARD_TRANSFER}'"),
        ),
    )

    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="RESTRICT"), index=True
    )
    plan_price_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("plan_prices.id", ondelete="RESTRICT"), index=True
    )
    # Filled in once the gateway confirms the payment and the period is added.
    subscription_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("subscriptions.id", ondelete="SET NULL"), index=True
    )
    amount: Mapped[int] = mapped_column(BigInteger)
    currency: Mapped[str] = mapped_column(String(3))
    provider: Mapped[str] = mapped_column(String(32))
    status: Mapped[PaymentStatus] = mapped_column(
        enum_column(PaymentStatus, "status"),
        default=PaymentStatus.PENDING,
        server_default=PaymentStatus.PENDING.value,
    )
    # The gateway's id for the payment request, and its reference number once it is paid.
    authority: Mapped[str | None] = mapped_column(String(128))
    reference_id: Mapped[str | None] = mapped_column(String(128))
    # What the gateway answered, kept to settle disputes.
    provider_payload: Mapped[dict[str, Any] | None]
    paid_at: Mapped[datetime | None]
    # Until when a card transfer's amount is held for this payment.
    expires_at: Mapped[datetime | None]
    # When the buyer said the money was sent, and the last four digits of the card it came from,
    # to help match the deposit.
    claimed_at: Mapped[datetime | None]
    sender_card_last4: Mapped[str | None] = mapped_column(String(4))

    user: Mapped[User] = relationship()
    price: Mapped[PlanPrice] = relationship()
    subscription: Mapped[Subscription | None] = relationship()
