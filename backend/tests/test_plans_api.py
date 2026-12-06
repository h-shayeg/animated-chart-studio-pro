"""The plans on offer, what the caller may use, and the check on paid endpoints."""

from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from chart_studio_api.db.models import PlanPrice, UserRole
from chart_studio_api.main import app
from chart_studio_api.services import access
from conftest import sign_in

pytestmark = pytest.mark.db

RAMAN = {
    "shift": [400 + i for i in range(60)],
    "intensity": [100.0 + (i == 30) * 500 for i in range(60)],
}


def _plans(client: TestClient) -> dict[str, dict[str, Any]]:
    return {plan["code"]: plan for plan in client.get("/api/v1/plans").json()["plans"]}


def test_the_plans_on_offer_and_what_each_includes(client: TestClient) -> None:
    body = client.get("/api/v1/plans").json()
    plans = {plan["code"]: plan for plan in body["plans"]}

    assert list(plans) == ["free", "pro"]
    assert plans["free"]["features"] == ["chart", "xrd"]
    assert plans["pro"]["features"][:3] == ["chart", "xrd", "raman"]
    assert plans["free"]["name_fa"] == "رایگان"
    assert plans["free"]["prices"] == []
    assert body["features"][2] == {
        "code": "raman",
        "name_en": "Raman spectroscopy",
        "name_fa": "طیف‌سنجی رامان",
    }


def test_only_prices_on_sale_are_shown_shortest_period_first(
    client: TestClient, db: Session
) -> None:
    pro = access.find_plan(db, "pro")
    assert pro is not None
    db.add_all(
        [
            PlanPrice(plan=pro, period_days=365, amount=40_000_000),
            PlanPrice(plan=pro, period_days=30, amount=5_000_000),
            PlanPrice(plan=pro, period_days=90, amount=13_000_000, is_active=False),
        ]
    )
    db.commit()

    prices = _plans(client)["pro"]["prices"]

    assert [(price["period_days"], price["amount"], price["currency"]) for price in prices] == [
        (30, 5_000_000, "IRR"),
        (365, 40_000_000, "IRR"),
    ]


def test_a_plan_that_is_switched_off_or_not_public_is_not_offered(
    client: TestClient, db: Session
) -> None:
    pro = access.find_plan(db, "pro")
    assert pro is not None
    pro.is_public = False
    db.commit()

    assert list(_plans(client)) == ["free"]


def test_without_an_account_the_caller_has_the_free_plan(client: TestClient) -> None:
    body = client.get("/api/v1/access").json()

    assert body["plan"]["code"] == "free"
    assert body["features"] == ["chart", "xrd"]
    assert body["ends_at"] is None


def test_a_subscriber_sees_the_plan_and_when_it_ends(client: TestClient, db: Session) -> None:
    sign_in(client, db, email="pro@example.com", plan="pro")

    body = client.get("/api/v1/access").json()

    assert body["plan"] == {"code": "pro", "name_en": "Professional", "name_fa": "حرفه‌ای"}
    assert "raman" in body["features"]
    assert body["ends_at"] is not None


@pytest.mark.parametrize("path", ["/api/v1/raman/analyze", "/api/v1/raman/identify"])
def test_raman_asks_someone_without_an_account_to_sign_in(client: TestClient, path: str) -> None:
    response = client.post(path, json=RAMAN)

    assert response.status_code == 401
    assert response.json() == {"detail": "Sign in to use this tool."}


def test_raman_is_not_part_of_the_free_plan(client: TestClient, db: Session) -> None:
    sign_in(client, db, email="free@example.com")

    response = client.post("/api/v1/raman/analyze", json=RAMAN)

    assert response.status_code == 403
    assert response.json() == {"detail": "Your plan does not include this tool."}


def test_raman_works_with_the_professional_plan(pro_client: TestClient) -> None:
    response = pro_client.post("/api/v1/raman/analyze", json=RAMAN)

    assert response.status_code == 200
    assert len(response.json()["peaks"]) == 1


def test_an_admin_may_use_raman_without_a_plan(client: TestClient, db: Session) -> None:
    sign_in(client, db, email="admin@example.com", role=UserRole.ADMIN)

    assert client.post("/api/v1/raman/analyze", json=RAMAN).status_code == 200


def test_charts_and_xrd_stay_free_without_an_account(client: TestClient) -> None:
    pattern = {
        "two_theta": [20 + i * 0.05 for i in range(400)],
        "intensity": [100.0 + 900 * (i == 200) for i in range(400)],
    }

    assert client.post("/api/v1/xrd/analyze", json=pattern).status_code == 200
    assert client.post("/api/v1/analysis/summary", json={"rows": [{"a": 1}]}).status_code == 200


def test_every_paid_tool_checks_access(client: TestClient, db: Session) -> None:
    """A tool whose code is not free must refuse anonymous calls on every one of its endpoints,
    so a new tool cannot forget the check."""
    free = access.access_for(db, None).features
    paths = [
        (path, method)
        for path, operations in app.openapi()["paths"].items()
        for method in operations
        if path.startswith("/api/v1/")
    ]
    paid = (
        {path.split("/")[3] for path, _ in paths}
        - free
        - {"auth", "plans", "access", "datasets", "analysis"}
    )

    checked = []
    for path, method in paths:
        if path.split("/")[3] in paid:
            response = client.request(method.upper(), path, json={})
            assert response.status_code == 401, f"{method.upper()} {path} is open without a plan"
            checked.append(path)

    assert "/api/v1/raman/analyze" in checked
