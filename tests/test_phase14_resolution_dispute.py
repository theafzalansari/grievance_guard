"""Comprehensive Phase 14 tests: Citizen-Verified Resolution, Dispute, Escalation & Reopening."""

from __future__ import annotations

import sys
from pathlib import Path

import pytest
from httpx import ASGITransport, AsyncClient

BACKEND_DIR = Path(__file__).resolve().parents[1] / "backend"
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.api.grievances import get_grievance_service  # noqa: E402
from app.core.config import Settings, get_settings  # noqa: E402
from app.database.audit_repository import AuditRepository  # noqa: E402
from app.database.auth_repository import AuthRepository  # noqa: E402
from app.database.client import get_database  # noqa: E402
from app.database.grievance_repository import GrievanceRepository  # noqa: E402
from app.database.reference_repository import ReferenceRepository  # noqa: E402
from app.database.sla_repository import SlaRepository  # noqa: E402
from app.main import app  # noqa: E402
from app.services.audit_service import AuditService  # noqa: E402
from app.services.auth_service import AuthService  # noqa: E402
from app.services.emailjs_service import EmailJSService  # noqa: E402
from app.services.grievance_service import GrievanceService  # noqa: E402
from app.services.notification_service import NotificationService  # noqa: E402
from app.services.sla_service import SlaService  # noqa: E402
from tests.test_grievances import InMemoryCollection, InMemoryDatabase  # noqa: E402


def _build_phase14_db() -> InMemoryDatabase:
    db = InMemoryDatabase()
    db._collections["users"] = InMemoryCollection()
    db._collections["auth_sessions"] = InMemoryCollection()
    db._collections["audit_logs"] = InMemoryCollection()
    db._collections["notifications"] = InMemoryCollection()
    db._collections["sla_escalations"] = InMemoryCollection()
    return db


def _test_settings() -> Settings:
    return Settings(
        emailjs_enabled=False,
        auth_secret_key="test-phase14-secret-key-at-least-32-bytes-long",
    )


def _csrf_headers(client: AsyncClient) -> dict[str, str]:
    token = client.cookies.get("gg_csrf_token") or ""
    return {"X-CSRF-Token": token}


@pytest.mark.enforce_auth
@pytest.mark.anyio
async def test_phase14_propose_confirm_and_rbac_guards() -> None:
    db = _build_phase14_db()
    settings = _test_settings()

    def _override_service() -> GrievanceService:
        audit_svc = AuditService(AuditRepository(db))  # type: ignore[arg-type]
        notif_svc = NotificationService(
            database=db, settings=settings, emailjs_service=EmailJSService(settings)  # type: ignore[arg-type]
        )
        sla_svc = SlaService(
            grievance_repository=GrievanceRepository(db),  # type: ignore[arg-type]
            reference_repository=ReferenceRepository(db),  # type: ignore[arg-type]
            sla_repository=SlaRepository(db),  # type: ignore[arg-type]
            audit_service=audit_svc,
            notification_service=notif_svc,
        )
        return GrievanceService(
            repository=GrievanceRepository(db),  # type: ignore[arg-type]
            reference_repository=ReferenceRepository(db),  # type: ignore[arg-type]
            audit_service=audit_svc,
            notification_service=notif_svc,
            sla_service=sla_svc,
        )

    app.dependency_overrides[get_database] = lambda: db
    app.dependency_overrides[get_settings] = lambda: settings
    app.dependency_overrides[get_grievance_service] = _override_service

    try:
        auth_svc = AuthService(
            auth_repository=AuthRepository(db),  # type: ignore[arg-type]
            reference_repository=ReferenceRepository(db),  # type: ignore[arg-type]
            settings=settings,
        )
        await auth_svc.bootstrap_initial_admin(
            email="admin14@grievanceguard.gov", password="AdminStrongPass!2026"
        )

        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://testserver") as adm:
            await adm.post(
                "/api/v1/auth/login",
                json={"email": "admin14@grievanceguard.gov", "password": "AdminStrongPass!2026"},
            )
            await adm.post(
                "/api/v1/admin/users",
                json={
                    "full_name": "Officer 14",
                    "email": "off14@grievanceguard.gov",
                    "password": "OfficerPassword123!",
                    "role": "officer",
                },
                headers=_csrf_headers(adm),
            )
            await adm.post(
                "/api/v1/admin/users",
                json={
                    "full_name": "PWD Staff 14",
                    "email": "pwd14@grievanceguard.gov",
                    "password": "DeptPassword123!",
                    "role": "department_user",
                    "department_id": "D001",
                },
                headers=_csrf_headers(adm),
            )

        # Citizen A submits grievance
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://testserver") as cit_a:
            await cit_a.post(
                "/api/v1/auth/register",
                json={"full_name": "Cit A", "email": "cita14@example.com", "password": "Password123!"},
            )
            sub = await cit_a.post(
                "/api/v1/grievances",
                json={
                    "title": "Broken water main",
                    "description": "Water leaking continuously on main street.",
                    "language": "English",
                    "category_id": "C001",
                    "location": {"district": "Pune", "taluka": "Haveli", "village_or_city": "Kothrud"},
                },
                headers=_csrf_headers(cit_a),
            )
            assert sub.status_code == 201
            gid = sub.json()["grievance_id"]

        # Officer moves to in_review and proposes resolution -> enters pending_citizen_confirmation (NOT closed)
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://testserver") as off:
            await off.post(
                "/api/v1/auth/login",
                json={"email": "off14@grievanceguard.gov", "password": "OfficerPassword123!"},
            )
            assert (
                await off.patch(
                    f"/api/v1/grievances/{gid}/status",
                    json={"status": "in_review"},
                    headers=_csrf_headers(off),
                )
            ).status_code == 200

            prop = await off.post(
                f"/api/v1/grievances/{gid}/propose-resolution",
                json={"resolution_remarks": "Replaced damaged pipe valve and tested pressure."},
                headers=_csrf_headers(off),
            )
            assert prop.status_code == 200
            assert prop.json()["status"] == "pending_citizen_confirmation"
            assert prop.json()["citizen_confirmation_status"] == "pending"

            # Officer cannot bypass citizen verification via PATCH /status -> closed
            bypass = await off.patch(
                f"/api/v1/grievances/{gid}/status",
                json={"status": "closed"},
                headers=_csrf_headers(off),
            )
            assert bypass.status_code == 409

            # Officer cannot confirm on behalf of citizen -> 403
            off_confirm = await off.post(
                f"/api/v1/citizen/grievances/{gid}/confirm-resolution",
                json={},
                headers=_csrf_headers(off),
            )
            assert off_confirm.status_code == 403

        # Department user cannot impersonate citizen -> 403
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://testserver") as dept:
            await dept.post(
                "/api/v1/auth/login",
                json={"email": "pwd14@grievanceguard.gov", "password": "DeptPassword123!"},
            )
            dept_confirm = await dept.post(
                f"/api/v1/citizen/grievances/{gid}/confirm-resolution",
                json={},
                headers=_csrf_headers(dept),
            )
            assert dept_confirm.status_code == 403

        # Another Citizen B cannot confirm or dispute -> 403
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://testserver") as cit_b:
            await cit_b.post(
                "/api/v1/auth/register",
                json={"full_name": "Cit B", "email": "citb14@example.com", "password": "Password123!"},
            )
            b_confirm = await cit_b.post(
                f"/api/v1/citizen/grievances/{gid}/confirm-resolution",
                json={},
                headers=_csrf_headers(cit_b),
            )
            assert b_confirm.status_code == 403

        # Citizen A views resolution details, confirms -> closed; duplicate confirm -> 409
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://testserver") as cit_a2:
            await cit_a2.post(
                "/api/v1/auth/login",
                json={"email": "cita14@example.com", "password": "Password123!"},
            )
            det = await cit_a2.get(f"/api/v1/citizen/grievances/{gid}")
            assert det.status_code == 200
            assert det.json()["status"] == "pending_citizen_confirmation"
            assert "Replaced damaged pipe valve" in det.json()["resolution_note"]

            conf = await cit_a2.post(
                f"/api/v1/citizen/grievances/{gid}/confirm-resolution",
                json={"feedback": "Issue resolved cleanly."},
                headers=_csrf_headers(cit_a2),
            )
            assert conf.status_code == 200
            assert conf.json()["status"] == "closed"
            assert conf.json()["citizen_confirmation_status"] == "confirmed"

            # Duplicate confirmation rejected with 409
            dup_conf = await cit_a2.post(
                f"/api/v1/citizen/grievances/{gid}/confirm-resolution",
                json={},
                headers=_csrf_headers(cit_a2),
            )
            assert dup_conf.status_code == 409

        # Audit logs contain RESOLUTION_PROPOSED (officer) and CITIZEN_CONFIRMED_RESOLUTION (citizen)
        audits = db._collections["audit_logs"]._docs
        assert any(a["event_type"] == "RESOLUTION_PROPOSED" and a["actor_type"] == "officer" for a in audits)
        assert any(a["event_type"] == "CITIZEN_CONFIRMED_RESOLUTION" and a["actor_type"] == "citizen" for a in audits)
    finally:
        app.dependency_overrides.clear()


@pytest.mark.enforce_auth
@pytest.mark.anyio
async def test_phase14_dispute_reopens_escalates_preserves_history_and_blocks_duplicate() -> None:
    db = _build_phase14_db()
    settings = _test_settings()

    def _override_service() -> GrievanceService:
        audit_svc = AuditService(AuditRepository(db))  # type: ignore[arg-type]
        notif_svc = NotificationService(
            database=db, settings=settings, emailjs_service=EmailJSService(settings)  # type: ignore[arg-type]
        )
        sla_svc = SlaService(
            grievance_repository=GrievanceRepository(db),  # type: ignore[arg-type]
            reference_repository=ReferenceRepository(db),  # type: ignore[arg-type]
            sla_repository=SlaRepository(db),  # type: ignore[arg-type]
            audit_service=audit_svc,
            notification_service=notif_svc,
        )
        return GrievanceService(
            repository=GrievanceRepository(db),  # type: ignore[arg-type]
            reference_repository=ReferenceRepository(db),  # type: ignore[arg-type]
            audit_service=audit_svc,
            notification_service=notif_svc,
            sla_service=sla_svc,
        )

    app.dependency_overrides[get_database] = lambda: db
    app.dependency_overrides[get_settings] = lambda: settings
    app.dependency_overrides[get_grievance_service] = _override_service

    try:
        auth_svc = AuthService(
            auth_repository=AuthRepository(db),  # type: ignore[arg-type]
            reference_repository=ReferenceRepository(db),  # type: ignore[arg-type]
            settings=settings,
        )
        await auth_svc.bootstrap_initial_admin(
            email="admin14d@grievanceguard.gov", password="AdminStrongPass!2026"
        )
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://testserver") as adm:
            await adm.post(
                "/api/v1/auth/login",
                json={"email": "admin14d@grievanceguard.gov", "password": "AdminStrongPass!2026"},
            )
            await adm.post(
                "/api/v1/admin/users",
                json={
                    "full_name": "Officer 14D",
                    "email": "off14d@grievanceguard.gov",
                    "password": "OfficerPassword123!",
                    "role": "officer",
                },
                headers=_csrf_headers(adm),
            )

        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://testserver") as cit:
            await cit.post(
                "/api/v1/auth/register",
                json={"full_name": "Dispute Cit", "email": "dispute14@example.com", "password": "Password123!"},
            )
            sub = await cit.post(
                "/api/v1/grievances",
                json={
                    "title": "Drainage overflow",
                    "description": "Drainage water overflowing onto road.",
                    "language": "English",
                    "category_id": "C001",
                    "location": {"district": "Pune", "taluka": "Haveli", "village_or_city": "Kothrud"},
                },
                headers=_csrf_headers(cit),
            )
            gid = sub.json()["grievance_id"]

        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://testserver") as off:
            await off.post(
                "/api/v1/auth/login",
                json={"email": "off14d@grievanceguard.gov", "password": "OfficerPassword123!"},
            )
            await off.patch(
                f"/api/v1/grievances/{gid}/status",
                json={"status": "in_review"},
                headers=_csrf_headers(off),
            )
            await off.post(
                f"/api/v1/grievances/{gid}/propose-resolution",
                json={"resolution_remarks": "Attempt 1: cleared surface debris."},
                headers=_csrf_headers(off),
            )

        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://testserver") as cit2:
            await cit2.post(
                "/api/v1/auth/login",
                json={"email": "dispute14@example.com", "password": "Password123!"},
            )
            disp = await cit2.post(
                f"/api/v1/citizen/grievances/{gid}/dispute-resolution",
                json={
                    "dispute_reason": "Drainage is still blocked underground.",
                    "additional_explanation": "Water started overflowing again this morning.",
                },
                headers=_csrf_headers(cit2),
            )
            assert disp.status_code == 200
            d_json = disp.json()
            assert d_json["grievance_id"] == gid
            assert d_json["status"] == "escalated"
            assert d_json["reopened_count"] == 1
            assert d_json["escalation_reason"] == "citizen_disputed_resolution"
            assert len(d_json["resolution_history"]) == 1
            assert d_json["resolution_history"][0]["outcome"] == "disputed"

            # Duplicate dispute rejected with 409 and does NOT duplicate escalation
            dup_disp = await cit2.post(
                f"/api/v1/citizen/grievances/{gid}/dispute-resolution",
                json={"dispute_reason": "Duplicate dispute attempt"},
                headers=_csrf_headers(cit2),
            )
            assert dup_disp.status_code == 409

        # SLA escalation recorded once with reason citizen_disputed_resolution
        escs = db._collections["sla_escalations"]._docs
        assert len(escs) == 1
        assert escs[0]["escalation_level"] == "CITIZEN_DISPUTED"

        # Officer resumes handling and proposes Attempt 2; history preserves both!
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://testserver") as off2:
            await off2.post(
                "/api/v1/auth/login",
                json={"email": "off14d@grievanceguard.gov", "password": "OfficerPassword123!"},
            )
            prop2 = await off2.post(
                f"/api/v1/grievances/{gid}/propose-resolution",
                json={"resolution_remarks": "Attempt 2: replaced main underground pipe."},
                headers=_csrf_headers(off2),
            )
            assert prop2.status_code == 200
            assert len(prop2.json()["resolution_history"]) == 2
            assert prop2.json()["resolution_history"][0]["outcome"] == "disputed"
            assert prop2.json()["resolution_history"][1]["outcome"] == "pending"
    finally:
        app.dependency_overrides.clear()


@pytest.mark.anyio
async def test_sla_policy_lookup_falls_back_to_district_wide_officer() -> None:
    """Supervisor lookup must fall back to district-wide officers (department_id=None)."""
    from app.api.sla import get_sla_service

    class _QueryUsersCollection(InMemoryCollection):
        async def find_one(self, query, projection=None, **kwargs):
            matched = []
            for doc in self._docs:
                ok = True
                for k, v in query.items():
                    if isinstance(v, dict) and "$ne" in v:
                        if doc.get(k) == v["$ne"]:
                            ok = False
                            break
                    elif isinstance(v, dict) and "$in" in v:
                        if doc.get(k) not in v["$in"]:
                            ok = False
                            break
                    elif doc.get(k) != v:
                        ok = False
                        break
                if ok:
                    matched.append(dict(doc))
            if kwargs.get("sort") and matched:
                field, direction = kwargs["sort"][0]
                matched.sort(key=lambda d: str(d.get(field, "")), reverse=(direction < 0))
            return matched[0] if matched else None

    db = _build_phase14_db()
    db._collections["users"] = _QueryUsersCollection(
        [
            {"user_id": "USR-OFF-GLOBAL", "role": "officer", "is_active": True, "department_id": None},
            {"user_id": "USR-ADM-01", "role": "admin", "is_active": True},
        ]
    )
    sla_service = get_sla_service(database=db, settings=_test_settings())
    case = {
        "grievance_id": "GG-2026-000033",
        "category_id": "C001",
        "department_id": "D001",
        "location": {"district": "Nashik", "taluka": "Dindori", "village_or_city": "Dindori"},
        "assigned_staff_user_id": "USR-DEPT-01",
        "submission_date": "2026-12-20T00:00:00+00:00",
    }

    resolved = await sla_service._continuity.lookup(case)
    assert resolved["owners"]["supervisor"] == "USR-OFF-GLOBAL"
    assert resolved["owners"]["senior"] == "USR-ADM-01"

    # Department-scoped officer wins when present
    db._collections["users"]._docs.append(
        {"user_id": "USR-OFF-D001", "role": "officer", "is_active": True, "department_id": "D001"}
    )
    resolved_dept = await sla_service._continuity.lookup(case)
    assert resolved_dept["owners"]["supervisor"] == "USR-OFF-D001"

