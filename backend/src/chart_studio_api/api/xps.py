"""Endpoints for X-ray photoelectron spectroscopy (XPS)."""

from fastapi import APIRouter, Depends, HTTPException

from chart_studio_api.api.deps import require_feature
from chart_studio_api.api.limits import ANALYSE_PER_IP, per_ip
from chart_studio_api.schemas import XpsRequest, XpsResult
from chart_studio_api.services.xps import XpsError, analyze

# A paid tool: every endpoint needs a plan with the "xps" feature, checked before anything is
# counted.
router = APIRouter(
    prefix="/api/v1/xps",
    tags=["xps"],
    dependencies=[Depends(require_feature("xps")), Depends(per_ip(ANALYSE_PER_IP))],
)


@router.post("/analyze")
def analyze_spectrum(request: XpsRequest) -> XpsResult:
    """A survey's elements and atomic percent, or a region's components and chemical states."""
    try:
        return analyze(request)
    except XpsError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
