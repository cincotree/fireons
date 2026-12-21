from contextlib import asynccontextmanager
from pathlib import Path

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


def test_campaign_values_are_validated():
    cleaned = analytics.clean_campaign(
        {"utm_source": "Reddit", "utm_campaign": "fire-india-launch", "ref": "a@b.com", "email": "pat@example.com"}
    )

    assert cleaned == {"utm_source": "reddit", "utm_campaign": "fire-india-launch"}
    for value in ["", "-lead", "has space", "x" * 41, 5, None]:
        assert analytics.clean_campaign({"ref": value}) == {}


def test_buckets():
    assert [analytics.file_count_bucket(n) for n in (1, 2, 6)] == ["1", "2-5", "6+"]
    assert [analytics.size_bucket_mb(n * 1024 * 1024) for n in (0, 5, 11)] == ["<1", "1-10", ">10"]
    assert [analytics.duration_bucket_s(n) for n in (1, 30, 100, 400)] == ["<10", "10-60", "60-300", ">300"]


@pytest.mark.asyncio
async def test_capture_sends_only_allow_listed_properties_without_a_person(analytics_sent):
    await analytics.capture(
        "sign_up", {"provider": "google", "email": "pat@example.com", "amount": 1200, "utm_source": "reddit"}
    )

    properties = analytics_sent[0]["properties"]
    assert properties["provider"] == "google" and properties["utm_source"] == "reddit"
    assert "email" not in properties and "amount" not in properties
    assert properties["$process_person_profile"] is False
    assert properties["$geoip_disable"] is True


@pytest.mark.asyncio
async def test_nothing_is_sent_without_a_key(monkeypatch):
    sent = []

    async def record(host, payload):
        sent.append(payload)

    monkeypatch.setattr(analytics, "get_app_settings", lambda: AppSettings(_env_file=None, secret_key="x"))
    monkeypatch.setattr(analytics, "post_event", record)

    await analytics.capture("login")

    assert sent == []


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
class TestConsentEvents:
    async def test_granting_and_withdrawing_are_recorded_without_personal_data(
        self, client, headers, analytics_sent
    ):
        body = {"notice_version": NET_WORTH_NOTICE_VERSION, "age_confirmed": True, "country": "IN"}
        assert (await client.post("/consent/net-worth", json=body, headers=headers)).status_code == 200
        assert (await client.delete("/consent/net-worth", headers=headers)).status_code == 200

        assert names(analytics_sent) == ["net_worth_consent_granted", "net_worth_consent_withdrawn"]
        assert "country" not in analytics_sent[0]["properties"]

    @pytest.mark.parametrize("header", [{"DNT": "1"}, {"Sec-GPC": "1"}])
    async def test_do_not_track_sends_nothing(self, client, headers, analytics_sent, header):
        body = {"notice_version": NET_WORTH_NOTICE_VERSION, "age_confirmed": True}
        response = await client.post("/consent/net-worth", json=body, headers={**headers, **header})

        assert response.status_code == 200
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
        assert analytics_sent[0]["properties"]["size_bucket_mb"] == "<1"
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
        assert analytics_sent[0]["properties"]["reason"] == "rate_limited"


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
        return 3, []

    class Result:
        llm_usage = None

    monkeypatch.setattr(background, "session_context", fake_session_context)
    monkeypatch.setattr(background, "IngestionRunRepository", FakeRuns)
    monkeypatch.setattr(background, "load_current_networth", load)
    monkeypatch.setattr(background, "persist_networth", persist)
    monkeypatch.setattr(background, "ingest", lambda *args: Result())


@pytest.mark.asyncio
class TestIngestionFinishedEvents:
    async def test_success(self, fake_pipeline, analytics_sent, tmp_path: Path):
        await background.run_ingestion("run-1", "user-1", [tmp_path / "a.pdf"], None, "USD")

        assert names(analytics_sent) == ["statement_ingestion_finished"]
        assert analytics_sent[0]["properties"]["status"] == "succeeded"

    async def test_failure_hides_the_error_text(self, fake_pipeline, analytics_sent, monkeypatch, tmp_path: Path):
        def boom(*args):
            raise RuntimeError("secret account 123456 failed")

        monkeypatch.setattr(background, "ingest", boom)

        await background.run_ingestion("run-1", "user-1", [tmp_path / "a.pdf"], None, "USD")

        assert analytics_sent[0]["properties"]["status"] == "failed"
        assert "123456" not in str(analytics_sent)
