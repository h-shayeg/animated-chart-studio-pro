"""Logs: one line for each request, each with a request id, as text or as JSON.

Every request gets an id: the one in its X-Request-ID header when a proxy sent a sensible one,
or a new one. The id is sent back in the answer's X-Request-ID header and written on every log
line of that request, so a problem a user reports ("request 3f2a…") can be found in the log.

With CHART_STUDIO_LOG_FORMAT=json (Docker Compose), each line is a JSON object that a log
collector can read: time, level, logger, message, request_id and, for requests, method, path,
status, duration_ms, user_id and client_ip. Query strings are never logged, and neither are
bodies, cookies or headers, so passwords and tokens never reach the log.
See docs/adr/0006-admin-and-operations.md.
"""

import json
import logging
import re
import sys
import time
import uuid
from collections.abc import Awaitable, Callable
from contextvars import ContextVar
from datetime import UTC, datetime
from typing import Any

from fastapi import Request, Response

from chart_studio_api.config import Settings

logger = logging.getLogger("chart_studio_api.requests")

request_id_var: ContextVar[str | None] = ContextVar("request_id", default=None)

# The fields a request line carries besides its message.
REQUEST_FIELDS = ("method", "path", "status", "duration_ms", "user_id", "client_ip")
# An id sent by a proxy is kept only when it looks like one.
REQUEST_ID_PATTERN = re.compile(r"[A-Za-z0-9._-]{1,64}")
# Asked every few seconds by Docker; logged only at DEBUG.
QUIET_PATHS = frozenset({"/health", "/health/ready"})
# Marks the handlers this module adds, so setting up again replaces them.
_OWN = "_chart_studio_handler"


class JsonFormatter(logging.Formatter):
    def format(self, record: logging.LogRecord) -> str:
        payload: dict[str, Any] = {
            "time": datetime.fromtimestamp(record.created, UTC).isoformat(timespec="milliseconds"),
            "level": record.levelname,
            "logger": record.name,
            "message": record.getMessage(),
        }
        request_id = getattr(record, "request_id", None) or request_id_var.get()
        if request_id:
            payload["request_id"] = request_id
        for field in REQUEST_FIELDS:
            value = getattr(record, field, None)
            if value is not None:
                payload[field] = value
        if record.exc_info:
            payload["error"] = self.formatException(record.exc_info)
        return json.dumps(payload, ensure_ascii=False)


class TextFormatter(logging.Formatter):
    def __init__(self) -> None:
        super().__init__("%(asctime)s %(levelname)s %(name)s: %(message)s")

    def format(self, record: logging.LogRecord) -> str:
        text = super().format(record)
        request_id = getattr(record, "request_id", None) or request_id_var.get()
        return f"{text} [{request_id}]" if request_id else text


def setup_logging(settings: Settings) -> None:
    """Sends the app's log lines to standard error in the chosen format. With JSON, uvicorn's
    own lines go the same way, and its access lines are left out, as the app logs requests."""
    handler = logging.StreamHandler(sys.stderr)
    handler.setFormatter(JsonFormatter() if settings.log_format == "json" else TextFormatter())
    setattr(handler, _OWN, True)

    targets = ["chart_studio_api"]
    if settings.log_format == "json":
        targets += ["uvicorn", "uvicorn.error"]
        logging.getLogger("uvicorn.access").setLevel(logging.WARNING)
    for name in targets:
        target = logging.getLogger(name)
        target.handlers = [item for item in target.handlers if not getattr(item, _OWN, False)]
        target.addHandler(handler)
        target.setLevel(settings.log_level.upper())
        # uvicorn's loggers have handlers of their own; ours replaces them for JSON.
        if name != "chart_studio_api":
            target.handlers = [handler]
            target.propagate = False


def client_ip(request: Request) -> str:
    return request.client.host if request.client else "unknown"


async def log_requests(
    request: Request, call_next: Callable[[Request], Awaitable[Response]]
) -> Response:
    sent = request.headers.get("x-request-id", "")
    request_id = sent if REQUEST_ID_PATTERN.fullmatch(sent) else uuid.uuid4().hex
    token = request_id_var.set(request_id)
    started = time.perf_counter()
    fields: dict[str, Any] = {
        "method": request.method,
        "path": request.url.path,
        "client_ip": client_ip(request),
    }
    try:
        response = await call_next(request)
    except Exception:
        fields |= {"status": 500, "duration_ms": _since(started), "user_id": _user_id(request)}
        logger.exception("%s %s failed", request.method, request.url.path, extra=fields)
        raise
    finally:
        request_id_var.reset(token)
    fields |= {
        "status": response.status_code,
        "duration_ms": _since(started),
        "user_id": _user_id(request),
        "request_id": request_id,
    }
    level = logging.DEBUG if request.url.path in QUIET_PATHS else logging.INFO
    if response.status_code >= 500:
        level = logging.ERROR
    logger.log(
        level,
        "%s %s %s %.0f ms",
        request.method,
        request.url.path,
        response.status_code,
        fields["duration_ms"],
        extra=fields,
    )
    response.headers["X-Request-ID"] = request_id
    return response


def _since(started: float) -> float:
    return round((time.perf_counter() - started) * 1000, 1)


def _user_id(request: Request) -> str | None:
    """The signed-in user, when the request resolved one (see api/deps.py)."""
    value = getattr(request.state, "user_id", None)
    return None if value is None else str(value)
