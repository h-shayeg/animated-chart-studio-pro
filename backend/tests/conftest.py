import os
import re
from collections.abc import Callable, Iterator
from datetime import UTC, datetime
from io import StringIO
from pathlib import Path

import pytest
from alembic import command
from alembic.config import Config
from argon2 import PasswordHasher
from fastapi.testclient import TestClient
from sqlalchemy import Engine
from sqlalchemy.orm import Session

from chart_studio_api.config import get_settings
from chart_studio_api.db.engine import create_db_engine, get_engine, get_session
from chart_studio_api.db.models import Locale, SubscriptionSource, User, UserRole
from chart_studio_api.main import app
from chart_studio_api.services import access, accounts, passwords, rate_limit
from chart_studio_api.services.mail import Email, get_mailer
from chart_studio_api.services.storage import LocalFileStore, get_file_store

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


class RecordingMailer:
    """Keeps the messages instead of sending them."""

    def __init__(self) -> None:
        self.sent: list[Email] = []

    def send(self, email: Email) -> None:
        self.sent.append(email)

    def link_token(self, page: str, index: int = -1) -> str:
        """The token of the link to `page` in a message, the last one by default."""
        found = re.search(rf"/{page}\?token=([\w-]+)", self.sent[index].text)
        assert found is not None, self.sent[index].text
        return found.group(1)


@pytest.fixture(autouse=True)
def _fast_passwords(monkeypatch: pytest.MonkeyPatch) -> Iterator[None]:
    """The real Argon2 settings take a noticeable time per hash on purpose; tests use light ones."""
    monkeypatch.setattr(
        passwords, "hasher", PasswordHasher(time_cost=1, memory_cost=1024, parallelism=1)
    )
    passwords._dummy_hash.cache_clear()
    yield
    passwords._dummy_hash.cache_clear()


@pytest.fixture(autouse=True)
def _fresh_rate_limits() -> None:
    rate_limit.reset_all()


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
def mailer() -> RecordingMailer:
    return RecordingMailer()


@pytest.fixture
def store(tmp_path: Path) -> LocalFileStore:
    """A file store in a folder of the test's own."""
    return LocalFileStore(tmp_path / "files")


@pytest.fixture
def client(
    engine: Engine, db: Session, mailer: RecordingMailer, store: LocalFileStore
) -> Iterator[TestClient]:
    """The app, with requests running in the test's own session, so what they write is rolled
    back too, with emails kept by `mailer` and files saved in `store`."""

    def test_session() -> Iterator[Session]:
        yield db

    app.dependency_overrides[get_engine] = lambda: engine
    app.dependency_overrides[get_session] = test_session
    app.dependency_overrides[get_mailer] = lambda: mailer
    app.dependency_overrides[get_file_store] = lambda: store
    with TestClient(app) as test_client:
        yield test_client
    app.dependency_overrides.clear()


def sign_in(
    client: TestClient,
    db: Session,
    *,
    email: str,
    plan: str | None = None,
    role: UserRole = UserRole.USER,
    verified: bool = False,
) -> User:
    """Makes an account, gives it `plan` for 30 days if asked, and signs `client` in to it."""
    user = accounts.register(
        db, email=email, password="correct horse battery", display_name=None, locale=Locale.EN
    )
    user.role = role
    if verified:
        user.email_verified_at = datetime.now(UTC)
    if plan is not None:
        found = access.find_plan(db, plan)
        assert found is not None
        access.grant(db, user, found, days=30, source=SubscriptionSource.ADMIN)
    token = accounts.start_session(db, user, days=1, user_agent=None, ip_address=None)
    db.commit()
    client.cookies.clear()
    client.cookies.set(get_settings().session_cookie_name, token)
    return user


@pytest.fixture
def pro_client(client: TestClient, db: Session) -> TestClient:
    """A client signed in to an account with the professional plan."""
    sign_in(client, db, email="pro@example.com", plan="pro")
    return client
