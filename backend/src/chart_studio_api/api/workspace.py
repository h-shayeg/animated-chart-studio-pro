"""Endpoints for saved work: projects, the files saved in them and the analyses run on them.

Everything here needs a signed-in user and only ever shows that user's own work. A refusal has
a detail of the form {"code": "...", "message": "..."}: the code tells the page which message to
show, the message says it in English. See docs/adr/0005-saved-work-and-file-store.md.
"""

import logging
import uuid
from typing import Annotated, Any
from urllib.parse import quote

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, Response, UploadFile

from chart_studio_api.api.datasets import read_upload
from chart_studio_api.api.deps import AppSettings, CurrentUser, DbSession
from chart_studio_api.api.limits import SAVE_PER_USER, per_user
from chart_studio_api.db.models import Analysis, Dataset, Project
from chart_studio_api.schemas import (
    AnalysisCreate,
    AnalysisUpdate,
    ColumnInfo,
    DatasetOut,
    ProjectCreate,
    ProjectDetail,
    ProjectOut,
    ProjectUpdate,
    SavedAnalysisDetail,
    SavedAnalysisOut,
    UsageOut,
)
from chart_studio_api.services import workspace
from chart_studio_api.services.datasets import describe_columns
from chart_studio_api.services.storage import FileStore, StoreError, get_file_store

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/v1", tags=["saved work"])

# Counted against the plan's limits of how often work may be saved.
SAVES = [Depends(per_user(SAVE_PER_USER))]

Store = Annotated[FileStore, Depends(get_file_store)]

# The HTTP status of each refusal.
STATUS: dict[type[workspace.WorkspaceError], int] = {
    workspace.NotFound: 404,
    workspace.ProjectLimitReached: 403,
    workspace.StorageFull: 403,
    workspace.ToolNotInPlan: 403,
    workspace.TooLarge: 413,
    workspace.UnknownTool: 422,
    workspace.DatasetElsewhere: 422,
}
REFUSALS: dict[int | str, dict[str, Any]] = {status: {} for status in (403, 404, 413, 422, 429)}


def refuse(error: workspace.WorkspaceError) -> HTTPException:
    return HTTPException(
        status_code=STATUS.get(type(error), 500),
        detail={"code": error.code, "message": str(error)},
    )


def project_out(row: workspace.ProjectRow) -> ProjectOut:
    project = row.project
    return ProjectOut(
        id=project.id,
        name=project.name,
        description=project.description,
        created_at=project.created_at,
        updated_at=project.updated_at,
        dataset_count=row.datasets,
        analysis_count=row.analyses,
        size_bytes=row.size_bytes,
    )


def dataset_out(dataset: Dataset) -> DatasetOut:
    return DatasetOut(
        id=dataset.id,
        project_id=dataset.project_id,
        project_name=dataset.project.name,
        filename=dataset.filename,
        size_bytes=dataset.size_bytes,
        row_count=dataset.row_count,
        has_header=dataset.has_header,
        columns=[ColumnInfo.model_validate(column) for column in dataset.columns],
        created_at=dataset.created_at,
    )


def analysis_out(analysis: Analysis) -> SavedAnalysisOut:
    return SavedAnalysisOut(
        id=analysis.id,
        project_id=analysis.project_id,
        project_name=analysis.project.name,
        dataset_id=analysis.dataset_id,
        dataset_filename=analysis.dataset.filename if analysis.dataset else None,
        tool=analysis.tool,
        name=analysis.name,
        size_bytes=analysis.size_bytes,
        created_at=analysis.created_at,
        updated_at=analysis.updated_at,
    )


def _remove_files(store: FileStore, keys: list[str]) -> None:
    """Removes files whose rows are already deleted. One that cannot be removed stays as an
    orphan for `chart-studio-admin storage --clean`; the request still succeeds."""
    for key in keys:
        try:
            store.delete(key)
        except OSError:
            logger.exception("Could not remove the stored file %s", key)


def content_disposition(filename: str) -> str:
    """An attachment header that keeps a name in any language (RFC 6266 and RFC 5987), with a
    plain ASCII name for old browsers."""
    fallback = "".join(
        char if char.isascii() and char.isprintable() and char not in '"\\' else "_"
        for char in filename
    )
    return f"attachment; filename=\"{fallback}\"; filename*=UTF-8''{quote(filename, safe='')}"


# What the plan allows.


@router.get("/usage")
def get_usage(user: CurrentUser, db: DbSession) -> UsageOut:
    """How many projects and how much storage the user has, against the limits of the plan."""
    current = workspace.usage(db, user)
    return UsageOut(
        projects=current.projects,
        storage_bytes=current.storage_bytes,
        max_projects=current.max_projects,
        max_storage_bytes=current.max_storage_bytes,
    )


# Projects.


@router.get("/projects")
def list_projects(user: CurrentUser, db: DbSession) -> list[ProjectOut]:
    return [project_out(row) for row in workspace.projects(db, user)]


@router.post("/projects", status_code=201, responses=REFUSALS, dependencies=SAVES)
def create_project(body: ProjectCreate, user: CurrentUser, db: DbSession) -> ProjectOut:
    try:
        project = workspace.create_project(db, user, name=body.name, description=body.description)
    except workspace.WorkspaceError as exc:
        raise refuse(exc) from exc
    db.commit()
    return project_out(workspace.project_row(db, project))


def _project(db: DbSession, user: CurrentUser, project_id: uuid.UUID) -> Project:
    try:
        return workspace.own_project(db, user, project_id)
    except workspace.WorkspaceError as exc:
        raise refuse(exc) from exc


@router.get("/projects/{project_id}", responses=REFUSALS)
def get_project(project_id: uuid.UUID, user: CurrentUser, db: DbSession) -> ProjectDetail:
    project = _project(db, user, project_id)
    datasets, analyses = workspace.project_contents(db, project)
    return ProjectDetail(
        **project_out(workspace.project_row(db, project)).model_dump(),
        datasets=[dataset_out(item) for item in datasets],
        analyses=[analysis_out(item) for item in analyses],
    )


@router.patch("/projects/{project_id}", responses=REFUSALS, dependencies=SAVES)
def update_project(
    project_id: uuid.UUID, body: ProjectUpdate, user: CurrentUser, db: DbSession
) -> ProjectOut:
    project = _project(db, user, project_id)
    workspace.update_project(
        db, project, name=body.name, description=body.description, fields=body.model_fields_set
    )
    db.commit()
    return project_out(workspace.project_row(db, project))


@router.delete("/projects/{project_id}", status_code=204, responses=REFUSALS)
def delete_project(project_id: uuid.UUID, user: CurrentUser, db: DbSession, store: Store) -> None:
    """Deletes the project with every file and analysis in it."""
    project = _project(db, user, project_id)
    keys = workspace.delete_project(db, project)
    db.commit()
    _remove_files(store, keys)


# Saved files.


@router.post(
    "/projects/{project_id}/datasets", status_code=201, responses=REFUSALS, dependencies=SAVES
)
def upload_dataset(
    project_id: uuid.UUID,
    file: Annotated[UploadFile, File()],
    user: CurrentUser,
    db: DbSession,
    settings: AppSettings,
    store: Store,
    response: Response,
    header: Annotated[bool, Form()] = True,
) -> DatasetOut:
    """Saves a file in the project. It is read first, so only files the tools can open are
    kept, and the list of its columns is saved with it. The same file sent again to the same
    project answers 200 with the file already saved."""
    project = _project(db, user, project_id)
    filename, content, table = read_upload(file, settings, header=header)
    try:
        dataset, created = workspace.add_dataset(
            db,
            store,
            user,
            project,
            filename=filename[:255],
            content_type=(file.content_type or None) and file.content_type[:100],
            content=content,
            has_header=header,
            row_count=len(table),
            columns=[column.model_dump() for column in describe_columns(table)],
        )
    except workspace.WorkspaceError as exc:
        raise refuse(exc) from exc
    if not created:
        response.status_code = 200
        return dataset_out(dataset)
    try:
        db.commit()
    except Exception:
        store.delete(dataset.storage_key)
        raise
    return dataset_out(dataset)


def _dataset(db: DbSession, user: CurrentUser, dataset_id: uuid.UUID) -> Dataset:
    try:
        return workspace.own_dataset(db, user, dataset_id)
    except workspace.WorkspaceError as exc:
        raise refuse(exc) from exc


@router.get("/datasets/{dataset_id}", responses=REFUSALS)
def get_dataset(dataset_id: uuid.UUID, user: CurrentUser, db: DbSession) -> DatasetOut:
    """What is known about a saved file: its name, size, header row and columns."""
    return dataset_out(_dataset(db, user, dataset_id))


@router.get(
    "/datasets/{dataset_id}/file",
    response_class=Response,
    responses={200: {"content": {"application/octet-stream": {}}}, **REFUSALS},
)
def download_dataset(
    dataset_id: uuid.UUID, user: CurrentUser, db: DbSession, store: Store
) -> Response:
    """The saved file exactly as it was uploaded."""
    dataset = _dataset(db, user, dataset_id)
    try:
        content = workspace.read_dataset(store, dataset)
    except (StoreError, workspace.WorkspaceError) as exc:
        logger.error("Saved file %s cannot be read: %s", dataset.id, exc)
        raise HTTPException(
            status_code=500,
            detail={"code": "file_damaged", "message": "The saved file could not be read."},
        ) from exc
    return Response(
        content=content,
        # Never shown as a page by the browser, whatever the file holds.
        media_type="application/octet-stream",
        headers={
            "Content-Disposition": content_disposition(dataset.filename),
            "X-Content-Type-Options": "nosniff",
            "Cache-Control": "private, no-store",
        },
    )


@router.delete("/datasets/{dataset_id}", status_code=204, responses=REFUSALS)
def delete_dataset(dataset_id: uuid.UUID, user: CurrentUser, db: DbSession, store: Store) -> None:
    """Deletes a saved file. Analyses run on it stay, with their saved results."""
    dataset = _dataset(db, user, dataset_id)
    key = workspace.delete_dataset(db, dataset)
    db.commit()
    _remove_files(store, [key])


# Saved analyses.


@router.post(
    "/projects/{project_id}/analyses", status_code=201, responses=REFUSALS, dependencies=SAVES
)
def save_analysis(
    project_id: uuid.UUID,
    body: AnalysisCreate,
    user: CurrentUser,
    db: DbSession,
    settings: AppSettings,
) -> SavedAnalysisOut:
    project = _project(db, user, project_id)
    try:
        analysis = workspace.save_analysis(
            db,
            user,
            project,
            tool=body.tool,
            name=body.name,
            dataset_id=body.dataset_id,
            settings=body.settings,
            result=body.result,
            max_bytes=settings.max_analysis_bytes,
        )
    except workspace.WorkspaceError as exc:
        raise refuse(exc) from exc
    db.commit()
    return analysis_out(analysis)


@router.get("/analyses")
def recent_analyses(
    user: CurrentUser,
    db: DbSession,
    limit: Annotated[int, Query(ge=1, le=50)] = workspace.RECENT_LIMIT,
) -> list[SavedAnalysisOut]:
    """The history: the analyses saved or changed most recently, across all projects."""
    return [analysis_out(item) for item in workspace.recent_analyses(db, user, limit)]


def _analysis(db: DbSession, user: CurrentUser, analysis_id: uuid.UUID) -> Analysis:
    try:
        return workspace.own_analysis(db, user, analysis_id)
    except workspace.WorkspaceError as exc:
        raise refuse(exc) from exc


@router.get("/analyses/{analysis_id}", responses=REFUSALS)
def get_analysis(analysis_id: uuid.UUID, user: CurrentUser, db: DbSession) -> SavedAnalysisDetail:
    """A saved analysis with its settings and result, to open it again. It opens even when the
    plan no longer includes its tool: saved work stays the user's."""
    analysis = _analysis(db, user, analysis_id)
    return SavedAnalysisDetail(
        **analysis_out(analysis).model_dump(), settings=analysis.settings, result=analysis.result
    )


@router.patch("/analyses/{analysis_id}", responses=REFUSALS, dependencies=SAVES)
def update_analysis(
    analysis_id: uuid.UUID,
    body: AnalysisUpdate,
    user: CurrentUser,
    db: DbSession,
    settings: AppSettings,
) -> SavedAnalysisOut:
    analysis = _analysis(db, user, analysis_id)
    try:
        workspace.update_analysis(
            db,
            user,
            analysis,
            name=body.name,
            work=None if body.settings is None else (body.settings, body.result),
            max_bytes=settings.max_analysis_bytes,
        )
    except workspace.WorkspaceError as exc:
        raise refuse(exc) from exc
    db.commit()
    return analysis_out(analysis)


@router.delete("/analyses/{analysis_id}", status_code=204, responses=REFUSALS)
def delete_analysis(analysis_id: uuid.UUID, user: CurrentUser, db: DbSession) -> None:
    analysis = _analysis(db, user, analysis_id)
    workspace.delete_analysis(db, analysis)
    db.commit()
