import json
import logging
import sys
import time
from datetime import datetime, timezone
from typing import Awaitable, Callable

from fastapi import Request, Response

STANDARD_RECORD_FIELDS = frozenset(
    logging.LogRecord("", 0, "", 0, "", None, None).__dict__.keys() | {"message", "asctime", "taskName"}
)
UVICORN_LOGGERS = ("uvicorn", "uvicorn.error", "uvicorn.access")
QUIET_PATHS = frozenset({"/health", "/api/health"})
REQUEST_LOGGER = logging.getLogger("fireons.request")


class JsonFormatter(logging.Formatter):
    def format(self, record: logging.LogRecord) -> str:
        entry = {
            "timestamp": datetime.fromtimestamp(record.created, tz=timezone.utc).isoformat(timespec="milliseconds"),
            "level": record.levelname,
            "logger": record.name,
            "message": record.getMessage(),
        }
        for key, value in record.__dict__.items():
            if key not in STANDARD_RECORD_FIELDS and not key.startswith("_"):
                entry[key] = value
        if record.exc_info:
            entry["exception"] = self.formatException(record.exc_info)
        if record.stack_info:
            entry["stack"] = self.formatStack(record.stack_info)
        return json.dumps(entry, default=str)


def resolve_level(value: str | None) -> int:
    level = logging.getLevelName((value or "INFO").strip().upper())
    return level if isinstance(level, int) else logging.INFO


def configure_logging(level: str | None = None) -> None:
    handler = logging.StreamHandler(sys.stdout)
    handler.setFormatter(JsonFormatter())
    handler.set_name("fireons-json")

    root = logging.getLogger()
    root.handlers = [existing for existing in root.handlers if existing.get_name() != "fireons-json"]
    root.addHandler(handler)
    root.setLevel(resolve_level(level))

    for name in UVICORN_LOGGERS:
        uvicorn_logger = logging.getLogger(name)
        uvicorn_logger.handlers = []
        uvicorn_logger.propagate = True
        uvicorn_logger.disabled = name == "uvicorn.access"


async def log_requests(request: Request, call_next: Callable[[Request], Awaitable[Response]]):
    started = time.perf_counter()
    method = request.method
    path = request.url.path
    try:
        response = await call_next(request)
    except Exception as exc:
        REQUEST_LOGGER.error(
            "request",
            extra={
                "method": method,
                "path": path,
                "status": 500,
                "duration_ms": round((time.perf_counter() - started) * 1000, 1),
                "error": type(exc).__name__,
            },
        )
        raise
    if path in QUIET_PATHS and response.status_code < 500:
        return response
    REQUEST_LOGGER.log(
        logging.ERROR if response.status_code >= 500 else logging.INFO,
        "request",
        extra={
            "method": method,
            "path": path,
            "status": response.status_code,
            "duration_ms": round((time.perf_counter() - started) * 1000, 1),
        },
    )
    return response
