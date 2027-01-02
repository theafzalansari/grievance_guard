"""Tests for the officer dashboard summary endpoint."""

from datetime import datetime, timedelta, timezone

from fastapi.testclient import TestClient

from app.database.client import get_database  # noqa: E402
from app.main import app  # noqa: E402
from test_ai_intake import RichInMemoryDatabase  # noqa: E402


def test_dashboard_summary_empty_database() -> None:
    """Empty grievances collection returns zero counts and actual reference counts."""
    db = RichInMemoryDatabase()
    app.dependency_overrides[get_database] = lambda: db
    client = TestClient(app)

    try:
        resp = client.get("/api/v1/dashboard/summary")
        assert resp.status_code == 200
        data = resp.json()
        assert data["total_grievances"] == 0
        assert data["pending_review"] == 0
        assert data["sla_at_risk"] == 0
        assert data["resolved"] == 0
        assert data["recent_grievances"] == []
        assert data["reference_counts"]["categories"] == 2
        assert data["reference_counts"]["department_directory"] == 2
    finally:
        app.dependency_overrides.clear()


def test_dashboard_summary_counts_sla_and_departments() -> None:
    """Dashboard summary computes real status, SLA-at-risk, and department counts."""
    db = RichInMemoryDatabase()
    now = datetime.now(timezone.utc)
    old_date = now - timedelta(days=5)  # Exceeds C003's 3-day SLA

    db["grievances"]._docs.extend(
        [
            {
                "grievance_id": "GG-2026-000001",
                "title": "Old open water leak",
                "description": "Leaking for five days.",
                "language": "English",
                "category_id": "C003",
                "category": "Water Supply",
                "department_id": "D002",
                "assigned_department": "Water Supply Department",
                "location": {"district": "Nanded", "taluka": "Nanded", "village_or_city": "Ward 4"},
                "status": "submitted",
                "priority": "high",
                "submission_date": old_date,
                "created_at": old_date,
                "updated_at": old_date,
            },
            {
                "grievance_id": "GG-2026-000002",
                "title": "Resolved child protection case",
                "description": "Reviewed and closed by officer.",
                "language": "English",
                "category_id": "C018",
                "category": "Women and Child Welfare",
                "department_id": "D018",
                "assigned_department": "Women and Child Protection Unit",
                "location": {"district": "Nanded", "taluka": "Nanded", "village_or_city": "Vazirabad"},
                "status": "resolved",
                "priority": "critical",
                "submission_date": now,
                "created_at": now,
                "updated_at": now,
            },
        ]
    )

    app.dependency_overrides[get_database] = lambda: db
    client = TestClient(app)

    try:
        resp = client.get("/api/v1/dashboard/summary")
        assert resp.status_code == 200
        data = resp.json()
        assert data["total_grievances"] == 2
        assert data["pending_review"] == 1
        assert data["resolved"] == 1
        assert data["sla_at_risk"] == 1
        assert data["department_grievance_counts"] == {"D002": 1, "D018": 1}
        assert len(data["recent_grievances"]) == 2
        assert data["recent_grievances"][0]["grievance_id"] == "GG-2026-000002"
    finally:
        app.dependency_overrides.clear()


def test_dashboard_summary_returns_503_when_db_unavailable() -> None:
    """Dashboard summary returns 503 when MongoDB is disconnected."""
    app.dependency_overrides.clear()
    client = TestClient(app)
    resp = client.get("/api/v1/dashboard/summary")
    assert resp.status_code == 503


def test_dashboard_counts_include_records_beyond_first_5000():
    import asyncio
    from app.database.grievance_repository import GrievanceRepository

    db = RichInMemoryDatabase()
    db["grievances"]._docs.extend([{"status": "submitted", "department_id": "D1"}] * 5000)
    db["grievances"]._docs.extend([{"status": "closed", "department_id": "D2"}, {}])
    repo = GrievanceRepository(db)
    assert asyncio.run(repo.get_status_counts()) == {
        "total_grievances": 5002, "pending_review": 5000, "resolved": 1,
    }
    assert asyncio.run(repo.get_department_grievance_counts()) == {"D1": 5000, "D2": 1}
