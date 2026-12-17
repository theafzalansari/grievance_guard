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


@pytest.mark.enforce_auth
@pytest.mark.anyio
async def test_phase12_1_three_portal_server_side_role_enforcement() -> None:
    db = _build_auth_db()
    app.dependency_overrides[get_database] = lambda: db

    try:
        auth_svc = AuthService(
            auth_repository=AuthRepository(db),  # type: ignore[arg-type]
            reference_repository=ReferenceRepository(db),  # type: ignore[arg-type]
            settings=get_settings(),
        )
        await auth_svc.bootstrap_initial_admin(
            email="admin121@grievanceguard.gov",
            password="AdminStrongPass!2026",
        )

        # Provision an officer, a department_user, and register a citizen
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://testserver") as adm:
            login_adm = await adm.post(
                "/api/v1/auth/login",
                json={"email": "admin121@grievanceguard.gov", "password": "AdminStrongPass!2026", "portal": "admin"},
            )
            assert login_adm.status_code == 200
            assert login_adm.json()["user"]["role"] == "admin"

            await adm.post(
                "/api/v1/admin/users",
                json={
                    "full_name": "Portal Officer",
                    "email": "officer121@grievanceguard.gov",
                    "password": "OfficerPassword123!",
                    "role": "officer",
                },
                headers=_csrf_headers(adm),
            )
            await adm.post(
                "/api/v1/admin/users",
                json={
                    "full_name": "Portal Dept User",
                    "email": "dept121@grievanceguard.gov",
                    "password": "DeptPassword123!",
                    "role": "department_user",
                    "department_id": "D002",
                },
                headers=_csrf_headers(adm),
            )

        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://testserver") as client:
            reg = await client.post(
                "/api/v1/auth/register",
                json={
                    "full_name": "Portal Citizen",
                    "email": "citizen121@example.com",
                    "password": "CitizenPassword123!",
                },
            )
            assert reg.status_code == 201
            assert reg.json()["user"]["role"] == "citizen"

        # 1. Citizen portal: allows citizen, denies officer/dept/admin with 403 and no cookies
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://testserver") as c:
            ok_cit = await c.post(
                "/api/v1/auth/login",
                json={"email": "citizen121@example.com", "password": "CitizenPassword123!", "portal": "citizen"},
            )
            assert ok_cit.status_code == 200
            assert ok_cit.json()["user"]["role"] == "citizen"

            for staff_email, staff_pw in [
                ("officer121@grievanceguard.gov", "OfficerPassword123!"),
                ("dept121@grievanceguard.gov", "DeptPassword123!"),
                ("admin121@grievanceguard.gov", "AdminStrongPass!2026"),
            ]:
                c.cookies.clear()
                denied = await c.post(
                    "/api/v1/auth/login",
                    json={"email": staff_email, "password": staff_pw, "portal": "citizen"},
                )
                assert denied.status_code == 403
                assert "gg_access_token" not in denied.cookies

        # 2. Staff portal: allows officer and department_user, denies citizen and admin
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://testserver") as s:
            ok_off = await s.post(
                "/api/v1/auth/login",
                json={"email": "officer121@grievanceguard.gov", "password": "OfficerPassword123!", "portal": "staff"},
            )
            assert ok_off.status_code == 200
            assert ok_off.json()["user"]["role"] == "officer"

            s.cookies.clear()
            ok_dept = await s.post(
                "/api/v1/auth/login",
                json={"email": "dept121@grievanceguard.gov", "password": "DeptPassword123!", "portal": "staff"},
            )
            assert ok_dept.status_code == 200
            assert ok_dept.json()["user"]["role"] == "department_user"

            s.cookies.clear()
            denied_cit = await s.post(
                "/api/v1/auth/login",
                json={"email": "citizen121@example.com", "password": "CitizenPassword123!", "portal": "staff"},
            )
            assert denied_cit.status_code == 403
            assert "gg_access_token" not in denied_cit.cookies

            s.cookies.clear()
            denied_adm = await s.post(
                "/api/v1/auth/login",
                json={"email": "admin121@grievanceguard.gov", "password": "AdminStrongPass!2026", "portal": "staff"},
            )
            assert denied_adm.status_code == 403
            assert "Administrator Portal" in denied_adm.json()["detail"]
            assert "gg_access_token" not in denied_adm.cookies

        # 3. Admin portal: allows admin, denies citizen, officer, department_user
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://testserver") as a:
            for non_admin_email, non_admin_pw in [
                ("citizen121@example.com", "CitizenPassword123!"),
                ("officer121@grievanceguard.gov", "OfficerPassword123!"),
                ("dept121@grievanceguard.gov", "DeptPassword123!"),
            ]:
                a.cookies.clear()
                denied = await a.post(
                    "/api/v1/auth/login",
                    json={"email": non_admin_email, "password": non_admin_pw, "portal": "admin"},
                )
                assert denied.status_code == 403
                assert "gg_access_token" not in denied.cookies

            # Wrong password still returns generic 401 without leaking portal/role
            a.cookies.clear()
            bad_pw = await a.post(
                "/api/v1/auth/login",
                json={"email": "officer121@grievanceguard.gov", "password": "WrongPassword!", "portal": "admin"},
            )
            assert bad_pw.status_code == 401
            assert bad_pw.json()["detail"] == "Invalid email or password."
    finally:
        app.dependency_overrides.clear()
