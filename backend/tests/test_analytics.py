from contextlib import asynccontextmanager
from pathlib import Path

import httpx
import pytest
import pytest_asyncio
from fastapi import HTTPException
from httpx import ASGITransport, AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

import analytics
from api import ingestion_api
from app import app
from app_config import AppSettings
from auth_utils import create_access_token
from consent import NET_WORTH_NOTICE_VERSION
from database.models import User
from database.session import get_session
from ingestion import background
from tests.conftest import grant_net_worth_consent


def test_clean_campaign_keeps_only_valid_allow_listed_values():
    cleaned = analytics.clean_campaign(
        {
            "utm_source": "Reddit",
            "utm_medium": "social",
            "utm_campaign": "fire-india-launch",
            "ref": "a@b.com",
            "email": "pat@example.com",
        }
    )

    assert cleaned == {"utm_source": "reddit", "utm_medium": "social", "utm_campaign": "fire-india-launch"}


@pytest.mark.parametrize("value", ["", "-lead", "has space", "x" * 41, "semi;colon", "caf\u00e9", 5, None])
def test_clean_campaign_drops_invalid_values(value):
    assert analytics.clean_campaign({"ref": value}) == {}


def test_buckets():
    assert [analytics.file_count_bucket(n) for n in (1, 2, 5, 6)] == ["1", "2-5", "2-5", "6+"]
    assert [analytics.size_bucket_mb(n * 1024 * 1024) for n in (0, 1, 10, 11)] == ["<1", "1-10", "1-10", ">10"]
    assert [analytics.duration_bucket_s(n) for n in (1, 10, 59, 60, 299, 300)] == [
        "<10",
        "10-60",
        "10-60",
        "60-300",
        "60-300",
        ">300",
    ]


@pytest.mark.asyncio
async def test_capture_sends_only_allow_listed_properties_without_a_person(analytics_sent):
    await analytics.capture(
        "sign_up",
        {"provider": "google", "email": "pat@example.com", "amount": 1200, "utm_source": "reddit", "nested": {"a": 1}},
    )

    assert len(analytics_sent) == 1
    payload = analytics_sent[0]
    assert payload["api_key"] == "phc_test"
    assert payload["event"] == "sign_up"
    properties = payload["properties"]
    assert properties["provider"] == "google"
    assert properties["utm_source"] == "reddit"
    assert "email" not in properties and "amount" not in properties and "nested" not in properties
    assert properties["$process_person_profile"] is False
    assert properties["$geoip_disable"] is True
    assert properties["surface"] == "app"


@pytest.mark.asyncio
async def test_each_event_has_a_fresh_anonymous_id(analytics_sent):
    await analytics.capture("login")
    await analytics.capture("login")

    assert analytics_sent[0]["distinct_id"] != analytics_sent[1]["distinct_id"]


@pytest.mark.asyncio
async def test_unknown_events_are_not_sent(analytics_sent):
    await analytics.capture("account_balance_changed", {"provider": "google"})

    assert analytics_sent == []


@pytest.mark.asyncio
async def test_nothing_is_sent_without_a_key(monkeypatch):
    sent = []

    async def record(host, payload):
        sent.append(payload)

    monkeypatch.setattr(analytics, "get_app_settings", lambda: AppSettings(_env_file=None, secret_key="x"))
    monkeypatch.setattr(analytics, "post_event", record)

    await analytics.capture("login")

    assert sent == []


@pytest.mark.asyncio
async def test_nothing_is_sent_when_disabled(monkeypatch):
    sent = []

    async def record(host, payload):
        sent.append(payload)

    settings = AppSettings(_env_file=None, secret_key="x", posthog_api_key="phc_test", analytics_enabled=False)
    monkeypatch.setattr(analytics, "get_app_settings", lambda: settings)
    monkeypatch.setattr(analytics, "post_event", record)

    await analytics.capture("login")

    assert sent == []


@pytest.mark.asyncio
async def test_a_failing_provider_never_raises(monkeypatch):
    async def explode(host, payload):
        raise httpx.ConnectError("down")

    settings = AppSettings(_env_file=None, secret_key="x", posthog_api_key="phc_test")
    monkeypatch.setattr(analytics, "get_app_settings", lambda: settings)
    monkeypatch.setattr(analytics, "post_event", explode)

    await analytics.capture("login")


@pytest.mark.asyncio
async def test_post_event_targets_the_configured_host(monkeypatch):
    requests = []

    def handler(request: httpx.Request) -> httpx.Response:
        requests.append(request)
        return httpx.Response(200, json={"status": 1})

    real_client = httpx.AsyncClient
    monkeypatch.setattr(
        analytics.httpx,
        "AsyncClient",
        lambda **kwargs: real_client(transport=httpx.MockTransport(handler), **kwargs),
    )

    await analytics.post_event("https://eu.i.posthog.com/", {"event": "login"})

    assert str(requests[0].url) == "https://eu.i.posthog.com/capture/"


@pytest_asyncio.fixture
async def member(session: AsyncSession) -> User:
    user = User(email="analytics-test@example.com", username="analytics_test_user")
    session.add(user)
    await session.flush()
    return user


@pytest_asyncio.fixture
async def client(session: AsyncSession):
    async def override_get_session():
        yield session

    app.dependency_overrides[get_session] = override_get_session
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as ac:
        yield ac
    app.dependency_overrides.clear()


@pytest_asyncio.fixture
async def headers(member: User) -> dict:
    token = create_access_token(data={"sub": member.id, "username": member.username, "email": member.email})
    return {"Authorization": f"Bearer {token}"}


def names(sent: list[dict]) -> list[str]:
    return [payload["event"] for payload in sent]


@pytest.mark.asyncio
class TestOptOut:
    @pytest.mark.parametrize("header", [{"DNT": "1"}, {"Sec-GPC": "1"}])
    async def test_consent_events_are_skipped_for_do_not_track(self, client, headers, analytics_sent, header):
        body = {"notice_version": NET_WORTH_NOTICE_VERSION, "age_confirmed": True}
        response = await client.post("/consent/net-worth", json=body, headers={**headers, **header})

        assert response.status_code == 200
        assert analytics_sent == []

    async def test_upload_events_are_skipped_for_do_not_track(self, client, headers, session, member, analytics_sent, monkeypatch):
        await grant_net_worth_consent(session, member)
        passed = []

        async def capture_args(*args):
            passed.append(args)

        monkeypatch.setattr(ingestion_api, "run_ingestion", capture_args)
        files = [("files", ("a.pdf", b"x", "application/pdf"))]
        response = await client.post("/ingestion/upload", files=files, headers={**headers, "DNT": "1"})

        assert response.status_code == 202
        assert analytics_sent == []
        assert passed[0][-1] is True

    async def test_finished_event_is_skipped_when_opted_out(self, fake_pipeline, analytics_sent, tmp_path: Path):
        await background.run_ingestion("run-1", "user-1", [tmp_path / "a.pdf"], None, "USD", None, True)

        assert analytics_sent == []


@pytest.mark.asyncio
class TestConsentEvents:
    async def test_granting_and_withdrawing_are_recorded_without_personal_data(
        self, client, headers, analytics_sent
    ):
        body = {"notice_version": NET_WORTH_NOTICE_VERSION, "age_confirmed": True, "country": "IN"}
        assert (await client.post("/consent/net-worth", json=body, headers=headers)).status_code == 200
        assert (await client.delete("/consent/net-worth", headers=headers)).status_code == 200

        assert names(analytics_sent) == ["net_worth_consent_granted", "net_worth_consent_withdrawn"]
        granted = analytics_sent[0]["properties"]
        assert granted["notice_version"] == NET_WORTH_NOTICE_VERSION
        assert "country" not in granted

    async def test_a_refused_grant_records_nothing(self, client, headers, analytics_sent):
        body = {"notice_version": NET_WORTH_NOTICE_VERSION, "age_confirmed": False}
        assert (await client.post("/consent/net-worth", json=body, headers=headers)).status_code == 400

        assert analytics_sent == []


@pytest.mark.asyncio
class TestUploadEvents:
    @pytest_asyncio.fixture(autouse=True)
    async def consented(self, session, member, monkeypatch):
        await grant_net_worth_consent(session, member)

        async def no_ingestion(*args, **kwargs):
            return None

        monkeypatch.setattr(ingestion_api, "run_ingestion", no_ingestion)

    async def test_an_accepted_upload_is_recorded_with_buckets_only(self, client, headers, analytics_sent):
        files = [("files", ("hdfc_statement.pdf", b"x" * 2048, "application/pdf"))]
        response = await client.post("/ingestion/upload", files=files, headers=headers)

        assert response.status_code == 202
        assert names(analytics_sent) == ["statement_upload_attempted"]
        properties = analytics_sent[0]["properties"]
        assert properties["file_count_bucket"] == "1"
        assert properties["size_bucket_mb"] == "<1"
        assert "hdfc_statement" not in str(analytics_sent)

    async def test_a_rate_limited_upload_is_recorded_as_rejected(
        self, client, headers, analytics_sent, monkeypatch
    ):
        def limited(user_id, size):
            raise HTTPException(status_code=429, detail="slow down")

        monkeypatch.setattr(ingestion_api, "check_rate_limit", limited)
        files = [("files", ("a.pdf", b"x", "application/pdf"))]
        response = await client.post("/ingestion/upload", files=files, headers=headers)

        assert response.status_code == 429
        assert names(analytics_sent) == ["statement_upload_rejected"]
        assert analytics_sent[0]["properties"]["reason"] == "rate_limited"

    async def test_an_oversized_upload_is_recorded_as_rejected(self, client, headers, analytics_sent, monkeypatch):
        monkeypatch.setattr(ingestion_api, "MAX_STATEMENT_SIZE_BYTES", 1)
        files = [("files", ("a.pdf", b"xx", "application/pdf"))]
        response = await client.post("/ingestion/upload", files=files, headers=headers)

        assert response.status_code == 413
        assert analytics_sent[0]["properties"]["reason"] == "too_large"

    async def test_a_bad_request_records_nothing(self, client, headers, analytics_sent):
        files = [("files", ("a.pdf", b"x", "application/pdf")), ("files", ("a.pdf", b"y", "application/pdf"))]
        response = await client.post("/ingestion/upload", files=files, headers=headers)

        assert response.status_code == 400
        assert analytics_sent == []


class FakeRuns:
    def __init__(self, session):
        pass

    async def mark_processing(self, run_id):
        return None

    async def mark_succeeded(self, run_id, positions_count, warnings, **usage):
        return None

    async def mark_failed(self, run_id, message):
        return None


@asynccontextmanager
async def fake_session_context():
    yield object()


@pytest.fixture
def fake_pipeline(monkeypatch):
    async def load(session, user_id, currency):
        return object()

    async def persist(session, run_id, user_id, result):
        return 3, persist.warnings

    persist.warnings = []

    class Result:
        llm_usage = None

    monkeypatch.setattr(background, "session_context", fake_session_context)
    monkeypatch.setattr(background, "IngestionRunRepository", FakeRuns)
    monkeypatch.setattr(background, "load_current_networth", load)
    monkeypatch.setattr(background, "persist_networth", persist)
    monkeypatch.setattr(background, "ingest", lambda *args: Result())
    return persist


@pytest.mark.asyncio
class TestIngestionFinishedEvents:
    async def test_success(self, fake_pipeline, analytics_sent, tmp_path: Path):
        await background.run_ingestion("run-1", "user-1", [tmp_path / "a.pdf"], None, "USD")

        assert names(analytics_sent) == ["statement_ingestion_finished"]
        properties = analytics_sent[0]["properties"]
        assert properties["status"] == "succeeded"
        assert properties["duration_bucket_s"] == "<10"

    async def test_success_with_warnings_is_partial(self, fake_pipeline, analytics_sent, tmp_path: Path):
        fake_pipeline.warnings = ["could not read one file"]

        await background.run_ingestion("run-1", "user-1", [tmp_path / "a.pdf"], None, "USD")

        assert analytics_sent[0]["properties"]["status"] == "partial"
        assert "could not read" not in str(analytics_sent)

    async def test_failure_hides_the_error_text(self, fake_pipeline, analytics_sent, monkeypatch, tmp_path: Path):
        def boom(*args):
            raise RuntimeError("secret account 123456 failed")

        monkeypatch.setattr(background, "ingest", boom)

        await background.run_ingestion("run-1", "user-1", [tmp_path / "a.pdf"], None, "USD")

        assert analytics_sent[0]["properties"]["status"] == "failed"
        assert "123456" not in str(analytics_sent)
