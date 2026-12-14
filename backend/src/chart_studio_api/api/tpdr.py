"""Endpoints for temperature-programmed reduction and desorption (TPR and TPD)."""

from fastapi import APIRouter, Depends, HTTPException

from chart_studio_api.api.deps import require_feature
from chart_studio_api.api.limits import ANALYSE_PER_IP, per_ip
from chart_studio_api.schemas import TpdrRequest, TpdrResult
from chart_studio_api.services.tpdr import TpdrError, analyze

# A paid tool: every endpoint needs a plan with the "tpdr" feature, checked before anything is
# counted.
router = APIRouter(
    prefix="/api/v1/tpdr",
    tags=["tpdr"],
    dependencies=[Depends(require_feature("tpdr")), Depends(per_ip(ANALYSE_PER_IP))],
)


@router.post("/analyze")
def analyze_curve(request: TpdrRequest) -> TpdrResult:
    """The curve less its baseline, split into components with their tops, areas, amounts and,
    for TPD, Redhead's activation energies."""
    try:
        return analyze(request)
    except TpdrError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
