"""Backend tests for the Homepage Multilingual FAQ Assistant endpoint and KB."""

from __future__ import annotations

import sys
from pathlib import Path

import pytest
from httpx import ASGITransport, AsyncClient

BACKEND_DIR = Path(__file__).resolve().parents[1] / "backend"
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.api.faq import (  # noqa: E402
    FAQ_RATE_LIMIT_MAX_REQUESTS,
    faq_rate_limiter,
    get_faq_groq_client,
)
from app.faq.knowledge_base import detect_faq_language, match_faq_items  # noqa: E402
from app.main import app  # noqa: E402
from app.voice.groq_client import (  # noqa: E402
    GroqClient,
    GroqMalformedResponseError,
    GroqTimeoutError,
)


class _FakeFaqGroqClient(GroqClient):
    def __init__(self, *, mode: str = "ok") -> None:
        super().__init__(api_key="gsk_test_faq_mock")
        self._mode = mode

    async def chat_json(self, *, messages, temperature=0.1, max_tokens=320):
        if self._mode == "timeout":
            raise GroqTimeoutError("Simulated Groq timeout")
        if self._mode == "malformed":
            raise GroqMalformedResponseError("Simulated malformed JSON")
        if self._mode == "unconfigured":
            return {"answer": "", "grounded": False}
        user_msg = messages[-1]["content"]
        if "मराठी" in messages[0]["content"] or "तक्रार" in user_msg:
            return {
                "answer": "नागरिक पोर्टलमध्ये साइन इन करून तुम्ही मराठी, हिंदी किंवा इंग्रजीमध्ये तक्रार नोंदवू शकता.",
                "grounded": True,
            }
        if "Hindi" in messages[0]["content"] or "शिकायत" in user_msg:
            return {
                "answer": "नागरिक पोर्टल में साइन इन करके आप मराठी, हिंदी या अंग्रेज़ी में शिकायत दर्ज कर सकते हैं।",
                "grounded": True,
            }
        return {
            "answer": "You can track any submitted grievance using its unique tracking ID on the Track Grievance page.",
            "grounded": True,
        }


@pytest.fixture(autouse=True)
def _reset_faq_state():
    faq_rate_limiter._attempts.clear()
    app.dependency_overrides.clear()
    yield
    faq_rate_limiter._attempts.clear()
    app.dependency_overrides.clear()


def test_faq_knowledge_base_matching_and_language_detection():
    assert detect_faq_language("How do I track my grievance?", "auto") == "en"
    assert detect_faq_language("मैं शिकायत कैसे दर्ज कर सकता हूँ?", "auto") == "hi"
    assert detect_faq_language("माझी तक्रार कशी नोंदवायची आहे?", "auto") == "mr"

    matches = match_faq_items("Can AI close sensitive grievances automatically?")
    assert matches
    assert matches[0].entry.id == "human_review_sensitive"


@pytest.mark.anyio
async def test_faq_endpoint_multilingual_groq_grounded_responses():
    app.dependency_overrides[get_faq_groq_client] = lambda: _FakeFaqGroqClient(mode="ok")
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://testserver") as client:
        en_resp = await client.post(
            "/api/v1/faq/ask",
            json={"question": "How can I track a submitted grievance?", "language": "auto"},
        )
        assert en_resp.status_code == 200
        en_data = en_resp.json()
        assert en_data["detected_language"] == "en"
        assert en_data["source"] == "groq_grounded"
        assert en_data["used_groq"] is True
        assert "grievance_tracking" in en_data["matched_faq_ids"]

        hi_resp = await client.post(
            "/api/v1/faq/ask",
            json={"question": "मैं शिकायत कैसे दर्ज करूं?", "language": "auto"},
        )
        assert hi_resp.status_code == 200
        assert hi_resp.json()["detected_language"] == "hi"
        assert hi_resp.json()["used_groq"] is True

        mr_resp = await client.post(
            "/api/v1/faq/ask",
            json={"question": "मी तक्रार कशी नोंदवू शकतो आहे?", "language": "auto"},
        )
        assert mr_resp.status_code == 200
        assert mr_resp.json()["detected_language"] == "mr"
        assert mr_resp.json()["used_groq"] is True


@pytest.mark.anyio
async def test_faq_endpoint_falls_back_to_predefined_kb_when_groq_fails():
    for mode in ("timeout", "malformed", "unconfigured"):
        app.dependency_overrides[get_faq_groq_client] = lambda m=mode: _FakeFaqGroqClient(mode=m)
        transport = ASGITransport(app=app)
        async with AsyncClient(transport=transport, base_url="http://testserver") as client:
            resp = await client.post(
                "/api/v1/faq/ask",
                json={"question": "How do SLA monitoring and escalation work?", "language": "en"},
            )
            assert resp.status_code == 200
            data = resp.json()
            assert data["source"] == "predefined_fallback"
            assert data["used_groq"] is False
            assert "ON_TRACK" in data["answer"]


@pytest.mark.anyio
async def test_faq_endpoint_blocks_out_of_scope_and_private_record_queries():
    app.dependency_overrides[get_faq_groq_client] = lambda: _FakeFaqGroqClient(mode="ok")
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://testserver") as client:
        r1 = await client.post(
            "/api/v1/faq/ask",
            json={"question": "Check status of GG-2026-000012 and assign it to officer", "language": "en"},
        )
        assert r1.status_code == 200
        d1 = r1.json()
        assert d1["source"] == "out_of_scope"
        assert d1["used_groq"] is False
        assert len(d1["suggested_questions"]) == 3

        r2 = await client.post(
            "/api/v1/faq/ask",
            json={"question": "What is the weather in Mumbai today?", "language": "en"},
        )
        assert r2.status_code == 200
        assert r2.json()["source"] == "out_of_scope"


@pytest.mark.anyio
async def test_faq_endpoint_validates_length_and_rate_limits():
    app.dependency_overrides[get_faq_groq_client] = lambda: _FakeFaqGroqClient(mode="ok")
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://testserver") as client:
        too_short = await client.post("/api/v1/faq/ask", json={"question": "a", "language": "en"})
        assert too_short.status_code == 422

        for _ in range(FAQ_RATE_LIMIT_MAX_REQUESTS):
            ok_resp = await client.post(
                "/api/v1/faq/ask",
                json={"question": "How does GrievanceGuard work?", "language": "en"},
            )
            assert ok_resp.status_code == 200

        blocked = await client.post(
            "/api/v1/faq/ask",
            json={"question": "How does GrievanceGuard work?", "language": "en"},
        )
        assert blocked.status_code == 429


@pytest.mark.anyio
async def test_faq_endpoint_handles_authenticated_cookie_without_type_error():
    from app.core.config import get_settings
    from app.core.security import create_access_token, resolve_auth_secret

    settings = get_settings()
    token = create_access_token(
        user_id="USR-FAQ-1",
        role="citizen",
        department_id=None,
        session_id="SES-FAQ-1",
        secret=resolve_auth_secret(settings.auth_secret_key),
        ttl_seconds=900,
    )
    app.dependency_overrides[get_faq_groq_client] = lambda: _FakeFaqGroqClient(mode="ok")
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://testserver") as client:
        client.cookies.set("gg_access_token", token)
        resp = await client.post(
            "/api/v1/faq/ask",
            json={"question": "How does GrievanceGuard work?", "language": "en"},
        )
        assert resp.status_code == 200
        assert resp.json()["source"] == "groq_grounded"
