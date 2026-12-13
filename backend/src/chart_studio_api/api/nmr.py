"""Endpoints for nuclear magnetic resonance (NMR)."""

from fastapi import APIRouter, Depends, HTTPException

from chart_studio_api.api.deps import require_feature
from chart_studio_api.api.limits import ANALYSE_PER_IP, per_ip
from chart_studio_api.schemas import NmrRequest, NmrResult
from chart_studio_api.services.nmr import NmrError, analyze

# A paid tool: every endpoint needs a plan with the "nmr" feature, checked before anything is
# counted.
router = APIRouter(
    prefix="/api/v1/nmr",
    tags=["nmr"],
    dependencies=[Depends(require_feature("nmr")), Depends(per_ip(ANALYSE_PER_IP))],
)


@router.post("/analyze")
def analyze_spectrum(request: NmrRequest) -> NmrResult:
    """The referenced spectrum, its signals with their multiplets and integrals, and the data
    line."""
    try:
        return analyze(request)
    except NmrError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
