"""chart-studio-admin: account, plan, price and payment chores from the command line.

    chart-studio-admin show EMAIL                     what the account may use
    chart-studio-admin grant EMAIL PLAN --days 30     add a period of a plan
    chart-studio-admin revoke EMAIL PLAN              take back the periods of a plan
    chart-studio-admin role EMAIL admin|user          make an account an admin, or not

    chart-studio-admin price list                     the prices of every plan
    chart-studio-admin price set PLAN DAYS TOMAN      sell DAYS days of PLAN for TOMAN tomans
    chart-studio-admin price off PLAN DAYS            stop selling that price

    chart-studio-admin payments                       the card transfers waiting for a look
    chart-studio-admin confirm RIALS [--reference X]  the transfer of RIALS rials has arrived

    chart-studio-admin storage                        the saved files, and any left over
    chart-studio-admin storage --clean                remove files that no saved work uses

    chart-studio-admin remind [--dry-run]             email those whose paid time ends soon
                                                      (a scheduler runs it once a day)

In Docker: docker compose exec backend chart-studio-admin payments
Every change to accounts, plans and payments is written to the audit log.
"""

import argparse
import sys
from collections.abc import Sequence
from datetime import timedelta
from typing import TextIO

from sqlalchemy import func, select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session, selectinload

from chart_studio_api.config import get_settings
from chart_studio_api.db.base import utc_now
from chart_studio_api.db.engine import get_engine
from chart_studio_api.db.models import (
    Analysis,
    Dataset,
    Plan,
    User,
    UserRole,
)
from chart_studio_api.db.schema import UPGRADE_HINT, schema_state
from chart_studio_api.services import access, accounts, admin, payments, reminders, workspace
from chart_studio_api.services.mail import Mailer, get_mailer
from chart_studio_api.services.storage import FileStore, get_file_store

RIALS_PER_TOMAN = payments.RIALS_PER_TOMAN
# A file without a row is left alone this long: it may be an upload whose row is not committed yet.
ORPHAN_GRACE = timedelta(hours=1)


class CommandError(Exception):
    """Something the person typed cannot be done; the message says why."""


def _parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="chart-studio-admin",
        description="Account, plan, price and payment chores for Animated Chart Studio.",
    )
    commands = parser.add_subparsers(dest="command", required=True)

    show = commands.add_parser("show", help="what an account may use")
    show.add_argument("email")

    grant = commands.add_parser("grant", help="add a period of a plan to an account")
    grant.add_argument("email")
    grant.add_argument("plan", help="the plan's code, such as pro")
    grant.add_argument("--days", type=int, required=True, help="the length of the period")

    revoke = commands.add_parser("revoke", help="take back the periods of a plan")
    revoke.add_argument("email")
    revoke.add_argument("plan")

    role = commands.add_parser("role", help="make an account an admin, or a user again")
    role.add_argument("email")
    role.add_argument("role", choices=[member.value for member in UserRole])

    price = commands.add_parser("price", help="list, set or stop the prices of plans")
    price_commands = price.add_subparsers(dest="price_command", required=True)
    price_commands.add_parser("list", help="the prices of every plan")
    price_set = price_commands.add_parser("set", help="sell a period of a plan for an amount")
    price_set.add_argument("plan")
    price_set.add_argument("days", type=int)
    price_set.add_argument("toman", type=int, help="the price in tomans")
    price_off = price_commands.add_parser("off", help="stop selling a price")
    price_off.add_argument("plan")
    price_off.add_argument("days", type=int)

    commands.add_parser("payments", help="the card transfers waiting for a look")

    confirm = commands.add_parser("confirm", help="a card transfer has arrived")
    confirm.add_argument("rials", help="the amount as the bank shows it, in rials; commas are fine")
    confirm.add_argument("--reference", help="the bank's tracking number of the deposit")

    remind = commands.add_parser("remind", help="email those whose paid time ends soon")
    remind.add_argument("--dry-run", action="store_true", help="only say who would be emailed")

    storage = commands.add_parser("storage", help="the saved files, and any left over")
    storage.add_argument(
        "--clean", action="store_true", help="remove stored files that no saved work uses"
    )
    return parser


def _user(db: Session, email: str) -> User:
    user = accounts.find_user(db, email)
    if user is None:
        raise CommandError(f"There is no account with the address {email}.")
    return user


def _money(rials: int) -> str:
    return f"{rials:,} rials ({rials // RIALS_PER_TOMAN:,} toman)"


def _megabytes(size_bytes: int) -> str:
    return f"{size_bytes / workspace.BYTES_PER_MB:.1f} MB"


def _show_access(db: Session, user: User, out: TextIO) -> None:
    result = access.access_for(db, user)
    plan_code = result.plan.code if result.plan else "none"
    until = f" until {result.ends_at:%Y-%m-%d %H:%M} UTC" if result.ends_at else ""
    out.write(
        f"{user.email} ({user.role.value}): plan {plan_code}{until}; "
        f"may use {', '.join(sorted(result.features)) or 'nothing'}\n"
    )
    usage = workspace.usage(db, user)
    projects = "" if usage.max_projects is None else f" of {usage.max_projects}"
    storage = (
        "" if usage.max_storage_bytes is None else f" of {_megabytes(usage.max_storage_bytes)}"
    )
    out.write(
        f"  saved work: {usage.projects}{projects} project(s), "
        f"{_megabytes(usage.storage_bytes)}{storage}\n"
    )


def _account_command(args: argparse.Namespace, db: Session, out: TextIO) -> None:
    user = _user(db, args.email)
    try:
        if args.command == "grant":
            period = admin.grant(db, user, args.plan, args.days, actor=None)
            db.commit()
            out.write(
                f"{user.email}: {args.plan} from {period.starts_at:%Y-%m-%d %H:%M} "
                f"to {period.ends_at:%Y-%m-%d %H:%M} UTC\n"
            )
        elif args.command == "revoke":
            taken = admin.revoke(db, user, args.plan, actor=None)
            db.commit()
            out.write(f"{user.email}: {taken} period(s) of {args.plan} taken back\n")
        elif args.command == "role":
            admin.set_role(db, user, UserRole(args.role), actor=None)
            db.commit()
            out.write(f"{user.email}: role is now {args.role}\n")
    except admin.AdminError as exc:
        raise CommandError(str(exc)) from exc
    _show_access(db, user, out)


def _price_command(args: argparse.Namespace, db: Session, out: TextIO) -> None:
    try:
        if args.price_command == "set":
            admin.set_price(db, args.plan, args.days, args.toman, actor=None)
            db.commit()
        elif args.price_command == "off":
            admin.price_off(db, args.plan, args.days, actor=None)
            db.commit()
    except admin.AdminError as exc:
        raise CommandError(str(exc)) from exc

    plans = db.scalars(
        select(Plan).order_by(Plan.sort_order).options(selectinload(Plan.prices))
    ).all()
    for plan in plans:
        prices = sorted(plan.prices, key=lambda item: item.period_days)
        out.write(f"{plan.code} ({plan.name_en}):{'' if prices else ' no prices'}\n")
        for item in prices:
            state = "on sale" if item.is_active else "off"
            out.write(f"  {item.period_days} days: {_money(item.amount)}, {state}\n")


def _payments_command(db: Session, out: TextIO) -> None:
    found = payments.waiting(db)
    db.commit()
    if not found:
        out.write("No card transfers are waiting.\n")
    for payment in found:
        claimed = (
            f"says sent {payment.claimed_at:%Y-%m-%d %H:%M} UTC"
            f" from a card ending {payment.sender_card_last4 or '????'}"
            if payment.claimed_at
            else "not sent yet"
        )
        out.write(
            f"{_money(payment.amount)}  {payment.user.email}  {payment.price.plan.code} "
            f"{payment.price.period_days} days  {claimed}\n"
        )


def _confirm_command(args: argparse.Namespace, db: Session, out: TextIO) -> None:
    digits = args.rials.replace(",", "").replace("٬", "").strip()
    if not digits.isdigit():
        raise CommandError(f"{args.rials} is not an amount in rials.")
    found = payments.find_by_amount(db, int(digits))
    if not found:
        raise CommandError(f"No card transfer asked for {_money(int(digits))} in the last days.")
    payment = found[0]
    try:
        payments.confirm(db, payment, actor=None, reference=args.reference)
    except payments.PaymentError as exc:
        raise CommandError(str(exc)) from exc
    db.commit()
    out.write(f"Confirmed {_money(payment.amount)} from {payment.user.email}.\n")
    _show_access(db, payment.user, out)


def _storage_command(args: argparse.Namespace, db: Session, store: FileStore, out: TextIO) -> None:
    rows: dict[str, int] = dict(db.execute(select(Dataset.storage_key, Dataset.size_bytes)).all())
    stored = {item.key: item for item in store.files()}
    analyses, analysis_bytes = db.execute(
        select(func.count(), func.coalesce(func.sum(Analysis.size_bytes), 0))
    ).one()
    orphans = [item for key, item in stored.items() if key not in rows]
    missing = sorted(key for key in rows if key not in stored)

    out.write(f"Saved files: {len(rows)} ({_megabytes(sum(rows.values()))})\n")
    out.write(f"Saved analyses: {analyses} ({_megabytes(int(analysis_bytes))}), in the database\n")
    out.write(
        f"Files no saved work uses: {len(orphans)} "
        f"({_megabytes(sum(item.size_bytes for item in orphans))})\n"
    )
    out.write(f"Saved files missing from the store: {len(missing)}\n")
    for key in missing:
        out.write(f"  missing: {key}\n")

    if args.clean:
        cutoff = utc_now() - ORPHAN_GRACE
        old = [item for item in orphans if item.modified_at < cutoff]
        for item in old:
            store.delete(item.key)
        out.write(f"Removed {len(old)} file(s); {len(orphans) - len(old)} newer one(s) kept.\n")


def _remind_command(args: argparse.Namespace, db: Session, mailer: Mailer, out: TextIO) -> None:
    settings = get_settings()
    found = reminders.send(
        db,
        mailer,
        days=settings.remind_days,
        pricing_link=f"{settings.public_url.rstrip('/')}/pricing",
        dry_run=args.dry_run,
    )
    if not found:
        out.write("Nobody needs a reminder.\n")
    verb = "Would remind" if args.dry_run else "Reminded"
    for item in found:
        out.write(
            f"{verb} {item.user.email}: {item.period.plan.code} ends "
            f"{item.period.ends_at:%Y-%m-%d %H:%M} UTC\n"
        )


def run(
    argv: Sequence[str],
    db: Session,
    out: TextIO,
    store: FileStore | None = None,
    mailer: Mailer | None = None,
) -> None:
    args = _parser().parse_args(argv)
    if args.command == "remind":
        _remind_command(args, db, mailer or get_mailer(), out)
    elif args.command == "storage":
        _storage_command(args, db, store or get_file_store(get_settings()), out)
    elif args.command == "price":
        _price_command(args, db, out)
    elif args.command == "payments":
        _payments_command(db, out)
    elif args.command == "confirm":
        _confirm_command(args, db, out)
    else:
        _account_command(args, db, out)


def main(argv: Sequence[str] | None = None) -> int:
    engine = get_engine()
    try:
        state = schema_state(engine)
    except SQLAlchemyError as exc:
        sys.stderr.write(f"error: the database cannot be reached: {exc.__class__.__name__}\n")
        return 1
    if not state.up_to_date:
        # A long traceback about a missing column helps nobody; say what to do instead.
        sys.stderr.write(f"error: {UPGRADE_HINT}\n")
        return 1
    with Session(engine, expire_on_commit=False) as db:
        try:
            run(sys.argv[1:] if argv is None else argv, db, sys.stdout)
        except CommandError as exc:
            sys.stderr.write(f"error: {exc}\n")
            return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
