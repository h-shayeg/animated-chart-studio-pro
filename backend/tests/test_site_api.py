"""What the page says about the site: the seller and the refund policy."""

from collections.abc import Iterator

import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError

from chart_studio_api.config import Settings, get_settings
from chart_studio_api.main import app


@pytest.fixture
def settings() -> Iterator[dict[str, object]]:
    values: dict[str, object] = {}
    app.dependency_overrides[get_settings] = lambda: Settings(**values)  # type: ignore[arg-type]
    yield values
    app.dependency_overrides.pop(get_settings, None)


def test_nothing_is_said_about_the_seller_until_it_is_set(
    client: TestClient, settings: dict[str, object]
) -> None:
    body = client.get("/api/v1/site").json()

    assert body == {
        "seller": {"name": None, "email": None, "phone": None, "address": None},
        "refund_days": 7,
    }


def test_the_seller_and_the_refund_period_set_on_the_server(
    client: TestClient, settings: dict[str, object]
) -> None:
    settings.update(
        seller_name="Example Co.",
        seller_email="hello@example.ir",
        seller_phone="021 1234 5678",
        seller_address="Tehran",
        refund_days=14,
    )

    body = client.get("/api/v1/site").json()

    assert body == {
        "seller": {
            "name": "Example Co.",
            "email": "hello@example.ir",
            "phone": "021 1234 5678",
            "address": "Tehran",
        },
        "refund_days": 14,
    }


def test_a_setting_left_empty_in_the_env_file_counts_as_not_set(
    client: TestClient, settings: dict[str, object]
) -> None:
    settings.update(seller_name="Example Co.", seller_phone="", seller_address="")

    seller = client.get("/api/v1/site").json()["seller"]

    assert seller == {"name": "Example Co.", "email": None, "phone": None, "address": None}


@pytest.mark.parametrize("days", [-1, 366])
def test_the_refund_period_is_kept_sensible(days: int) -> None:
    with pytest.raises(ValidationError):
        Settings(refund_days=days)


def test_anyone_may_read_it(client: TestClient, settings: dict[str, object]) -> None:
    client.cookies.clear()

    assert client.get("/api/v1/site").status_code == 200
