"""Endpoints for Raman spectra."""

from fastapi import APIRouter, HTTPException

from chart_studio_api.schemas import (
    RamanIdentifyRequest,
    RamanIdentifyResult,
    RamanRequest,
    RamanResult,
)
from chart_studio_api.services.raman import RamanError, analyze
from chart_studio_api.services.raman_identify import IdentifyError, identify

router = APIRouter(prefix="/api/v1/raman", tags=["raman"])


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
