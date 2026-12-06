"""Buying a plan by card transfer, and the admin pages that confirm it, through the API."""

from collections.abc import Iterator

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from chart_studio_api.config import Settings, get_settings
from chart_studio_api.db.models import PlanPrice, UserRole
from chart_studio_api.main import app
from chart_studio_api.services import access
from conftest import RecordingMailer, sign_in

pytestmark = pytest.mark.db

CARD = Settings(
    card_number="6037 9912 3456 7890",
    card_holder="Hadi Shayeg",
    card_bank="Melli",
    admin_email="owner@example.com",
)


@pytest.fixture
def card(client: TestClient) -> Iterator[Settings]:
    """Buying is open: the card for transfers is set."""
    app.dependency_overrides[get_settings] = lambda: CARD
    yield CARD
    app.dependency_overrides.pop(get_settings, None)


@pytest.fixture
def price(db: Session) -> PlanPrice:
    plan = access.find_plan(db, "pro")
    assert plan is not None
    found = PlanPrice(plan=plan, period_days=30, amount=5_000_000)
    db.add(found)
    db.commit()
    return found


def _buy(client: TestClient, price: PlanPrice) -> dict[str, object]:
    response = client.post("/api/v1/payments", json={"price_id": str(price.id)})
    assert response.status_code == 201, response.text
    body: dict[str, object] = response.json()
    return body


def test_buying_is_closed_until_the_card_is_set(
    client: TestClient, db: Session, price: PlanPrice
) -> None:
    sign_in(client, db, email="buyer@example.com", verified=True)

    response = client.post("/api/v1/payments", json={"price_id": str(price.id)})

    assert response.status_code == 503
    assert client.get("/api/v1/plans").json()["payments_open"] is False


def test_buying_opens_a_transfer_with_a_unique_amount_and_the_card(
    client: TestClient, db: Session, card: Settings, price: PlanPrice
) -> None:
    sign_in(client, db, email="buyer@example.com", verified=True)

    payment = _buy(client, price)

    assert client.get("/api/v1/plans").json()["payments_open"] is True
    assert payment["status"] == "pending"
    assert isinstance(payment["amount"], int)
    assert 5_000_010 <= payment["amount"] <= 5_009_990
    assert payment["plan"] == {"code": "pro", "name_en": "Professional", "name_fa": "حرفه‌ای"}
    assert payment["period_days"] == 30
    assert payment["card"] == {
        "number": "6037991234567890",
        "holder": "Hadi Shayeg",
        "bank": "Melli",
    }
    assert payment["expires_at"] is not None
    # A second click gives the same payment back.
    assert _buy(client, price)["id"] == payment["id"]


def test_buying_needs_an_account_and_a_confirmed_email(
    client: TestClient, db: Session, card: Settings, price: PlanPrice
) -> None:
    body = {"price_id": str(price.id)}
    anonymous = client.post("/api/v1/payments", json=body)
    sign_in(client, db, email="buyer@example.com")
    unconfirmed = client.post("/api/v1/payments", json=body)

    assert anonymous.status_code == 401
    assert unconfirmed.status_code == 403
    assert unconfirmed.json() == {"detail": "Confirm your email address before paying."}


def test_a_price_that_does_not_exist_cannot_be_bought(
    client: TestClient, db: Session, card: Settings
) -> None:
    sign_in(client, db, email="buyer@example.com", verified=True)

    response = client.post(
        "/api/v1/payments", json={"price_id": "00000000-0000-4000-8000-000000000000"}
    )

    assert response.status_code == 404


def test_the_buyer_sees_and_claims_the_payment_and_the_owner_is_told(
    client: TestClient, db: Session, card: Settings, price: PlanPrice, mailer: RecordingMailer
) -> None:
    sign_in(client, db, email="buyer@example.com", verified=True)
    payment = _buy(client, price)
    mailer.sent.clear()

    listed = client.get("/api/v1/payments").json()
    claimed = client.post(
        f"/api/v1/payments/{payment['id']}/claim", json={"sender_card_last4": "4321"}
    )

    assert [item["id"] for item in listed] == [payment["id"]]
    assert claimed.status_code == 200
    assert claimed.json()["claimed_at"] is not None
    [note] = mailer.sent
    assert note.to == "owner@example.com"
    assert "buyer@example.com" in note.text
    assert "4321" in note.text
    assert "/admin/payments" in note.text


def test_the_last_digits_of_the_card_must_be_four_digits(
    client: TestClient, db: Session, card: Settings, price: PlanPrice
) -> None:
    sign_in(client, db, email="buyer@example.com", verified=True)
    payment = _buy(client, price)

    response = client.post(
        f"/api/v1/payments/{payment['id']}/claim", json={"sender_card_last4": "12a4"}
    )

    assert response.status_code == 422


def test_someone_elses_payment_cannot_be_seen(
    client: TestClient, db: Session, card: Settings, price: PlanPrice
) -> None:
    sign_in(client, db, email="buyer@example.com", verified=True)
    payment = _buy(client, price)
    sign_in(client, db, email="other@example.com", verified=True)

    assert client.get(f"/api/v1/payments/{payment['id']}").status_code == 404
    assert client.post(f"/api/v1/payments/{payment['id']}/cancel").status_code == 404


def test_the_buyer_can_cancel_and_the_card_is_no_longer_shown(
    client: TestClient, db: Session, card: Settings, price: PlanPrice
) -> None:
    sign_in(client, db, email="buyer@example.com", verified=True)
    payment = _buy(client, price)

    cancelled = client.post(f"/api/v1/payments/{payment['id']}/cancel").json()
    again = client.post(f"/api/v1/payments/{payment['id']}/cancel")

    assert cancelled["status"] == "canceled"
    assert cancelled["card"] is None
    assert again.status_code == 409


def test_the_admin_pages_are_for_admins_only(client: TestClient, db: Session) -> None:
    assert client.get("/api/v1/admin/payments").status_code == 401
    sign_in(client, db, email="buyer@example.com", verified=True)

    response = client.get("/api/v1/admin/payments")

    assert response.status_code == 403
    assert response.json() == {"detail": "This page is for admins."}


def test_the_admin_confirms_a_transfer_and_the_buyer_gets_the_plan(
    client: TestClient, db: Session, card: Settings, price: PlanPrice, mailer: RecordingMailer
) -> None:
    buyer = sign_in(client, db, email="buyer@example.com", verified=True)
    payment = _buy(client, price)
    client.post(f"/api/v1/payments/{payment['id']}/claim", json={"sender_card_last4": "4321"})
    sign_in(client, db, email="admin@example.com", role=UserRole.ADMIN)
    mailer.sent.clear()

    waiting = client.get("/api/v1/admin/payments").json()
    by_amount = client.get("/api/v1/admin/payments", params={"amount": payment["amount"]}).json()
    confirmed = client.post(
        f"/api/v1/admin/payments/{payment['id']}/confirm", json={"reference": "778899"}
    )
    again = client.post(f"/api/v1/admin/payments/{payment['id']}/confirm", json={})

    assert [item["user_email"] for item in waiting] == ["buyer@example.com"]
    assert waiting[0]["sender_card_last4"] == "4321"
    assert [item["id"] for item in by_amount] == [payment["id"]]
    assert confirmed.status_code == 200
    assert confirmed.json()["status"] == "paid"
    assert confirmed.json()["reference_id"] == "778899"
    assert again.status_code == 409
    assert "raman" in access.access_for(db, buyer).features
    [email] = mailer.sent
    assert email.to == "buyer@example.com"
    assert email.subject == "Your payment for Animated Chart Studio is confirmed"
    assert client.get("/api/v1/admin/payments").json() == []


def test_the_admin_turns_down_a_transfer_that_did_not_arrive(
    client: TestClient, db: Session, card: Settings, price: PlanPrice
) -> None:
    buyer = sign_in(client, db, email="buyer@example.com", verified=True)
    payment = _buy(client, price)
    sign_in(client, db, email="admin@example.com", role=UserRole.ADMIN)

    response = client.post(f"/api/v1/admin/payments/{payment['id']}/reject")

    assert response.status_code == 200
    assert response.json()["status"] == "failed"
    assert "raman" not in access.access_for(db, buyer).features
    assert client.post(f"/api/v1/admin/payments/{payment['id']}/reject").status_code == 409


def test_an_unknown_payment_is_not_found_by_the_admin(client: TestClient, db: Session) -> None:
    sign_in(client, db, email="admin@example.com", role=UserRole.ADMIN)

    response = client.post(
        "/api/v1/admin/payments/00000000-0000-4000-8000-000000000000/confirm", json={}
    )

    assert response.status_code == 404


def test_the_buyer_reads_one_payment_and_cannot_claim_a_cancelled_one(
    client: TestClient, db: Session, card: Settings, price: PlanPrice
) -> None:
    sign_in(client, db, email="buyer@example.com", verified=True)
    payment = _buy(client, price)

    read = client.get(f"/api/v1/payments/{payment['id']}").json()
    client.post(f"/api/v1/payments/{payment['id']}/cancel")
    claim = client.post(f"/api/v1/payments/{payment['id']}/claim", json={})

    assert read["amount"] == payment["amount"]
    assert claim.status_code == 409
    assert claim.json() == {"detail": "This payment is no longer waiting."}
