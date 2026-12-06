"""The messages the site sends, in the language of the account."""

from datetime import datetime

from chart_studio_api.db.models import Locale, Payment, Plan, User
from chart_studio_api.services.mail import Email

SITE_NAME = {Locale.EN: "Animated Chart Studio", Locale.FA: "استودیوی نمودار متحرک"}


def _greeting(user: User) -> str:
    if user.locale is Locale.FA:
        return f"سلام {user.display_name}،" if user.display_name else "سلام،"
    return f"Hello {user.display_name}," if user.display_name else "Hello,"


def verification_email(user: User, link: str, hours: int) -> Email:
    site = SITE_NAME[user.locale]
    if user.locale is Locale.FA:
        subject = f"تأیید ایمیل در {site}"
        body = (
            f"{_greeting(user)}\n\n"
            f"برای تأیید نشانی ایمیل حساب خود در {site}، این پیوند را باز کنید:\n\n"
            f"{link}\n\n"
            f"این پیوند تا {hours} ساعت معتبر است. "
            "اگر شما حسابی نساخته‌اید، این پیام را نادیده بگیرید."
        )
    else:
        subject = f"Confirm your email for {site}"
        body = (
            f"{_greeting(user)}\n\n"
            f"Open this link to confirm the email address of your {site} account:\n\n"
            f"{link}\n\n"
            f"The link works for {hours} hours. "
            "If you did not make an account, ignore this message."
        )
    return Email(to=user.email, subject=subject, text=body)


def reset_password_email(user: User, link: str, minutes: int) -> Email:
    site = SITE_NAME[user.locale]
    if user.locale is Locale.FA:
        subject = f"انتخاب رمز تازه در {site}"
        body = (
            f"{_greeting(user)}\n\n"
            f"برای انتخاب رمز تازهٔ حساب خود در {site}، این پیوند را باز کنید:\n\n"
            f"{link}\n\n"
            f"این پیوند تا {minutes} دقیقه و فقط یک بار کار می‌کند. اگر شما درخواست نداده‌اید، "
            "این پیام را نادیده بگیرید؛ رمز فعلی شما تغییری نمی‌کند."
        )
    else:
        subject = f"Choose a new password for {site}"
        body = (
            f"{_greeting(user)}\n\n"
            f"Open this link to choose a new password for your {site} account:\n\n"
            f"{link}\n\n"
            f"The link works once, for {minutes} minutes. If you did not ask for it, ignore this "
            "message; your password stays as it is."
        )
    return Email(to=user.email, subject=subject, text=body)


def _toman(rials: int) -> str:
    return f"{rials // 10:,}"


def payment_confirmed_email(user: User, plan: Plan, ends_at: datetime, link: str) -> Email:
    site = SITE_NAME[user.locale]
    until = ends_at.strftime("%Y-%m-%d")
    if user.locale is Locale.FA:
        subject = f"پرداخت شما در {site} تأیید شد"
        lines = [
            _greeting(user),
            "",
            "پرداخت شما دریافت و تأیید شد.",
            f"پلن «{plan.name_fa}» تا {until} (تاریخ میلادی) فعال است.",
            "",
            f"حساب و پرداخت‌های شما: {link}",
            "",
            "سپاس از همراهی شما.",
        ]
    else:
        subject = f"Your payment for {site} is confirmed"
        lines = [
            _greeting(user),
            "",
            "Your payment has arrived and is confirmed.",
            f"The {plan.name_en} plan is active until {until}.",
            "",
            f"Your account and payments: {link}",
            "",
            "Thank you.",
        ]
    return Email(to=user.email, subject=subject, text="\n".join(lines))


def payment_claimed_email(to: str, payment: Payment, link: str) -> Email:
    """To the admin: a buyer says a card transfer is sent. In both languages."""
    toman = _toman(payment.amount)
    card = payment.sender_card_last4 or "-"
    plan = payment.price.plan
    lines = [
        f"{payment.user.email} says a card transfer is sent.",
        f"Amount: {payment.amount:,} rials ({toman} toman)",
        f"Plan: {plan.name_en}, {payment.price.period_days} days",
        f"Last four digits of the sender's card: {card}",
        "",
        f"{payment.user.email} می‌گوید مبلغ {toman} تومان را کارت‌به‌کارت کرده است.",
        f"چهار رقم آخر کارت واریزکننده: {card}",
        "",
        f"Confirm or turn it down / تأیید یا رد: {link}",
    ]
    return Email(
        to=to,
        subject=f"Payment waiting: {toman} toman / پرداخت در انتظار تأیید",
        text="\n".join(lines),
    )
