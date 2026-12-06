"""Sending email, and the messages themselves."""

from datetime import UTC, datetime
from email.message import EmailMessage
from typing import Any, ClassVar

import pytest

from chart_studio_api.config import get_settings
from chart_studio_api.db.models import Locale, Plan, User
from chart_studio_api.services import emails, mail
from chart_studio_api.services.mail import ConsoleMailer, Email, SmtpMailer, get_mailer

MESSAGE = Email(to="hadi@example.com", subject="Hello", text="A link: https://example.com/x")


class FakeSmtp:
    """Stands in for smtplib.SMTP and SMTP_SSL and writes down what it was asked to do."""

    made: ClassVar[list[FakeSmtp]] = []

    def __init__(self, host: str, port: int, **options: Any) -> None:
        self.host = host
        self.port = port
        self.options = options
        self.calls: list[str] = []
        self.sent: list[EmailMessage] = []
        FakeSmtp.made.append(self)

    def __enter__(self) -> FakeSmtp:
        return self

    def __exit__(self, *_: object) -> None:
        self.calls.append("quit")

    def starttls(self, **_: Any) -> None:
        self.calls.append("starttls")

    def login(self, username: str, password: str) -> None:
        self.calls.append(f"login {username}:{password}")

    def send_message(self, message: EmailMessage) -> None:
        self.calls.append("send")
        self.sent.append(message)


@pytest.fixture
def fake_smtp(monkeypatch: pytest.MonkeyPatch) -> type[FakeSmtp]:
    FakeSmtp.made = []
    monkeypatch.setattr(mail.smtplib, "SMTP", FakeSmtp)
    monkeypatch.setattr(mail.smtplib, "SMTP_SSL", FakeSmtp)
    return FakeSmtp


def _mailer(security: str, username: str | None = "site") -> SmtpMailer:
    return SmtpMailer(
        host="mail.example.com",
        port=587,
        security=security,  # type: ignore[arg-type]
        username=username,
        password="secret",
        sender="Studio <no-reply@example.com>",
    )


def test_the_console_mailer_prints_the_message(capsys: pytest.CaptureFixture[str]) -> None:
    ConsoleMailer().send(MESSAGE)

    printed = capsys.readouterr().err
    assert "email to hadi@example.com" in printed
    assert "Subject: Hello" in printed
    assert "https://example.com/x" in printed


def test_smtp_with_starttls_signs_in_and_sends(fake_smtp: type[FakeSmtp]) -> None:
    _mailer("starttls").send(MESSAGE)

    [server] = fake_smtp.made
    assert (server.host, server.port) == ("mail.example.com", 587)
    assert server.calls == ["starttls", "login site:secret", "send", "quit"]
    [message] = server.sent
    assert message["From"] == "Studio <no-reply@example.com>"
    assert message["To"] == "hadi@example.com"
    assert message["Subject"] == "Hello"
    assert "https://example.com/x" in message.get_content()


def test_smtp_over_ssl_does_not_start_tls_again(fake_smtp: type[FakeSmtp]) -> None:
    _mailer("ssl").send(MESSAGE)

    [server] = fake_smtp.made
    assert "context" in server.options
    assert server.calls == ["login site:secret", "send", "quit"]


def test_smtp_without_an_account_sends_without_signing_in(fake_smtp: type[FakeSmtp]) -> None:
    _mailer("none", username=None).send(MESSAGE)

    assert fake_smtp.made[0].calls == ["send", "quit"]


def test_the_mailer_follows_the_settings(monkeypatch: pytest.MonkeyPatch) -> None:
    get_settings.cache_clear()
    get_mailer.cache_clear()
    try:
        assert isinstance(get_mailer(), ConsoleMailer)

        monkeypatch.setenv("CHART_STUDIO_MAIL_BACKEND", "smtp")
        monkeypatch.setenv("CHART_STUDIO_SMTP_HOST", "smtp.example.com")
        monkeypatch.setenv("CHART_STUDIO_SMTP_SECURITY", "ssl")
        monkeypatch.setenv("CHART_STUDIO_SMTP_PORT", "465")
        monkeypatch.setenv("CHART_STUDIO_SMTP_USERNAME", "site")
        monkeypatch.setenv("CHART_STUDIO_SMTP_PASSWORD", "secret")
        get_settings.cache_clear()
        get_mailer.cache_clear()
        smtp = get_mailer()

        assert isinstance(smtp, SmtpMailer)
        assert (smtp.host, smtp.port, smtp.security) == ("smtp.example.com", 465, "ssl")
        assert (smtp.username, smtp.password) == ("site", "secret")
    finally:
        get_settings.cache_clear()
        get_mailer.cache_clear()


def _user(locale: Locale, name: str | None = None) -> User:
    return User(
        email="hadi@example.com",
        password_hash="x",
        display_name=name,
        locale=locale,
        created_at=datetime(2026, 12, 6, tzinfo=UTC),
    )


def test_the_confirmation_email_in_english() -> None:
    message = emails.verification_email(_user(Locale.EN, "Hadi"), "https://site/verify?t=1", 48)

    assert message.to == "hadi@example.com"
    assert message.subject == "Confirm your email for Animated Chart Studio"
    assert message.text.startswith("Hello Hadi,")
    assert "https://site/verify?t=1" in message.text
    assert "48 hours" in message.text


def test_the_confirmation_email_in_persian_without_a_name() -> None:
    message = emails.verification_email(_user(Locale.FA), "https://site/verify?t=1", 48)

    assert message.subject == "تأیید ایمیل در استودیوی نمودار متحرک"
    assert message.text.startswith("سلام،")
    assert "48 ساعت" in message.text


def test_the_new_password_email_in_both_languages() -> None:
    english = emails.reset_password_email(_user(Locale.EN), "https://site/reset?t=1", 60)
    persian = emails.reset_password_email(_user(Locale.FA, "هادی"), "https://site/reset?t=1", 60)

    assert "60 minutes" in english.text
    assert english.subject == "Choose a new password for Animated Chart Studio"
    assert persian.text.startswith("سلام هادی،")
    assert "60 دقیقه" in persian.text
    assert "https://site/reset?t=1" in persian.text


def test_the_payment_emails() -> None:
    plan = Plan(code="pro", name_en="Professional", name_fa="حرفه‌ای")
    until = datetime(2027, 1, 5, tzinfo=UTC)

    persian = emails.payment_confirmed_email(
        _user(Locale.FA, "هادی"), plan, until, "https://site/account"
    )
    english = emails.payment_confirmed_email(_user(Locale.EN), plan, until, "https://site/account")

    assert persian.subject == "پرداخت شما در استودیوی نمودار متحرک تأیید شد"
    assert "پلن «حرفه‌ای» تا 2027-01-05" in persian.text
    assert "The Professional plan is active until 2027-01-05." in english.text
    assert "https://site/account" in english.text
