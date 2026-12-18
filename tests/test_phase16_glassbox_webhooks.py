"""Phase 16 tests: AI_SYSTEM audit trail, ActionDispatcher, secure Webhooks, Langfuse & Glass-Box RBAC."""

from __future__ import annotations

import hmac
import hashlib
import json

import httpx
import pytest
from fastapi.testclient import TestClient

from app.agents.observability import build_langfuse_trace_url
from app.core.config import Settings
from app.database.action_repository import ActionRepository
from app.database.audit_repository import AuditRepository
from app.database.client import get_database
from app.main import app
from app.services.action_dispatcher import ActionDispatcher
from app.services.audit_service import AuditService
from app.services.webhook_service import (
    WebhookService,
    compute_hmac_signature,
    sanitize_webhook_payload,
    validate_webhook_destination,
)
from tests.test_grievances import InMemoryDatabase


def test_ssrf_protection_blocks_localhost_private_and_metadata_ips() -> None:
    assert validate_webhook_destination("http://localhost:8000/hook", require_https=False)[0] is False
    assert validate_webhook_destination("http://127.0.0.1/hook", require_https=False)[0] is False
    assert validate_webhook_destination("http://169.254.169.254/latest/meta-data", require_https=False)[0] is False
    assert validate_webhook_destination("http://10.0.0.5/hook", require_https=False)[0] is False
    assert validate_webhook_destination("http://192.168.1.10/hook", require_https=False)[0] is False
    assert validate_webhook_destination("http://example.com/hook", require_https=True)[0] is False
    assert validate_webhook_destination("https://hooks.example.org/grievance", require_https=True)[0] is True


def test_hmac_signature_and_payload_sanitization() -> None:
    payload = sanitize_webhook_payload(
        {
            "grievance_id": "GG-2026-000001",
            "complaint_text": "Private citizen text",
            "email": "citizen@example.com",
            "phone": "9999999999",
            "department_id": "D002",
        }
    )
    assert "complaint_text" not in payload
    assert "email" not in payload
    assert "phone" not in payload
    assert payload["department_id"] == "D002"

    body = json.dumps(payload, sort_keys=True).encode("utf-8")
    sig = compute_hmac_signature("test-secret", body)
    expected = "sha256=" + hmac.new(b"test-secret", body, hashlib.sha256).hexdigest()
    assert hmac.compare_digest(sig, expected)


@pytest.mark.anyio
async def test_webhook_mock_receiver_hmac_retry_and_action_idempotency() -> None:
    fake_db = InMemoryDatabase()
    action_repo = ActionRepository(fake_db)
    audit_svc = AuditService(AuditRepository(fake_db))

    attempts = {"count": 0}
    received_headers: dict[str, str] = {}

    async def handler(request: httpx.Request) -> httpx.Response:
        attempts["count"] += 1
        if attempts["count"] == 1:
            return httpx.Response(503, json={"error": "temporary"})
        received_headers.update(dict(request.headers))
        return httpx.Response(200, json={"ok": True})

    transport = httpx.MockTransport(handler)
    settings = Settings(
        webhooks_enabled=True,
        webhook_endpoint_url="https://mock-receiver.example.org/webhook",
        webhook_signing_secret="super-secret-signing-key",
        webhook_max_retries=2,
    )
    webhook_svc = WebhookService(
        action_repository=action_repo,
        settings=settings,
        client_factory=lambda: httpx.AsyncClient(transport=transport),
        allow_insecure_for_test=True,
    )
    dispatcher = ActionDispatcher(
        action_repository=action_repo,
        audit_service=audit_svc,
        webhook_service=webhook_svc,
    )

    first = await dispatcher.dispatch(
        event_type="DEPARTMENT_ASSIGNED",
        grievance_id="GG-2026-000501",
        actor_type="AI_SYSTEM",
        correlation_id="CORR-TEST-1",
        policy_rule_id="RULE_DEPARTMENT_ROUTING",
        payload={"department_id": "D002", "email": "hidden@example.com"},
    )
    assert first["execution_status"] == "SUCCEEDED"
    assert attempts["count"] == 2  # 1 retry after 503 -> 200
    assert "x-grievanceguard-signature" in received_headers

    # Idempotent duplicate dispatch with same correlation_id must not re-deliver
    second = await dispatcher.dispatch(
        event_type="DEPARTMENT_ASSIGNED",
        grievance_id="GG-2026-000501",
        actor_type="AI_SYSTEM",
        correlation_id="CORR-TEST-1",
        payload={"department_id": "D002"},
    )
    assert second["action_id"] == first["action_id"]
    assert attempts["count"] == 2

    deliveries, total = await action_repo.list_webhook_deliveries(grievance_id="GG-2026-000501")
    assert total == 1
    assert deliveries[0]["delivery_status"] == "DELIVERED"
    assert deliveries[0]["retry_count"] == 1


@pytest.mark.anyio
async def test_ai_system_audit_provenance_and_glassbox_case_card_endpoint() -> None:
    fake_db = InMemoryDatabase()
    await fake_db["grievance_categories"].insert_one(
        {
            "category_id": "C001",
            "category": "Water Supply",
            "subcategory": "Pipeline Burst",
            "responsible_department_id": "D002",
            "responsible_department": "Water Supply Department",
            "sla_days": 5,
            "sensitive": False,
            "identity_hiding": False,
            "auto_resolution_allowed": True,
            "default_priority": "HIGH",
        }
    )
    await fake_db["department_directory"].insert_one(
        {"department_id": "D002", "department_name": "Water Supply Department"}
    )

    app.dependency_overrides[get_database] = lambda: fake_db
    client = TestClient(app)
    try:
        resp = client.post(
            "/api/v1/grievances",
            json={
                "title": "Water leak near school",
                "description": "Main pipe leaking near school road.",
                "language": "English",
                "category_id": "C001",
                "category": "Water Supply",
                "department_id": "D002",
                "location": {"district": "Nanded", "taluka": "Bhokar", "village_or_city": "Bhokar"},
                "urgency": "high",
                "severity": "high",
                "affected_population": 300,
                "ai_provenance": {
                    "intake_executed": True,
                    "model_provider": "google-genai",
                    "model_name": "gemini-2.5-flash",
                    "confidence": "high",
                    "detected_language": "English",
                    "ai_summary": "Water pipe leak near school.",
                    "rag": {
                        "executed": True,
                        "retrieval_service": "mongo-vector-v1",
                        "similar_cases_count": 1,
                        "precedents": [
                            {"grievance_id": "GRV-00012", "category": "Water Supply", "similarity_score": 0.91}
                        ],
                    },
                },
            },
        )
        assert resp.status_code == 201, resp.text
        gid = resp.json()["grievance_id"]

        # Verify AI_SYSTEM audit events vs citizen event
        audits = client.get(f"/api/v1/audit-logs?entity_id={gid}&actor_type=AI_SYSTEM")
        assert audits.status_code == 200
        ai_events = audits.json()["items"]
        assert any(e["event_type"] == "CATEGORY_CLASSIFIED" and e["model_name"] == "gemini-2.5-flash" for e in ai_events)
        assert any(e["event_type"] == "POLICY_EVALUATED" and e["model_name"] is None and e["policy_rule_id"] for e in ai_events)

        # Verify Glass-Box Case Card endpoint
        card_resp = client.get(f"/api/v1/grievances/{gid}/explainability")
        assert card_resp.status_code == 200
        card = card_resp.json()
        assert card["intake"]["executed"] is True
        assert card["intake"]["model_name"] == "gemini-2.5-flash"
        assert card["historical_rag"]["executed"] is True
        assert card["historical_rag"]["similar_cases_count"] == 1
        assert card["policy"]["executed"] is True
        assert card["decision"]["selected_department"] is not None
        assert len(card["action"]["actions"]) >= 1
    finally:
        app.dependency_overrides.clear()


def test_langfuse_trace_url_never_fabricates_when_unconfigured() -> None:
    assert build_langfuse_trace_url(None) is None
    assert build_langfuse_trace_url("") is None
