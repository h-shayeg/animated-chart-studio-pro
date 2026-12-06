"""The catalog to start with: every tool as a feature, a free plan and a professional plan.

Charts and XRD are free; every other analysis needs the professional plan. The limits on saved
work are first values and can be changed later from the admin pages. No prices are added here:
they are business data, set when payments go live.

Revision ID: 0002
Revises: 0001
Created: 2026-12-06
"""

import uuid
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0002"
down_revision: str | None = "0001"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

# Fixed ids, so the rows are the same on every database and can be found again on the way down.
FREE_PLAN_ID = uuid.UUID("6f1e2a4c-0000-4000-8000-000000000001")
PRO_PLAN_ID = uuid.UUID("6f1e2a4c-0000-4000-8000-000000000002")

# (code, English name, Persian name). The code of a tool is the id of its tab on the page.
FEATURES = [
    ("chart", "Animated charts", "نمودارهای متحرک"),
    ("xrd", "X-ray diffraction (XRD)", "پراش پرتو ایکس (XRD)"),
    ("raman", "Raman spectroscopy", "طیف‌سنجی رامان"),
    ("ftir", "Infrared spectroscopy (FTIR)", "طیف‌سنجی فروسرخ (FTIR)"),
    ("uvvis", "UV-Vis spectroscopy", "طیف‌سنجی فرابنفش-مرئی"),
    ("pl", "Photoluminescence", "فوتولومینسانس"),
    ("xps", "X-ray photoelectron spectroscopy (XPS)", "طیف‌سنجی فوتوالکترون پرتو ایکس (XPS)"),
    ("eds", "Energy-dispersive spectroscopy (EDS)", "طیف‌سنجی پراکندگی انرژی (EDS)"),
    ("xas", "X-ray absorption spectroscopy (XAS)", "طیف‌سنجی جذب پرتو ایکس (XAS)"),
    ("nmr", "Nuclear magnetic resonance (NMR)", "رزونانس مغناطیسی هسته (NMR)"),
    ("ms", "Mass spectrometry", "طیف جرمی"),
    ("thermal", "Thermal analysis (TGA and DSC)", "تجزیه گرمایی (TGA و DSC)"),
    (
        "tpdr",
        "Temperature-programmed desorption and reduction (TPD and TPR)",
        "واجذب و کاهش با دمای برنامه‌ریزی‌شده (TPD و TPR)",
    ),
]
FREE_FEATURES = ("chart", "xrd")

features = sa.table(
    "features",
    sa.column("code", sa.String),
    sa.column("name_en", sa.String),
    sa.column("name_fa", sa.String),
    sa.column("sort_order", sa.Integer),
)
plans = sa.table(
    "plans",
    sa.column("id", sa.Uuid),
    sa.column("code", sa.String),
    sa.column("name_en", sa.String),
    sa.column("name_fa", sa.String),
    sa.column("is_public", sa.Boolean),
    sa.column("is_active", sa.Boolean),
    sa.column("sort_order", sa.Integer),
    sa.column("max_projects", sa.Integer),
    sa.column("max_storage_mb", sa.Integer),
)
plan_features = sa.table(
    "plan_features",
    sa.column("plan_id", sa.Uuid),
    sa.column("feature_code", sa.String),
)


def upgrade() -> None:
    op.bulk_insert(
        features,
        [
            {"code": code, "name_en": english, "name_fa": persian, "sort_order": order}
            for order, (code, english, persian) in enumerate(FEATURES)
        ],
    )
    op.bulk_insert(
        plans,
        [
            {
                "id": FREE_PLAN_ID,
                "code": "free",
                "name_en": "Free",
                "name_fa": "رایگان",
                "is_public": True,
                "is_active": True,
                "sort_order": 0,
                "max_projects": 3,
                "max_storage_mb": 50,
            },
            {
                "id": PRO_PLAN_ID,
                "code": "pro",
                "name_en": "Professional",
                "name_fa": "حرفه‌ای",
                "is_public": True,
                "is_active": True,
                "sort_order": 1,
                "max_projects": None,
                "max_storage_mb": 2048,
            },
        ],
    )
    op.bulk_insert(
        plan_features,
        [{"plan_id": FREE_PLAN_ID, "feature_code": code} for code in FREE_FEATURES]
        + [{"plan_id": PRO_PLAN_ID, "feature_code": code} for code, _, _ in FEATURES],
    )


def downgrade() -> None:
    plan_ids = (FREE_PLAN_ID, PRO_PLAN_ID)
    op.execute(plan_features.delete().where(plan_features.c.plan_id.in_(plan_ids)))
    op.execute(plans.delete().where(plans.c.id.in_(plan_ids)))
    op.execute(features.delete().where(features.c.code.in_([code for code, _, _ in FEATURES])))
