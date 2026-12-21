import logging
import re
import uuid
from collections.abc import Mapping
from typing import Any

import httpx
from fastapi import Request

from app_config import AppSettings, get_app_settings
from build_info import get_build_info

logger = logging.getLogger(__name__)

CAPTURE_TIMEOUT_SECONDS = 1.5
CAMPAIGN_KEYS = ("utm_source", "utm_medium", "utm_campaign", "ref")
CAMPAIGN_PATTERN = re.compile(r"^[a-z0-9][a-z0-9-]{0,39}$")

ALLOWED_EVENTS = frozenset(
    {
        "sign_up",
        "login",
        "login_failed",
        "net_worth_consent_granted",
        "net_worth_consent_withdrawn",
        "statement_upload_attempted",
        "statement_upload_rejected",
        "statement_ingestion_finished",
    }
)

ALLOWED_PROPERTIES = frozenset(
    {
        "provider",
        "reason",
        "notice_version",
        "file_count_bucket",
        "size_bucket_mb",
        "status",
        "duration_bucket_s",
        *CAMPAIGN_KEYS,
    }
)


def clean_campaign(values: Mapping[str, Any]) -> dict[str, str]:
    cleaned: dict[str, str] = {}
    for key in CAMPAIGN_KEYS:
        value = values.get(key)
        if not isinstance(value, str):
            continue
        value = value.strip().lower()
        if CAMPAIGN_PATTERN.fullmatch(value):
            cleaned[key] = value
    return cleaned


def file_count_bucket(count: int) -> str:
    if count <= 1:
        return "1"
    if count <= 5:
        return "2-5"
    return "6+"


def size_bucket_mb(total_bytes: int) -> str:
    megabytes = total_bytes / (1024 * 1024)
    if megabytes < 1:
        return "<1"
    if megabytes <= 10:
        return "1-10"
    return ">10"


def duration_bucket_s(seconds: float) -> str:
    if seconds < 10:
        return "<10"
    if seconds < 60:
        return "10-60"
    if seconds < 300:
        return "60-300"
    return ">300"


def is_opted_out(request: Request | None) -> bool:
    if request is None:
        return False
    return request.headers.get("dnt") == "1" or request.headers.get("sec-gpc") == "1"


def _is_enabled(settings: AppSettings) -> bool:
    return settings.analytics_enabled and bool(settings.posthog_api_key)


def _filter_properties(properties: Mapping[str, Any]) -> dict[str, str | bool | int]:
    return {
        key: value
        for key, value in properties.items()
        if key in ALLOWED_PROPERTIES and isinstance(value, (str, bool, int))
    }


async def post_event(host: str, payload: dict[str, Any]) -> None:
    async with httpx.AsyncClient(timeout=CAPTURE_TIMEOUT_SECONDS) as client:
        response = await client.post(f"{host.rstrip('/')}/capture/", json=payload)
        response.raise_for_status()


async def capture(
    event: str, properties: Mapping[str, Any] | None = None, request: Request | None = None
) -> None:
    if event not in ALLOWED_EVENTS or is_opted_out(request):
        return
    try:
        settings = get_app_settings()
        if not _is_enabled(settings):
            return
        payload = {
            "api_key": settings.posthog_api_key,
            "event": event,
            "distinct_id": uuid.uuid4().hex,
            "properties": {
                **_filter_properties(properties or {}),
                "surface": "app",
                "source": "server",
                "app_version": get_build_info()["version"],
                "$process_person_profile": False,
                "$geoip_disable": True,
                "$lib": "fireons-backend",
            },
        }
        await post_event(settings.posthog_host, payload)
    except Exception as error:
        logger.warning("Analytics event %s was not sent: %s", event, type(error).__name__)
