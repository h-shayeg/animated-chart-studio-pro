"""Endpoints for accounts: sign up, sign in and out, the profile, the password and the email."""

from datetime import timedelta
from typing import Annotated

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Request, Response

from chart_studio_api.api.deps import (
    AppSettings,
    CurrentSession,
    CurrentUser,
    DbSession,
    OptionalAuthSession,
    clear_session_cookie,
    client_ip,
    set_session_cookie,
)
from chart_studio_api.config import Settings
from chart_studio_api.db.models import Locale, TokenPurpose, User
from chart_studio_api.schemas import (
    EmailRequest,
    LoginRequest,
    MessageOut,
    PasswordChange,
    PasswordReset,
    ProfileUpdate,
    RegisterRequest,
    TokenRequest,
    UserOut,
)
from chart_studio_api.services import accounts, emails
from chart_studio_api.services.mail import Mailer, get_mailer
from chart_studio_api.services.rate_limit import RateLimiter

router = APIRouter(prefix="/api/v1/auth", tags=["auth"])

MailerDep = Annotated[Mailer, Depends(get_mailer)]

MINUTE = 60
HOUR = 60 * MINUTE
# Guessing passwords: per account, and per address for someone trying many accounts.
LOGIN_PER_EMAIL = RateLimiter(10, 15 * MINUTE)
LOGIN_PER_IP = RateLimiter(50, 15 * MINUTE)
SIGNUP_PER_IP = RateLimiter(10, HOUR)
# Emails sent on request, so the site cannot be used to flood someone's inbox.
EMAIL_PER_ADDRESS = RateLimiter(3, HOUR)
EMAIL_PER_IP = RateLimiter(20, HOUR)

TOO_MANY = "Too many attempts. Wait a while and try again."


def _limit(*checks: tuple[RateLimiter, str]) -> None:
    for limiter, key in checks:
        if not limiter.hit(key):
            raise HTTPException(
                status_code=429, detail=TOO_MANY, headers={"Retry-After": str(int(limiter.window))}
            )


def _link(settings: Settings, page: str, token: str) -> str:
    return f"{settings.public_url.rstrip('/')}/{page}?token={token}"


def user_out(user: User) -> UserOut:
    return UserOut(
        id=user.id,
        email=user.email,
        display_name=user.display_name,
        locale=user.locale.value,
        role=user.role.value,
        email_verified=user.email_verified_at is not None,
        created_at=user.created_at,
    )


def _open_session(
    db: DbSession, user: User, request: Request, response: Response, settings: Settings
) -> None:
    token = accounts.start_session(
        db,
        user,
        days=settings.session_days,
        user_agent=request.headers.get("user-agent"),
        ip_address=client_ip(request),
    )
    db.commit()
    set_session_cookie(response, token, settings)


def _send_verification(
    db: DbSession, user: User, settings: Settings, mailer: Mailer, tasks: BackgroundTasks
) -> None:
    token = accounts.issue_token(
        db, user, TokenPurpose.VERIFY_EMAIL, timedelta(hours=settings.verify_email_hours)
    )
    db.commit()
    # Sent after the answer has gone out, so a slow mail server does not hold up the page.
    tasks.add_task(
        mailer.send,
        emails.verification_email(
            user, _link(settings, "verify-email", token), settings.verify_email_hours
        ),
    )


@router.post("/register", status_code=201, responses={409: {}, 429: {}})
def register(
    body: RegisterRequest,
    request: Request,
    response: Response,
    db: DbSession,
    settings: AppSettings,
    mailer: MailerDep,
    tasks: BackgroundTasks,
) -> UserOut:
    """Makes an account, signs it in and sends a link to confirm the email address."""
    _limit((SIGNUP_PER_IP, client_ip(request)))
    try:
        user = accounts.register(
            db,
            email=body.email,
            password=body.password,
            display_name=body.display_name,
            locale=Locale(body.locale),
        )
    except accounts.EmailTaken as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    _send_verification(db, user, settings, mailer, tasks)
    _open_session(db, user, request, response, settings)
    return user_out(user)


@router.post("/login", responses={401: {}, 429: {}})
def login(
    body: LoginRequest,
    request: Request,
    response: Response,
    db: DbSession,
    settings: AppSettings,
    previous: OptionalAuthSession,
) -> UserOut:
    _limit(
        (LOGIN_PER_IP, client_ip(request)),
        (LOGIN_PER_EMAIL, accounts.normalise_email(body.email)),
    )
    try:
        user = accounts.authenticate(db, body.email, body.password)
    except accounts.InvalidCredentials as exc:
        raise HTTPException(status_code=401, detail=str(exc)) from exc
    if previous is not None:
        accounts.end_session(previous)
    _open_session(db, user, request, response, settings)
    return user_out(user)


@router.post("/logout", status_code=204)
def logout(
    response: Response, db: DbSession, settings: AppSettings, session: OptionalAuthSession
) -> None:
    if session is not None:
        accounts.end_session(session)
        db.commit()
    clear_session_cookie(response, settings)


@router.get("/me", responses={401: {}})
def read_me(user: CurrentUser) -> UserOut:
    return user_out(user)


@router.patch("/me", responses={401: {}})
def update_me(body: ProfileUpdate, user: CurrentUser, db: DbSession) -> UserOut:
    sent = body.model_fields_set
    if "display_name" in sent:
        user.display_name = body.display_name
    if "locale" in sent and body.locale is not None:
        user.locale = Locale(body.locale)
    db.commit()
    return user_out(user)


@router.post("/password", status_code=204, responses={400: {}, 401: {}, 429: {}})
def change_password(body: PasswordChange, session: CurrentSession, db: DbSession) -> None:
    """Sets a new password. Every other browser signed in to the account is signed out."""
    _limit((LOGIN_PER_EMAIL, session.user.email))
    try:
        accounts.change_password(
            db,
            session.user,
            current=body.current_password,
            new=body.new_password,
            session=session,
        )
    except accounts.WrongPassword as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    db.commit()


@router.post("/verify-email", responses={400: {}})
def verify_email(body: TokenRequest, db: DbSession) -> UserOut:
    try:
        user = accounts.verify_email(db, body.token)
    except accounts.InvalidToken as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    db.commit()
    return user_out(user)


@router.post("/verify-email/resend", status_code=202, responses={401: {}, 409: {}, 429: {}})
def resend_verification(
    request: Request,
    user: CurrentUser,
    db: DbSession,
    settings: AppSettings,
    mailer: MailerDep,
    tasks: BackgroundTasks,
) -> MessageOut:
    if user.email_verified_at is not None:
        raise HTTPException(status_code=409, detail=str(accounts.AlreadyVerified()))
    _limit((EMAIL_PER_ADDRESS, user.email), (EMAIL_PER_IP, client_ip(request)))
    _send_verification(db, user, settings, mailer, tasks)
    return MessageOut(detail="A new link is on its way.")


@router.post("/password/forgot", status_code=202, responses={429: {}})
def forgot_password(
    body: EmailRequest,
    request: Request,
    db: DbSession,
    settings: AppSettings,
    mailer: MailerDep,
    tasks: BackgroundTasks,
) -> MessageOut:
    """Sends a link to choose a new password. The answer is the same whether or not the address
    has an account, so it cannot be used to find out who has one."""
    _limit(
        (EMAIL_PER_IP, client_ip(request)),
        (EMAIL_PER_ADDRESS, accounts.normalise_email(body.email)),
    )
    user = accounts.find_user(db, body.email)
    if user is not None and user.is_active:
        token = accounts.issue_token(
            db,
            user,
            TokenPurpose.RESET_PASSWORD,
            timedelta(minutes=settings.reset_password_minutes),
        )
        db.commit()
        tasks.add_task(
            mailer.send,
            emails.reset_password_email(
                user, _link(settings, "reset-password", token), settings.reset_password_minutes
            ),
        )
    return MessageOut(
        detail="If an account has this email address, a link to choose a new password is on "
        "its way."
    )


@router.post("/password/reset", status_code=204, responses={400: {}})
def reset_password(
    body: PasswordReset, response: Response, db: DbSession, settings: AppSettings
) -> None:
    """Sets a new password from an emailed link. Every browser is signed out, this one too."""
    try:
        accounts.reset_password(db, body.token, body.new_password)
    except accounts.InvalidToken as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    db.commit()
    clear_session_cookie(response, settings)
