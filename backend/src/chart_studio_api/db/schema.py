"""Whether the database has every migration of this version of the code.

The Docker image runs `alembic upgrade head` each time it starts. Run by hand (on a laptop, after
pulling new code), a database can be a migration behind; then queries fail on a missing column.
The readiness check and chart-studio-admin ask here first and say what to do instead.
"""

from dataclasses import dataclass

from alembic.config import Config
from alembic.runtime.migration import MigrationContext
from alembic.script import ScriptDirectory
from sqlalchemy import Connection, Engine

UPGRADE_HINT = "The database is not up to date. In backend/, run: uv run alembic upgrade head"


@dataclass(frozen=True)
class SchemaState:
    # The migration the database is at; None for an empty database.
    current: str | None
    # The newest migration of this code.
    head: str

    @property
    def up_to_date(self) -> bool:
        return self.current == self.head


def head_revision() -> str:
    config = Config()
    config.set_main_option("script_location", "chart_studio_api.db:migrations")
    head = ScriptDirectory.from_config(config).get_current_head()
    if head is None:  # pragma: no cover - the package always has migrations
        raise RuntimeError("The package has no migrations.")
    return head


def schema_state(bind: Engine | Connection) -> SchemaState:
    if isinstance(bind, Connection):
        current = MigrationContext.configure(bind).get_current_revision()
    else:
        with bind.connect() as connection:
            current = MigrationContext.configure(connection).get_current_revision()
    return SchemaState(current=current, head=head_revision())
