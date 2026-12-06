"""chart-studio-admin: account and plan chores from the command line.

    chart-studio-admin show EMAIL                     what the account may use
    chart-studio-admin grant EMAIL PLAN --days 30     add a period of a plan
    chart-studio-admin revoke EMAIL PLAN              take back the periods of a plan
    chart-studio-admin role EMAIL admin|user          make an account an admin, or not

In Docker: docker compose exec backend chart-studio-admin show hadi@example.com
Every change is written to the audit log.
"""

import argparse
import sys
from collections.abc import Sequence
from typing import TextIO

from sqlalchemy.orm import Session

from chart_studio_api.db.engine import get_engine
from chart_studio_api.db.models import AuditEvent, Plan, SubscriptionSource, User, UserRole
from chart_studio_api.services import access, accounts


class CommandError(Exception):
    """Something the person typed cannot be done; the message says why."""


def _parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="chart-studio-admin", description="Account and plan chores for Animated Chart Studio."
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
    return parser


def _user(db: Session, email: str) -> User:
    user = accounts.find_user(db, email)
    if user is None:
        raise CommandError(f"There is no account with the address {email}.")
    return user


def _plan(db: Session, code: str) -> Plan:
    plan = access.find_plan(db, code)
    if plan is None:
        raise CommandError(f"There is no plan with the code {code}.")
    return plan


def _audit(db: Session, action: str, user: User, details: dict[str, object]) -> None:
    db.add(
        AuditEvent(
            action=action,
            target_type="user",
            target_id=str(user.id),
            details={"source": "command line", **details},
        )
    )


def run(argv: Sequence[str], db: Session, out: TextIO) -> None:
    args = _parser().parse_args(argv)
    user = _user(db, args.email)

    if args.command == "grant":
        plan = _plan(db, args.plan)
        try:
            period = access.grant(db, user, plan, days=args.days, source=SubscriptionSource.ADMIN)
        except access.AccessError as exc:
            raise CommandError(str(exc)) from exc
        _audit(db, "subscription.granted", user, {"plan": plan.code, "days": args.days})
        db.commit()
        out.write(
            f"{user.email}: {plan.code} from {period.starts_at:%Y-%m-%d %H:%M} "
            f"to {period.ends_at:%Y-%m-%d %H:%M} UTC\n"
        )
    elif args.command == "revoke":
        plan = _plan(db, args.plan)
        taken = access.revoke(db, user, plan)
        _audit(db, "subscription.revoked", user, {"plan": plan.code, "periods": taken})
        db.commit()
        out.write(f"{user.email}: {taken} period(s) of {plan.code} taken back\n")
    elif args.command == "role":
        user.role = UserRole(args.role)
        _audit(db, "user.role_changed", user, {"role": args.role})
        db.commit()
        out.write(f"{user.email}: role is now {args.role}\n")

    result = access.access_for(db, user)
    plan_code = result.plan.code if result.plan else "none"
    until = f" until {result.ends_at:%Y-%m-%d %H:%M} UTC" if result.ends_at else ""
    out.write(
        f"{user.email} ({user.role.value}): plan {plan_code}{until}; "
        f"may use {', '.join(sorted(result.features)) or 'nothing'}\n"
    )


def main(argv: Sequence[str] | None = None) -> int:
    with Session(get_engine(), expire_on_commit=False) as db:
        try:
            run(sys.argv[1:] if argv is None else argv, db, sys.stdout)
        except CommandError as exc:
            sys.stderr.write(f"error: {exc}\n")
            return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
