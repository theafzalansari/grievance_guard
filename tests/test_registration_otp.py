"""Tests for Citizen Registration OTP verification, security controls, and RBAC."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone

import pytest
from fastapi.testclient import TestClient

from app.core.config import Settings, get_settings
from app.database.client import get_database
from app.main import app
from tests.test_grievances import InMemoryDatabase


def _reg_payload(email: str = "otp.citizen@example.com") -> dict[str, object]:
    return {
        "full_name": "Meera Kulkarni",
        "email": email,
        "password": "Password123!",
        "phone": "+919800001111",
    }


@pytest.mark.anyio
async def test_registration_otp_full_lifecycle_and_security_controls() -> None:
    fake_db = InMemoryDatabase()
    settings = Settings(
        registration_otp_mode="database",
        registration_otp_expiry_minutes=5,
        registration_otp_max_attempts=3,
        registration_otp_resend_cooldown_seconds=60,
        registration_otp_max_resends=2,
        auth_secret_key="test-secret-key-for-otp-tests-32bytes!",
    )
    app.dependency_overrides[get_database] = lambda: fake_db
    app.dependency_overrides[get_settings] = lambda: settings
    client = TestClient(app)

    try:
        # 1. Initiate registration -> OTP stored in MongoDB, NOT returned in response
        init_resp = client.post("/api/v1/auth/register/initiate", json=_reg_payload())
        assert init_resp.status_code == 201, init_resp.text
        init_data = init_resp.json()
        assert init_data["status"] == "otp_required"
        assert "otp" not in init_data

        # 2. Unverified citizen login must be blocked
        login_before = client.post(
            "/api/v1/auth/login",
            json={"email": "otp.citizen@example.com", "password": "Password123!", "portal": "citizen"},
        )
        assert login_before.status_code == 401

        otp_doc = await fake_db["registration_otps"].find_one({"email_normalized": "otp.citizen@example.com"})
        assert otp_doc is not None
        first_otp = otp_doc["otp_value"]
        assert len(first_otp) == 6

        # 3. Resend cooldown enforced immediately
        resend_too_soon = client.post(
            "/api/v1/auth/register/resend",
            json={"email": "otp.citizen@example.com"},
        )
        assert resend_too_soon.status_code == 429

        # 4. Simulate cooldown elapsed -> resend invalidates old OTP and issues new one
        await fake_db["registration_otps"].find_one_and_update(
            {"otp_id": otp_doc["otp_id"]},
            {"$set": {"created_at": datetime.now(timezone.utc) - timedelta(seconds=65)}},
        )
        resend_ok = client.post(
            "/api/v1/auth/register/resend",
            json={"email": "otp.citizen@example.com"},
        )
        assert resend_ok.status_code == 200
        assert resend_ok.json()["resends_remaining"] == 1

        # Old OTP must now fail
        old_otp_attempt = client.post(
            "/api/v1/auth/register/verify",
            json={"email": "otp.citizen@example.com", "otp": first_otp},
        )
        assert old_otp_attempt.status_code == 400

        # Fetch new OTP
        new_otps = await fake_db["registration_otps"].find(
            {"email_normalized": "otp.citizen@example.com", "status": "pending"}
        ).to_list(length=5)
        assert len(new_otps) == 1
        second_otp = new_otps[0]["otp_value"]

        # 5. Wrong OTP increments attempts; max attempts locks OTP
        wrong_1 = client.post(
            "/api/v1/auth/register/verify",
            json={"email": "otp.citizen@example.com", "otp": "000000" if second_otp != "000000" else "999999"},
        )
        assert wrong_1.status_code == 400

        # 6. Correct OTP verifies, activates user, and sets auth cookies
        verify_ok = client.post(
            "/api/v1/auth/register/verify",
            json={"email": "otp.citizen@example.com", "otp": second_otp},
        )
        assert verify_ok.status_code == 200, verify_ok.text
        assert verify_ok.json()["user"]["role"] == "citizen"
        assert verify_ok.json()["user"]["is_active"] is True

        # 7. Reused OTP must fail
        reuse_resp = client.post(
            "/api/v1/auth/register/verify",
            json={"email": "otp.citizen@example.com", "otp": second_otp},
        )
        assert reuse_resp.status_code == 400

        # 8. Duplicate registration after verification must fail (409)
        dup_resp = client.post("/api/v1/auth/register/initiate", json=_reg_payload())
        assert dup_resp.status_code == 409

        # 9. Verified citizen can now log in normally
        login_after = client.post(
            "/api/v1/auth/login",
            json={"email": "otp.citizen@example.com", "password": "Password123!", "portal": "citizen"},
        )
        assert login_after.status_code == 200
    finally:
        app.dependency_overrides.clear()


@pytest.mark.anyio
async def test_registration_otp_expiry_and_max_attempts() -> None:
    fake_db = InMemoryDatabase()
    settings = Settings(
        registration_otp_mode="database",
        registration_otp_expiry_minutes=5,
        registration_otp_max_attempts=2,
        auth_secret_key="test-secret-key-for-otp-tests-32bytes!",
    )
    app.dependency_overrides[get_database] = lambda: fake_db
    app.dependency_overrides[get_settings] = lambda: settings
    client = TestClient(app)

    try:
        client.post("/api/v1/auth/register/initiate", json=_reg_payload("exp@example.com"))
        doc = await fake_db["registration_otps"].find_one({"email_normalized": "exp@example.com"})
        assert doc is not None
        wrong = "111111" if doc["otp_value"] != "111111" else "222222"

        assert client.post("/api/v1/auth/register/verify", json={"email": "exp@example.com", "otp": wrong}).status_code == 400
        # 2nd wrong attempt hits max_attempts=2 -> 429
        assert client.post("/api/v1/auth/register/verify", json={"email": "exp@example.com", "otp": wrong}).status_code == 429

        # Re-initiate and expire manually
        client.post("/api/v1/auth/register/initiate", json=_reg_payload("exp2@example.com"))
        doc2 = await fake_db["registration_otps"].find_one({"email_normalized": "exp2@example.com"})
        assert doc2 is not None
        await fake_db["registration_otps"].find_one_and_update(
            {"otp_id": doc2["otp_id"]},
            {"$set": {"expires_at": datetime.now(timezone.utc) - timedelta(seconds=10)}},
        )
        expired_resp = client.post(
            "/api/v1/auth/register/verify",
            json={"email": "exp2@example.com", "otp": doc2["otp_value"]},
        )
        assert expired_resp.status_code == 400
        assert "expired" in expired_resp.json()["detail"].lower()
    finally:
        app.dependency_overrides.clear()
