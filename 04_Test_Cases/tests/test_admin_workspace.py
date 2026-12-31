"""Tests for redesigned Administrator Operational Workspace APIs, RBAC, and reassignment."""

from __future__ import annotations

from datetime import datetime, timezone

import pytest
from fastapi.testclient import TestClient

from app.api.auth_deps import require_admin
from app.core.config import get_settings
from app.database.client import get_database
from app.main import app
from app.schemas.auth import UserPublicResponse
from tests.test_grievances import InMemoryDatabase


def _admin_user() -> UserPublicResponse:
    now = datetime.now(timezone.utc)
    return UserPublicResponse(
        user_id="USR-ADMIN-1",
        email="admin@example.gov.in",
        full_name="System Admin",
        role="admin",
        is_active=True,
        created_at=now,
        updated_at=now,
    )


@pytest.mark.anyio
async def test_admin_overview_departments_officers_and_assignment_integrity() -> None:
    fake_db = InMemoryDatabase()
    now = datetime.now(timezone.utc)
    await fake_db["department_directory"].insert_one(
        {"department_id": "D001", "department_name": "Public Works Department"}
    )
    await fake_db["department_directory"].insert_one(
        {"department_id": "D002", "department_name": "Water Supply Department"}
    )
    await fake_db["users"].insert_one(
        {
            "user_id": "USR-DEPT-1",
            "email": "water.staff@example.gov.in",
            "full_name": "Water Staff",
            "role": "department_user",
            "department_id": "D002",
            "department_name": "Water Supply Department",
            "is_active": True,
            "created_at": now,
            "updated_at": now,
        }
    )
    await fake_db["users"].insert_one(
        {
            "user_id": "USR-DEPT-OTHER",
            "email": "pwd.staff@example.gov.in",
            "full_name": "PWD Staff",
            "role": "department_user",
            "department_id": "D001",
            "department_name": "Public Works Department",
            "is_active": True,
            "created_at": now,
            "updated_at": now,
        }
    )
    await fake_db["grievances"].insert_one(
        {
            "grievance_id": "GG-2026-000901",
            "title": "Broken water valve",
            "description": "Main valve leaking.",
            "language": "English",
            "category_id": "C001",
            "category": "Water Supply",
            "department_id": "D002",
            "assigned_department": "Water Supply Department",
            "location": {"district": "Nanded", "taluka": "Bhokar", "village_or_city": "Bhokar"},
            "urgency": "high",
            "severity": "high",
            "priority": "high",
            "status": "in_review",
            "is_sensitive": False,
            "identity_hiding_required": False,
            "auto_resolution_allowed": False,
            "submission_date": now,
            "created_at": now,
            "updated_at": now,
        }
    )

    app.dependency_overrides[get_database] = lambda: fake_db
    app.dependency_overrides[require_admin] = _admin_user
    client = TestClient(app)

    try:
        # 1. Overview KPIs, department & officer metrics
        ov = client.get("/api/v1/admin/overview")
        assert ov.status_code == 200, ov.text
        ov_data = ov.json()
        assert ov_data["kpis"]["total_grievances"] == 1
        assert len(ov_data["departments"]) >= 2
        assert len(ov_data["officers"]) == 2

        # 2. Cross-department staff assignment must fail (400)
        bad_assign = client.post(
            "/api/v1/admin/grievances/GG-2026-000901/assign",
            json={"department_id": "D002", "assigned_staff_user_id": "USR-DEPT-OTHER"},
        )
        assert bad_assign.status_code == 400

        # 3. Initial staff assignment within department succeeds
        ok_assign = client.post(
            "/api/v1/admin/grievances/GG-2026-000901/assign",
            json={"department_id": "D002", "assigned_staff_user_id": "USR-DEPT-1"},
        )
        assert ok_assign.status_code == 200, ok_assign.text
        assert ok_assign.json()["assigned_staff_user_id"] == "USR-DEPT-1"

        # 4. Reassignment without mandatory reason fails (400)
        no_reason = client.post(
            "/api/v1/admin/grievances/GG-2026-000901/assign",
            json={"department_id": "D001", "assigned_staff_user_id": "USR-DEPT-OTHER"},
        )
        assert no_reason.status_code == 400

        # 5. Reassignment WITH mandatory reason succeeds & persists assignment_history + audit + action
        with_reason = client.post(
            "/api/v1/admin/grievances/GG-2026-000901/assign",
            json={
                "department_id": "D001",
                "assigned_staff_user_id": "USR-DEPT-OTHER",
                "reason": "Road excavation required by PWD.",
            },
        )
        assert with_reason.status_code == 200
        assert len(with_reason.json()["assignment_history"]) == 2

        # 6. Department & officer detail endpoints
        dept_det = client.get("/api/v1/admin/departments/D001")
        assert dept_det.status_code == 200
        assert dept_det.json()["summary"]["total_assigned"] == 1

        off_det = client.get("/api/v1/admin/officers/USR-DEPT-OTHER")
        assert off_det.status_code == 200
        assert off_det.json()["officer"]["assigned_grievances"] == 1

        # 7. Operational activity endpoint
        act = client.get("/api/v1/admin/activity")
        assert act.status_code == 200
        assert act.json()["total"] >= 2
    finally:
        app.dependency_overrides.clear()


def test_admin_endpoints_reject_unauthenticated_access() -> None:
    fake_db = InMemoryDatabase()
    app.dependency_overrides[get_database] = lambda: fake_db
    client = TestClient(app)
    try:
        assert client.get("/api/v1/admin/overview").status_code == 401
        assert client.get("/api/v1/admin/departments").status_code == 401
        assert client.get("/api/v1/admin/officers").status_code == 401
    finally:
        app.dependency_overrides.clear()
