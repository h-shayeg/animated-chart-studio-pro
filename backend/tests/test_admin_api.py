"""The admin pages' endpoints: accounts, plans and prices, refunds and the audit log."""

import random
import uuid
from datetime import UTC, datetime
from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from chart_studio_api.db.models import Locale, PlanPrice, User, UserRole
from chart_studio_api.main import app
from chart_studio_api.services import access, accounts, payments
from conftest import RecordingMailer, sign_in

pytestmark = pytest.mark.db


def body(response: Any) -> Any:
    return response.json()


@pytest.fixture
def boss(client: TestClient, db: Session) -> User:
    return sign_in(client, db, email="boss@example.com", role=UserRole.ADMIN)


def other(db: Session, email: str = "hadi@example.com") -> User:
    user = accounts.register(
        db, email=email, password="correct horse battery", display_name="Hadi", locale=Locale.FA
    )
    db.commit()
    return user


def paid_payment(db: Session, user: User) -> uuid.UUID:
    pro = access.find_plan(db, "pro")
    assert pro is not None
    price = PlanPrice(plan=pro, period_days=30, amount=5_000_000)
    db.add(price)
    db.flush()
    user.email_verified_at = datetime.now(UTC)
    payment = payments.open_card_payment(db, user, price, hours=24, rng=random.Random(3))
    payments.confirm(db, payment, actor=None)
    db.commit()
    return payment.id


def admin_routes() -> list[tuple[str, str]]:
    found = []
    for path, operations in app.openapi()["paths"].items():
        for method, operation in operations.items():
            if "admin" in operation.get("tags", []):
                found.append((method.upper(), path))
    return found


def test_every_admin_endpoint_is_for_admins_only(client: TestClient, db: Session) -> None:
    routes = admin_routes()
    some_id = str(uuid.uuid4())

    def call(method: str, path: str) -> int:
        url = path.replace("{payment_id}", some_id).replace("{user_id}", some_id)
        url = url.replace("{code}", "pro").replace("{days}", "30")
        return client.request(method, url, json={}).status_code

    assert len(routes) == 13
    assert {call(method, path) for method, path in routes} == {401}
    sign_in(client, db, email="user@example.com")
    assert {call(method, path) for method, path in routes} == {403}


# Accounts.


def test_accounts_are_listed_searched_and_paged(
    client: TestClient, boss: User, db: Session
) -> None:
    other(db)

    everyone = body(client.get("/api/v1/admin/users"))
    found = body(client.get("/api/v1/admin/users?q=HADI"))
    page = body(client.get("/api/v1/admin/users?offset=1&limit=1"))

    assert everyone["total"] == 2
    assert [item["email"] for item in found["items"]] == ["hadi@example.com"]
    assert found["items"][0] | {"id": None, "created_at": None} == {
        "id": None,
        "email": "hadi@example.com",
        "display_name": "Hadi",
        "role": "user",
        "is_active": True,
        "email_verified": False,
        "created_at": None,
        "last_login_at": None,
        "plan": "free",
        "ends_at": None,
    }
    assert (page["total"], len(page["items"])) == (2, 1)


def test_an_account_shows_its_plan_work_periods_payments_and_events(
    client: TestClient, boss: User, db: Session
) -> None:
    user = other(db)
    paid_payment(db, user)

    detail = body(client.get(f"/api/v1/admin/users/{user.id}"))

    assert (detail["plan"], detail["locale"]) == ("pro", "fa")
    assert "raman" in detail["features"]
    assert detail["usage"]["max_projects"] is None
    assert [(item["plan"], item["source"]) for item in detail["subscriptions"]] == [
        ("pro", "payment")
    ]
    assert [item["status"] for item in detail["payments"]] == ["paid"]
    assert detail["events"] == []
    assert client.get(f"/api/v1/admin/users/{uuid.uuid4()}").status_code == 404


def test_an_admin_grants_and_takes_back_a_plan(client: TestClient, boss: User, db: Session) -> None:
    user = other(db)

    granted = client.post(f"/api/v1/admin/users/{user.id}/grant", json={"plan": "pro", "days": 7})
    assert granted.status_code == 200
    assert body(granted)["plan"] == "pro"
    event = body(granted)["events"][0]
    assert (event["action"], event["actor_email"], event["ip_address"]) == (
        "subscription.granted",
        "boss@example.com",
        "testclient",
    )

    taken = client.post(f"/api/v1/admin/users/{user.id}/revoke", json={"plan": "pro"})
    assert body(taken)["plan"] == "free"
    assert body(taken)["subscriptions"][0]["status"] == "revoked"


@pytest.mark.parametrize(
    ("payload", "status", "code"),
    [
        ({"plan": "gold", "days": 7}, 404, "no_such_plan"),
        ({"plan": "pro", "days": 0}, 422, None),
    ],
)
def test_a_wrong_grant_is_refused(
    client: TestClient,
    boss: User,
    db: Session,
    payload: dict[str, Any],
    status: int,
    code: str | None,
) -> None:
    user = other(db)

    response = client.post(f"/api/v1/admin/users/{user.id}/grant", json=payload)

    assert response.status_code == status
    if code:
        assert body(response)["detail"]["code"] == code


def test_an_admin_switches_an_account_off_and_makes_another_admin(
    client: TestClient, boss: User, db: Session
) -> None:
    user = other(db)
    url = f"/api/v1/admin/users/{user.id}"

    off = body(client.patch(url, json={"is_active": False}))
    promoted = body(client.patch(url, json={"role": "admin", "is_active": True}))

    assert off["is_active"] is False
    assert (promoted["role"], promoted["is_active"]) == ("admin", True)
    assert {item["action"] for item in promoted["events"]} == {
        "user.deactivated",
        "user.activated",
        "user.role_changed",
    }


def test_an_admin_cannot_lock_themself_out(client: TestClient, boss: User) -> None:
    response = client.patch(f"/api/v1/admin/users/{boss.id}", json={"role": "user"})

    assert response.status_code == 409
    assert body(response)["detail"]["code"] == "own_account"


# Plans and prices.


def test_plans_and_prices_are_listed_set_and_taken_off_sale(client: TestClient, boss: User) -> None:
    plans = body(client.get("/api/v1/admin/plans"))
    assert [(plan["code"], plan["prices"]) for plan in plans] == [("free", []), ("pro", [])]
    assert plans[1]["max_storage_mb"] == 2048

    after = body(client.put("/api/v1/admin/plans/pro/prices/30", json={"toman": 500_000}))
    assert after["prices"] == [
        {"period_days": 30, "amount": 5_000_000, "toman": 500_000, "is_active": True}
    ]
    assert body(client.get("/api/v1/plans"))["plans"][1]["prices"][0]["amount"] == 5_000_000

    off = body(client.delete("/api/v1/admin/plans/pro/prices/30"))
    assert off["prices"][0]["is_active"] is False


def test_wrong_prices_are_refused(client: TestClient, boss: User) -> None:
    assert client.put("/api/v1/admin/plans/gold/prices/30", json={"toman": 1}).status_code == 404
    assert client.put("/api/v1/admin/plans/pro/prices/0", json={"toman": 1}).status_code == 422
    assert client.put("/api/v1/admin/plans/pro/prices/30", json={"toman": 0}).status_code == 422
    missing = client.delete("/api/v1/admin/plans/pro/prices/7")
    assert (missing.status_code, body(missing)["detail"]["code"]) == (404, "no_such_price")


# Payments.


def test_payments_are_listed_by_status(client: TestClient, boss: User, db: Session) -> None:
    paid_payment(db, other(db))

    paid = body(client.get("/api/v1/admin/payments?status=paid"))
    refunded = body(client.get("/api/v1/admin/payments?status=refunded"))

    assert [item["user_email"] for item in paid] == ["hadi@example.com"]
    assert refunded == []
    assert client.get("/api/v1/admin/payments?status=lost").status_code == 422


def test_a_refund_takes_back_the_period_and_tells_the_buyer(
    client: TestClient, boss: User, db: Session, mailer: RecordingMailer
) -> None:
    user = other(db)
    payment_id = paid_payment(db, user)

    response = client.post(
        f"/api/v1/admin/payments/{payment_id}/refund", json={"reason": "Bought twice"}
    )

    assert response.status_code == 200
    assert body(response)["status"] == "refunded"
    assert body(client.get(f"/api/v1/admin/users/{user.id}"))["plan"] == "free"
    assert "برگشت داده شد" in mailer.sent[-1].subject
    assert f"{body(response)['amount'] // 10:,} تومان" in mailer.sent[-1].text
    again = client.post(f"/api/v1/admin/payments/{payment_id}/refund", json={})
    assert again.status_code == 409
    events = body(client.get("/api/v1/admin/audit?action=payment.refunded"))
    assert events["items"][0]["details"]["reason"] == "Bought twice"
    assert events["items"][0]["ip_address"] == "testclient"


def test_a_refund_while_other_time_is_left_says_until_when(
    client: TestClient, boss: User, db: Session, mailer: RecordingMailer
) -> None:
    user = other(db)
    user.locale = Locale.EN
    payment_id = paid_payment(db, user)
    client.post(f"/api/v1/admin/users/{user.id}/grant", json={"plan": "pro", "days": 10})

    client.post(f"/api/v1/admin/payments/{payment_id}/refund", json={})

    assert "is now active until" in mailer.sent[-1].text


# The audit log.


def test_the_audit_log_lists_changes_newest_first_and_filters(
    client: TestClient, boss: User, db: Session
) -> None:
    user = other(db)
    client.post(f"/api/v1/admin/users/{user.id}/grant", json={"plan": "pro", "days": 7})
    client.put("/api/v1/admin/plans/pro/prices/30", json={"toman": 500_000})

    everything = body(client.get("/api/v1/admin/audit"))
    prices = body(client.get("/api/v1/admin/audit?action=price."))
    about_user = body(client.get(f"/api/v1/admin/audit?target={user.id}"))

    assert everything["total"] == 2
    assert [item["action"] for item in everything["items"]] == ["price.set", "subscription.granted"]
    assert [item["target_id"] for item in prices["items"]] == ["pro"]
    assert about_user["items"][0]["details"] == {"plan": "pro", "days": 7}
    assert client.get("/api/v1/admin/audit?limit=201").status_code == 422
