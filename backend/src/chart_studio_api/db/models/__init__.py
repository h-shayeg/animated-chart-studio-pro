"""Every table of the app. Importing this package registers them all on Base.metadata."""

from chart_studio_api.db.models.accounts import (
    AccountToken,
    AuthSession,
    Locale,
    TokenPurpose,
    User,
    UserRole,
)
from chart_studio_api.db.models.audit import AuditEvent
from chart_studio_api.db.models.billing import (
    CARD_TRANSFER,
    DEFAULT_CURRENCY,
    Feature,
    Payment,
    PaymentStatus,
    Plan,
    PlanPrice,
    Subscription,
    SubscriptionSource,
    SubscriptionStatus,
    plan_features,
)
from chart_studio_api.db.models.workspace import Analysis, Dataset, Project

__all__ = [
    "CARD_TRANSFER",
    "DEFAULT_CURRENCY",
    "AccountToken",
    "Analysis",
    "AuditEvent",
    "AuthSession",
    "Dataset",
    "Feature",
    "Locale",
    "Payment",
    "PaymentStatus",
    "Plan",
    "PlanPrice",
    "Project",
    "Subscription",
    "SubscriptionSource",
    "SubscriptionStatus",
    "TokenPurpose",
    "User",
    "UserRole",
    "plan_features",
]
