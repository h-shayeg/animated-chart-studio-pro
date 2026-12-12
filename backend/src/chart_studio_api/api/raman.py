"""Endpoints for Raman spectra."""

from fastapi import APIRouter, Depends, HTTPException

from chart_studio_api.api.deps import require_feature
from chart_studio_api.api.limits import ANALYSE_PER_IP, per_ip
from chart_studio_api.schemas import (
    RamanIdentifyRequest,
    RamanIdentifyResult,
    RamanRequest,
    RamanResult,
)
from chart_studio_api.services.raman import RamanError, analyze
from chart_studio_api.services.raman_identify import IdentifyError, identify

# A paid tool: every endpoint needs a plan with the "raman" feature. The plan is checked first,
# so a visitor without one gets 401 or 403 before anything is counted.
router = APIRouter(
    prefix="/api/v1/raman",
    tags=["raman"],
    dependencies=[Depends(require_feature("raman")), Depends(per_ip(ANALYSE_PER_IP))],
)


@router.post("/analyze")
def analyze_spectrum(request: RamanRequest) -> RamanResult:
    try:
        return analyze(request)
    except RamanError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@router.post("/identify")
def identify_materials(request: RamanIdentifyRequest) -> RamanIdentifyResult:
    try:
        return identify(request)
    except IdentifyError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
