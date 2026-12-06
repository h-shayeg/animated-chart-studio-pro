import os
from collections.abc import Callable, Iterator
from io import StringIO
from pathlib import Path

import pytest
from alembic import command
from alembic.config import Config
from fastapi.testclient import TestClient
from sqlalchemy import Engine
from sqlalchemy.orm import Session

from chart_studio_api.db.engine import create_db_engine, get_engine
from chart_studio_api.main import app

BACKEND = Path(__file__).resolve().parents[1]
# CI sets this to a PostgreSQL database. Without it each test run gets a SQLite file of its own,
# so nothing has to be installed to run the tests.
TEST_DATABASE_URL = os.environ.get("CHART_STUDIO_TEST_DATABASE_URL")


def alembic_config(url: str, output: StringIO | None = None) -> Config:
    config = Config(str(BACKEND / "alembic.ini"), output_buffer=output)
    # The config file reads % as the start of a variable, so a % in a password is doubled.
    config.set_main_option("sqlalchemy.url", url.replace("%", "%%"))
    config.attributes["configure_logger"] = False
    return config


@pytest.fixture(name="alembic_config")
def alembic_config_fixture() -> Callable[..., Config]:
    return alembic_config


@pytest.fixture(scope="session")
def database_url(tmp_path_factory: pytest.TempPathFactory) -> str:
    if TEST_DATABASE_URL:
        return TEST_DATABASE_URL
    return f"sqlite:///{tmp_path_factory.mktemp('database') / 'test.sqlite3'}"


@pytest.fixture(scope="session")
def engine(database_url: str) -> Iterator[Engine]:
    """The test database, brought up to the newest migration once per run."""
    command.upgrade(alembic_config(database_url), "head")
    engine = create_db_engine(database_url)
    yield engine
    engine.dispose()


@pytest.fixture
def db(engine: Engine) -> Iterator[Session]:
    """A session whose changes, committed or not, are all rolled back after the test."""
    with engine.connect() as connection:
        transaction = connection.begin()
        session = Session(
            bind=connection, join_transaction_mode="create_savepoint", expire_on_commit=False
        )
        try:
            yield session
        finally:
            session.close()
            transaction.rollback()


@pytest.fixture
def client(engine: Engine) -> Iterator[TestClient]:
    app.dependency_overrides[get_engine] = lambda: engine
    yield TestClient(app)
    app.dependency_overrides.clear()
