"""Comprehensive Phase 13 tests: unified single-template EmailJS + role-based in-app notifications."""

from __future__ import annotations

import sys
from pathlib import Path
from typing import Any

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
from app.main import app  # noqa: E402
from app.services.audit_service import AuditService  # noqa: E402
from app.services.auth_service import AuthService  # noqa: E402
from app.services.emailjs_service import EmailJSDeliveryError, EmailJSService  # noqa: E402
from app.services.grievance_service import GrievanceService  # noqa: E402
from app.services.notification_service import NotificationService  # noqa: E402
from tests.test_grievances import InMemoryCollection, InMemoryDatabase  # noqa: E402

UNIFIED_TEMPLATE_ID = "tpl_unified_grievance_2026"


def _build_notif_db() -> InMemoryDatabase:
    db = InMemoryDatabase()
    db._collections["users"] = InMemoryCollection()
    db._collections["auth_sessions"] = InMemoryCollection()
    db._collections["audit_logs"] = InMemoryCollection()
    db._collections["notifications"] = InMemoryCollection()
    return db


def _test_settings() -> Settings:
    return Settings(
        emailjs_enabled=True,
        emailjs_notifications_enabled=True,
        emailjs_service_id="svc_test",
        emailjs_template_id="tpl_pwd_reset_phase11",
        emailjs_template_grievance_notifications=UNIFIED_TEMPLATE_ID,
        emailjs_public_key="pub_test",
        emailjs_private_key="priv_secret_never_expose",
        frontend_base_url="https://app.grievanceguard.local",
        auth_secret_key="test-phase13-secret-key-at-least-32-bytes-long",
    )


def _csrf_headers(client: AsyncClient) -> dict[str, str]:
    token = client.cookies.get("gg_csrf_token") or ""
    return {"X-CSRF-Token": token}


class _MockEmailJS(EmailJSService):
    def __init__(self, settings: Settings, *, should_fail: bool = False) -> None:
        super().__init__(settings)
        self.should_fail = should_fail
        self.sent_calls: list[dict[str, Any]] = []

    async def send_grievance_notification_email(
        self,
        *,
        to_email: str,
        to_name: str,
        notification_title: str,
        notification_message: str,
        grievance_id: str,
        event_type: str,
        department_name: str,
        grievance_status: str,
        event_date: str,
        additional_message: str,
        tracking_url: str,
    ) -> str:
        if self.should_fail:
            raise EmailJSDeliveryError("Simulated EmailJS outage.")
        template_id = self.validate_grievance_notifications_configured()
        self.sent_calls.append(
            {
                "template_id": template_id,
                "to_email": to_email,
                "to_name": to_name,
                "notification_title": notification_title,
                "notification_message": notification_message,
                "grievance_id": grievance_id,
                "event_type": event_type,
                "department_name": department_name,
                "grievance_status": grievance_status,
                "event_date": event_date,
                "additional_message": additional_message,
                "tracking_url": tracking_url,
            }
        )
        return template_id


@pytest.mark.enforce_auth
@pytest.mark.anyio
async def test_phase13_unified_email_and_role_scoped_notifications_lifecycle() -> None:
    db = _build_notif_db()
    settings = _test_settings()
    mock_email = _MockEmailJS(settings, should_fail=False)

    def _override_grievance_service() -> GrievanceService:
        notifier = NotificationService(database=db, settings=settings, emailjs_service=mock_email)  # type: ignore[arg-type]
        return GrievanceService(
            repository=GrievanceRepository(db),  # type: ignore[arg-type]
            reference_repository=ReferenceRepository(db),  # type: ignore[arg-type]
            audit_service=AuditService(AuditRepository(db)),  # type: ignore[arg-type]
            notification_service=notifier,
        )

    app.dependency_overrides[get_database] = lambda: db
    app.dependency_overrides[get_settings] = lambda: settings
    app.dependency_overrides[get_grievance_service] = _override_grievance_service

    try:
        auth_svc = AuthService(
            auth_repository=AuthRepository(db),  # type: ignore[arg-type]
            reference_repository=ReferenceRepository(db),  # type: ignore[arg-type]
            settings=settings,
        )
        await auth_svc.bootstrap_initial_admin(
            email="admin13@grievanceguard.gov",
            password="AdminStrongPass!2026",
        )

        # Provision 1 officer, 1 D001 dept user, and 1 unrelated D002 dept user
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://testserver") as adm:
            await adm.post(
                "/api/v1/auth/login",
                json={"email": "admin13@grievanceguard.gov", "password": "AdminStrongPass!2026"},
            )
            await adm.post(
                "/api/v1/admin/users",
                json={
                    "full_name": "Officer One",
                    "email": "officer13@grievanceguard.gov",
                    "password": "OfficerPassword123!",
                    "role": "officer",
                },
                headers=_csrf_headers(adm),
            )
            await adm.post(
                "/api/v1/admin/users",
                json={
                    "full_name": "PWD Staff",
                    "email": "pwd13@grievanceguard.gov",
                    "password": "DeptPassword123!",
                    "role": "department_user",
                    "department_id": "D001",
                },
                headers=_csrf_headers(adm),
            )
            await adm.post(
                "/api/v1/admin/users",
                json={
                    "full_name": "Water Staff",
                    "email": "water13@grievanceguard.gov",
                    "password": "DeptPassword123!",
                    "role": "department_user",
                    "department_id": "D002",
                },
                headers=_csrf_headers(adm),
            )

        # Register Citizen A and Citizen B
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://testserver") as cit_a:
            await cit_a.post(
                "/api/v1/auth/register",
                json={"full_name": "Citizen A", "email": "cita13@example.com", "password": "Password123!"},
            )
            # 1. Submit grievance -> GRIEVANCE_SUBMITTED + DEPARTMENT_ASSIGNED (C001 -> D001)
            sub_res = await cit_a.post(
                "/api/v1/grievances",
                json={
                    "title": "Road pothole near bus stop",
                    "description": "Large pothole causing traffic and safety risk.",
                    "language": "English",
                    "category_id": "C001",
                    "location": {"district": "Pune", "taluka": "Haveli", "village_or_city": "Kothrud"},
                },
                headers=_csrf_headers(cit_a),
            )
            assert sub_res.status_code == 201
            gid = sub_res.json()["grievance_id"]

            # Citizen A receives in-app notifications
            notifs_a = await cit_a.get("/api/v1/notifications")
            assert notifs_a.status_code == 200
            a_items = notifs_a.json()["items"]
            assert any(n["event_type"] == "GRIEVANCE_SUBMITTED" for n in a_items)
            assert any(n["event_type"] == "DEPARTMENT_ASSIGNED" for n in a_items)
            assert notifs_a.json()["unread_count"] == len(a_items)

        # Officer escalates grievance -> GRIEVANCE_ESCALATED
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://testserver") as off:
            await off.post(
                "/api/v1/auth/login",
                json={"email": "officer13@grievanceguard.gov", "password": "OfficerPassword123!"},
            )
            esc_res = await off.patch(
                f"/api/v1/grievances/{gid}/status",
                json={"status": "escalated"},
                headers=_csrf_headers(off),
            )
            assert esc_res.status_code == 200

            # Officer receives escalation in-app notification
            off_notifs = await off.get("/api/v1/notifications")
            assert off_notifs.status_code == 200
            assert any(n["event_type"] == "GRIEVANCE_ESCALATED" for n in off_notifs.json()["items"])

            # Officer cannot access admin monitoring endpoint -> 403
            forbidden_adm = await off.get("/api/v1/admin/notifications")
            assert forbidden_adm.status_code == 403

        # Verify ALL 3 citizen emails used the SINGLE unified template ID, and NO staff emails were sent!
        assert [c["event_type"] for c in mock_email.sent_calls] == [
            "GRIEVANCE_SUBMITTED",
            "DEPARTMENT_ASSIGNED",
            "GRIEVANCE_ESCALATED",
        ]
        assert all(c["template_id"] == UNIFIED_TEMPLATE_ID for c in mock_email.sent_calls)
        assert all(c["to_email"] == "cita13@example.com" for c in mock_email.sent_calls)
        assert all(c["grievance_id"] == gid for c in mock_email.sent_calls)

        # Verify D001 staff received in-app notifications, D002 staff received NONE
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://testserver") as d1:
            await d1.post(
                "/api/v1/auth/login",
                json={"email": "pwd13@grievanceguard.gov", "password": "DeptPassword123!"},
            )
            d1_notifs = await d1.get("/api/v1/notifications")
            assert d1_notifs.status_code == 200
            d1_types = {n["event_type"] for n in d1_notifs.json()["items"]}
            assert "DEPARTMENT_ASSIGNED" in d1_types
            assert "GRIEVANCE_ESCALATED" in d1_types

        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://testserver") as d2:
            await d2.post(
                "/api/v1/auth/login",
                json={"email": "water13@grievanceguard.gov", "password": "DeptPassword123!"},
            )
            d2_notifs = await d2.get("/api/v1/notifications")
            assert d2_notifs.status_code == 200
            assert d2_notifs.json()["total"] == 0

        # Citizen B receives nothing and cannot mark Citizen A's notification as read -> 404
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://testserver") as cit_b:
            await cit_b.post(
                "/api/v1/auth/register",
                json={"full_name": "Citizen B", "email": "citb13@example.com", "password": "Password123!"},
            )
            b_notifs = await cit_b.get("/api/v1/notifications")
            assert b_notifs.json()["total"] == 0

            target_nid = a_items[0]["notification_id"]
            cross_read = await cit_b.patch(
                f"/api/v1/notifications/{target_nid}/read",
                headers=_csrf_headers(cit_b),
            )
            assert cross_read.status_code == 404

        # Citizen A marks 1 read, checks unread-count, then marks all read
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://testserver") as cit_a2:
            await cit_a2.post(
                "/api/v1/auth/login",
                json={"email": "cita13@example.com", "password": "Password123!"},
            )
            first_nid = a_items[0]["notification_id"]
            mr = await cit_a2.patch(
                f"/api/v1/notifications/{first_nid}/read",
                headers=_csrf_headers(cit_a2),
            )
            assert mr.status_code == 200
            assert mr.json()["is_read"] is True

            ma = await cit_a2.patch(
                "/api/v1/notifications/read-all",
                headers=_csrf_headers(cit_a2),
            )
            assert ma.status_code == 200

            uc = await cit_a2.get("/api/v1/notifications/unread-count")
            assert uc.json()["unread_count"] == 0

        # Admin monitoring works and never exposes citizen email addresses
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://testserver") as adm2:
            await adm2.post(
                "/api/v1/auth/login",
                json={"email": "admin13@grievanceguard.gov", "password": "AdminStrongPass!2026"},
            )
            mon = await adm2.get("/api/v1/admin/notifications")
            assert mon.status_code == 200
            assert mon.json()["total"] >= 5
            assert "cita13@example.com" not in mon.text

        # Idempotency & safe retry: repeated event does not duplicate notification or sent email
        notifier_direct = NotificationService(database=db, settings=settings, emailjs_service=mock_email)  # type: ignore[arg-type]
        g_doc = await db._collections["grievances"].find_one({"grievance_id": gid})
        assert g_doc is not None
        prev_calls = len(mock_email.sent_calls)
        await notifier_direct.notify_grievance_submitted(g_doc)
        assert len(mock_email.sent_calls) == prev_calls  # no duplicate email!
        retried = await notifier_direct.retry_failed_email(
            notification_id=a_items[0]["notification_id"],
            grievance_doc=g_doc,
        )
        assert retried is True
        assert len(mock_email.sent_calls) == prev_calls  # already sent, never duplicated!
    finally:
        app.dependency_overrides.clear()


@pytest.mark.enforce_auth
@pytest.mark.anyio
async def test_phase13_email_failure_does_not_fail_grievance_operation() -> None:
    db = _build_notif_db()
    settings = _test_settings()
    failing_email = _MockEmailJS(settings, should_fail=True)

    def _override_grievance_service() -> GrievanceService:
        notifier = NotificationService(database=db, settings=settings, emailjs_service=failing_email)  # type: ignore[arg-type]
        return GrievanceService(
            repository=GrievanceRepository(db),  # type: ignore[arg-type]
            reference_repository=ReferenceRepository(db),  # type: ignore[arg-type]
            notification_service=notifier,
        )

    app.dependency_overrides[get_database] = lambda: db
    app.dependency_overrides[get_settings] = lambda: settings
    app.dependency_overrides[get_grievance_service] = _override_grievance_service

    try:
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://testserver") as client:
            await client.post(
                "/api/v1/auth/register",
                json={"full_name": "Resilient Citizen", "email": "resilient@example.com", "password": "Password123!"},
            )
            res = await client.post(
                "/api/v1/grievances",
                json={
                    "title": "Streetlight outage",
                    "description": "Streetlights not working on main road.",
                    "language": "English",
                    "category_id": "C001",
                    "location": {"district": "Pune", "taluka": "Haveli", "village_or_city": "Kothrud"},
                },
                headers=_csrf_headers(client),
            )
            # Grievance creation succeeds even though EmailJS failed!
            assert res.status_code == 201

            notifs = await client.get("/api/v1/notifications")
            assert notifs.status_code == 200
            items = notifs.json()["items"]
            assert len(items) >= 1
            assert items[0]["email_delivery_status"] == "failed"
    finally:
        app.dependency_overrides.clear()
