"""Endpoints that analyse tables sent as JSON rows."""

from fastapi import APIRouter, Depends, HTTPException

from chart_studio_api.api.limits import ANALYSE_PER_IP, per_ip
from chart_studio_api.schemas import AnalysisSummary, SummaryRequest
from chart_studio_api.services.analysis import build_table, summarize
from chart_studio_api.services.datasets import DatasetError

router = APIRouter(
    prefix="/api/v1/analysis",
    tags=["analysis"],
    dependencies=[Depends(per_ip(ANALYSE_PER_IP))],
)


@router.post("/summary")
def summarize_rows(request: SummaryRequest) -> AnalysisSummary:
    try:
        table = build_table(request.rows)
    except DatasetError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    return summarize(table)
