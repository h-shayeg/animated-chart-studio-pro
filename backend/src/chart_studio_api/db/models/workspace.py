"""Saved work: projects, the files uploaded into them and the analyses run on those files."""

import uuid
from typing import TYPE_CHECKING, Any

from sqlalchemy import BigInteger, CheckConstraint, ForeignKey, Index, String, Text, text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from chart_studio_api.db.base import Base, CreatedAt, JSONType, Timestamps, UUIDPrimaryKey

if TYPE_CHECKING:
    from chart_studio_api.db.models.accounts import User


class Project(UUIDPrimaryKey, Timestamps, Base):
    __tablename__ = "projects"

    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), index=True
    )
    name: Mapped[str] = mapped_column(String(200))
    description: Mapped[str | None] = mapped_column(Text)

    user: Mapped[User] = relationship(back_populates="projects")
    datasets: Mapped[list[Dataset]] = relationship(
        back_populates="project", cascade="all, delete-orphan", passive_deletes=True
    )
    analyses: Mapped[list[Analysis]] = relationship(
        back_populates="project", cascade="all, delete-orphan", passive_deletes=True
    )


class Dataset(UUIDPrimaryKey, CreatedAt, Base):
    """An uploaded file. The file itself is in the file store under storage_key; the row keeps
    what is needed to list it and to check it was not changed."""

    __tablename__ = "datasets"
    __table_args__ = (CheckConstraint("size_bytes >= 0", name="size_not_negative"),)

    project_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("projects.id", ondelete="CASCADE"), index=True
    )
    filename: Mapped[str] = mapped_column(String(255))
    content_type: Mapped[str | None] = mapped_column(String(100))
    size_bytes: Mapped[int] = mapped_column(BigInteger)
    sha256: Mapped[str] = mapped_column(String(64))
    storage_key: Mapped[str] = mapped_column(String(255), unique=True)
    has_header: Mapped[bool]
    row_count: Mapped[int]
    # The columns as the parser described them: name, kind and missing values.
    columns: Mapped[list[dict[str, Any]]] = mapped_column(JSONType)

    project: Mapped[Project] = relationship(back_populates="datasets")


class Analysis(UUIDPrimaryKey, Timestamps, Base):
    """A saved run of a tool: its settings and its result, so it can be opened again."""

    __tablename__ = "analyses"
    __table_args__ = (
        Index("ix_analyses_project_id_tool", "project_id", "tool"),
        CheckConstraint("size_bytes >= 0", name="size_not_negative"),
    )

    project_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("projects.id", ondelete="CASCADE"))
    # The analysis stays when its file is deleted, since its result is saved with it.
    dataset_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("datasets.id", ondelete="SET NULL"), index=True
    )
    tool: Mapped[str] = mapped_column(ForeignKey("features.code", ondelete="RESTRICT"))
    name: Mapped[str] = mapped_column(String(200))
    settings: Mapped[dict[str, Any]]
    result: Mapped[dict[str, Any] | None]
    # The size of the settings and the result as JSON; it counts against the plan's storage.
    size_bytes: Mapped[int] = mapped_column(BigInteger, default=0, server_default=text("0"))

    project: Mapped[Project] = relationship(back_populates="analyses")
    dataset: Mapped[Dataset | None] = relationship()
