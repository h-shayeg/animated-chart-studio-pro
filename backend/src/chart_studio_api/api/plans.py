"""The plans on offer, and what the caller may use."""

from fastapi import APIRouter
from sqlalchemy import select
from sqlalchemy.orm import selectinload

from chart_studio_api.api.deps import AppSettings, DbSession, OptionalAuthSession
from chart_studio_api.db.models import Feature, Plan
from chart_studio_api.schemas import (
    AccessOut,
    FeatureOut,
    PlanOut,
    PlansOut,
    PlanSummary,
    PriceOut,
)
from chart_studio_api.services import access, payments

router = APIRouter(prefix="/api/v1", tags=["plans"])


@router.get("/plans")
def list_plans(db: DbSession, settings: AppSettings) -> PlansOut:
    """The public plans that are on offer, with their features and current prices."""
    plans = db.scalars(
        select(Plan)
        .where(Plan.is_public, Plan.is_active)
        .order_by(Plan.sort_order)
        .options(selectinload(Plan.features), selectinload(Plan.prices))
    )
    features = db.scalars(select(Feature).order_by(Feature.sort_order)).all()
    order = {feature.code: feature.sort_order for feature in features}
    return PlansOut(
        plans=[
            PlanOut(
                code=plan.code,
                name_en=plan.name_en,
                name_fa=plan.name_fa,
                features=sorted((feature.code for feature in plan.features), key=order.__getitem__),
                prices=[
                    PriceOut(
                        id=price.id,
                        period_days=price.period_days,
                        amount=price.amount,
                        currency=price.currency,
                    )
                    for price in sorted(plan.prices, key=lambda price: price.period_days)
                    if price.is_active
                ],
                max_projects=plan.max_projects,
                max_storage_mb=plan.max_storage_mb,
            )
            for plan in plans
        ],
        features=[
            FeatureOut(code=feature.code, name_en=feature.name_en, name_fa=feature.name_fa)
            for feature in features
        ],
        payments_open=payments.card_details(settings) is not None,
        refund_days=settings.refund_days,
    )


@router.get("/access")
def read_access(db: DbSession, session: OptionalAuthSession) -> AccessOut:
    """What the caller may use now. Works without an account too: then it is the free plan."""
    result = access.access_for(db, None if session is None else session.user)
    plan = result.plan
    return AccessOut(
        plan=None
        if plan is None
        else PlanSummary(code=plan.code, name_en=plan.name_en, name_fa=plan.name_fa),
        ends_at=result.ends_at,
        features=sorted(result.features),
    )
