"""Offline integration checks for administrative routing and field review."""

import base64
import os
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import AsyncMock

import httpx
import pytest
from fastapi.testclient import TestClient

from app.api.auth_deps import get_current_user
from app.api.grievances import get_grievance_service
from app.core.config import get_settings
from app.database.client import get_database
from app.live_policy.snapshot import original_policy
from app.main import app
from app.schemas.grievance import ProposeResolutionRequest
from app.services.administrative import receipt_for
from app.services.evidence_storage_service import EvidenceStorageService
from app.services.grievance_service import GrievanceService
from test_field_verification_ext4 import evidence, scene

pytestmark = pytest.mark.enforce_auth


def case(**changes):
    return dict(dict(grievance_id="G", category_id="C001", department_id="D001",
                     submission_date="2026-12-01", location={"taluka": "Nanded"},
                     is_sensitive=False, identity_hiding_required=False, status="in_review",
                     requires_human_review=False, auto_resolution_allowed=True), **changes)


def routing(**changes):
    return case(**dict(dict(category_id="C028", department_id="D020", assigned_staff_user_id="S",
                            submitted_by_user_id="citizen", trusted_intake_confidence="high",
                            assignment_history=[dict(assigned_by_role="admin", assigned_by_user_id="A",
                                previous_department_id="D001", new_department_id="D020",
                                timestamp="2026-12-02", new_staff_user_id="S", reason="Corrected assignment")]),
                       **changes))


@pytest.mark.parametrize("changes", [
    {"trusted_intake_confidence": "low"}, {"is_sensitive": True}, {"identity_hiding_required": True},
    {"requires_human_review": True}, {"auto_resolution_allowed": False}, {"workflow_pending": True},
    {"dispute_reason": "unresolved"}, {"untrusted_action_denied": True}, {"resolution_evidence": [{}]},
    {"resolution_history": [{}]}, {"status": "closed"}, {"assigned_staff_user_id": "other"},
    {"workflow": {"grievance_id": "G", "tasks": {"water": {
        "owner": "D002", "deadline": "2026-12-30T10:00:00Z"}}}},
])
def test_routing_blockers(changes):
    with pytest.raises(ValueError):
        receipt_for(routing(**changes), original_policy(), True)


def test_no_autonomous_receipt_from_correct_intake_or_unconfirmed_work():
    policy = original_policy()
    doc = routing()
    assert receipt_for(doc, policy, True)["mock"] is True
    with pytest.raises(ValueError):
        receipt_for(doc, policy, False)
    doc["assignment_history"][0]["previous_department_id"] = "D020"
    with pytest.raises(ValueError):
        receipt_for(doc, policy, True)


@pytest.fixture
def field(monkeypatch):
    raw = evidence(scene(14)).content
    paths = []

    async def download(url, **kwargs):
        paths.append(url)
        return httpx.Response(404 if "missing" in url else 200, content=raw)

    storage = EvidenceStorageService(enabled=True, supabase_url="https://synthetic.invalid",
        secret_key="test-only", bucket="private", http_client=SimpleNamespace(get=download))
    service = GrievanceService(SimpleNamespace(), evidence_storage_service=storage)
    user = SimpleNamespace(role="officer", department_id="D001")
    settings = SimpleNamespace(field_demo_enabled=True, ai_image_detection_enabled=False)
    image = dict(evidence_type="image", mime_type="image/png")
    doc = case(complaint_evidence=[dict(image, storage_path="before.png")],
               resolution_evidence=[dict(image, storage_path="after.png")])
    db = {"grievances": SimpleNamespace(find_one=AsyncMock(return_value=doc)),
          "live_policy": SimpleNamespace(find_one=AsyncMock(return_value=None))}
    for dep, value in [(get_current_user, user), (get_database, db),
                       (get_settings, settings), (get_grievance_service, service)]:
        monkeypatch.setitem(app.dependency_overrides, dep, (lambda fixed: lambda: fixed)(value))
    client = TestClient(app)
    return SimpleNamespace(doc=doc, paths=paths, user=user, settings=settings, raw=raw,
                           read=lambda: client.get("/api/v1/grievances/G/field-review"))


@pytest.fixture
def v4():
    from app.live_policy.snapshot import FILES, parse_snapshot
    if not os.getenv("POLICY_DATASET_DIR"):
        pytest.skip("Supply the official policy updates")
    root = Path(os.environ["POLICY_DATASET_DIR"]) / "V4"
    return parse_snapshot("V4", {name: (root / name).read_bytes() for name in FILES})


def test_recurrence_rechecks_unmodified_history_on_activation(v4):
    from test_recurrence_intelligence import database, dt, findings, report

    old = dict(grievance_id="GRV-00001", category_id="C014", department_id="D006",
               broad_location_taluka="Hadgaon", broad_location_locality="North",
               submission_date=dt("03-01"), sensitive=False, identity_hiding=False)
    db = database(report(1, category_id="C014"), history=[old], categories=[
        dict(category_id="C014", subcategory="Original", sensitive=False, identity_hiding=False)])
    assert findings(db)[0]["report_count"] == 2
    db["live_policy"].find_one.return_value = {"version": "V4", "snapshot": v4.model_dump()}
    assert findings(db, role="admin") == []
    assert old["identity_hiding"] is False


def test_v4_modes_and_privacy(field, monkeypatch, v4):
    from app.live_policy.store import PolicyStore
    monkeypatch.setattr(PolicyStore, "active", AsyncMock(return_value=v4))
    field.settings.ai_image_detection_enabled = True
    field.doc["category_id"] = "C028"
    assert field.read().json()["policy"]["evidence_mode"] == "disabled"
    field.doc["category_id"] = "C017"
    assert field.read().json()["policy"]["sensitive"] is True
    assert not field.paths
    field.doc["category_id"] = "C001"
    assert field.read().json()["result"]["matched_signals"] == ["exact_sha256_reuse"]
    field.doc["category_id"] = "unknown"
    assert field.read().status_code == 409


@pytest.mark.anyio
async def test_signed_v4_intake_cannot_self_certify_reassignment(v4, monkeypatch):
    from app.database.grievance_repository import GrievanceRepository
    from app.live_policy.store import PolicyStore
    from app.policies.analysis_token import create_analysis_token
    from app.schemas.grievance import GrievanceCreateRequest
    from test_grievances import _sample_payload
    from test_phase8_sla_clusters_audit import Phase8InMemoryDatabase

    monkeypatch.setattr(PolicyStore, "active", AsyncMock(return_value=v4))
    text = "My request went to the wrong department. Please correct the routing."
    token = create_analysis_token(original_text=text, category_id="C028", department_id="D020",
        recommended_status="triaged", routing_decision="standard_department_routing",
        requires_human_review=False, requires_clarification=False, is_sensitive=False,
        identity_hiding_required=False, auto_resolution_allowed=True, policy_status="skipped",
        analysis_id="synthetic-analysis", high_confidence=True)
    request = GrievanceCreateRequest(**_sample_payload(
        title="Misrouted record", description=text, category_id="C028", department_id="D020",
        location={"district": "Nanded", "taluka": "Nanded", "village_or_city": "Nanded"},
        analysis_token=token, answers_json={"impact": "single", "landmark": "Square"}, policy_version="V4"))
    repo = GrievanceRepository(Phase8InMemoryDatabase())
    created = await GrievanceService(repo).create_grievance(request, submitted_by_user_id="citizen")
    doc = await repo.get_by_grievance_id(created.grievance_id)
    assert doc["trusted_intake_confidence"] == "high"
    assert doc["status"] == "triaged" and doc["department_id"] == "D020"
    assert doc["live_policy_decision"]["automatic_resolution_eligible"]
    assert not doc.get("administrative_receipt")
    with pytest.raises(ValueError):
        receipt_for(doc, v4, True)


def test_private_pair_and_failed_download(field):
    result = field.read().json()
    assert result["result"]["matched_signals"] == ["exact_sha256_reuse"]
    assert "location_unavailable" in result["result"]["uncertainty_flags"]
    assert [path.split("/")[-1] for path in field.paths] == ["before.png", "after.png"]
    assert "before.png" not in str(result)
    field.doc["resolution_evidence"][0]["storage_path"] = "missing.png"
    assert field.read().json()["result"]["uncertainty_flags"] == ["image_unavailable"]


def test_field_access_and_policy(field):
    field.user.role = "citizen"
    assert field.read().status_code == 403
    field.user.role = "officer"
    field.user.department_id = "D002"
    assert field.read().status_code == 404
    field.user.role = "admin"
    field.settings.field_demo_enabled = False
    assert field.read().json()["result"] is None
    field.settings.field_demo_enabled = True
    for protected in [dict(category_id="C017"), dict(identity_hiding_required=True),
                      dict(is_sensitive=True), dict(is_sensitive=None)]:
        field.doc.update(category_id="C001", identity_hiding_required=False, is_sensitive=False)
        field.doc.update(protected)
        assert field.read().json()["result"] is None
    assert not field.paths


def test_inline_and_invalid_metadata(field):
    item = dict(mime_type="image/png", data_base64=base64.b64encode(field.raw).decode())
    field.doc.update(attachments=[item], resolution_attachments=[item],
                     complaint_evidence=[], resolution_evidence=[])
    assert "missing_or_invalid_capture_timestamp" in field.read().json()["result"]["uncertainty_flags"]
    field.doc["resolution_attachments"] = [dict(item, data_base64="!")]
    assert field.read().json()["result"]["uncertainty_flags"] == ["image_unavailable"]


@pytest.mark.anyio
@pytest.mark.parametrize("changes", [dict(is_sensitive=True), dict(identity_hiding_required=True)])
async def test_protected_legacy_comparison_and_rejection(changes):
    repo = SimpleNamespace(get_by_grievance_id=AsyncMock(return_value=case(**changes)),
                           update_fields_conditional=AsyncMock(side_effect=ValueError("policy blocked")))
    comparison = AsyncMock()
    service = GrievanceService(repo, image_check_service=comparison)
    with pytest.raises(ValueError, match="policy blocked"):
        await service.propose_resolution("G", ProposeResolutionRequest(resolution_remarks="Officer check"),
                                         actor=SimpleNamespace(role="admin", user_id="A", full_name="Test"))
    comparison.evaluate.assert_not_awaited()
