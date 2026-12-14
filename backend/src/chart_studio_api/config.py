from functools import lru_cache
from typing import Literal

from pydantic import Field, SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Application settings, overridable with CHART_STUDIO_* environment variables."""

    app_name: str = "Animated Chart Studio API"
    app_version: str = "2.10.0"
    debug: bool = False
    max_upload_bytes: int = 10 * 1024 * 1024
    # NMR spectra are often 64k points, sometimes 128k.
    max_rows: int = 131_072
    # SQLAlchemy URL of the database. Docker Compose sets a PostgreSQL URL; without it the app
    # keeps its data in a SQLite file next to where it runs, which is enough to develop with.
    database_url: str = "sqlite:///./chart_studio.sqlite3"

    # The address people open the site at, without a slash at the end. Links in emails start
    # with it, and requests from it are accepted.
    public_url: str = "http://localhost:5173"

    # Sign-in sessions. On a server with HTTPS, cookie_secure must be true.
    session_cookie_name: str = "chart_studio_session"
    session_days: int = 30
    cookie_secure: bool = False

    # How long the links sent by email stay valid.
    verify_email_hours: int = 48
    reset_password_minutes: int = 60

    # Email. "console" prints each message instead of sending it, for development.
    mail_backend: Literal["console", "smtp"] = "console"
    mail_from: str = "Animated Chart Studio <no-reply@localhost>"
    smtp_host: str = "localhost"
    smtp_port: int = 587
    smtp_security: Literal["starttls", "ssl", "none"] = "starttls"
    smtp_username: str | None = None
    smtp_password: SecretStr | None = None

    # Card-to-card payments (docs/adr/0004-card-transfer-payments.md). Buying is open only once
    # the card number and the name on the card are set.
    card_number: str | None = None
    card_holder: str | None = None
    card_bank: str | None = None
    # How long the unique amount of a card transfer is held for its payment.
    payment_hours: int = 24
    # Where to send a note when a buyer says the money is sent; empty for no note.
    admin_email: str | None = None

    # Saved work (docs/adr/0005-saved-work-and-file-store.md). The folder that keeps the files
    # people save; back it up together with the database. Docker Compose puts it on a volume.
    storage_dir: str = "./data/files"
    # The largest saved analysis (its settings and result together), in bytes.
    max_analysis_bytes: int = 5 * 1024 * 1024

    # Operations (docs/adr/0006-admin-and-operations.md).
    # "text" for people reading a terminal, "json" for one line per event that a log collector
    # can read; Docker Compose uses json.
    log_format: Literal["text", "json"] = "text"
    log_level: str = "INFO"
    # How many days before a paid period ends its owner is reminded by email.
    remind_days: int = 3

    # The seller, shown on the terms, privacy and refund pages and at the foot of every page
    # (docs/adr/0007-production-and-launch.md). Set on the server, never in the code.
    seller_name: str | None = None
    seller_email: str | None = None
    seller_phone: str | None = None
    seller_address: str | None = None
    # For how many days after a purchase its whole price is refunded on request.
    refund_days: int = Field(default=7, ge=0, le=365)

    model_config = SettingsConfigDict(env_prefix="CHART_STUDIO_", env_file=".env", extra="ignore")


@lru_cache
def get_settings() -> Settings:
    return Settings()
