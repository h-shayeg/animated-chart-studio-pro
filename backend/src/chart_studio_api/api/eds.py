"""Endpoints for energy-dispersive X-ray spectroscopy (EDS)."""

from fastapi import APIRouter, Depends, HTTPException

from chart_studio_api.api.deps import require_feature
from chart_studio_api.api.limits import ANALYSE_PER_IP, per_ip
from chart_studio_api.schemas import EdsRequest, EdsResult
from chart_studio_api.services.eds import EdsError, analyze

# A paid tool: every endpoint needs a plan with the "eds" feature, checked before anything is
# counted.
router = APIRouter(
    prefix="/api/v1/eds",
    tags=["eds"],
    dependencies=[Depends(require_feature("eds")), Depends(per_ip(ANALYSE_PER_IP))],
)


@router.post("/analyze")
def analyze_spectrum(request: EdsRequest) -> EdsResult:
    """The elements of an EDS spectrum, with their semi-quantitative weight and atomic percent."""
    try:
        return analyze(request)
    except EdsError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
