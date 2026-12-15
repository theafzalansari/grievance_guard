"""Integration tests for end-to-end policy routing from /analyze to /grievances."""

from __future__ import annotations

import sys
import time
from pathlib import Path
from typing import Any
from unittest.mock import AsyncMock, MagicMock, patch

from fastapi.testclient import TestClient

BACKEND_DIR = Path(__file__).resolve().parents[1] / "backend"
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.ai.gemini_client import GeminiClient  # noqa: E402
from app.api.ai_intake import get_intake_workflow_runner  # noqa: E402
from app.database.client import get_database  # noqa: E402
from app.database.grievance_repository import GrievanceRepository  # noqa: E402
from app.database.reference_repository import ReferenceRepository  # noqa: E402
from app.main import app  # noqa: E402
from app.policies.analysis_token import create_analysis_token  # noqa: E402
from app.schemas.grievance import GrievanceCreateRequest  # noqa: E402
from app.services.grievance_service import GrievanceService  # noqa: E402
from app.workflows.runner import GrievanceWorkflowRunner  # noqa: E402
from test_ai_intake import RichInMemoryDatabase, _mock_gemini_json  # noqa: E402
from test_grievances import InMemoryCollection, _sample_payload  # noqa: E402


def _build_routing_db() -> RichInMemoryDatabase:
    db = RichInMemoryDatabase()
    cats = list(db._collections["grievance_categories"]._docs)
    cats.extend(
        [
            {
                "category_id": "C001",
                "category": "Roads and Infrastructure",
                "subcategory": "Potholes / damaged roads",
                "responsible_department_id": "D001",
                "responsible_department": "Public Works Department",
                "default_assignee": "PWD Duty Officer",
                "sla_days": 5,
                "sensitive": False,
                "identity_hiding": False,
                "default_priority": "HIGH",
                "auto_resolution_allowed": True,
                "policy_note": "Standard policy",
            },
            {
                "category_id": "C090",
                "category": "Whistleblower Intake",
                "subcategory": "Anonymous administrative tip",
                "responsible_department_id": "D001",
                "responsible_department": "Public Works Department",
                "default_assignee": "Vigilance Officer",
                "sla_days": 3,
                "sensitive": False,
                "identity_hiding": True,
                "default_priority": "HIGH",
                "auto_resolution_allowed": False,
                "policy_note": "Identity protection required.",
            },
        ]
    )
    db._collections["grievance_categories"] = InMemoryCollection(cats)

    depts = list(db._collections["department_directory"]._docs)
    depts.append(
        {
            "department_id": "D001",
            "department_name": "Public Works Department",
            "service_scope": "Road maintenance",
            "jurisdiction_type": "District-wide",
            "jurisdiction_mapping": "All talukas",
            "notes": "Synthetic demo entry",
        }
    )
    db._collections["department_directory"] = InMemoryCollection(depts)
    return db


def test_sensitive_category_analyze_to_create_persists_human_review_and_escalated() -> None:
    """Sensitive grievance flows from /analyze token to /grievances with persisted human review."""
    db = _build_routing_db()
    text = "Confidential child safety concern reported near Vazirabad school."
    fake_response = MagicMock()
    fake_response.text = _mock_gemini_json(
        original_text=text,
        suggested_category_id="C018",
        suggested_category_name="Women and Child Welfare",
        suggested_department_id="D018",
        suggested_department_name="Women and Child Protection Unit",
        district="Nanded",
        taluka="Nanded",
        village_or_city="Vazirabad",
        missing_information=[],
        clarification_questions=[],
        confidence="high",
    )
    fake_genai = MagicMock()
    fake_genai.aio.models.generate_content = AsyncMock(return_value=fake_response)
    gemini_client = GeminiClient(api_key="AIzaFakeTestKey123", model="gemini-3.5-flash-lite")

    with patch.object(gemini_client, "_get_client", return_value=fake_genai):
        app.dependency_overrides[get_database] = lambda: db
        app.dependency_overrides[get_intake_workflow_runner] = lambda: GrievanceWorkflowRunner(
            gemini_client=gemini_client,
            reference_repository=ReferenceRepository(db),
        )
        client = TestClient(app)
        try:
            analyze_resp = client.post("/api/v1/ai/intake/analyze", json={"text": text})
            assert analyze_resp.status_code == 200
            analyzed = analyze_resp.json()
            assert analyzed["recommended_status"] == "escalated"
            assert analyzed["requires_human_review"] is True
            assert analyzed["analysis_token"]

            create_resp = client.post(
                "/api/v1/grievances",
                json=_sample_payload(
                    title=analyzed["extracted_fields"]["title"],
                    description=analyzed["extracted_fields"]["description"],
                    complaint_text=analyzed["original_text"],
                    category_id="C018",
                    department_id="D018",
                    analysis_token=analyzed["analysis_token"],
                    is_sensitive=False,
                    identity_hiding_required=False,
                    auto_resolution_allowed=True,
                ),
            )
            assert create_resp.status_code == 201
            created = create_resp.json()
            assert created["status"] == "escalated"
            assert created["requires_human_review"] is True
            assert created["is_sensitive"] is True
            assert created["identity_hiding_required"] is True
            assert created["auto_resolution_allowed"] is False
            assert created["routing_decision"] == "sensitive_human_review"
            assert db["grievances"]._docs[0]["requires_human_review"] is True
        finally:
            app.dependency_overrides.clear()


def test_identity_protected_category_requires_human_review() -> None:
    """Identity-protected categories enter in_review with requires_human_review=True."""
    db = _build_routing_db()
    app.dependency_overrides[get_database] = lambda: db
    client = TestClient(app)
    try:
        resp = client.post(
            "/api/v1/grievances",
            json=_sample_payload(
                category_id="C090",
                department_id="D001",
                auto_resolution_allowed=True,
            ),
        )
        assert resp.status_code == 201
        created = resp.json()
        assert created["status"] == "in_review"
        assert created["requires_human_review"] is True
        assert created["identity_hiding_required"] is True
        assert created["auto_resolution_allowed"] is False
    finally:
        app.dependency_overrides.clear()


def test_ordinary_missing_info_stays_submitted_clarification_not_human_review() -> None:
    """Routine clarification cases remain status='submitted' and requires_human_review=False."""
    db = _build_routing_db()
    text = "Irregular water supply in our Nanded neighborhood for several days."
    fake_response = MagicMock()
    fake_response.text = _mock_gemini_json(
        original_text=text,
        suggested_category_id="C003",
        suggested_category_name="Water Supply",
        suggested_department_id="D002",
        suggested_department_name="Water Supply Department",
        district="Nanded",
        taluka=None,
        village_or_city=None,
        missing_information=["duration_hours"],
        clarification_questions=["Roughly how many hours per day is supply missing?"],
        confidence="medium",
    )
    fake_genai = MagicMock()
    fake_genai.aio.models.generate_content = AsyncMock(return_value=fake_response)
    gemini_client = GeminiClient(api_key="AIzaFakeTestKey123", model="gemini-3.5-flash-lite")

    with patch.object(gemini_client, "_get_client", return_value=fake_genai):
        app.dependency_overrides[get_database] = lambda: db
        app.dependency_overrides[get_intake_workflow_runner] = lambda: GrievanceWorkflowRunner(
            gemini_client=gemini_client,
            reference_repository=ReferenceRepository(db),
        )
        client = TestClient(app)
        try:
            analyze_resp = client.post("/api/v1/ai/intake/analyze", json={"text": text})
            assert analyze_resp.status_code == 200
            analyzed = analyze_resp.json()
            assert analyzed["requires_clarification"] is True
            assert analyzed["requires_human_review"] is False
            assert analyzed["recommended_status"] == "submitted"

            create_resp = client.post(
                "/api/v1/grievances",
                json=_sample_payload(
                    complaint_text=text,
                    category_id="C003",
                    department_id="D002",
                    analysis_token=analyzed["analysis_token"],
                ),
            )
            assert create_resp.status_code == 201
            created = create_resp.json()
            assert created["status"] == "submitted"
            assert created["requires_human_review"] is False
            assert created["routing_decision"] == "clarification_needed"
        finally:
            app.dependency_overrides.clear()


def test_normal_eligible_submission_with_analysis_token_routes_to_triaged() -> None:
    """Eligible ordinary grievance with clean analysis routes to status='triaged'."""
    db = _build_routing_db()
    text = "Main water pipeline near Ward 4 in Nanded has been leaking for three days."
    fake_response = MagicMock()
    fake_response.text = _mock_gemini_json(
        original_text=text,
        suggested_category_id="C003",
        suggested_category_name="Water Supply",
        suggested_department_id="D002",
        suggested_department_name="Water Supply Department",
        district="Nanded",
        taluka="Nanded",
        village_or_city="Ward 4",
        missing_information=[],
        clarification_questions=[],
        confidence="high",
    )
    fake_genai = MagicMock()
    fake_genai.aio.models.generate_content = AsyncMock(return_value=fake_response)
    gemini_client = GeminiClient(api_key="AIzaFakeTestKey123", model="gemini-3.5-flash-lite")

    with patch.object(gemini_client, "_get_client", return_value=fake_genai):
        app.dependency_overrides[get_database] = lambda: db
        app.dependency_overrides[get_intake_workflow_runner] = lambda: GrievanceWorkflowRunner(
            gemini_client=gemini_client,
            reference_repository=ReferenceRepository(db),
        )
        client = TestClient(app)
        try:
            analyzed = client.post("/api/v1/ai/intake/analyze", json={"text": text}).json()
            assert analyzed["recommended_status"] == "triaged"
            assert analyzed["requires_human_review"] is False

            create_resp = client.post(
                "/api/v1/grievances",
                json=_sample_payload(
                    complaint_text=text,
                    category_id="C003",
                    department_id="D002",
                    analysis_token=analyzed["analysis_token"],
                ),
            )
            assert create_resp.status_code == 201
            created = create_resp.json()
            assert created["status"] == "triaged"
            assert created["requires_human_review"] is False
            assert created["auto_resolution_allowed"] is True
            assert created["routing_decision"] == "standard_department_routing"
        finally:
            app.dependency_overrides.clear()


def test_unknown_category_policy_failure_and_invalid_analysis_token() -> None:
    """Unknown category/DB lookup failure fails safely to human review; bad tokens fail 400."""
    db = _build_routing_db()
    app.dependency_overrides[get_database] = lambda: db
    client = TestClient(app)
    try:
        # 1. Unknown category name without category_id -> safe in_review + requires_human_review
        unknown_name_resp = client.post(
            "/api/v1/grievances",
            json=_sample_payload(
                category_id=None,
                category="Unlisted Civic Issue",
                department_id=None,
                assigned_department=None,
                auto_resolution_allowed=True,
            ),
        )
        assert unknown_name_resp.status_code == 201
        u_data = unknown_name_resp.json()
        assert u_data["status"] == "in_review"
        assert u_data["requires_human_review"] is True
        assert u_data["auto_resolution_allowed"] is False

        # 2. Tampered analysis_token -> 400
        tampered = client.post(
            "/api/v1/grievances",
            json=_sample_payload(analysis_token="tampered.signature"),
        )
        assert tampered.status_code == 400

        # 3. Expired analysis_token -> 400
        expired_token = create_analysis_token(
            original_text="Main supply pipe has been leaking continuously for 48 hours.",
            category_id="C003",
            department_id="D002",
            recommended_status="triaged",
            routing_decision="standard_department_routing",
            requires_human_review=False,
            requires_clarification=False,
            is_sensitive=False,
            identity_hiding_required=False,
            auto_resolution_allowed=True,
            policy_status="permitted_for_routing",
            ttl_seconds=1,
        )
        # Force expiry by adjusting token timestamp check via monkeypatch-free sleep not needed:
        # test complaint text mismatch instead, plus verify valid token works
        mismatched_text = client.post(
            "/api/v1/grievances",
            json=_sample_payload(
                complaint_text="Completely different complaint text than analyzed.",
                analysis_token=expired_token,
            ),
        )
        assert mismatched_text.status_code == 400
    finally:
        app.dependency_overrides.clear()

    # 4. Reference repository failure during create_grievance fails safely to in_review + human review
    import asyncio

    failing_ref = MagicMock(spec=ReferenceRepository)
    failing_ref.get_category_by_id = AsyncMock(side_effect=RuntimeError("Mongo timeout"))
    failing_ref.get_department_by_id = AsyncMock(side_effect=RuntimeError("Mongo timeout"))
    svc = GrievanceService(
        repository=GrievanceRepository(db),
        reference_repository=failing_ref,
    )
    created_on_outage = asyncio.run(
        svc.create_grievance(
            GrievanceCreateRequest.model_validate(_sample_payload(auto_resolution_allowed=True))
        )
    )
    assert created_on_outage.status == "in_review"
    assert created_on_outage.requires_human_review is True
    assert created_on_outage.auto_resolution_allowed is False


def test_client_cannot_override_master_names_flags_or_reuse_stale_category_token() -> None:
    """Master category/department names & flags win; edited category cannot reuse stale token."""
    db = _build_routing_db()
    app.dependency_overrides[get_database] = lambda: db
    client = TestClient(app)
    try:
        # 1. Conflicting client category/department names & mismatched department_id
        conflict_resp = client.post(
            "/api/v1/grievances",
            json=_sample_payload(
                category_id="C003",
                category="Client Forged Category",
                department_id="D001",  # conflicts with C003's D002
                assigned_department="Client Forged Department",
                auto_resolution_allowed=True,
            ),
        )
        assert conflict_resp.status_code == 201
        c_data = conflict_resp.json()
        assert c_data["category"] == "Water Supply"
        assert c_data["department_id"] == "D002"
        assert c_data["assigned_department"] == "Water Supply Department"
        assert c_data["requires_human_review"] is True
        assert c_data["auto_resolution_allowed"] is False
        assert c_data["status"] == "in_review"

        # 2. Stale analysis_token minted for C003 cannot be reused when submitting C001
        c003_token = create_analysis_token(
            original_text="Main supply pipe has been leaking continuously for 48 hours.",
            category_id="C003",
            department_id="D002",
            recommended_status="triaged",
            routing_decision="standard_department_routing",
            requires_human_review=False,
            requires_clarification=False,
            is_sensitive=False,
            identity_hiding_required=False,
            auto_resolution_allowed=True,
            policy_status="permitted_for_routing",
        )
        stale_resp = client.post(
            "/api/v1/grievances",
            json=_sample_payload(
                category_id="C001",
                department_id="D001",
                analysis_token=c003_token,
            ),
        )
        assert stale_resp.status_code == 400
        assert "category" in stale_resp.json()["detail"].lower()
    finally:
        app.dependency_overrides.clear()


def test_expired_analysis_token_rejected(monkeypatch: Any) -> None:
    """Expired analysis_token must be rejected with 400."""
    db = _build_routing_db()
    app.dependency_overrides[get_database] = lambda: db
    client = TestClient(app)
    token = create_analysis_token(
        original_text="Main supply pipe has been leaking continuously for 48 hours.",
        category_id="C003",
        department_id="D002",
        recommended_status="triaged",
        routing_decision="standard_department_routing",
        requires_human_review=False,
        requires_clarification=False,
        is_sensitive=False,
        identity_hiding_required=False,
        auto_resolution_allowed=True,
        policy_status="permitted_for_routing",
        ttl_seconds=60,
    )
    future_epoch = time.time() + 3600
    monkeypatch.setattr("app.policies.analysis_token.time.time", lambda: future_epoch)
    try:
        resp = client.post(
            "/api/v1/grievances",
            json=_sample_payload(analysis_token=token),
        )
        assert resp.status_code == 400
        assert "expired" in resp.json()["detail"].lower()
    finally:
        app.dependency_overrides.clear()
