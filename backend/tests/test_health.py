from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from chart_studio_api.db.engine import create_db_engine, get_engine
from chart_studio_api.main import app


def test_health_returns_ok(client: TestClient) -> None:
    response = client.get("/health")

    assert response.status_code == 200
    assert response.json()["status"] == "ok"


@pytest.mark.db
def test_ready_when_the_database_answers(client: TestClient) -> None:
    response = client.get("/health/ready")

    assert response.status_code == 200
    assert response.json() == {"status": "ok", "database": "ok"}


def test_not_ready_when_the_database_cannot_be_reached(client: TestClient, tmp_path: Path) -> None:
    unreachable = create_db_engine(f"sqlite:///{tmp_path / 'no-such-folder' / 'app.sqlite3'}")
    app.dependency_overrides[get_engine] = lambda: unreachable

    response = client.get("/health/ready")

    assert response.status_code == 503
    assert response.json() == {"detail": "The database cannot be reached."}
