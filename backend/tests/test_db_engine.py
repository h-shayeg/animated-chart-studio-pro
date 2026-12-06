"""The engine and the sessions handed to endpoints."""

import pytest
from sqlalchemy import Engine, text

from chart_studio_api.config import get_settings
from chart_studio_api.db.engine import create_db_engine, get_engine, get_session


def test_sqlite_checks_foreign_keys() -> None:
    engine = create_db_engine("sqlite://")
    with engine.connect() as connection:
        enabled = connection.execute(text("PRAGMA foreign_keys")).scalar()
    engine.dispose()

    assert enabled == 1


def test_postgresql_connections_are_checked_before_use() -> None:
    # Making the engine does not connect, so no server is needed here.
    engine = create_db_engine("postgresql+psycopg://user:secret@db.example:5432/app")

    assert engine.dialect.name == "postgresql"
    assert engine.pool._pre_ping  # type: ignore[attr-defined]


def test_the_engine_follows_the_settings(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("CHART_STUDIO_DATABASE_URL", "sqlite:///./from-the-environment.sqlite3")
    get_settings.cache_clear()
    get_engine.cache_clear()
    try:
        assert str(get_engine().url) == "sqlite:///./from-the-environment.sqlite3"
    finally:
        get_settings.cache_clear()
        get_engine.cache_clear()


@pytest.mark.db
def test_a_request_gets_a_session_on_the_engine(engine: Engine) -> None:
    sessions = get_session(engine)
    session = next(sessions)

    assert session.get_bind() is engine
    assert session.execute(text("SELECT 1")).scalar() == 1
    sessions.close()
