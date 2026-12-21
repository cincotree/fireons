import httpx
import pytest

import analytics
from app_config import AppSettings


class FakeRequest:
    def __init__(self, headers):
        self.headers = headers


def test_campaign_values_are_validated():
    cleaned = analytics.clean_campaign(
        {"utm_source": "Reddit", "utm_campaign": "fire-india-launch", "ref": "a@b.com", "email": "pat@example.com"}
    )

    assert cleaned == {"utm_source": "reddit", "utm_campaign": "fire-india-launch"}
    for value in ["", "-lead", "has space", "x" * 41, 5, None]:
        assert analytics.clean_campaign({"ref": value}) == {}


@pytest.mark.asyncio
async def test_capture_sends_only_allow_listed_properties_without_a_person(analytics_sent):
    await analytics.capture(
        "sign_up", {"provider": "google", "email": "pat@example.com", "amount": 1200, "utm_source": "reddit"}
    )
    await analytics.capture("account_balance_changed", {"provider": "google"})

    assert len(analytics_sent) == 1
    properties = analytics_sent[0]["properties"]
    assert properties["provider"] == "google" and properties["utm_source"] == "reddit"
    assert "email" not in properties and "amount" not in properties
    assert properties["$process_person_profile"] is False
    assert properties["$geoip_disable"] is True


@pytest.mark.asyncio
async def test_do_not_track_and_a_missing_key_send_nothing(analytics_sent, monkeypatch):
    await analytics.capture("login", request=FakeRequest({"dnt": "1"}))
    await analytics.capture("login", request=FakeRequest({"sec-gpc": "1"}))
    assert analytics_sent == []

    monkeypatch.setattr(analytics, "get_app_settings", lambda: AppSettings(_env_file=None, secret_key="x"))
    await analytics.capture("login")
    assert analytics_sent == []


@pytest.mark.asyncio
async def test_a_failing_provider_never_raises(monkeypatch):
    async def explode(host, payload):
        raise httpx.ConnectError("down")

    settings = AppSettings(_env_file=None, secret_key="x", posthog_api_key="phc_test")
    monkeypatch.setattr(analytics, "get_app_settings", lambda: settings)
    monkeypatch.setattr(analytics, "post_event", explode)

    await analytics.capture("login")
