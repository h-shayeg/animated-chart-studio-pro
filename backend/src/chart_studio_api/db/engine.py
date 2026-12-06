"""The connection to the database and the sessions that endpoints use."""

from collections.abc import Iterator
from functools import lru_cache
from typing import Annotated, Any

from fastapi import Depends
from sqlalchemy import Engine, create_engine, event
from sqlalchemy.orm import Session

from chart_studio_api.config import get_settings


def _enable_sqlite_foreign_keys(connection: Any, _record: Any) -> None:
    # SQLite only checks foreign keys, and only deletes child rows, when it is told to. The
    # setting is ignored inside a transaction, so it is made with autocommit briefly on.
    connection.autocommit = True
    cursor = connection.cursor()
    cursor.execute("PRAGMA foreign_keys=ON")
    cursor.close()
    connection.autocommit = False


def create_db_engine(url: str) -> Engine:
    """An engine for the given URL, with the settings each kind of database needs."""
    if url.startswith("sqlite"):
        # autocommit=False makes Python's sqlite3 follow the database API standard: every
        # statement is inside a transaction, so savepoints and rollbacks behave as on PostgreSQL.
        # Its older default only opens a transaction before some statements.
        engine = create_engine(url, connect_args={"check_same_thread": False, "autocommit": False})
        event.listen(engine, "connect", _enable_sqlite_foreign_keys)
        return engine
    # A connection the database has closed is noticed and replaced before it is used.
    return create_engine(url, pool_pre_ping=True)


@lru_cache
def get_engine() -> Engine:
    return create_db_engine(get_settings().database_url)


def get_session(engine: Annotated[Engine, Depends(get_engine)]) -> Iterator[Session]:
    """One session per request. Endpoints commit what they change; the rest is rolled back."""
    with Session(engine, expire_on_commit=False) as session:
        yield session
