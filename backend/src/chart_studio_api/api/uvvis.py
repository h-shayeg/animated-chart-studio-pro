"""Endpoints for UV-Vis spectra."""

from fastapi import APIRouter, Depends, HTTPException

from chart_studio_api.api.deps import require_feature
from chart_studio_api.api.limits import ANALYSE_PER_IP, per_ip
from chart_studio_api.schemas import UvVisRequest, UvVisResult
from chart_studio_api.services.uvvis import UvVisError, analyze

# A paid tool: every endpoint needs a plan with the "uvvis" feature, checked before anything is
# counted.
router = APIRouter(
    prefix="/api/v1/uvvis",
    tags=["uvvis"],
    dependencies=[Depends(require_feature("uvvis")), Depends(per_ip(ANALYSE_PER_IP))],
)


@router.post("/analyze")
def analyze_spectrum(request: UvVisRequest) -> UvVisResult:
    """Absorbance or F(R), peaks (lambda max), the Tauc plot and band gap, and Beer-Lambert."""
    try:
        return analyze(request)
    except UvVisError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
