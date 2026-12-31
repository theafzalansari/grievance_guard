"""Phase 10 Authentication, RBAC, Session Rotation, and Ownership Isolation Tests."""

from __future__ import annotations

import pytest
from httpx import ASGITransport, AsyncClient

from app.core.security import hash_password, verify_password
from app.database.client import get_database
from app.main import app
from test_ai_intake import RichInMemoryDatabase
from test_grievances import InMemoryCollection, _matches_query


class Phase10InMemoryCollection(InMemoryCollection):
    """Extends InMemoryCollection with update_one and update_many for auth sessions/users."""

    async def update_one(self, query: dict, update: dict) -> None:
        for doc in self._docs:
            if _matches_query(doc, query):
                if "$set" in update:
                    doc.update(update["$set"])
                break

    async def update_many(self, query: dict, update: dict) -> None:
        for doc in self._docs:
            if _matches_query(doc, query):
                if "$set" in update:
                    doc.update(update["$set"])


def _build_auth_db() -> RichInMemoryDatabase:
    db = RichInMemoryDatabase()
    db._collections["users"] = Phase10InMemoryCollection()
    db._collections["auth_sessions"] = Phase10InMemoryCollection()
    db._collections["grievances"] = Phase10InMemoryCollection()
    db._collections["grievance_categories"] = Phase10InMemoryCollection(
        [
            {
                "category_id": "C003",
                "category": "Water Supply",
                "subcategory": "Pipeline Leak",
                "responsible_department_id": "D002",
                "responsible_department": "Water Supply Department",
                "sla_days": 5,
                "sensitive": False,
                "identity_hiding": False,
                "auto_resolution_allowed": True,
                "default_priority": "medium",
            },
            {
                "category_id": "C001",
                "category": "Roads and Infrastructure",
                "subcategory": "Pothole",
                "responsible_department_id": "D001",
                "responsible_department": "Public Works Department",
                "sla_days": 7,
                "sensitive": False,
                "identity_hiding": False,
                "auto_resolution_allowed": True,
                "default_priority": "medium",
            },
        ]
    )
    db._collections["department_directory"] = Phase10InMemoryCollection(
        [
            {
                "department_id": "D001",
                "department_name": "Public Works Department",
                "service_scope": "Roads",
            },
            {
                "department_id": "D002",
                "department_name": "Water Supply Department",
                "service_scope": "Water",
            },
        ]
    )
    return db


def _csrf_headers(client: AsyncClient) -> dict[str, str]:
    csrf = client.cookies.get("gg_csrf_token")
    return {"X-CSRF-Token": csrf} if csrf else {}


@pytest.mark.enforce_auth
def test_argon2id_password_hashing() -> None:
    hashed = hash_password("StrongPass!2026")
    assert hashed.startswith("$argon2id$")
    assert verify_password("StrongPass!2026", hashed) is True
    assert verify_password("WrongPass!2026", hashed) is False


@pytest.mark.enforce_auth
@pytest.mark.anyio
async def test_phase10_auth_lifecycle_rbac_and_isolation() -> None:
    db = _build_auth_db()
    app.dependency_overrides[get_database] = lambda: db

    try:
        # 1. Unauthenticated officer route returns 401 when enforce_auth is active
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://testserver") as anon:
            assert (await anon.get("/api/v1/grievances")).status_code == 401
            assert (await anon.get("/api/v1/audit-logs")).status_code == 401

        # 2. Register Citizen A -> always citizen, cookies set, password never leaked
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://testserver") as cit_a:
            reg_a = await cit_a.post(
                "/api/v1/auth/register",
                json={
                    "full_name": "Citizen Alpha",
                    "email": "alpha@example.com",
                    "password": "Password123!",
                },
            )
            assert reg_a.status_code == 201
            user_a = reg_a.json()["user"]
            assert user_a["role"] == "citizen"
            assert "password_hash" not in reg_a.text

            # Citizen A submits a grievance (automatically linked to Citizen A)
            g_res = await cit_a.post(
                "/api/v1/grievances",
                json={
                    "title": "Water leak near Ward 4",
                    "description": "Main water supply pipeline has been leaking for 3 days.",
                    "language": "English",
                    "category_id": "C003",
                    "department_id": "D002",
                    "location": {"district": "Pune", "taluka": "Haveli", "village_or_city": "Ward 4"},
                },
                headers=_csrf_headers(cit_a),
            )
            assert g_res.status_code == 201
            gid_a = g_res.json()["grievance_id"]
            assert g_res.json()["submitted_by_user_id"] == user_a["user_id"]

            # Citizen A can view own dashboard & grievance, but is 403 on officer/admin/audit routes
            assert (await cit_a.get("/api/v1/citizen/overview")).status_code == 200
            assert (await cit_a.get(f"/api/v1/citizen/grievances/{gid_a}")).status_code == 200
            assert (await cit_a.get("/api/v1/audit-logs")).status_code == 403
            assert (await cit_a.get("/api/v1/admin/users")).status_code == 403

            # CSRF check: cookie-authenticated POST without X-CSRF-Token fails with 403
            assert (await cit_a.post("/api/v1/auth/logout")).status_code == 403

            # Refresh rotation works with CSRF header
            old_refresh = cit_a.cookies.get("gg_refresh_token")
            ref = await cit_a.post("/api/v1/auth/refresh", headers=_csrf_headers(cit_a))
            assert ref.status_code == 200
            assert cit_a.cookies.get("gg_refresh_token") != old_refresh

        # 3. Citizen B cannot access Citizen A's grievance
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://testserver") as cit_b:
            await cit_b.post(
                "/api/v1/auth/register",
                json={
                    "full_name": "Citizen Beta",
                    "email": "beta@example.com",
                    "password": "Password123!",
                },
            )
            assert (await cit_b.get(f"/api/v1/citizen/grievances/{gid_a}")).status_code == 403
            assert (await cit_b.get(f"/api/v1/grievances/{gid_a}")).status_code == 403

        # 4. Bootstrap Admin directly via AuthService and test Admin provisioning + Department & Officer RBAC
        from app.core.config import get_settings
        from app.database.auth_repository import AuthRepository
        from app.database.reference_repository import ReferenceRepository
        from app.services.auth_service import AuthService

        auth_svc = AuthService(
            auth_repository=AuthRepository(db),  # type: ignore[arg-type]
            reference_repository=ReferenceRepository(db),  # type: ignore[arg-type]
            settings=get_settings(),
        )
        await auth_svc.bootstrap_initial_admin(
            email="admin@grievanceguard.gov",
            password="AdminStrongPass!2026",
        )

        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://testserver") as admin_c:
            # Bad login returns generic 401
            bad_login = await admin_c.post(
                "/api/v1/auth/login",
                json={"email": "admin@grievanceguard.gov", "password": "wrong"},
            )
            assert bad_login.status_code == 401

            ok_login = await admin_c.post(
                "/api/v1/auth/login",
                json={"email": "admin@grievanceguard.gov", "password": "AdminStrongPass!2026"},
            )
            assert ok_login.status_code == 200
            assert ok_login.json()["user"]["role"] == "admin"

            # Provision D002 department user and an officer
            dept_u = await admin_c.post(
                "/api/v1/admin/users",
                json={
                    "full_name": "Water Dept Officer",
                    "email": "water@grievanceguard.gov",
                    "password": "DeptPassword123!",
                    "role": "department_user",
                    "department_id": "D002",
                },
                headers=_csrf_headers(admin_c),
            )
            assert dept_u.status_code == 201
            dept_uid = dept_u.json()["user_id"]

            off_u = await admin_c.post(
                "/api/v1/admin/users",
                json={
                    "full_name": "Central Officer",
                    "email": "officer@grievanceguard.gov",
                    "password": "OfficerPassword123!",
                    "role": "officer",
                },
                headers=_csrf_headers(admin_c),
            )
            assert off_u.status_code == 201

            # Create a D001 grievance to test cross-department denial
            g_d001 = await admin_c.post(
                "/api/v1/grievances",
                json={
                    "title": "Road pothole in Ward 1",
                    "description": "Large pothole near main market road in Ward 1.",
                    "language": "English",
                    "category_id": "C001",
                    "department_id": "D001",
                    "location": {"district": "Pune", "taluka": "Haveli", "village_or_city": "Ward 1"},
                },
                headers=_csrf_headers(admin_c),
            )
            assert g_d001.status_code == 201
            gid_d001 = g_d001.json()["grievance_id"]

        # 5. Department user (D002) can update D002 grievance, denied on D001 & audit-logs
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://testserver") as dept_c:
            dl = await dept_c.post(
                "/api/v1/auth/login",
                json={"email": "water@grievanceguard.gov", "password": "DeptPassword123!"},
            )
            assert dl.status_code == 200
            assert (await dept_c.get("/api/v1/department/overview")).status_code == 200
            upd = await dept_c.patch(
                f"/api/v1/department/grievances/{gid_a}",
                json={"status": "in_review", "progress_note": "Inspection team dispatched."},
                headers=_csrf_headers(dept_c),
            )
            assert upd.status_code == 200
            assert upd.json()["status"] == "in_review"
            assert (
                await dept_c.patch(
                    f"/api/v1/department/grievances/{gid_d001}",
                    json={"status": "in_review"},
                    headers=_csrf_headers(dept_c),
                )
            ).status_code == 403
            assert (await dept_c.get("/api/v1/audit-logs")).status_code == 403

        # 6. Officer has global visibility & audit access, but cannot access admin provisioning
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://testserver") as off_c:
            ol = await off_c.post(
                "/api/v1/auth/login",
                json={"email": "officer@grievanceguard.gov", "password": "OfficerPassword123!"},
            )
            assert ol.status_code == 200
            assert (await off_c.get("/api/v1/grievances")).json()["total"] == 2
            assert (await off_c.get("/api/v1/audit-logs")).status_code == 200
            assert (await off_c.get("/api/v1/admin/users")).status_code == 403

        # 7. Deactivated account cannot log in
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://testserver") as admin_c:
            await admin_c.post(
                "/api/v1/auth/login",
                json={"email": "admin@grievanceguard.gov", "password": "AdminStrongPass!2026"},
            )
            deact = await admin_c.patch(
                f"/api/v1/admin/users/{dept_uid}",
                json={"is_active": False},
                headers=_csrf_headers(admin_c),
            )
            assert deact.status_code == 200
            assert deact.json()["is_active"] is False

        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://testserver") as deact_c:
            assert (
                await deact_c.post(
                    "/api/v1/auth/login",
                    json={"email": "water@grievanceguard.gov", "password": "DeptPassword123!"},
                )
            ).status_code == 401
    finally:
        app.dependency_overrides.clear()
