"""The migrations build exactly the tables the models describe, on SQLite and on PostgreSQL."""

from collections.abc import Callable
from io import StringIO

import pytest
from alembic import command
from alembic.autogenerate import compare_metadata
from alembic.config import Config
from alembic.migration import MigrationContext
from alembic.script import ScriptDirectory
from sqlalchemy import Engine, inspect

import chart_studio_api.db.models  # noqa: F401  (registers every table on the metadata)
from chart_studio_api.db.base import Base

AlembicConfigFactory = Callable[..., Config]

pytestmark = pytest.mark.db


def test_the_migrations_build_what_the_models_describe(engine: Engine, database_url: str) -> None:
    with engine.connect() as connection:
        context = MigrationContext.configure(connection, opts={"compare_type": True})
        differences = compare_metadata(context, Base.metadata)

    # A model was changed without a migration: run `alembic revision --autogenerate`.
    assert differences == []


def test_the_database_is_at_the_newest_migration(
    engine: Engine, database_url: str, alembic_config: AlembicConfigFactory
) -> None:
    head = ScriptDirectory.from_config(alembic_config(database_url)).get_current_head()
    with engine.connect() as connection:
        current = MigrationContext.configure(connection).get_current_revision()

    assert current == head


def test_the_migrations_go_down_to_nothing_and_up_again(
    engine: Engine, database_url: str, alembic_config: AlembicConfigFactory
) -> None:
    config = alembic_config(database_url)
    tables = set(Base.metadata.tables)

    command.downgrade(config, "base")
    left = set(inspect(engine).get_table_names())
    command.upgrade(config, "head")

    assert left.isdisjoint(tables)
    assert tables <= set(inspect(engine).get_table_names())


def test_the_migrations_write_valid_postgresql(alembic_config: AlembicConfigFactory) -> None:
    """Writing the SQL out needs no server, so PostgreSQL is checked even where none runs."""
    output = StringIO()
    command.upgrade(alembic_config("postgresql+psycopg://", output), "head", sql=True)
    sql = output.getvalue()

    assert "CREATE TABLE users" in sql
    assert "id UUID NOT NULL" in sql
    assert "provider_payload JSONB" in sql
    assert "TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL" in sql
    assert "is_active BOOLEAN DEFAULT true NOT NULL" in sql
    assert "INSERT INTO features" in sql
