"""Saved work: projects, the files saved in them and the analyses run on those files.

Each plan limits how many projects a user may keep and how much they may store: the bytes of
the saved files and of the saved analyses together. The checks run here, inside the request's
transaction, with the user's row locked so that two uploads at the same moment cannot both pass
the last free megabyte. Work saved beyond the limits (after a plan ends, say) is never deleted:
it can be opened, downloaded and deleted, but nothing new is saved until it fits again.
See docs/adr/0005-saved-work-and-file-store.md.

Files are written to the file store before their row is committed; the caller deletes the file
again if the commit fails. Deleting works the other way round: the rows go first, and the caller
deletes the files after the commit. A crash between the two leaves a file without a row, which
`chart-studio-admin storage --clean` removes.
"""

import hashlib
import json
import uuid
from dataclasses import dataclass
from typing import Any

from sqlalchemy import Select, func, select
from sqlalchemy.orm import Session, selectinload

from chart_studio_api.db.base import utc_now
from chart_studio_api.db.models import Analysis, Dataset, Feature, Project, User
from chart_studio_api.services import access
from chart_studio_api.services.storage import FileStore, dataset_key

BYTES_PER_MB = 1024 * 1024
RECENT_LIMIT = 10


class WorkspaceError(Exception):
    """A request about saved work that cannot be carried out; the message says why and `code`
    tells the page which message to show."""

    code = "workspace_error"


class NotFound(WorkspaceError):
    code = "not_found"


class ProjectLimitReached(WorkspaceError):
    code = "project_limit"

    def __init__(self, limit: int) -> None:
        super().__init__(
            f"Your plan keeps up to {limit} projects. Delete one or choose a bigger plan."
        )


class StorageFull(WorkspaceError):
    code = "storage_full"

    def __init__(self, limit_mb: int) -> None:
        super().__init__(
            f"Your plan stores up to {limit_mb} MB, and this does not fit. Delete some saved work "
            "or choose a bigger plan."
        )


class UnknownTool(WorkspaceError):
    code = "unknown_tool"

    def __init__(self) -> None:
        super().__init__("There is no such tool.")


class ToolNotInPlan(WorkspaceError):
    code = "tool_not_in_plan"

    def __init__(self) -> None:
        super().__init__("Your plan does not include this tool.")


class TooLarge(WorkspaceError):
    code = "too_large"

    def __init__(self) -> None:
        super().__init__("This analysis is too large to save.")


class DatasetElsewhere(WorkspaceError):
    code = "dataset_elsewhere"

    def __init__(self) -> None:
        super().__init__("The file belongs to another project.")


@dataclass(frozen=True)
class Usage:
    projects: int
    storage_bytes: int
    # None means no limit.
    max_projects: int | None
    max_storage_bytes: int | None


@dataclass(frozen=True)
class ProjectRow:
    project: Project
    datasets: int
    analyses: int
    size_bytes: int


# Looking things up. Someone else's project, file or analysis is "not found", as if it did not
# exist, so that nobody can learn which ids are in use.


def own_project(db: Session, user: User, project_id: uuid.UUID) -> Project:
    project = db.get(Project, project_id)
    if project is None or project.user_id != user.id:
        raise NotFound("There is no such project.")
    return project


def own_dataset(db: Session, user: User, dataset_id: uuid.UUID) -> Dataset:
    dataset = db.get(Dataset, dataset_id, options=[selectinload(Dataset.project)])
    if dataset is None or dataset.project.user_id != user.id:
        raise NotFound("There is no such file.")
    return dataset


def own_analysis(db: Session, user: User, analysis_id: uuid.UUID) -> Analysis:
    analysis = db.get(
        Analysis,
        analysis_id,
        options=[selectinload(Analysis.project), selectinload(Analysis.dataset)],
    )
    if analysis is None or analysis.project.user_id != user.id:
        raise NotFound("There is no such analysis.")
    return analysis


# What a user has saved and what their plan allows.


def _dataset_bytes(user: User) -> Select[int]:
    return (
        select(func.coalesce(func.sum(Dataset.size_bytes), 0))
        .join(Project, Project.id == Dataset.project_id)
        .where(Project.user_id == user.id)
    )


def _analysis_bytes(user: User) -> Select[int]:
    return (
        select(func.coalesce(func.sum(Analysis.size_bytes), 0))
        .join(Project, Project.id == Analysis.project_id)
        .where(Project.user_id == user.id)
    )


def usage(db: Session, user: User) -> Usage:
    plan = access.access_for(db, user)
    projects = db.scalar(
        select(func.count()).select_from(Project).where(Project.user_id == user.id)
    )
    stored = (db.scalar(_dataset_bytes(user)) or 0) + (db.scalar(_analysis_bytes(user)) or 0)
    return Usage(
        projects=projects or 0,
        storage_bytes=int(stored),
        max_projects=plan.max_projects,
        max_storage_bytes=None
        if plan.max_storage_mb is None
        else plan.max_storage_mb * BYTES_PER_MB,
    )


def _lock(db: Session, user: User) -> None:
    """Holds the user's row until the end of the transaction, so the checks of two requests
    of the same user run one after the other. SQLite runs one writer at a time anyway."""
    db.execute(select(User.id).where(User.id == user.id).with_for_update())


def _check_room(db: Session, user: User, extra_bytes: int) -> None:
    if extra_bytes <= 0:
        return
    current = usage(db, user)
    if current.max_storage_bytes is None:
        return
    if current.storage_bytes + extra_bytes > current.max_storage_bytes:
        raise StorageFull(current.max_storage_bytes // BYTES_PER_MB)


def _touch(project: Project) -> None:
    """Marks the project as changed, so the newest work comes first in the list."""
    project.updated_at = utc_now()


# Projects.


def _project_rows(db: Session, user: User, only: uuid.UUID | None = None) -> list[ProjectRow]:
    files = (
        select(
            Dataset.project_id,
            func.count().label("count"),
            func.sum(Dataset.size_bytes).label("bytes"),
        )
        .group_by(Dataset.project_id)
        .subquery()
    )
    runs = (
        select(
            Analysis.project_id,
            func.count().label("count"),
            func.sum(Analysis.size_bytes).label("bytes"),
        )
        .group_by(Analysis.project_id)
        .subquery()
    )
    query = (
        select(
            Project,
            func.coalesce(files.c.count, 0),
            func.coalesce(runs.c.count, 0),
            func.coalesce(files.c.bytes, 0) + func.coalesce(runs.c.bytes, 0),
        )
        .outerjoin(files, files.c.project_id == Project.id)
        .outerjoin(runs, runs.c.project_id == Project.id)
        .where(Project.user_id == user.id)
        .order_by(Project.updated_at.desc(), Project.name)
    )
    if only is not None:
        query = query.where(Project.id == only)
    return [
        ProjectRow(project=project, datasets=datasets, analyses=analyses, size_bytes=int(size))
        for project, datasets, analyses, size in db.execute(query)
    ]


def projects(db: Session, user: User) -> list[ProjectRow]:
    """The user's projects, the most recently changed first, with what each holds."""
    return _project_rows(db, user)


def project_row(db: Session, project: Project) -> ProjectRow:
    """One project with what it holds."""
    db.flush()
    return _project_rows(db, project.user, only=project.id)[0]


def project_contents(db: Session, project: Project) -> tuple[list[Dataset], list[Analysis]]:
    """The project's files, the newest first, and its analyses, the most recently changed first."""
    datasets = db.scalars(
        select(Dataset).where(Dataset.project_id == project.id).order_by(Dataset.created_at.desc())
    )
    analyses = db.scalars(
        select(Analysis)
        .where(Analysis.project_id == project.id)
        .order_by(Analysis.updated_at.desc())
        .options(selectinload(Analysis.project), selectinload(Analysis.dataset))
    )
    return list(datasets), list(analyses)


def update_project(
    db: Session, project: Project, *, name: str | None, description: str | None, fields: set[str]
) -> Project:
    """Changes the fields named in `fields`."""
    if "name" in fields and name is not None:
        project.name = name
    if "description" in fields:
        project.description = description
    _touch(project)
    db.flush()
    return project


def create_project(db: Session, user: User, *, name: str, description: str | None) -> Project:
    _lock(db, user)
    current = usage(db, user)
    if current.max_projects is not None and current.projects >= current.max_projects:
        raise ProjectLimitReached(current.max_projects)
    project = Project(user_id=user.id, name=name, description=description)
    db.add(project)
    db.flush()
    return project


def delete_project(db: Session, project: Project) -> list[str]:
    """Deletes the project with its files and analyses. Returns the keys of the files to remove
    from the file store once the deletion is committed."""
    keys = list(db.scalars(select(Dataset.storage_key).where(Dataset.project_id == project.id)))
    db.delete(project)
    db.flush()
    return keys


# Files.


def add_dataset(
    db: Session,
    store: FileStore,
    user: User,
    project: Project,
    *,
    filename: str,
    content_type: str | None,
    content: bytes,
    has_header: bool,
    row_count: int,
    columns: list[dict[str, Any]],
) -> tuple[Dataset, bool]:
    """Saves an uploaded file that has already been read, and says whether it is new. The same
    file saved again in the same project (from another tool, say) is the one already there.
    The caller commits, and deletes a new file from the store again if the commit fails."""
    digest = hashlib.sha256(content).hexdigest()
    same = db.scalars(
        select(Dataset).where(
            Dataset.project_id == project.id,
            Dataset.sha256 == digest,
            Dataset.filename == filename,
            Dataset.has_header == has_header,
        )
    ).first()
    if same is not None:
        return same, False

    _lock(db, user)
    _check_room(db, user, len(content))
    dataset_id = uuid.uuid4()
    key = dataset_key(dataset_id)
    dataset = Dataset(
        id=dataset_id,
        project_id=project.id,
        filename=filename,
        content_type=content_type,
        size_bytes=len(content),
        sha256=digest,
        storage_key=key,
        has_header=has_header,
        row_count=row_count,
        columns=columns,
    )
    store.put(key, content)
    try:
        db.add(dataset)
        _touch(project)
        db.flush()
    except BaseException:
        store.delete(key)
        raise
    return dataset, True


def read_dataset(store: FileStore, dataset: Dataset) -> bytes:
    """The bytes of a saved file, checked against the checksum taken when it was saved."""
    content = store.get(dataset.storage_key)
    if hashlib.sha256(content).hexdigest() != dataset.sha256:
        raise WorkspaceError(f"The saved file {dataset.storage_key} has been changed.")
    return content


def delete_dataset(db: Session, dataset: Dataset) -> str:
    """Deletes the file's row; its analyses stay, without a file. Returns the key to remove from
    the file store once the deletion is committed."""
    key = dataset.storage_key
    _touch(dataset.project)
    db.delete(dataset)
    db.flush()
    return key


# Analyses.


def analysis_size(settings: dict[str, Any], result: dict[str, Any] | None) -> int:
    """The bytes the settings and the result take as compact JSON."""
    text = json.dumps([settings, result], separators=(",", ":"), ensure_ascii=False)
    return len(text.encode())


def _check_tool(db: Session, user: User, tool: str) -> None:
    if db.get(Feature, tool) is None:
        raise UnknownTool()
    if tool not in access.access_for(db, user).features:
        raise ToolNotInPlan()


def save_analysis(
    db: Session,
    user: User,
    project: Project,
    *,
    tool: str,
    name: str,
    dataset_id: uuid.UUID | None,
    settings: dict[str, Any],
    result: dict[str, Any] | None,
    max_bytes: int,
) -> Analysis:
    _check_tool(db, user, tool)
    dataset = None
    if dataset_id is not None:
        dataset = own_dataset(db, user, dataset_id)
        if dataset.project_id != project.id:
            raise DatasetElsewhere()
    size = analysis_size(settings, result)
    if size > max_bytes:
        raise TooLarge()
    _lock(db, user)
    _check_room(db, user, size)
    analysis = Analysis(
        project=project,
        dataset=dataset,
        tool=tool,
        name=name,
        settings=settings,
        result=result,
        size_bytes=size,
    )
    db.add(analysis)
    _touch(project)
    db.flush()
    return analysis


def update_analysis(
    db: Session,
    user: User,
    analysis: Analysis,
    *,
    name: str | None = None,
    work: tuple[dict[str, Any], dict[str, Any] | None] | None = None,
    max_bytes: int,
) -> Analysis:
    """Renames the analysis, or saves new settings and a new result over the old ones. Saving
    new work needs the tool in the plan; renaming does not."""
    if name is not None:
        analysis.name = name
    if work is not None:
        settings, result = work
        _check_tool(db, user, analysis.tool)
        size = analysis_size(settings, result)
        if size > max_bytes:
            raise TooLarge()
        _lock(db, user)
        _check_room(db, user, size - analysis.size_bytes)
        analysis.settings = settings
        analysis.result = result
        analysis.size_bytes = size
    _touch(analysis.project)
    db.flush()
    return analysis


def delete_analysis(db: Session, analysis: Analysis) -> None:
    _touch(analysis.project)
    db.delete(analysis)
    db.flush()


def recent_analyses(db: Session, user: User, limit: int = RECENT_LIMIT) -> list[Analysis]:
    """The user's analyses saved or changed most recently, across all projects."""
    return list(
        db.scalars(
            select(Analysis)
            .join(Project, Project.id == Analysis.project_id)
            .where(Project.user_id == user.id)
            .order_by(Analysis.updated_at.desc())
            .limit(limit)
            .options(selectinload(Analysis.project), selectinload(Analysis.dataset))
        )
    )
