"""The chart-studio-admin command."""

import os
import time
import uuid
from io import StringIO
from pathlib import Path

import pytest
from sqlalchemy import select
from sqlalchemy.orm import Session

from chart_studio_api import cli
from chart_studio_api.config import get_settings
from chart_studio_api.db.models import AuditEvent, Locale, User, UserRole
from chart_studio_api.services import access, accounts, payments, workspace
from chart_studio_api.services.storage import LocalFileStore, dataset_key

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


def _run(db: Session, *argv: str, store: LocalFileStore | None = None) -> str:
    out = StringIO()
    cli.run(argv, db, out, store)
    return out.getvalue()


def test_show_tells_what_an_account_may_use(db: Session, user: User) -> None:
    printed = _run(db, "show", "HADI@example.com")

    assert printed == (
        "hadi@example.com (user): plan free; may use chart, xrd\n"
        "  saved work: 0 of 3 project(s), 0.0 MB of 50.0 MB\n"
    )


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
            "A period must be from 1 to 3660 days long.",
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


def test_price_set_list_and_off(db: Session) -> None:
    printed = _run(db, "price", "set", "pro", "30", "500000")

    assert "pro (Professional):" in printed
    assert "30 days: 5,000,000 rials (500,000 toman), on sale" in printed
    assert "free (Free): no prices" in printed

    _run(db, "price", "set", "pro", "30", "450000")
    printed = _run(db, "price", "off", "pro", "30")

    assert "30 days: 4,500,000 rials (450,000 toman), off" in printed
    actions = [event.action for event in db.scalars(select(AuditEvent))]
    assert actions == ["price.set", "price.set", "price.off"]


@pytest.mark.parametrize(
    ("argv", "message"),
    [
        (["price", "set", "gold", "30", "1000"], "There is no plan with the code gold."),
        (["price", "set", "pro", "0", "1000"], "A period must be from 1 to 3660 days long."),
        (["price", "set", "pro", "30", "0"], "A price must be more than nothing."),
        (["price", "off", "pro", "365"], "pro has no price for 365 days."),
        (["confirm", "abc"], "abc is not an amount in rials."),
        (["confirm", "1,234,560"], "No card transfer asked for 1,234,560 rials"),
    ],
)
def test_price_and_payment_mistakes_are_explained(
    db: Session, argv: list[str], message: str
) -> None:
    with pytest.raises(cli.CommandError, match=message):
        _run(db, *argv)


def test_waiting_transfers_are_listed_and_confirmed_by_amount(db: Session, user: User) -> None:
    user.email_verified_at = user.created_at
    _run(db, "price", "set", "pro", "30", "500000")
    plan = access.find_plan(db, "pro")
    assert plan is not None
    payment = payments.open_card_payment(db, user, plan.prices[0], hours=24)
    db.commit()

    assert _run(db, "payments").startswith(f"{payment.amount:,} rials")
    printed = _run(db, "confirm", f"{payment.amount:,}", "--reference", "778899")

    assert f"Confirmed {payment.amount:,} rials" in printed
    assert "plan pro until" in printed
    assert payment.reference_id == "778899"
    assert _run(db, "payments") == "No card transfers are waiting.\n"


def test_confirming_an_amount_twice_is_explained(db: Session, user: User) -> None:
    user.email_verified_at = user.created_at
    _run(db, "price", "set", "pro", "30", "500000")
    plan = access.find_plan(db, "pro")
    assert plan is not None
    payment = payments.open_card_payment(db, user, plan.prices[0], hours=24)
    db.commit()
    _run(db, "confirm", str(payment.amount))

    with pytest.raises(cli.CommandError, match=r"This payment is already confirmed\."):
        _run(db, "confirm", str(payment.amount))


def test_show_counts_saved_work_without_limits_for_an_admin(db: Session, user: User) -> None:
    user.role = UserRole.ADMIN
    workspace.create_project(db, user, name="Catalysts", description=None)

    printed = _run(db, "show", "hadi@example.com")

    assert "  saved work: 1 project(s), 0.0 MB\n" in printed


def _saved_file(db: Session, store: LocalFileStore, user: User, size: int) -> str:
    project = workspace.create_project(db, user, name=f"Project {size}", description=None)
    dataset, _ = workspace.add_dataset(
        db,
        store,
        user,
        project,
        filename="pattern.csv",
        content_type=None,
        content=b"a" * size,
        has_header=True,
        row_count=1,
        columns=[],
    )
    return dataset.storage_key


def test_storage_reports_saved_files_and_leftovers(
    db: Session, user: User, store: LocalFileStore
) -> None:
    user.role = UserRole.ADMIN
    _saved_file(db, store, user, 1024 * 1024)
    missing = _saved_file(db, store, user, 10)
    store.delete(missing)
    store.put(dataset_key(uuid.uuid4()), b"left over")

    printed = _run(db, "storage", store=store)

    assert printed == (
        "Saved files: 2 (1.0 MB)\n"
        "Saved analyses: 0 (0.0 MB), in the database\n"
        "Files no saved work uses: 1 (0.0 MB)\n"
        "Saved files missing from the store: 1\n"
        f"  missing: {missing}\n"
    )
    assert len(list(store.files())) == 2


def test_storage_clean_removes_old_leftovers_only(
    db: Session, user: User, store: LocalFileStore
) -> None:
    kept = _saved_file(db, store, user, 10)
    old = dataset_key(uuid.uuid4())
    new = dataset_key(uuid.uuid4())
    store.put(old, b"old")
    store.put(new, b"new")
    two_hours_ago = time.time() - 2 * 60 * 60
    os.utime(store.root / old, (two_hours_ago, two_hours_ago))

    printed = _run(db, "storage", "--clean", store=store)

    assert printed.endswith("Removed 1 file(s); 1 newer one(s) kept.\n")
    assert sorted(item.key for item in store.files()) == sorted([kept, new])


def test_storage_uses_the_folder_in_the_settings(
    db: Session, monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    monkeypatch.setenv("CHART_STUDIO_STORAGE_DIR", str(tmp_path / "files"))
    get_settings.cache_clear()
    try:
        printed = _run(db, "storage")
    finally:
        get_settings.cache_clear()

    assert printed.startswith("Saved files: 0 (0.0 MB)\n")
