"""The account endpoints, as the page uses them."""

from datetime import UTC, datetime, timedelta
from typing import TYPE_CHECKING

import httpx
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from chart_studio_api.config import get_settings
from chart_studio_api.db.models import AuthSession
from chart_studio_api.main import app

if TYPE_CHECKING:
    from conftest import RecordingMailer

pytestmark = pytest.mark.db

AUTH = "/api/v1/auth"
PASSWORD = "correct horse battery"
NEW_PASSWORD = "a brand new passphrase"
COOKIE = get_settings().session_cookie_name


def _register(
    client: TestClient, email: str = "hadi@example.com", **extra: object
) -> httpx.Response:
    return client.post(f"{AUTH}/register", json={"email": email, "password": PASSWORD, **extra})


def _login(
    client: TestClient, email: str = "hadi@example.com", password: str = PASSWORD
) -> httpx.Response:
    return client.post(f"{AUTH}/login", json={"email": email, "password": password})


def _me(client: TestClient) -> httpx.Response:
    return client.get(f"{AUTH}/me")


def _use_cookie(client: TestClient, token: str) -> None:
    """Sends an old copy of the session cookie from now on, instead of the current one."""
    client.cookies.clear()
    client.cookies.set(COOKIE, token)


def test_signing_up_makes_an_account_and_signs_it_in(client: TestClient) -> None:
    response = _register(client, email=" Hadi@Example.com ", display_name=" Hadi ", locale="en")

    assert response.status_code == 201
    body = response.json()
    assert body["email"] == "hadi@example.com"
    assert body["display_name"] == "Hadi"
    assert body["locale"] == "en"
    assert body["role"] == "user"
    assert body["email_verified"] is False
    cookie = response.headers["set-cookie"]
    assert cookie.startswith(f"{COOKIE}=")
    assert "HttpOnly" in cookie
    assert "SameSite=lax" in cookie
    assert "Max-Age=2592000" in cookie
    assert _me(client).json()["email"] == "hadi@example.com"


def test_signing_up_sends_a_confirmation_link_in_the_account_language(
    client: TestClient, mailer: RecordingMailer
) -> None:
    _register(client, display_name="هادی", locale="fa")

    [email] = mailer.sent
    assert email.to == "hadi@example.com"
    assert "تأیید" in email.subject
    assert "سلام هادی،" in email.text
    assert f"{get_settings().public_url}/verify-email?token=" in email.text


def test_an_address_can_have_only_one_account(client: TestClient) -> None:
    _register(client)
    client.cookies.clear()

    response = _register(client, email="HADI@example.com")

    assert response.status_code == 409
    assert response.json() == {"detail": "An account with this email address already exists."}


@pytest.mark.parametrize(
    "change",
    [
        {"password": "short"},
        {"password": "x" * 129},
        {"email": "not-an-address"},
        {"display_name": "x" * 101},
        {"locale": "de"},
    ],
)
def test_signing_up_checks_what_is_sent(client: TestClient, change: dict[str, str]) -> None:
    body = {"email": "hadi@example.com", "password": PASSWORD, **change}

    assert client.post(f"{AUTH}/register", json=body).status_code == 422


def test_signing_in_with_the_right_password(client: TestClient) -> None:
    _register(client)
    client.post(f"{AUTH}/logout")

    response = _login(client, email="HADI@example.com")

    assert response.status_code == 200
    assert response.json()["email"] == "hadi@example.com"
    assert _me(client).status_code == 200


def test_signing_in_again_ends_the_earlier_session(client: TestClient) -> None:
    _register(client)
    first = client.cookies[COOKIE]

    _login(client)
    _use_cookie(client, first)

    assert _me(client).status_code == 401


def test_a_wrong_password_and_an_unknown_address_get_the_same_answer(client: TestClient) -> None:
    _register(client)
    client.post(f"{AUTH}/logout")

    wrong = _login(client, password="not the password")
    unknown = _login(client, email="nobody@example.com")

    assert wrong.status_code == unknown.status_code == 401
    assert (
        wrong.json() == unknown.json() == {"detail": "The email address or the password is wrong."}
    )


def test_signing_in_is_limited(client: TestClient) -> None:
    _register(client)
    client.post(f"{AUTH}/logout")

    answers = [_login(client, password="guess").status_code for _ in range(10)]
    blocked = _login(client)

    assert answers == [401] * 10
    assert blocked.status_code == 429
    assert blocked.headers["retry-after"] == "900"


def test_without_a_session_the_page_is_told_to_sign_in(client: TestClient) -> None:
    response = _me(client)

    assert response.status_code == 401
    assert response.json() == {"detail": "Sign in to continue."}


def test_a_made_up_cookie_is_not_a_session(client: TestClient) -> None:
    _use_cookie(client, "made-up-token")

    assert _me(client).status_code == 401


def test_signing_out_ends_the_session(client: TestClient) -> None:
    _register(client)
    token = client.cookies[COOKIE]

    response = client.post(f"{AUTH}/logout")
    # A copy of the cookie kept from before signing out.
    _use_cookie(client, token)

    assert response.status_code == 204
    assert "Max-Age=0" in response.headers["set-cookie"]
    assert _me(client).status_code == 401


def test_a_session_in_use_records_when_it_was_last_seen(client: TestClient, db: Session) -> None:
    _register(client)
    session = db.scalars(select(AuthSession)).one()
    an_hour_ago = datetime.now(UTC) - timedelta(hours=1)
    session.last_seen_at = an_hour_ago
    db.commit()

    _me(client)
    db.refresh(session)

    assert session.last_seen_at > an_hour_ago + timedelta(minutes=50)


def test_signing_out_without_a_session_does_no_harm(client: TestClient) -> None:
    assert client.post(f"{AUTH}/logout").status_code == 204


def test_the_profile_can_be_changed(client: TestClient) -> None:
    _register(client, display_name="Hadi", locale="fa")

    language = client.patch(f"{AUTH}/me", json={"locale": "en"}).json()
    cleared = client.patch(f"{AUTH}/me", json={"display_name": "   "}).json()

    assert language["locale"] == "en"
    assert language["display_name"] == "Hadi"
    assert cleared["display_name"] is None
    assert cleared["locale"] == "en"


def test_changing_the_password_signs_out_the_other_browsers(client: TestClient) -> None:
    _register(client)
    with TestClient(app) as other:
        _login(other)

        response = client.post(
            f"{AUTH}/password", json={"current_password": PASSWORD, "new_password": NEW_PASSWORD}
        )

        assert response.status_code == 204
        assert _me(client).status_code == 200
        assert _me(other).status_code == 401
    client.post(f"{AUTH}/logout")
    assert _login(client).status_code == 401
    assert _login(client, password=NEW_PASSWORD).status_code == 200


def test_changing_the_password_needs_the_current_one(client: TestClient) -> None:
    _register(client)

    response = client.post(
        f"{AUTH}/password", json={"current_password": "wrong", "new_password": NEW_PASSWORD}
    )

    assert response.status_code == 400
    assert response.json() == {"detail": "The current password is wrong."}


def test_confirming_the_email_address(client: TestClient, mailer: RecordingMailer) -> None:
    _register(client)
    token = mailer.link_token("verify-email")

    first = client.post(f"{AUTH}/verify-email", json={"token": token})
    again = client.post(f"{AUTH}/verify-email", json={"token": token})

    assert first.status_code == 200
    assert first.json()["email_verified"] is True
    assert _me(client).json()["email_verified"] is True
    assert again.status_code == 400


def test_a_new_confirmation_link_replaces_the_old_one(
    client: TestClient, mailer: RecordingMailer
) -> None:
    _register(client)
    old = mailer.link_token("verify-email")

    resent = client.post(f"{AUTH}/verify-email/resend")
    new = mailer.link_token("verify-email")

    assert resent.status_code == 202
    assert client.post(f"{AUTH}/verify-email", json={"token": old}).status_code == 400
    assert client.post(f"{AUTH}/verify-email", json={"token": new}).status_code == 200
    assert client.post(f"{AUTH}/verify-email/resend").status_code == 409


def test_a_confirmation_link_needs_a_signed_in_user_to_resend(client: TestClient) -> None:
    assert client.post(f"{AUTH}/verify-email/resend").status_code == 401


def test_choosing_a_new_password_from_an_emailed_link(
    client: TestClient, mailer: RecordingMailer
) -> None:
    _register(client)
    client.post(f"{AUTH}/logout")

    asked = client.post(f"{AUTH}/password/forgot", json={"email": "HADI@example.com"})
    token = mailer.link_token("reset-password")
    reset = client.post(
        f"{AUTH}/password/reset", json={"token": token, "new_password": NEW_PASSWORD}
    )

    assert asked.status_code == 202
    assert reset.status_code == 204
    assert _login(client).status_code == 401
    signed_in = _login(client, password=NEW_PASSWORD)
    assert signed_in.status_code == 200
    # Opening the link proved the address, so it counts as confirmed.
    assert signed_in.json()["email_verified"] is True
    again = client.post(
        f"{AUTH}/password/reset", json={"token": token, "new_password": "yet another one"}
    )
    assert again.status_code == 400


def test_asking_for_a_new_password_does_not_say_who_has_an_account(
    client: TestClient, mailer: RecordingMailer
) -> None:
    _register(client)
    mailer.sent.clear()

    known = client.post(f"{AUTH}/password/forgot", json={"email": "hadi@example.com"})
    unknown = client.post(f"{AUTH}/password/forgot", json={"email": "nobody@example.com"})

    assert known.status_code == unknown.status_code == 202
    assert known.json() == unknown.json()
    assert [email.to for email in mailer.sent] == ["hadi@example.com"]


def test_a_new_password_signs_out_every_browser(
    client: TestClient, mailer: RecordingMailer
) -> None:
    _register(client)
    token = client.cookies[COOKIE]
    client.post(f"{AUTH}/password/forgot", json={"email": "hadi@example.com"})

    client.post(
        f"{AUTH}/password/reset",
        json={"token": mailer.link_token("reset-password"), "new_password": NEW_PASSWORD},
    )
    _use_cookie(client, token)

    assert _me(client).status_code == 401


def test_emails_sent_on_request_are_limited(client: TestClient) -> None:
    answers = [
        client.post(f"{AUTH}/password/forgot", json={"email": "hadi@example.com"}).status_code
        for _ in range(4)
    ]

    assert answers == [202, 202, 202, 429]


def test_requests_from_another_site_are_refused(client: TestClient) -> None:
    body = {"email": "hadi@example.com", "password": PASSWORD}

    foreign = client.post(f"{AUTH}/register", json=body, headers={"Origin": "https://evil.example"})
    reading = client.get(f"{AUTH}/me", headers={"Origin": "https://evil.example"})
    own = client.post(f"{AUTH}/register", json=body, headers={"Origin": "http://testserver"})

    assert foreign.status_code == 403
    assert foreign.json() == {"detail": "This request came from another site."}
    # Reading is not refused: another site cannot see the answer anyway.
    assert reading.status_code == 401
    assert own.status_code == 201


def test_requests_through_a_proxy_that_says_where_they_came_from_are_accepted(
    client: TestClient,
) -> None:
    response = client.post(
        f"{AUTH}/register",
        json={"email": "hadi@example.com", "password": PASSWORD},
        headers={"Origin": "http://127.0.0.1:5173", "X-Forwarded-Host": "127.0.0.1:5173"},
    )

    assert response.status_code == 201


def test_requests_from_the_public_address_are_accepted(client: TestClient) -> None:
    response = client.post(
        f"{AUTH}/register",
        json={"email": "hadi@example.com", "password": PASSWORD},
        headers={"Origin": get_settings().public_url},
    )

    assert response.status_code == 201
