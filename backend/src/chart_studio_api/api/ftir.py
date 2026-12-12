"""Endpoints for infrared (FTIR) spectra."""

from fastapi import APIRouter, Depends, HTTPException

from chart_studio_api.api.deps import require_feature
from chart_studio_api.api.limits import ANALYSE_PER_IP, per_ip
from chart_studio_api.schemas import FtirRequest, FtirResult
from chart_studio_api.services.ftir import FtirError, analyze

# A paid tool: every endpoint needs a plan with the "ftir" feature, checked before anything is
# counted.
router = APIRouter(
    prefix="/api/v1/ftir",
    tags=["ftir"],
    dependencies=[Depends(require_feature("ftir")), Depends(per_ip(ANALYSE_PER_IP))],
)


@router.post("/analyze")
def analyze_spectrum(request: FtirRequest) -> FtirResult:
    """Absorbance, baseline, peaks, and the functional groups each peak could belong to."""
    try:
        return analyze(request)
    except FtirError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
