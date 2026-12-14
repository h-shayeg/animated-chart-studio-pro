"""Endpoints for mass spectrometry (MS)."""

from fastapi import APIRouter, Depends, HTTPException

from chart_studio_api.api.deps import require_feature
from chart_studio_api.api.limits import ANALYSE_PER_IP, per_ip
from chart_studio_api.schemas import MsRequest, MsResult
from chart_studio_api.services.ms import MsError, analyze

# A paid tool: every endpoint needs a plan with the "ms" feature, checked before anything is
# counted.
router = APIRouter(
    prefix="/api/v1/ms",
    tags=["ms"],
    dependencies=[Depends(require_feature("ms")), Depends(per_ip(ANALYSE_PER_IP))],
)


@router.post("/analyze")
def analyze_spectrum(request: MsRequest) -> MsResult:
    """The peaks, isotope clusters and charges, neutral masses from adducts, and a formula's
    adducts compared with the spectrum."""
    try:
        return analyze(request)
    except MsError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
