"""Endpoints for photoluminescence (PL) spectra."""

from fastapi import APIRouter, Depends, HTTPException

from chart_studio_api.api.deps import require_feature
from chart_studio_api.api.limits import ANALYSE_PER_IP, per_ip
from chart_studio_api.schemas import PlRequest, PlResult
from chart_studio_api.services.pl import PlError, analyze

# A paid tool: every endpoint needs a plan with the "pl" feature, checked before anything is
# counted.
router = APIRouter(
    prefix="/api/v1/pl",
    tags=["pl"],
    dependencies=[Depends(require_feature("pl")), Depends(per_ip(ANALYSE_PER_IP))],
)


@router.post("/analyze")
def analyze_spectrum(request: PlRequest) -> PlResult:
    """The emission bands, fitted on the energy axis, with the excitation light named."""
    try:
        return analyze(request)
    except PlError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
