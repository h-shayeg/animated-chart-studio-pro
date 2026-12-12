"""Running the site: request ids and logs, security headers, request limits, the database's
migrations, and the reminder command."""

import io
import json
import logging
from datetime import timedelta
from pathlib import Path

import pytest
from alembic import command
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import Session

from chart_studio_api import cli, observability
from chart_studio_api.api import limits
from chart_studio_api.config import Settings, get_settings
from chart_studio_api.db.base import utc_now
from chart_studio_api.db.engine import get_engine
from chart_studio_api.db.models import Locale, SubscriptionSource
from chart_studio_api.db.schema import UPGRADE_HINT, head_revision, schema_state
from chart_studio_api.main import app
from chart_studio_api.services import access, accounts
from conftest import RecordingMailer, alembic_config, sign_in

SAMPLE = b"2theta,counts\n10,5\n10.02,6\n"


# Request ids and logs.


def test_every_answer_carries_a_request_id(client: TestClient) -> None:
    made = client.get("/health")
    kept = client.get("/health", headers={"X-Request-ID": "proxy-42.a"})
    replaced = client.get("/health", headers={"X-Request-ID": "bad id\nwith lines"})

    assert len(made.headers["x-request-id"]) == 32
    assert kept.headers["x-request-id"] == "proxy-42.a"
    assert replaced.headers["x-request-id"] != "bad id\nwith lines"


@pytest.mark.db
def test_a_request_is_logged_with_its_status_time_and_user(
    client: TestClient, db: Session, caplog: pytest.LogCaptureFixture
) -> None:
    user = sign_in(client, db, email="hadi@example.com")
    caplog.set_level(logging.INFO, logger="chart_studio_api.requests")

    response = client.get("/api/v1/auth/me?secret=never-logged")

    record = next(item for item in caplog.records if item.name == "chart_studio_api.requests")
    assert record.getMessage().startswith("GET /api/v1/auth/me 200")
    assert record.__dict__["user_id"] == str(user.id)
    assert record.__dict__["request_id"] == response.headers["x-request-id"]
    assert "never-logged" not in caplog.text


def test_health_checks_are_logged_quietly(
    client: TestClient, caplog: pytest.LogCaptureFixture
) -> None:
    caplog.set_level(logging.INFO, logger="chart_studio_api.requests")

    client.get("/health")

    assert [item for item in caplog.records if item.name == "chart_studio_api.requests"] == []


def test_a_json_line_holds_the_request_fields() -> None:
    record = logging.LogRecord(
        "chart_studio_api.requests", logging.INFO, "x", 1, "GET / 200", None, None
    )
    record.__dict__.update(method="GET", path="/", status=200, duration_ms=1.5, request_id="r1")

    line = json.loads(observability.JsonFormatter().format(record))

    assert line | {"time": None} == {
        "time": None,
        "level": "INFO",
        "logger": "chart_studio_api.requests",
        "message": "GET / 200",
        "request_id": "r1",
        "method": "GET",
        "path": "/",
        "status": 200,
        "duration_ms": 1.5,
    }


def test_a_json_line_carries_the_error() -> None:
    try:
        raise ValueError("broken")
    except ValueError:
        record = logging.LogRecord(
            "chart_studio_api", logging.ERROR, "x", 1, "failed", None, __import__("sys").exc_info()
        )

    line = json.loads(observability.JsonFormatter().format(record))

    assert "ValueError: broken" in line["error"]


def test_a_text_line_ends_with_the_request_id() -> None:
    record = logging.LogRecord("chart_studio_api", logging.INFO, "x", 1, "hello", None, None)
    token = observability.request_id_var.set("abc")
    try:
        text = observability.TextFormatter().format(record)
    finally:
        observability.request_id_var.reset(token)

    assert text.endswith("chart_studio_api: hello [abc]")


def test_json_logs_take_over_uvicorn_and_leave_out_its_access_lines() -> None:
    names = ["chart_studio_api", "uvicorn", "uvicorn.error", "uvicorn.access"]
    saved = {
        name: (
            logging.getLogger(name).handlers[:],
            logging.getLogger(name).level,
            logging.getLogger(name).propagate,
        )
        for name in names
    }
    try:
        observability.setup_logging(Settings(log_format="json", log_level="debug"))
        observability.setup_logging(Settings(log_format="json", log_level="debug"))

        app_logger = logging.getLogger("chart_studio_api")
        own = [item for item in app_logger.handlers if getattr(item, observability._OWN, False)]
        assert len(own) == 1
        assert isinstance(own[0].formatter, observability.JsonFormatter)
        assert logging.getLogger("uvicorn").handlers == own
        assert logging.getLogger("uvicorn").propagate is False
        assert logging.getLogger("uvicorn.access").level == logging.WARNING
        assert app_logger.level == logging.DEBUG
    finally:
        for name, (handlers, level, propagate) in saved.items():
            target = logging.getLogger(name)
            target.handlers, target.level, target.propagate = handlers, level, propagate


def test_a_failing_request_is_logged_with_its_error(
    client: TestClient, caplog: pytest.LogCaptureFixture, monkeypatch: pytest.MonkeyPatch
) -> None:
    def broken() -> None:
        raise RuntimeError("the database is on fire")

    app.dependency_overrides[get_engine] = broken
    caplog.set_level(logging.INFO, logger="chart_studio_api.requests")
    failing = TestClient(app, raise_server_exceptions=False)
    try:
        response = failing.get("/health/ready")
    finally:
        app.dependency_overrides.pop(get_engine, None)

    assert response.status_code == 500
    record = next(item for item in caplog.records if item.name == "chart_studio_api.requests")
    assert record.levelno == logging.ERROR
    assert record.__dict__["status"] == 500


# Security headers.


def test_api_answers_carry_the_security_headers(client: TestClient) -> None:
    response = client.get("/api/v1/plans")

    for name, value in {
        "x-content-type-options": "nosniff",
        "x-frame-options": "DENY",
        "referrer-policy": "strict-origin-when-cross-origin",
        "cross-origin-opener-policy": "same-origin",
        "content-security-policy": "default-src 'none'; frame-ancestors 'none'",
        "cache-control": "no-store",
    }.items():
        assert response.headers[name] == value, name
    assert "strict-transport-security" not in response.headers


def test_the_api_documentation_may_load_its_scripts(client: TestClient) -> None:
    response = client.get("/docs")

    assert "content-security-policy" not in response.headers
    assert response.headers["x-frame-options"] == "DENY"


def test_https_servers_ask_browsers_to_keep_to_https(client: TestClient) -> None:
    app.dependency_overrides[get_settings] = lambda: Settings(cookie_secure=True)
    get_settings.cache_clear()
    try:
        from chart_studio_api import security

        original = security.get_settings
        security.get_settings = lambda: Settings(cookie_secure=True)  # type: ignore[assignment]
        response = client.get("/health")
    finally:
        security.get_settings = original  # type: ignore[assignment]
        app.dependency_overrides.pop(get_settings, None)

    assert response.headers["strict-transport-security"] == "max-age=31536000; includeSubDomains"


# Request limits.


def test_reading_files_is_limited_per_address(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(limits.READ_FILE_PER_IP, "limit", 2)
    files = {"file": ("a.csv", SAMPLE, "text/csv")}

    statuses = [client.post("/api/v1/datasets/parse", files=files).status_code for _ in range(3)]

    assert statuses == [200, 200, 429]
    refused = client.post("/api/v1/datasets/parse", files=files)
    assert refused.headers["retry-after"] == "600"
    assert refused.json()["detail"] == limits.TOO_MANY


def test_analyses_are_limited_per_address(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(limits.ANALYSE_PER_IP, "limit", 1)

    first = client.post("/api/v1/analysis/summary", json={"rows": [{"x": 1}]})
    second = client.post("/api/v1/analysis/summary", json={"rows": [{"x": 1}]})

    assert (first.status_code, second.status_code) == (200, 429)


@pytest.mark.db
def test_saving_work_is_limited_per_user(
    client: TestClient, db: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(limits.SAVE_PER_USER, "limit", 1)
    sign_in(client, db, email="hadi@example.com")

    first = client.post("/api/v1/projects", json={"name": "One"})
    second = client.post("/api/v1/projects", json={"name": "Two"})

    assert (first.status_code, second.status_code) == (201, 429)
    assert client.get("/api/v1/projects").status_code == 200


@pytest.mark.db
def test_opening_payments_is_limited_per_user(
    client: TestClient, db: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(limits.PAYMENT_PER_USER, "limit", 0)
    sign_in(client, db, email="hadi@example.com", verified=True)

    response = client.post(
        "/api/v1/payments", json={"price_id": "00000000-0000-0000-0000-000000000000"}
    )

    assert response.status_code == 429


# The database's migrations.


@pytest.mark.db
def test_the_test_database_is_up_to_date(engine: object) -> None:
    state = schema_state(engine)  # type: ignore[arg-type]

    assert state.up_to_date
    assert state.current == head_revision() == "0005"


def test_a_database_a_migration_behind_is_not_ready(client: TestClient, tmp_path: Path) -> None:
    url = f"sqlite:///{tmp_path / 'old.sqlite3'}"
    command.upgrade(alembic_config(url), "0004")
    old = create_engine(url)
    app.dependency_overrides[get_engine] = lambda: old
    try:
        response = client.get("/health/ready")
    finally:
        app.dependency_overrides.pop(get_engine, None)
        old.dispose()

    assert response.status_code == 503
    assert response.json()["detail"] == UPGRADE_HINT


def test_the_admin_command_says_how_to_bring_the_database_up_to_date(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    url = f"sqlite:///{tmp_path / 'old.sqlite3'}"
    command.upgrade(alembic_config(url), "0004")
    old = create_engine(url)
    monkeypatch.setattr(cli, "get_engine", lambda: old)

    assert cli.main(["storage"]) == 1
    assert capsys.readouterr().err == f"error: {UPGRADE_HINT}\n"
    old.dispose()


def test_the_admin_command_says_when_the_database_cannot_be_reached(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    unreachable = create_engine(f"sqlite:///{tmp_path / 'missing' / 'db.sqlite3'}")
    monkeypatch.setattr(cli, "get_engine", lambda: unreachable)

    assert cli.main(["storage"]) == 1
    assert "the database cannot be reached" in capsys.readouterr().err


# Reminders from the command line.


@pytest.mark.db
def test_the_remind_command_emails_and_says_whom(db: Session) -> None:
    user = accounts.register(
        db,
        email="hadi@example.com",
        password="correct horse battery",
        display_name=None,
        locale=Locale.EN,
    )
    pro = access.find_plan(db, "pro")
    assert pro is not None
    access.grant(
        db, user, pro, days=30, source=SubscriptionSource.ADMIN, now=utc_now() - timedelta(days=28)
    )
    db.flush()
    mailer = RecordingMailer()

    def remind(*argv: str) -> str:
        out = io.StringIO()
        cli.run(["remind", *argv], db, out, mailer=mailer)
        return out.getvalue()

    assert remind("--dry-run").startswith("Would remind hadi@example.com: pro ends ")
    assert mailer.sent == []
    assert remind().startswith("Reminded hadi@example.com: pro ends ")
    assert "/pricing" in mailer.sent[0].text
    assert remind() == "Nobody needs a reminder.\n"
