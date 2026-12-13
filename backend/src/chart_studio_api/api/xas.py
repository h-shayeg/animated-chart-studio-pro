"""Endpoints for X-ray absorption spectroscopy (XAS)."""

from fastapi import APIRouter, Depends, HTTPException

from chart_studio_api.api.deps import require_feature
from chart_studio_api.api.limits import ANALYSE_PER_IP, per_ip
from chart_studio_api.schemas import XasRequest, XasResult
from chart_studio_api.services.xas import XasError, analyze

# A paid tool: every endpoint needs a plan with the "xas" feature, checked before anything is
# counted.
router = APIRouter(
    prefix="/api/v1/xas",
    tags=["xas"],
    dependencies=[Depends(require_feature("xas")), Depends(per_ip(ANALYSE_PER_IP))],
)


@router.post("/analyze")
def analyze_spectrum(request: XasRequest) -> XasResult:
    """The edge, its normalisation and white line, and the EXAFS with its Fourier transform."""
    try:
        return analyze(request)
    except XasError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
