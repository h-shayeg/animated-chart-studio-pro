"""Endpoints for thermal analysis (TGA and DSC)."""

from fastapi import APIRouter, Depends, HTTPException

from chart_studio_api.api.deps import require_feature
from chart_studio_api.api.limits import ANALYSE_PER_IP, per_ip
from chart_studio_api.schemas import ThermalRequest, ThermalResult
from chart_studio_api.services.thermal import ThermalError, analyze

# A paid tool: every endpoint needs a plan with the "thermal" feature, checked before anything is
# counted.
router = APIRouter(
    prefix="/api/v1/thermal",
    tags=["thermal"],
    dependencies=[Depends(require_feature("thermal")), Depends(per_ip(ANALYSE_PER_IP))],
)


@router.post("/analyze")
def analyze_spectrum(request: ThermalRequest) -> ThermalResult:
    """TGA: the mass, its derivative and the steps with their onsets and losses; DSC: the
    peaks with their enthalpies and the glass transition."""
    try:
        return analyze(request)
    except ThermalError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
