"""Endpoints for uploading tables and inspecting them."""

from typing import Annotated

import pandas as pd
from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile

from chart_studio_api.api.limits import READ_FILE_PER_IP, per_ip
from chart_studio_api.config import Settings, get_settings
from chart_studio_api.schemas import DatasetTable
from chart_studio_api.services.analysis import summarize
from chart_studio_api.services.datasets import DatasetError, describe_table, read_table

router = APIRouter(prefix="/api/v1/datasets", tags=["datasets"])


def read_upload(
    file: UploadFile, settings: Settings, *, header: bool
) -> tuple[str, bytes, pd.DataFrame]:
    """The name, the bytes and the table of an uploaded file, or the HTTP error that explains
    why it cannot be used. Shared by reading a file and saving one."""
    content = file.file.read(settings.max_upload_bytes + 1)
    if len(content) > settings.max_upload_bytes:
        raise HTTPException(status_code=413, detail="The file is too large.")

    filename = file.filename or "upload"
    try:
        table = read_table(filename, content, header=header)
    except DatasetError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc

    if len(table) > settings.max_rows:
        raise HTTPException(status_code=413, detail="The table has too many rows.")
    return filename, content, table


@router.post("/parse", dependencies=[Depends(per_ip(READ_FILE_PER_IP))], responses={429: {}})
def parse_dataset(
    file: Annotated[UploadFile, File()],
    settings: Annotated[Settings, Depends(get_settings)],
    header: Annotated[bool, Form()] = True,
) -> DatasetTable:
    filename, _, table = read_upload(file, settings, header=header)
    described = describe_table(filename, table)
    return described.model_copy(update={"summary": summarize(table)})
