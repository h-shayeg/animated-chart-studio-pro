"""The rules the tables enforce: unique addresses, valid values, times in UTC and what happens to
dependent rows when a row is deleted."""

import uuid
from datetime import UTC, datetime, timedelta, timezone

import pytest
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError, StatementError
from sqlalchemy.orm import Session

from chart_studio_api.db.models import (
    Analysis,
    AuthSession,
    Dataset,
    Locale,
    Payment,
    PaymentStatus,
    Plan,
    PlanPrice,
    Project,
    Subscription,
    SubscriptionSource,
    SubscriptionStatus,
    User,
    UserRole,
)

pytestmark = pytest.mark.db

NOW = datetime(2026, 12, 6, 8, 0, tzinfo=UTC)


def _user(db: Session, email: str = "hadi@example.com") -> User:
    user = User(email=email, password_hash="not-a-real-hash")
    db.add(user)
    db.flush()
    return user


def _plan(db: Session, code: str = "pro") -> Plan:
    return db.scalars(select(Plan).where(Plan.code == code)).one()


def _price(db: Session, amount: int = 5_000_000) -> PlanPrice:
    price = PlanPrice(plan=_plan(db), period_days=30, amount=amount)
    db.add(price)
    db.flush()
    return price


def _count(db: Session, model: type[object]) -> int:
    return db.scalar(select(func.count()).select_from(model)) or 0


def test_a_new_user_gets_the_defaults(db: Session) -> None:
    user = _user(db)
    db.expire_all()
    loaded = db.get_one(User, user.id)

    assert isinstance(loaded.id, uuid.UUID)
    assert loaded.role is UserRole.USER
    assert loaded.locale is Locale.FA
    assert loaded.is_active
    assert loaded.email_verified_at is None
    assert loaded.created_at.tzinfo is not None
    assert loaded.created_at.utcoffset() == timedelta(0)


def test_the_email_is_kept_in_lower_case_and_used_once(db: Session) -> None:
    user = _user(db, "  Hadi@Example.COM ")

    assert user.email == "hadi@example.com"
    with pytest.raises(IntegrityError):
        _user(db, "HADI@example.com")


def test_a_value_outside_the_list_is_refused(db: Session) -> None:
    db.add(User(email="a@example.com", password_hash="x", role="owner"))

    with pytest.raises((StatementError, LookupError)):
        db.flush()


def test_a_time_without_a_time_zone_is_refused(db: Session) -> None:
    user = _user(db)
    db.add(AuthSession(user=user, token_hash="a" * 64, expires_at=datetime(2027, 1, 1)))

    with pytest.raises(StatementError, match="time zone"):
        db.flush()


def test_times_come_back_in_utc(db: Session) -> None:
    tehran = timezone(timedelta(hours=3, minutes=30))
    session = AuthSession(
        user=_user(db), token_hash="b" * 64, expires_at=datetime(2026, 12, 6, 11, 30, tzinfo=tehran)
    )
    db.add(session)
    db.flush()
    db.expire_all()

    expires_at = db.get_one(AuthSession, session.id).expires_at
    assert expires_at == NOW
    assert expires_at.utcoffset() == timedelta(0)


def test_updated_at_moves_when_a_row_changes(db: Session) -> None:
    user = _user(db)
    user.updated_at = NOW - timedelta(days=1)
    db.flush()

    user.display_name = "Hadi"
    db.flush()

    assert user.updated_at > NOW - timedelta(days=1)


def test_a_price_must_be_more_than_nothing(db: Session) -> None:
    with pytest.raises(IntegrityError):
        _price(db, amount=0)


def test_a_plan_has_one_price_per_period_and_currency(db: Session) -> None:
    _price(db)

    with pytest.raises(IntegrityError):
        _price(db)


def test_a_subscription_must_end_after_it_starts(db: Session) -> None:
    db.add(
        Subscription(
            user=_user(db),
            plan=_plan(db),
            source=SubscriptionSource.ADMIN,
            starts_at=NOW,
            ends_at=NOW,
        )
    )

    with pytest.raises(IntegrityError):
        db.flush()


def test_a_subscription_starts_active(db: Session) -> None:
    subscription = Subscription(
        user=_user(db),
        plan=_plan(db),
        source=SubscriptionSource.TRIAL,
        starts_at=NOW,
        ends_at=NOW + timedelta(days=7),
    )
    db.add(subscription)
    db.flush()

    assert subscription.status is SubscriptionStatus.ACTIVE


def test_deleting_a_user_deletes_their_sessions_and_saved_work(db: Session) -> None:
    user = _user(db)
    project = Project(user=user, name="Catalysts")
    dataset = Dataset(
        project=project,
        filename="pattern.xy",
        size_bytes=1024,
        sha256="c" * 64,
        storage_key="datasets/one",
        has_header=False,
        row_count=3000,
        columns=[{"name": "Column 1", "kind": "numeric", "missing": 0}],
    )
    db.add_all(
        [
            AuthSession(user=user, token_hash="d" * 64, expires_at=NOW + timedelta(days=30)),
            project,
            dataset,
            Analysis(project=project, dataset=dataset, tool="xrd", name="First", settings={}),
        ]
    )
    db.flush()

    db.delete(user)
    db.flush()
    db.expunge_all()

    for model in (User, AuthSession, Project, Dataset, Analysis):
        assert _count(db, model) == 0, model.__name__


def test_a_user_who_has_paid_cannot_be_deleted(db: Session) -> None:
    user = _user(db)
    price = _price(db)
    db.add(
        Payment(
            user=user,
            price=price,
            amount=price.amount,
            currency=price.currency,
            provider="zarinpal",
            authority="A0000000000000000000000000000123456789",
        )
    )
    db.flush()
    db.expunge_all()

    db.delete(db.get_one(User, user.id))

    with pytest.raises(IntegrityError):
        db.flush()


def test_a_payment_starts_pending_and_keeps_the_gateway_answer(db: Session) -> None:
    price = _price(db)
    payment = Payment(
        user=_user(db),
        price=price,
        amount=price.amount,
        currency=price.currency,
        provider="zarinpal",
        provider_payload={"code": 100, "card_pan": "6037-99**-****-1234"},
    )
    db.add(payment)
    db.flush()
    db.expire_all()

    loaded = db.get_one(Payment, payment.id)
    assert loaded.status is PaymentStatus.PENDING
    assert loaded.provider_payload == {"code": 100, "card_pan": "6037-99**-****-1234"}


def test_an_analysis_stays_when_its_file_is_deleted(db: Session) -> None:
    project = Project(user=_user(db), name="Catalysts")
    dataset = Dataset(
        project=project,
        filename="spectrum.txt",
        size_bytes=10,
        sha256="e" * 64,
        storage_key="datasets/two",
        has_header=True,
        row_count=20,
        columns=[],
    )
    analysis = Analysis(
        project=project,
        dataset=dataset,
        tool="raman",
        name="Bands",
        settings={"laser_wavelength": 532},
        result={"peaks": []},
    )
    db.add_all([project, dataset, analysis])
    db.flush()

    db.delete(dataset)
    db.flush()
    db.expire_all()

    loaded = db.get_one(Analysis, analysis.id)
    assert loaded.dataset_id is None
    assert loaded.settings == {"laser_wavelength": 532}


def test_an_analysis_must_name_a_known_tool(db: Session) -> None:
    project = Project(user=_user(db), name="Catalysts")
    db.add_all([project, Analysis(project=project, tool="nope", name="x", settings={})])

    with pytest.raises(IntegrityError):
        db.flush()


def test_a_plan_that_someone_holds_cannot_be_deleted(db: Session) -> None:
    plan = _plan(db, "free")
    db.add(
        Subscription(
            user=_user(db),
            plan=plan,
            source=SubscriptionSource.ADMIN,
            starts_at=NOW,
            ends_at=NOW + timedelta(days=1),
        )
    )
    db.flush()
    db.expunge_all()

    db.delete(db.get_one(Plan, plan.id))

    with pytest.raises(IntegrityError):
        db.flush()
