"""Phase 17: IDOR hardening and slowapi per-IP rate limiting tests."""

from __future__ import annotations

import pytest
from fastapi.testclient import TestClient
from httpx import ASGITransport, AsyncClient

from app.core.rate_limit import limiter
from app.database.client import get_database
from app.main import app
from test_grievances import InMemoryDatabase
from test_phase10_auth_rbac import _build_auth_db, _csrf_headers


def _grievance_payload(**overrides):
    payload = {
        "title": "Water pipeline leakage near Ward 4",
        "description": "Main supply pipe has been leaking continuously for 48 hours.",
        "language": "English",
        "category_id": "C003",
        "department_id": "D002",
        "location": {
            "district": "Pune",
            "taluka": "Haveli",
            "village_or_city": "Ward 4",
        },
    }
    payload.update(overrides)
    return payload


@pytest.mark.anyio
async def test_idor_grievance_and_sla_access_control() -> None:
    """Verify owner/staff/anonymous access rules on grievance & SLA detail endpoints."""
    db = _build_auth_db()
    app.dependency_overrides[get_database] = lambda: db

    try:
        gid = None
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://testserver") as cit_a:
            reg = await cit_a.post(
                "/api/v1/auth/register",
                json={
                    "full_name": "Citizen Alpha",
                    "email": "alpha-sec@example.com",
                    "password": "Password123!",
                },
            )
            assert reg.status_code == 201
            owner_id = reg.json()["user"]["user_id"]

            created = await cit_a.post(
                "/api/v1/grievances",
                json=_grievance_payload(),
                headers=_csrf_headers(cit_a),
            )
            assert created.status_code == 201
            gid = created.json()["grievance_id"]

            # Owning citizen sees the full record on both endpoints
            own = await cit_a.get(f"/api/v1/grievances/{gid}")
            assert own.status_code == 200
            assert own.json()["submitted_by_user_id"] == owner_id
            assert own.json()["description"] == _grievance_payload()["description"]

            own_sla = await cit_a.get(f"/api/v1/sla/grievances/{gid}")
            assert own_sla.status_code == 200

        # A different authenticated citizen is denied on both endpoints
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://testserver") as cit_b:
            reg_b = await cit_b.post(
                "/api/v1/auth/register",
                json={
                    "full_name": "Citizen Beta",
                    "email": "beta-sec@example.com",
                    "password": "Password123!",
                },
            )
            assert reg_b.status_code == 201
            assert (await cit_b.get(f"/api/v1/grievances/{gid}")).status_code == 403
            assert (await cit_b.get(f"/api/v1/sla/grievances/{gid}")).status_code == 403

        # Anonymous visitors get a redacted public tracking view only
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://testserver") as anon:
            resp = await anon.get(f"/api/v1/grievances/{gid}")
            assert resp.status_code == 200
            body = resp.json()
            assert body["grievance_id"] == gid
            assert body["status"] == "submitted"
            assert body["submitted_by_user_id"] is None
            assert body["assigned_staff_user_id"] is None
            assert body["attachments"] == []
            assert body["progress_notes"] == []
            assert body["assignment_history"] == []
            assert body["resolution_history"] == []
            assert body["potential_duplicates"] == []
            assert body["sla_prediction"] is None
            assert "leaking continuously" not in body["description"]

            sla_resp = await anon.get(f"/api/v1/sla/grievances/{gid}")
            assert sla_resp.status_code == 200
            sla_body = sla_resp.json()
            assert sla_body["sla_status"] in {"ON_TRACK", "AT_RISK", "BREACHED", "RESOLVED"}
            assert sla_body["predicted_duration_hours"] is None
            assert sla_body["priority_score"] is None
            assert sla_body["risk_classification"] is None
    finally:
        app.dependency_overrides.clear()


def test_slowapi_rate_limit_returns_429_when_enabled() -> None:
    """Verify the shared limiter returns HTTP 429 once the per-IP limit is exceeded."""
    limiter.enabled = True
    limiter.reset()
    fake_db = InMemoryDatabase()
    app.dependency_overrides[get_database] = lambda: fake_db
    client = TestClient(app)

    try:
        for _ in range(10):
            resp = client.post(
                "/api/v1/auth/login",
                json={"email": "ratelimit-probe@example.com", "password": "wrong-password"},
            )
            assert resp.status_code == 401

        limited = client.post(
            "/api/v1/auth/login",
            json={"email": "ratelimit-probe@example.com", "password": "wrong-password"},
        )
        assert limited.status_code == 429
        assert "too many requests" in limited.json()["detail"].lower()
    finally:
        limiter.enabled = False
        limiter.reset()
        app.dependency_overrides.clear()


def test_rate_limit_disabled_under_pytest_by_default() -> None:
    """Verify the limiter stays disabled during normal pytest runs."""
    assert limiter.enabled is False
