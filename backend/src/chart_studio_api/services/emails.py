"""The messages the site sends, in the language of the account."""

from chart_studio_api.db.models import Locale, User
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
