"""Unit tests for Phase 5 deterministic policy engine and intake/grievance integration."""

import json
import sys
from pathlib import Path
from typing import Any
from unittest.mock import AsyncMock, MagicMock, patch

from fastapi.testclient import TestClient

BACKEND_DIR = Path(__file__).resolve().parents[1] / "backend"
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.ai.gemini_client import GeminiClient  # noqa: E402
from app.ai.intake_schemas import GeminiExtractedPayload  # noqa: E402
from app.api.ai_intake import get_intake_workflow_runner  # noqa: E402
from app.database.client import get_database  # noqa: E402
from app.database.reference_repository import ReferenceRepository  # noqa: E402
from app.main import app  # noqa: E402
from app.policies.engine import DeterministicPolicyEngine  # noqa: E402
from app.workflows.runner import GrievanceWorkflowRunner  # noqa: E402
from test_ai_intake import RichInMemoryDatabase  # noqa: E402


def _make_ai_output(**overrides: Any) -> GeminiExtractedPayload:
    base: dict[str, Any] = {
        "original_text": "Pipeline leaking near Ward 4 in Nanded.",
        "detected_language": "English",
        "complaint_summary": "Water pipeline leak in Ward 4.",
        "suggested_title": "Water pipeline leak in Ward 4",
        "issue_description": "Pipeline leaking near Ward 4 in Nanded.",
        "suggested_category_id": "C003",
        "suggested_category_name": "Water Supply",
        "suggested_subcategory": "Pipeline leakage",
        "suggested_department_id": "D002",
        "suggested_department_name": "Water Supply Department",
        "district": "Nanded",
        "taluka": "Nanded",
        "village_or_city": "Ward 4",
        "relevant_entities": ["Ward 4", "pipeline"],
        "missing_information": [],
        "clarification_questions": [],
        "confidence": "high",
        "explanation": "Matched Water Supply.",
    }
    base.update(overrides)
    return GeminiExtractedPayload(**base)


def _normal_category() -> dict[str, Any]:
    return {
        "category_id": "C003",
        "category": "Water Supply",
        "subcategory": "Pipeline leakage",
        "responsible_department_id": "D002",
        "responsible_department": "Water Supply Department",
        "default_assignee": "Water Duty Officer",
        "sla_days": 3,
        "sensitive": False,
        "identity_hiding": False,
        "default_priority": "MEDIUM",
        "auto_resolution_allowed": True,
    }


def _sensitive_category() -> dict[str, Any]:
    return {
        "category_id": "C018",
        "category": "Women and Child Welfare",
        "subcategory": "Child safety / protection concern",
        "responsible_department_id": "D018",
        "responsible_department": "Women and Child Protection Unit",
        "default_assignee": "Protection Officer",
        "sla_days": 1,
        "sensitive": True,
        "identity_hiding": True,
        "default_priority": "CRITICAL",
        "auto_resolution_allowed": False,
    }


def test_normal_category_permitted_for_routing() -> None:
    """Normal category with complete location and high confidence is permitted_for_routing."""
    engine = DeterministicPolicyEngine()
    result = engine.evaluate(_make_ai_output(), _normal_category())

    assert result.policy_status == "permitted_for_routing"
    assert result.requires_human_review is False
    assert result.is_sensitive is False
    assert result.identity_hiding_required is False
    assert result.auto_resolution_allowed is True
    assert result.review_priority == "standard"
    assert result.category_id == "C003"


def test_sensitive_and_identity_hiding_category() -> None:
    """Sensitive + identity-hiding category enforces mandatory human review and no auto-resolution."""
    engine = DeterministicPolicyEngine()
    ai_out = _make_ai_output(
        suggested_category_id="C018",
        suggested_category_name="Women and Child Welfare",
        suggested_department_id="D018",
    )
    result = engine.evaluate(ai_out, _sensitive_category())

    assert result.policy_status == "requires_review"
    assert result.requires_human_review is True
    assert result.is_sensitive is True
    assert result.identity_hiding_required is True
    assert result.auto_resolution_allowed is False
    assert result.review_priority == "critical"
    assert "RULE_1_SENSITIVE_GRIEVANCE" in result.applied_rules
    assert "RULE_2_IDENTITY_PROTECTION" in result.applied_rules
    assert "RULE_3_AUTO_RESOLUTION_PROHIBITED" in result.applied_rules


def test_category_prohibiting_auto_resolution() -> None:
    """Non-sensitive category with auto_resolution_allowed=False requires human review."""
    engine = DeterministicPolicyEngine()
    cat = _normal_category()
    cat["auto_resolution_allowed"] = False
    result = engine.evaluate(_make_ai_output(), cat)

    assert result.policy_status == "requires_review"
    assert result.requires_human_review is True
    assert result.auto_resolution_allowed is False
    assert "RULE_3_AUTO_RESOLUTION_PROHIBITED" in result.applied_rules


def test_low_confidence_and_missing_information() -> None:
    """Low-confidence AI output and missing location details trigger human review."""
    engine = DeterministicPolicyEngine()
    ai_out = _make_ai_output(
        confidence="low",
        district=None,
        missing_information=["district"],
    )
    result = engine.evaluate(ai_out, _normal_category())

    assert result.policy_status == "requires_review"
    assert result.requires_human_review is True
    assert "RULE_4_LOW_CONFIDENCE" in result.applied_rules
    assert "RULE_6_MISSING_INFORMATION" in result.applied_rules


def test_unknown_missing_category_and_lookup_failure() -> None:
    """Unknown/missing category_id and DB retrieval failure fail safely."""
    engine = DeterministicPolicyEngine()

    # Unknown category_id (category_doc=None)
    unknown_res = engine.evaluate(_make_ai_output(suggested_category_id="C999"), None)
    assert unknown_res.policy_status == "requires_review"
    assert unknown_res.requires_human_review is True
    assert "RULE_5_UNKNOWN_CATEGORY" in unknown_res.applied_rules

    # Missing category_id
    missing_res = engine.evaluate(_make_ai_output(suggested_category_id=None), _normal_category())
    assert missing_res.policy_status == "requires_review"
    assert missing_res.requires_human_review is True
    assert "RULE_5_UNKNOWN_CATEGORY" in missing_res.applied_rules

    # Database retrieval failure
    failed_res = engine.evaluate(_make_ai_output(), None, category_lookup_failed=True)
    assert failed_res.policy_status == "blocked_missing_policy"
    assert failed_res.requires_human_review is True
    assert failed_res.auto_resolution_allowed is False
    assert "RULE_8_POLICY_UNAVAILABLE" in failed_res.applied_rules


def test_conflicting_ai_and_category_master_flags() -> None:
    """Category master wins when AI metadata conflicts with authoritative category data."""
    engine = DeterministicPolicyEngine()
    ai_out = _make_ai_output(
        suggested_category_id="C018",
        suggested_category_name="Wrong Category Name",
        suggested_department_id="D999",
    )
    result = engine.evaluate(ai_out, _sensitive_category())

    assert "RULE_7_CONFLICTING_METADATA" in result.applied_rules
    assert result.is_sensitive is True
    assert result.identity_hiding_required is True
    assert result.auto_resolution_allowed is False


def test_policy_engine_integration_with_gemini_intake_and_db_failure_fallback() -> None:
    """POST /api/v1/ai/intake/analyze returns policy_evaluation and fails safely on DB lookup error."""
    db = RichInMemoryDatabase()
    fake_response = MagicMock()
    fake_response.text = json.dumps(
        _make_ai_output(
            suggested_category_id="C018",
            suggested_category_name="Women and Child Welfare",
            suggested_department_id="D018",
        ).model_dump()
    )
    fake_genai_client = MagicMock()
    fake_genai_client.aio.models.generate_content = AsyncMock(return_value=fake_response)

    gemini_client = GeminiClient(api_key="AIzaFakeTestKey123", model="gemini-2.5-flash")
    with patch.object(gemini_client, "_get_client", return_value=fake_genai_client):
        app.dependency_overrides[get_database] = lambda: db
        app.dependency_overrides[get_intake_workflow_runner] = lambda: GrievanceWorkflowRunner(
            gemini_client=gemini_client,
            reference_repository=ReferenceRepository(db),
        )
        client = TestClient(app)
        try:
            resp = client.post(
                "/api/v1/ai/intake/analyze",
                json={"text": "Confidential child safety concern near Vazirabad school."},
            )
            assert resp.status_code == 200
            data = resp.json()
            pe = data["policy_evaluation"]
            assert pe["policy_status"] == "requires_review"
            assert pe["is_sensitive"] is True
            assert pe["identity_hiding_required"] is True
            assert pe["auto_resolution_allowed"] is False
            assert pe["review_priority"] == "critical"
            assert "RULE_1_SENSITIVE_GRIEVANCE" in pe["applied_rules"]
        finally:
            app.dependency_overrides.clear()

    # Verify DB category lookup failure fails safely with blocked_missing_policy
    failing_repo = MagicMock(spec=ReferenceRepository)
    failing_repo.list_categories = AsyncMock(side_effect=RuntimeError("MongoDB timeout"))
    with patch.object(gemini_client, "_get_client", return_value=fake_genai_client):
        app.dependency_overrides[get_database] = lambda: db
        app.dependency_overrides[get_intake_workflow_runner] = lambda: GrievanceWorkflowRunner(
            gemini_client=gemini_client,
            reference_repository=failing_repo,
        )
        client = TestClient(app)
        try:
            resp = client.post(
                "/api/v1/ai/intake/analyze",
                json={"text": "Confidential child safety concern near Vazirabad school."},
            )
            assert resp.status_code == 200
            pe = resp.json()["policy_evaluation"]
            assert pe["policy_status"] == "blocked_missing_policy"
            assert pe["requires_human_review"] is True
            assert pe["auto_resolution_allowed"] is False
        finally:
            app.dependency_overrides.clear()


def test_grievance_creation_enforces_category_master_policy_flags() -> None:
    """POST /api/v1/grievances must enforce sensitive/identity_hiding from category master."""
    db = RichInMemoryDatabase()
    app.dependency_overrides[get_database] = lambda: db
    client = TestClient(app)
    try:
        resp = client.post(
            "/api/v1/grievances",
            json={
                "title": "Child protection concern near school",
                "description": "Confidential report requiring immediate officer attention.",
                "language": "English",
                "category_id": "C018",
                "department_id": "D018",
                "location": {"district": "Nanded", "taluka": "Nanded", "village_or_city": "Vazirabad"},
                "is_sensitive": False,
                "identity_hiding_required": False,
                "auto_resolution_allowed": True,
            },
        )
        assert resp.status_code == 201
        created = resp.json()
        # Backend overrides client flags with authoritative C018 policy
        assert created["is_sensitive"] is True
        assert created["identity_hiding_required"] is True
        assert created["auto_resolution_allowed"] is False
    finally:
        app.dependency_overrides.clear()


def test_rule_6_missing_info_triggers_clarification_without_human_review() -> None:
    """Ordinary missing info sets requires_clarification=True without escalating to human review."""
    engine = DeterministicPolicyEngine()
    ai_out = _make_ai_output(
        confidence="high",
        taluka=None,
        village_or_city=None,
        missing_information=["duration"],
    )
    result = engine.evaluate(ai_out, _normal_category())

    assert "RULE_6_MISSING_INFORMATION" in result.applied_rules
    assert result.requires_clarification is True
    assert result.requires_human_review is False
    assert result.policy_status == "permitted_for_routing"


def test_rule_7_conflicting_metadata_on_normal_category_requires_human_review() -> None:
    """Genuine category or department metadata mismatch triggers mandatory human review."""
    engine = DeterministicPolicyEngine()
    ai_out = _make_ai_output(
        suggested_category_id="C003",
        suggested_category_name="Sanitation",
        suggested_department_id="D002",
        confidence="high",
    )
    result = engine.evaluate(ai_out, _normal_category())

    assert "RULE_7_CONFLICTING_METADATA" in result.applied_rules
    assert result.requires_human_review is True
    assert result.auto_resolution_allowed is False
    assert result.policy_status == "requires_review"


def test_uncertain_sensitivity_enforces_mandatory_human_review() -> None:
    """Uncertain sensitivity triggers RULE_10_UNCERTAIN_SENSITIVITY and forbids auto-resolution."""
    engine = DeterministicPolicyEngine()
    result = engine.evaluate(
        _make_ai_output(),
        _normal_category(),
        uncertain_sensitivity=True,
    )

    assert "RULE_10_UNCERTAIN_SENSITIVITY" in result.applied_rules
    assert result.requires_human_review is True
    assert result.auto_resolution_allowed is False
    assert result.requires_clarification is False
    assert result.policy_status == "requires_review"
    assert result.review_priority == "critical"
