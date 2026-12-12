"""What the page says about the site itself: who sells it and the refund policy."""

from fastapi import APIRouter

from chart_studio_api.api.deps import AppSettings
from chart_studio_api.schemas import SellerOut, SiteOut

router = APIRouter(prefix="/api/v1", tags=["site"])


@router.get("/site")
def site(settings: AppSettings) -> SiteOut:
    """The seller's details and the refund period, for the terms, privacy and refund pages and
    the foot of every page. A setting left empty on the server is null."""
    return SiteOut(
        seller=SellerOut(
            name=settings.seller_name or None,
            email=settings.seller_email or None,
            phone=settings.seller_phone or None,
            address=settings.seller_address or None,
        ),
        refund_days=settings.refund_days,
    )
