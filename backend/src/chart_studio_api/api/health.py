"""Health checks.

/health says the process is up (liveness). /health/ready also checks that the database answers
(readiness); Docker uses it, so the page is not served before the API can work.
"""

from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import Engine, text
from sqlalchemy.exc import SQLAlchemyError

from chart_studio_api.config import get_settings
from chart_studio_api.db.engine import get_engine

router = APIRouter(tags=["health"])


class HealthResponse(BaseModel):
    status: str
    version: str


class ReadinessResponse(BaseModel):
    status: Literal["ok"]
    database: Literal["ok"]


@router.get("/health")
def read_health() -> HealthResponse:
    return HealthResponse(status="ok", version=get_settings().app_version)


@router.get(
    "/health/ready",
    responses={503: {"description": "The database cannot be reached."}},
)
def read_readiness(engine: Annotated[Engine, Depends(get_engine)]) -> ReadinessResponse:
    try:
        with engine.connect() as connection:
            connection.execute(text("SELECT 1"))
    except SQLAlchemyError as exc:
        raise HTTPException(status_code=503, detail="The database cannot be reached.") from exc
    return ReadinessResponse(status="ok", database="ok")
