"""Comprehensive backend tests for the AI Staff Copilot (Officer + Department)."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
from typing import Any

from fastapi.testclient import TestClient
import pytest

from app.api.auth_deps import get_current_user
from app.api.copilot import get_copilot_service
from app.core.config import Settings
from app.copilot.pii import sanitize_copilot_text, sanitize_grievance_for_llm
from app.copilot.service import (
    _COPILOT_RATE_BUCKETS,
    _COPILOT_SESSIONS,
    StaffCopilotService,
    detect_copilot_language,
)
from app.copilot.tools import CopilotToolkit, ToolAuthorizationError
from app.main import app
from app.schemas.auth import UserPublicResponse
from app.voice.groq_client import (
    GroqNotConfiguredError,
    GroqRateLimitError,
    GroqTimeoutError,
)
from tests.test_grievances import InMemoryDatabase


class FakeGroqClient:
    """Mock GroqClient that never makes external network calls."""

    def __init__(self, *, response_payload: dict[str, Any] | None = None, error: Exception | None = None) -> None:
        self.calls: list[list[dict[str, str]]] = []
        self._payload = response_payload or {
            "response": "Grounded summary citing GG-2026-000901.",
            "recommendations": ["Review SLA deadline and assign field inspection."],
            "draft_response": "Your grievance GG-2026-000901 is under active review.",
        }
        self._error = error

    async def chat_json(
        self,
        *,
        messages: list[dict[str, str]],
        temperature: float = 0.2,
        max_tokens: int = 900,
    ) -> dict[str, Any]:
        self.calls.append(messages)
        if self._error is not None:
            raise self._error
        return self._payload


def _make_user(*, user_id: str, role: str, dept_id: str | None = None) -> UserPublicResponse:
    now = datetime.now(timezone.utc)
    return UserPublicResponse(
        user_id=user_id,
        email=f"{user_id.lower()}@example.gov.in",
        full_name=f"User {user_id}",
        role=role,  # type: ignore[arg-type]
        department_id=dept_id,
        department_name="Water Supply Department" if dept_id == "D002" else "Roads Department" if dept_id == "D001" else None,
        is_active=True,
        created_at=now,
        updated_at=now,
    )


async def _seed_db() -> InMemoryDatabase:
    db = InMemoryDatabase()
    now = datetime.now(timezone.utc)
    await db["grievance_categories"].insert_one(
        {
            "category_id": "C003",
            "category": "Water Supply",
            "subcategory": "Pipeline leakage",
            "responsible_department_id": "D002",
            "sla_days": 3,
            "sensitive": False,
            "identity_hiding": False,
            "auto_resolution_allowed": False,
        }
    )
    await db["grievances"].insert_one(
        {
            "grievance_id": "GG-2026-000901",
            "title": "Main pipeline leak near market",
            "description": "Citizen 9876543210 reported leak, Aadhaar 1234 5678 9012, email test@example.com",
            "language": "English",
            "category_id": "C003",
            "category": "Water Supply",
            "subcategory": "Pipeline leakage",
            "department_id": "D002",
            "assigned_department": "Water Supply Department",
            "assigned_staff_user_id": "USR-OFF-1",
            "location": {"district": "Pune", "taluka": "Haveli", "village_or_city": "Sector 4"},
            "broad_location_taluka": "Haveli",
            "priority": "critical",
            "priority_score": 92.0,
            "priority_band": "critical",
            "priority_explanation": {"explanation_text": "High severity and high urgency."},
            "status": "in_review",
            "is_sensitive": False,
            "identity_hiding_required": False,
            "auto_resolution_allowed": False,
            "submission_date": now - timedelta(days=5),
            "created_at": now - timedelta(days=5),
            "updated_at": now - timedelta(hours=2),
        }
    )
    await db["grievances"].insert_one(
        {
            "grievance_id": "GG-2026-000902",
            "title": "Potholes on highway",
            "description": "Road damage in D001",
            "language": "English",
            "category_id": "C001",
            "category": "Roads",
            "department_id": "D001",
            "assigned_department": "Roads Department",
            "location": {"district": "Nashik", "taluka": "Nashik"},
            "priority": "medium",
            "status": "submitted",
            "submission_date": now - timedelta(hours=10),
            "created_at": now - timedelta(hours=10),
            "updated_at": now - timedelta(hours=10),
        }
    )
    await db["grievance_history"].insert_one(
        {
            "historical_id": "HIST-2025-101",
            "category_id": "C003",
            "category": "Water Supply",
            "subcategory": "Pipeline leakage",
            "resolution_notes": "Valve isolated and burst pipe replaced within 48 hours.",
        }
    )
    await db["incident_clusters"].insert_one(
        {
            "cluster_id": "CLU-2026-000901",
            "category_id": "C003",
            "category": "Water Supply",
            "grievance_ids": ["GG-2026-000901"],
            "location": {"district": "Pune", "taluka": "Haveli"},
            "status": "active",
            "updated_at": now,
        }
    )
    return db


def test_pii_sanitization_and_language_detection() -> None:
    cleaned = sanitize_copilot_text(
        "Call 9876543210 or mail citizen@example.com Aadhaar 1234-5678-9012 key gsk_secret123"
    )
    assert "9876543210" not in cleaned
    assert "citizen@example.com" not in cleaned
    assert "1234-5678-9012" not in cleaned
    assert "gsk_secret123" not in cleaned
    assert "[REDACTED_PHONE]" in cleaned
    assert "[REDACTED_EMAIL]" in cleaned
    assert "[REDACTED_AADHAAR]" in cleaned

    assert detect_copilot_language("Summarize pending cases", "auto") == "English"
    assert detect_copilot_language("मेरी लंबित शिकायतें बताएं", "auto") == "Hindi"
    assert detect_copilot_language("माझ्या प्रलंबित तक्रारी सांगा आहे", "auto") == "Marathi"
    assert detect_copilot_language("Explain priority", "Marathi") == "Marathi"


@pytest.mark.anyio
async def test_toolkit_rbac_prevents_cross_role_access() -> None:
    db = await _seed_db()
    toolkit = CopilotToolkit(database=db, settings=Settings(groq_api_key="test"))
    officer = _make_user(user_id="USR-OFF-1", role="officer")
    dept_user = _make_user(user_id="USR-DEPT-2", role="department_user", dept_id="D002")

    with pytest.raises(ToolAuthorizationError):
        await toolkit.execute_tool(user=officer, tool_name="get_department_officer_workload")

    with pytest.raises(ToolAuthorizationError):
        await toolkit.execute_tool(user=dept_user, tool_name="get_my_workload")

    workload_data, _ = await toolkit.execute_tool(
        user=dept_user, tool_name="get_department_officer_workload"
    )
    assert workload_data["department_id"] == "D002"
    assert "staff_workload" in workload_data

    sanitized = sanitize_grievance_for_llm(
        (await db["grievances"].find_one({"grievance_id": "GG-2026-000901"})) or {}
    )
    assert "9876543210" not in sanitized["description_excerpt"]
    assert "1234 5678 9012" not in sanitized["description_excerpt"]


@pytest.mark.anyio
async def test_copilot_endpoints_officer_department_rbac_and_errors() -> None:
    _COPILOT_SESSIONS.clear()
    _COPILOT_RATE_BUCKETS.clear()
    db = await _seed_db()
    fake_groq = FakeGroqClient()
    settings = Settings(
        groq_api_key="fake-key",
        voice_rate_limit_max_attempts=5,
        voice_rate_limit_window_seconds=60,
    )
    svc = StaffCopilotService(database=db, settings=settings, groq_client=fake_groq)  # type: ignore[arg-type]

    current_user_holder: dict[str, UserPublicResponse] = {
        "user": _make_user(user_id="USR-OFF-1", role="officer")
    }
    app.dependency_overrides[get_current_user] = lambda: current_user_holder["user"]
    app.dependency_overrides[get_copilot_service] = lambda: svc

    try:
        with TestClient(app) as client:
            # 1. Officer suggestions
            sug_resp = client.get("/api/v1/copilot/suggestions")
            assert sug_resp.status_code == 200
            assert sug_resp.json()["role"] == "officer"
            assert len(sug_resp.json()["suggestions"]) >= 4

            # 2. Officer chat with grievance context & RAG fallback
            chat_resp = client.post(
                "/api/v1/copilot/chat",
                json={
                    "message": "Explain priority and find similar historical cases for GG-2026-000901",
                    "grievance_id": "GG-2026-000901",
                    "language": "auto",
                },
            )
            assert chat_resp.status_code == 200
            body = chat_resp.json()
            assert body["role"] == "officer"
            assert body["detected_language"] == "English"
            assert "get_my_grievance_details" in body["tool_calls"]
            assert "get_priority_explanation" in body["tool_calls"]
            assert "search_similar_historical_cases" in body["tool_calls"]
            assert body["metadata"]["is_ai_advisory"] is True
            # Verify PII was scrubbed before sending to Groq
            sent_prompt = fake_groq.calls[-1][-1]["content"]
            assert "9876543210" not in sent_prompt
            assert "1234 5678 9012" not in sent_prompt

            # Verify no unintended write occurred on grievance status
            gdoc = await db["grievances"].find_one({"grievance_id": "GG-2026-000901"})
            assert gdoc is not None
            assert gdoc["status"] == "in_review"

            conv_id = body["conversation_id"]

            # 3. Conversation ownership check (another officer cannot delete)
            current_user_holder["user"] = _make_user(user_id="USR-OFF-2", role="officer")
            del_forbidden = client.delete(f"/api/v1/copilot/conversations/{conv_id}")
            assert del_forbidden.status_code == 403

            # Owner can delete
            current_user_holder["user"] = _make_user(user_id="USR-OFF-1", role="officer")
            del_ok = client.delete(f"/api/v1/copilot/conversations/{conv_id}")
            assert del_ok.status_code == 200

            # 4. Department user isolation (D002 only, never sees D001)
            current_user_holder["user"] = _make_user(
                user_id="USR-DEPT-2", role="department_user", dept_id="D002"
            )
            dept_sug = client.get("/api/v1/copilot/suggestions")
            assert dept_sug.status_code == 200
            assert dept_sug.json()["role"] == "department_user"

            dept_chat = client.post(
                "/api/v1/copilot/chat",
                json={"message": "आमच्या विभागातील GIS हॉटस्पॉट आणि SLA स्थिती सांगा", "language": "auto"},
            )
            assert dept_chat.status_code == 200
            dbody = dept_chat.json()
            assert dbody["detected_language"] == "Marathi"
            assert "get_department_hotspots" in dbody["tool_calls"]
            assert "GG-2026-000902" not in json.dumps(dbody["structured_summary"])

            # 5. Admin allowed (200) and Citizen rejected (403)
            current_user_holder["user"] = _make_user(user_id="USR-admin", role="admin")
            admin_resp = client.post("/api/v1/copilot/chat", json={"message": "Summarize pending grievances"})
            assert admin_resp.status_code == 200
            assert admin_resp.json()["role"] == "admin"

            current_user_holder["user"] = _make_user(user_id="USR-citizen", role="citizen")
            blocked_resp = client.post("/api/v1/copilot/chat", json={"message": "Hello"})
            assert blocked_resp.status_code == 403

            # 6. Empty & oversized messages rejected (422)
            current_user_holder["user"] = _make_user(user_id="USR-OFF-1", role="officer")
            assert client.post("/api/v1/copilot/chat", json={"message": ""}).status_code == 422
            assert client.post("/api/v1/copilot/chat", json={"message": "x" * 2005}).status_code == 422

            # 7. Groq timeout / rate-limit / unconfigured handling
            for err, expected_code in (
                (GroqTimeoutError("timeout"), 504),
                (GroqRateLimitError("429"), 429),
                (GroqNotConfiguredError("missing"), 503),
            ):
                _COPILOT_RATE_BUCKETS.clear()
                err_svc = StaffCopilotService(
                    database=db, settings=settings, groq_client=FakeGroqClient(error=err)  # type: ignore[arg-type]
                )
                app.dependency_overrides[get_copilot_service] = lambda s=err_svc: s
                er = client.post("/api/v1/copilot/chat", json={"message": "Show SLA"})
                assert er.status_code == expected_code

            # 8. Per-user rate limit
            _COPILOT_RATE_BUCKETS.clear()
            app.dependency_overrides[get_copilot_service] = lambda: svc
            for _ in range(5):
                ok = client.post("/api/v1/copilot/chat", json={"message": "Pending summary"})
                assert ok.status_code == 200
            limited = client.post("/api/v1/copilot/chat", json={"message": "Pending summary"})
            assert limited.status_code == 429
    finally:
        app.dependency_overrides.clear()
        _COPILOT_SESSIONS.clear()
        _COPILOT_RATE_BUCKETS.clear()


import json  # noqa: E402
