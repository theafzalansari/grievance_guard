"""Phase 15 tests: Explainable Predictive SLA Intelligence & Holistic Priority Engine."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone

import pytest
from fastapi.testclient import TestClient

from app.ai.intake_schemas import GeminiExtractedPayload
from app.core.config import get_settings
from app.database.client import get_database
from app.main import app
from app.policies.engine import DeterministicPolicyEngine
from app.services.predictive_sla_service import (
    HistoricalDurationPredictor,
    evaluate_predictive_sla,
    validate_time_holdout,
)
from app.services.priority_service import PriorityScoringService, normalize_affected_population
from tests.test_grievances import InMemoryDatabase


def _hist_row(
    *,
    status: str = "Resolved",
    category_id: str = "C001",
    taluka: str = "Bhokar",
    district: str = "",
    sub_days_ago: int = 20,
    duration_days: int = 6,
) -> dict[str, object]:
    now = datetime(2026, 6, 1, tzinfo=timezone.utc)
    sub = now - timedelta(days=sub_days_ago)
    res = sub + timedelta(days=duration_days)
    return {
        "status": status,
        "category_id": category_id,
        "broad_location_taluka": taluka,
        "district": district,
        "submission_date": sub.strftime("%Y-%m-%d"),
        "resolution_date": res.strftime("%Y-%m-%d") if status in {"Resolved", "Closed"} else "",
    }


def test_historical_extraction_exclusions_outliers_and_leakage() -> None:
    """Tests 1, 2, 8, 9: extraction, invalid exclusion, outlier robustness, no leakage."""
    records = [
        _hist_row(status="Resolved", category_id="C001", taluka="Bhokar", duration_days=4),
        _hist_row(status="Closed", category_id="C001", taluka="Bhokar", duration_days=5),
        _hist_row(status="Resolved", category_id="C001", taluka="Bhokar", duration_days=6),
        # Extreme outlier should not pull median away from 5.5 days
        _hist_row(status="Resolved", category_id="C001", taluka="Bhokar", duration_days=120),
        # Excluded invalid / incomplete records (must never leak into training)
        _hist_row(status="In Progress", category_id="C001", taluka="Bhokar", duration_days=1),
        _hist_row(status="Submitted", category_id="C001", taluka="Bhokar", duration_days=1),
        {"status": "Resolved", "category_id": "C001", "submission_date": "2026-05-01", "resolution_date": ""},
        {"status": "Resolved", "category_id": "C001", "submission_date": "2026-05-10", "resolution_date": "2026-05-05"},
    ]
    pred = HistoricalDurationPredictor(records, min_samples_taluka=3)
    assert len(pred.usable_records) == 4
    assert pred.exclusion_reasons["not_completed_status"] == 2
    assert pred.exclusion_reasons["missing_dates"] == 1
    assert pred.exclusion_reasons["negative_duration"] == 1

    est = pred.estimate(category_id="C001", taluka="Bhokar")
    assert est.grouping_level == "category_taluka"
    assert est.sample_count == 4
    # Median of [4, 5, 6, 120] days is 5.5 days = 132h (robust against 120d outlier)
    assert est.median_hours == 132.0


def test_hierarchical_grouping_and_fallbacks() -> None:
    """Tests 3, 4, 5, 6, 7: taluka -> district -> category -> global + insufficient samples."""
    records = (
        [_hist_row(category_id="C001", taluka="Bhokar", district="Nanded", duration_days=4) for _ in range(3)]
        + [_hist_row(category_id="C001", taluka="Kinwat", district="Nanded", duration_days=8) for _ in range(2)]
        + [_hist_row(category_id="C002", taluka="Loha", district="", duration_days=10) for _ in range(5)]
        + [_hist_row(category_id="C003", taluka="Umri", district="", duration_days=12) for _ in range(2)]
    )
    pred = HistoricalDurationPredictor(
        records,
        min_samples_taluka=3,
        min_samples_district=5,
        min_samples_category=5,
    )

    # 1. Category + Taluka (3 samples >= 3)
    e1 = pred.estimate(category_id="C001", taluka="Bhokar", district="Nanded")
    assert e1.grouping_level == "category_taluka"
    assert e1.median_hours == 96.0

    # 2. District fallback (Kinwat only has 2 < 3, but C001+Nanded has 5 >= 5)
    e2 = pred.estimate(category_id="C001", taluka="Kinwat", district="Nanded")
    assert e2.grouping_level == "category_district"
    assert e2.sample_count == 5

    # 3. Category fallback (no district, C002 has 5 >= 5)
    e3 = pred.estimate(category_id="C002", taluka="Degloor", district="")
    assert e3.grouping_level == "category"
    assert e3.median_hours == 240.0

    # 4. Global fallback (C003 only has 2 < 5)
    e4 = pred.estimate(category_id="C003", taluka="Umri", district="")
    assert e4.grouping_level == "global"


def test_predictive_sla_classifications_and_explanations() -> None:
    """Tests 10, 11, 12, 13: predicted completion, ON_TRACK, AT_RISK before breach, BREACHED."""
    now = datetime(2026, 6, 10, 12, 0, tzinfo=timezone.utc)
    records = [_hist_row(category_id="C001", taluka="Bhokar", duration_days=9) for _ in range(4)]
    pred_high = HistoricalDurationPredictor(records, min_samples_taluka=3)

    # 1. AT_RISK before actual breach because historical median (9d) > SLA (5d)
    doc_at_risk = {
        "grievance_id": "GG-2026-000101",
        "category_id": "C001",
        "status": "in_review",
        "location": {"district": "Nanded", "taluka": "Bhokar", "village_or_city": "Bhokar"},
        "submission_date": now - timedelta(days=1),
    }
    res_risk = evaluate_predictive_sla(doc_at_risk, predictor=pred_high, sla_days=5, now=now)
    assert res_risk.risk_classification == "AT_RISK"
    assert res_risk.alert_tier == "HIGH_RISK"
    assert res_risk.predicted_completion_date is not None
    assert "1.80x" in res_risk.risk_explanation
    assert "after the deadline" in res_risk.risk_explanation

    # 2. ON_TRACK when historical median (2d) <= SLA (5d) and only 1d elapsed
    fast_records = [_hist_row(category_id="C002", taluka="Nanded", duration_days=2) for _ in range(4)]
    pred_fast = HistoricalDurationPredictor(fast_records, min_samples_taluka=3)
    doc_ok = {
        "grievance_id": "GG-2026-000102",
        "category_id": "C002",
        "status": "in_review",
        "location": {"district": "Nanded", "taluka": "Nanded", "village_or_city": "Nanded"},
        "submission_date": now - timedelta(days=1),
    }
    res_ok = evaluate_predictive_sla(doc_ok, predictor=pred_fast, sla_days=5, now=now)
    assert res_ok.risk_classification == "ON_TRACK"
    assert res_ok.alert_tier is None
    assert "within the deadline" in res_ok.risk_explanation

    # 3. BREACHED after actual deadline passes
    doc_breached = {
        "grievance_id": "GG-2026-000103",
        "category_id": "C002",
        "status": "in_review",
        "location": {"district": "Nanded", "taluka": "Nanded", "village_or_city": "Nanded"},
        "submission_date": now - timedelta(days=7),
    }
    res_breached = evaluate_predictive_sla(doc_breached, predictor=pred_fast, sla_days=5, now=now)
    assert res_breached.risk_classification == "BREACHED"
    assert res_breached.alert_tier == "BREACHED"


def test_holistic_priority_formula_normalization_and_policy_preservation() -> None:
    """Tests 18, 19, 20, 21, 22, 24: Priority = Severity x Urgency x Affected Population & Policy."""
    svc = PriorityScoringService()
    # High(4) x Critical(5) x >1000(5) = 100 -> critical
    ev1 = svc.evaluate(severity="high", urgency="critical", affected_population=1500)
    ev2 = svc.evaluate(severity="high", urgency="critical", affected_population=1500)
    assert ev1.priority_score == 100
    assert ev1.priority_band == "critical"
    assert ev1.priority_score == ev2.priority_score  # deterministic
    assert "100/125" in ev1.explanation_text

    # Affected population bands
    assert normalize_affected_population(5)[0] == 1
    assert normalize_affected_population(25)[0] == 2
    assert normalize_affected_population(150)[0] == 3
    assert normalize_affected_population(500)[0] == 4
    assert normalize_affected_population(2000)[0] == 5

    # Missing inputs must NOT silently assign max priority
    ev_missing = svc.evaluate(severity=None, urgency=None, affected_population=None)
    assert ev_missing.severity_score == 2
    assert ev_missing.urgency_score == 2
    assert ev_missing.affected_population_score == 1
    assert ev_missing.priority_score == 4
    assert ev_missing.priority_band == "low"
    assert ev_missing.has_missing_or_estimated_inputs is True

    # Policy integration: sensitive category protections remain strictly enforced
    ai_payload = GeminiExtractedPayload(
        original_text="Sensitive workplace harassment complaint",
        detected_language="English",
        complaint_summary="Sensitive workplace harassment complaint",
        suggested_title="Harassment complaint",
        issue_description="Sensitive workplace harassment complaint",
        suggested_category_id="C029",
        suggested_category="Public Safety",
        suggested_subcategory="Harassment",
        urgency="low",
        severity="low",
        confidence="high",
        explanation="Matched public safety harassment category.",
    )
    policy_res = DeterministicPolicyEngine().evaluate(
        ai_payload,
        {
            "category_id": "C029",
            "sensitive": True,
            "identity_hiding": True,
            "auto_resolution_allowed": False,
            "default_priority": "HIGH",
        },
    )
    assert policy_res.requires_human_review is True
    assert policy_res.is_sensitive is True
    assert policy_res.identity_hiding_required is True
    assert policy_res.auto_resolution_allowed is False
    assert policy_res.priority_score is not None


@pytest.mark.anyio
async def test_alerts_idempotency_escalation_and_rbac_api() -> None:
    """Tests 14, 15, 16, 17, 23: Proactive alert generation, idempotency, state update, escalation, RBAC."""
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
        {
            "department_id": "D002",
            "department_name": "Water Supply Department",
        }
    )
    # Seed historical records that predict 9 days for C001 in Bhokar (SLA is 5 days)
    for _ in range(4):
        await fake_db["grievance_history"].insert_one(
            _hist_row(category_id="C001", taluka="Bhokar", duration_days=9)
        )

    app.dependency_overrides[get_database] = lambda: fake_db
    client = TestClient(app)

    try:
        # Submit grievance via API
        create_resp = client.post(
            "/api/v1/grievances",
            json={
                "title": "Main water pipeline burst in Bhokar",
                "description": "Major water supply disruption affecting 600 residents.",
                "language": "English",
                "category_id": "C001",
                "category": "Water Supply",
                "department_id": "D002",
                "location": {"district": "Nanded", "taluka": "Bhokar", "village_or_city": "Bhokar"},
                "urgency": "high",
                "severity": "high",
                "affected_population": 600,
            },
        )
        assert create_resp.status_code == 201, create_resp.text
        created = create_resp.json()
        gid = created["grievance_id"]
        # High(4) x High(4) x 600(4) = 64 (high)
        assert created["priority_score"] == 64
        assert created["priority_band"] == "high"
        assert created["sla_prediction"]["risk_classification"] == "AT_RISK"

        # Verify proactive alert was created
        alerts_resp = client.get("/api/v1/sla/alerts")
        assert alerts_resp.status_code == 200
        assert alerts_resp.json()["total"] == 1

        # Second batch evaluation must be idempotent (0 new alerts, 0 duplicate escalations)
        eval_resp = client.post("/api/v1/sla/evaluate")
        assert eval_resp.status_code == 200
        assert eval_resp.json()["alerts_created"] == 0
        assert eval_resp.json()["escalations_created"] == 0

        # Resolve grievance -> alert must be cleared on re-evaluation
        # Resolution requires a human when legacy or conflicting policy data blocks automation.
        from app.api.auth_deps import require_officer_route_access
        from app.schemas.auth import UserPublicResponse
        app.dependency_overrides[require_officer_route_access] = lambda: UserPublicResponse.model_construct(
            user_id="sla-reviewer", role="officer", is_active=True, department_id=None
        )
        patch_resp = client.patch(f"/api/v1/grievances/{gid}/status", json={"status": "resolved"})
        assert patch_resp.status_code == 200
        alerts_after_resolve = client.get("/api/v1/sla/alerts?active_only=true")
        assert alerts_after_resolve.status_code == 200
        assert alerts_after_resolve.json()["total"] == 0

        # Validation endpoint works
        val_resp = client.get("/api/v1/sla/validation")
        assert val_resp.status_code == 200
        assert val_resp.json()["usable_completed_records"] == 4
    finally:
        app.dependency_overrides.clear()
