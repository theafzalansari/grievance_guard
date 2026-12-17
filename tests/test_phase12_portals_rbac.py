"""Phase 12 Department SLA/Activity Scoping and Privilege Escalation Tests."""

from __future__ import annotations

import pytest
from httpx import ASGITransport, AsyncClient

from app.core.config import get_settings
from app.database.auth_repository import AuthRepository
from app.database.client import get_database
from app.database.reference_repository import ReferenceRepository
from app.main import app
from app.services.auth_service import AuthService
from test_phase10_auth_rbac import _build_auth_db, _csrf_headers


@pytest.mark.enforce_auth
@pytest.mark.anyio
async def test_phase12_department_sla_activity_and_escalation_guards() -> None:
    db = _build_auth_db()
    app.dependency_overrides[get_database] = lambda: db

    try:
        auth_svc = AuthService(
            auth_repository=AuthRepository(db),  # type: ignore[arg-type]
            reference_repository=ReferenceRepository(db),  # type: ignore[arg-type]
            settings=get_settings(),
        )
        await auth_svc.bootstrap_initial_admin(
            email="admin@grievanceguard.gov",
            password="AdminStrongPass!2026",
        )

        # Admin creates D002 user, officer, and grievances in D001 and D002
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://testserver") as adm:
            assert (
                await adm.post(
                    "/api/v1/auth/login",
                    json={"email": "admin@grievanceguard.gov", "password": "AdminStrongPass!2026"},
                )
            ).status_code == 200

            await adm.post(
                "/api/v1/admin/users",
                json={
                    "full_name": "Water Staff",
                    "email": "water@grievanceguard.gov",
                    "password": "DeptPassword123!",
                    "role": "department_user",
                    "department_id": "D002",
                },
                headers=_csrf_headers(adm),
            )
            await adm.post(
                "/api/v1/admin/users",
                json={
                    "full_name": "Central Officer",
                    "email": "officer@grievanceguard.gov",
                    "password": "OfficerPassword123!",
                    "role": "officer",
                },
                headers=_csrf_headers(adm),
            )

            g_d002 = await adm.post(
                "/api/v1/grievances",
                json={
                    "title": "D002 water leak",
                    "description": "Water pipeline leaking in Ward 4.",
                    "language": "English",
                    "category_id": "C003",
                    "department_id": "D002",
                    "location": {"district": "Pune", "taluka": "Haveli", "village_or_city": "Ward 4"},
                },
                headers=_csrf_headers(adm),
            )
            assert g_d002.status_code == 201
            gid_d002 = g_d002.json()["grievance_id"]

            g_d001 = await adm.post(
                "/api/v1/grievances",
                json={
                    "title": "D001 road pothole",
                    "description": "Road pothole in Ward 1.",
                    "language": "English",
                    "category_id": "C001",
                    "department_id": "D001",
                    "location": {"district": "Pune", "taluka": "Haveli", "village_or_city": "Ward 1"},
                },
                headers=_csrf_headers(adm),
            )
            assert g_d001.status_code == 201

        # Department user D002 gets only D002 SLA & activity, cannot query D001 or escalate role
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://testserver") as dept:
            assert (
                await dept.post(
                    "/api/v1/auth/login",
                    json={"email": "water@grievanceguard.gov", "password": "DeptPassword123!"},
                )
            ).status_code == 200

            sla_res = await dept.get("/api/v1/department/sla")
            assert sla_res.status_code == 200
            sla_items = sla_res.json()["items"]
            assert len(sla_items) == 1
            assert sla_items[0]["grievance_id"] == gid_d002

            # Cross-department query parameter rejected
            assert (await dept.get("/api/v1/department/sla?department_id=D001")).status_code == 403
            assert (await dept.get("/api/v1/department/activity?department_id=D001")).status_code == 403

            # Department activity returns scoped events
            act_res = await dept.get("/api/v1/department/activity")
            assert act_res.status_code == 200
            assert act_res.json()["department_id"] == "D002"

            # Self-service privilege escalation rejected (extra="forbid" -> 422)
            esc = await dept.patch(
                "/api/v1/auth/me",
                json={"role": "admin"},
                headers=_csrf_headers(dept),
            )
            assert esc.status_code == 422

            # Department user cannot access officer global endpoints
            assert (await dept.get("/api/v1/dashboard/summary")).status_code == 403
            assert (await dept.get("/api/v1/sla/summary")).status_code == 403
    finally:
        app.dependency_overrides.clear()
