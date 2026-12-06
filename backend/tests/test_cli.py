"""The chart-studio-admin command."""

from io import StringIO

import pytest
from sqlalchemy import select
from sqlalchemy.orm import Session

from chart_studio_api import cli
from chart_studio_api.db.models import AuditEvent, Locale, User, UserRole
from chart_studio_api.services import access, accounts

pytestmark = pytest.mark.db


@pytest.fixture
def user(db: Session) -> User:
    return accounts.register(
        db,
        email="hadi@example.com",
        password="correct horse battery",
        display_name=None,
        locale=Locale.EN,
    )


def _run(db: Session, *argv: str) -> str:
    out = StringIO()
    cli.run(argv, db, out)
    return out.getvalue()


def test_show_tells_what_an_account_may_use(db: Session, user: User) -> None:
    printed = _run(db, "show", "HADI@example.com")

    assert printed == "hadi@example.com (user): plan free; may use chart, xrd\n"


def test_grant_adds_a_period_and_writes_it_down(db: Session, user: User) -> None:
    printed = _run(db, "grant", "hadi@example.com", "pro", "--days", "30")

    assert "hadi@example.com: pro from " in printed
    assert "plan pro until " in printed
    assert "raman" in access.access_for(db, user).features
    event = db.scalars(select(AuditEvent)).one()
    assert event.action == "subscription.granted"
    assert event.target_id == str(user.id)
    assert event.details == {"source": "command line", "plan": "pro", "days": 30}


def test_revoke_takes_the_periods_back(db: Session, user: User) -> None:
    _run(db, "grant", "hadi@example.com", "pro", "--days", "30")

    printed = _run(db, "revoke", "hadi@example.com", "pro")

    assert "1 period(s) of pro taken back" in printed
    assert "raman" not in access.access_for(db, user).features


def test_role_makes_an_admin(db: Session, user: User) -> None:
    printed = _run(db, "role", "hadi@example.com", "admin")

    assert user.role is UserRole.ADMIN
    assert "(admin)" in printed
    assert "raman" in printed


@pytest.mark.parametrize(
    ("argv", "message"),
    [
        (
            ["show", "nobody@example.com"],
            "There is no account with the address nobody@example.com.",
        ),
        (
            ["grant", "hadi@example.com", "gold", "--days", "30"],
            "There is no plan with the code gold.",
        ),
        (
            ["grant", "hadi@example.com", "pro", "--days", "0"],
            "A period must be at least one day long.",
        ),
    ],
)
def test_mistakes_are_explained(db: Session, user: User, argv: list[str], message: str) -> None:
    with pytest.raises(cli.CommandError, match=message):
        _run(db, *argv)


def test_main_reports_a_mistake_and_exits_with_1(
    db: Session, user: User, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    connection = db.connection()
    monkeypatch.setattr(cli, "get_engine", lambda: connection)

    assert cli.main(["show", "nobody@example.com"]) == 1
    assert cli.main(["show", "hadi@example.com"]) == 0
    captured = capsys.readouterr()
    assert "error: There is no account" in captured.err
    assert "plan free" in captured.out
