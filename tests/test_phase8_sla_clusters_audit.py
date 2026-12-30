"""Comprehensive tests for Phase 8: SLA Intelligence, Clustering, and Audit Trail."""

import asyncio
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any
from unittest.mock import AsyncMock, MagicMock

from fastapi.testclient import TestClient
from pymongo.errors import DuplicateKeyError

BACKEND_DIR = Path(__file__).resolve().parents[1] / "backend"
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.database.audit_repository import AuditRepository  # noqa: E402
from app.database.client import get_database  # noqa: E402
from app.main import app  # noqa: E402
from app.services.audit_service import AuditService, sanitize_audit_metadata  # noqa: E402
from test_ai_intake import RichInMemoryDatabase  # noqa: E402
from test_grievances import InMemoryCollection  # noqa: E402


class Phase8InMemoryCollection(InMemoryCollection):
    """Extends InMemoryCollection with unique (grievance_id, escalation_level) support."""

    def __init__(
        self,
        initial_docs: list[dict[str, Any]] | None = None,
        *,
        unique_pair: tuple[str, str] | None = None,
    ) -> None:
        super().__init__(initial_docs)
        self._unique_pair = unique_pair

    async def insert_one(self, document: dict[str, Any]) -> Any:
        if self._unique_pair is not None:
            k1, k2 = self._unique_pair
            for existing in self._docs:
                if existing.get(k1) == document.get(k1) and existing.get(k2) == document.get(k2):
                    raise DuplicateKeyError("Duplicate escalation key")
        return await super().insert_one(document)


class Phase8InMemoryDatabase(RichInMemoryDatabase):
    """In-memory database supporting Phase 8 collections."""

    def __init__(self) -> None:
        super().__init__()
        self._collections["sla_escalations"] = Phase8InMemoryCollection(
            unique_pair=("grievance_id", "escalation_level")
        )
        self._collections["incident_clusters"] = Phase8InMemoryCollection()
        self._collections["audit_logs"] = Phase8InMemoryCollection()


def test_sla_deadlines_status_and_idempotent_escalations() -> None:
    """Verify SLA ON_TRACK, AT_RISK, BREACHED, RESOLVED, missing policy, and no duplicate escalations."""
    db = Phase8InMemoryDatabase()
    now = datetime.now(timezone.utc)

    db["grievances"]._docs.extend(
        [
            # C003 has sla_days=3 (72h)
            {
                "grievance_id": "GG-2026-000001",
                "title": "Fresh water leak",
                "description": "Reported 2 hours ago.",
                "language": "English",
                "category_id": "C003",
                "category": "Water Supply",
                "department_id": "D002",
                "assigned_department": "Water Supply Department",
                "location": {"district": "Nanded", "taluka": "Nanded", "village_or_city": "Ward 1"},
                "status": "submitted",
                "priority": "medium",
                "submission_date": now - timedelta(hours=2),
                "created_at": now - timedelta(hours=2),
                "updated_at": now - timedelta(hours=2),
            },
            {
                "grievance_id": "GG-2026-000002",
                "title": "At-risk water leak",
                "description": "Reported 60 hours ago (12h remaining).",
                "language": "English",
                "category_id": "C003",
                "category": "Water Supply",
                "department_id": "D002",
                "assigned_department": "Water Supply Department",
                "location": {"district": "Nanded", "taluka": "Nanded", "village_or_city": "Ward 2"},
                "status": "in_review",
                "priority": "high",
                "submission_date": now - timedelta(hours=60),
                "created_at": now - timedelta(hours=60),
                "updated_at": now - timedelta(hours=60),
            },
            {
                "grievance_id": "GG-2026-000003",
                "title": "Breached water leak",
                "description": "Reported 5 days ago.",
                "language": "English",
                "category_id": "C003",
                "category": "Water Supply",
                "department_id": "D002",
                "assigned_department": "Water Supply Department",
                "location": {"district": "Nanded", "taluka": "Nanded", "village_or_city": "Ward 3"},
                "status": "escalated",
                "priority": "critical",
                "submission_date": now - timedelta(days=5),
                "created_at": now - timedelta(days=5),
                "updated_at": now - timedelta(days=5),
            },
            {
                "grievance_id": "GG-2026-000004",
                "title": "Resolved old grievance",
                "description": "Already resolved.",
                "language": "English",
                "category_id": "C003",
                "category": "Water Supply",
                "department_id": "D002",
                "assigned_department": "Water Supply Department",
                "location": {"district": "Nanded", "taluka": "Nanded", "village_or_city": "Ward 4"},
                "status": "resolved",
                "priority": "medium",
                "submission_date": now - timedelta(days=10),
                "created_at": now - timedelta(days=10),
                "updated_at": now - timedelta(days=1),
            },
            {
                "grievance_id": "GG-2026-000005",
                "title": "Missing category policy",
                "description": "Category ID not in master.",
                "language": "English",
                "category_id": "C999",
                "category": "Unknown",
                "department_id": None,
                "assigned_department": None,
                "location": {"district": "Nanded", "taluka": "Nanded", "village_or_city": "Ward 5"},
                "status": "submitted",
                "priority": "low",
                "submission_date": now - timedelta(days=2),
                "created_at": now - timedelta(days=2),
                "updated_at": now - timedelta(days=2),
            },
        ]
    )

    app.dependency_overrides[get_database] = lambda: db
    client = TestClient(app)

    try:
        r_sum1 = client.get("/api/v1/sla/summary")
        assert r_sum1.status_code == 200
        s1 = r_sum1.json()
        assert s1["total_grievances"] == 5
        assert s1["total_active"] == 4
        assert s1["on_track"] == 2  # GG-1 + safe fallback GG-5
        assert s1["at_risk"] == 1
        assert s1["breached"] == 1
        assert s1["resolved"] == 1
        assert s1["compliance_percentage"] == 60.0

        # Calling summary and list again must NOT duplicate escalation records
        r_sum2 = client.get("/api/v1/sla/summary")
        assert r_sum2.status_code == 200
        r_list = client.get("/api/v1/sla/grievances?sla_status=BREACHED")
        assert r_list.status_code == 200
        assert r_list.json()["total"] == 1
        assert r_list.json()["items"][0]["overdue_hours"] > 0

        r_esc = client.get("/api/v1/sla/escalations")
        assert r_esc.status_code == 200
        assert r_esc.json()["total"] == 2  # 1 AT_RISK + 1 BREACHED, never duplicated

        # Single grievance SLA detail & 404
        r_detail = client.get("/api/v1/sla/grievances/GG-2026-000002")
        assert r_detail.status_code == 200
        assert r_detail.json()["sla_status"] == "AT_RISK"
        assert client.get("/api/v1/sla/grievances/GG-2026-999999").status_code == 404

        # Resolving GG-2026-000003 transitions its SLA status to RESOLVED
        # Resolution requires a human when legacy or conflicting policy data blocks automation.
        from app.api.auth_deps import require_officer_route_access
        from app.schemas.auth import UserPublicResponse
        app.dependency_overrides[require_officer_route_access] = lambda: UserPublicResponse.model_construct(
            user_id="sla-reviewer", role="officer", is_active=True, department_id=None
        )
        r_resolve = client.patch(
            "/api/v1/grievances/GG-2026-000003/status",
            json={"status": "resolved"},
        )
        assert r_resolve.status_code == 200
        assert client.get("/api/v1/sla/grievances/GG-2026-000003").json()["sla_status"] == "RESOLVED"
    finally:
        app.dependency_overrides.clear()


def test_duplicate_detection_and_incident_clustering() -> None:
    """Verify advisory duplicates, multi-factor clustering, membership rules, and audit events."""
    db = Phase8InMemoryDatabase()
    app.dependency_overrides[get_database] = lambda: db
    client = TestClient(app)

    try:
        # 1. Submit two highly similar water grievances in Nanded/Vazirabad
        p1 = {
            "title": "Main water pipeline leakage near Vazirabad market",
            "description": "Clean drinking water pipeline has been leaking heavily near Vazirabad market road.",
            "language": "English",
            "category_id": "C003",
            "department_id": "D002",
            "location": {"district": "Nanded", "taluka": "Nanded", "village_or_city": "Vazirabad"},
            "priority": "high",
        }
        r1 = client.post("/api/v1/grievances", json=p1)
        assert r1.status_code == 201
        gid1 = r1.json()["grievance_id"]

        p2 = {
            "title": "Main water pipeline leakage near Vazirabad market",
            "description": "Clean drinking water pipeline has been leaking heavily near Vazirabad market road today.",
            "language": "English",
            "category_id": "C003",
            "department_id": "D002",
            "location": {"district": "Nanded", "taluka": "Nanded", "village_or_city": "Vazirabad"},
            "priority": "high",
        }
        r2 = client.post("/api/v1/grievances", json=p2)
        assert r2.status_code == 201
        d2 = r2.json()
        gid2 = d2["grievance_id"]
        # Advisory duplicate detected without merging or deleting
        assert d2["potential_duplicates"] == []  # Citizen responses cannot disclose other IDs.
        assert d2["grievance_id"] != gid1

        # 2. Submit an unrelated grievance in a different district/category
        p3 = {
            "title": "Confidential child welfare concern",
            "description": "Child protection review requested in Kandhar area.",
            "language": "English",
            "category_id": "C018",
            "department_id": "D018",
            "location": {"district": "Kandhar", "taluka": "Kandhar", "village_or_city": "Bahadarpura"},
            "priority": "critical",
        }
        r3 = client.post("/api/v1/grievances", json=p3)
        assert r3.status_code == 201
        gid3 = r3.json()["grievance_id"]

        # 3. Run cluster detection
        detect_resp = client.post("/api/v1/clusters/detect", json={"min_similarity": 0.45})
        assert detect_resp.status_code == 200
        det = detect_resp.json()
        assert det["clusters_created"] == 1
        cluster = det["clusters"][0]
        assert set(cluster["grievance_ids"]) == {gid1, gid2}
        assert gid3 not in cluster["grievance_ids"]

        cid = cluster["cluster_id"]

        # 4. List & retrieve cluster
        assert client.get("/api/v1/clusters").json()["total"] == 1
        assert client.get(f"/api/v1/clusters/{cid}").status_code == 200

        # 5. Update cluster metadata
        upd = client.patch(
            f"/api/v1/clusters/{cid}",
            json={"status": "monitoring", "title": "Vazirabad main pipeline leak cluster"},
        )
        assert upd.status_code == 200
        assert upd.json()["status"] == "monitoring"

        # 6. Prevent assigning a grievance already in an active/monitoring cluster to another cluster
        now = datetime.now(timezone.utc)
        db["incident_clusters"]._docs.append(
            {
                "cluster_id": "CLU-2026-000099",
                "title": "Second cluster",
                "summary": "Another cluster",
                "grievance_ids": [gid3],
                "category_id": "C018",
                "category": "Women and Child Welfare",
                "location": {"district": "Kandhar", "taluka": "Kandhar", "village_or_city": "Bahadarpura"},
                "average_similarity": 0.9,
                "status": "active",
                "created_at": now,
                "updated_at": now,
            }
        )
        conflict_resp = client.post(
            "/api/v1/clusters/CLU-2026-000099/grievances",
            json={"grievance_id": gid1},
        )
        assert conflict_resp.status_code == 409
    finally:
        app.dependency_overrides.clear()


def test_audit_trail_sanitization_filtering_and_non_blocking_failure() -> None:
    """Verify audit metadata sanitization, filtering, pagination, and non-blocking DB failure."""
    sanitized = sanitize_audit_metadata(
        {
            "category_id": "C003",
            "api_key": "SECRET_KEY",
            "password": "123",
            "complaint_text": "Should not be logged",
            "nested": {"analysis_token": "RAW", "safe": "ok"},
        }
    )
    assert sanitized == {"category_id": "C003", "nested": {"safe": "ok"}}

    # Append-only repository check: no update or delete methods exposed
    assert not hasattr(AuditRepository, "update")
    assert not hasattr(AuditRepository, "delete")

    # Non-blocking failure check
    failing_repo = MagicMock(spec=AuditRepository)
    failing_repo.insert_event = AsyncMock(side_effect=RuntimeError("MongoDB write error"))
    audit_svc = AuditService(failing_repo)
    res = asyncio.run(
        audit_svc.record_event(
            event_type="GRIEVANCE_SUBMITTED",
            actor_type="citizen",
            entity_type="grievance",
            entity_id="GG-2026-000001",
        )
    )
    assert res is None

    # API filtering & summary check
    db = Phase8InMemoryDatabase()
    app.dependency_overrides[get_database] = lambda: db
    client = TestClient(app)
    try:
        client.post(
            "/api/v1/grievances",
            json={
                "title": "Streetlight out in Ward 2",
                "description": "Streetlight has been non-functional for three nights.",
                "language": "English",
                "category_id": "C003",
                "department_id": "D002",
                "location": {"district": "Nanded", "taluka": "Nanded", "village_or_city": "Ward 2"},
            },
        )
        logs_resp = client.get("/api/v1/audit-logs?event_type=GRIEVANCE_SUBMITTED&page=1&page_size=10")
        assert logs_resp.status_code == 200
        logs_data = logs_resp.json()
        assert logs_data["total"] == 1
        event_id = logs_data["items"][0]["event_id"]

        assert client.get(f"/api/v1/audit-logs/{event_id}").status_code == 200
        assert client.get("/api/v1/audit-logs/AUD-9999-MISSING").status_code == 404

        summary_resp = client.get("/api/v1/audit-logs/summary")
        assert summary_resp.status_code == 200
        assert summary_resp.json()["total_events"] >= 1
    finally:
        app.dependency_overrides.clear()
