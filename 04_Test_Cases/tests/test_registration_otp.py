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


def test_production_registration_requires_otp() -> None:
    settings = Settings(app_env="production", registration_otp_mode="emailjs")
    database = InMemoryDatabase()
    app.dependency_overrides[get_database] = lambda: database
    app.dependency_overrides[get_settings] = lambda: settings
    try:
        response = TestClient(app).post("/api/v1/auth/register", json=_reg_payload())
        assert response.status_code == 403
        assert "set-cookie" not in response.headers
        assert response.headers["cache-control"] == "private, no-store"
    finally:
        app.dependency_overrides.pop(get_database)
        app.dependency_overrides.pop(get_settings)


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


@pytest.mark.anyio
async def test_emailjs_auth_and_notification_template_routing(
    caplog: pytest.LogCaptureFixture,
) -> None:
    """Verify 1 Gmail service + 2 templates (EMAILJS_TEMPLATE_AUTH and EMAILJS_TEMPLATE_GRIEVANCE_NOTIFICATIONS), safety flags, and zero secret/OTP logging."""
    import logging
    from unittest.mock import AsyncMock, MagicMock, patch

    import httpx

    from app.services.emailjs_service import EmailJSConfigError, EmailJSService

    caplog.set_level(logging.DEBUG)

    # 1. With EMAILJS_AUTH_ENABLED=true and EMAILJS_NOTIFICATIONS_ENABLED=false,
    #    OTP + password reset succeed via EMAILJS_TEMPLATE_AUTH, while notifications are blocked.
    auth_only_settings = Settings(
        emailjs_enabled=True,
        emailjs_auth_enabled=True,
        emailjs_notifications_enabled=False,
        emailjs_service_id="service_zftouyo",
        emailjs_template_auth="template_gg_auth",
        emailjs_template_grievance_notifications="template_gg_notification",
        registration_otp_mode="emailjs",
        emailjs_public_key="pub_test_key",
        emailjs_private_key="priv_test_secret_never_log",
        emailjs_api_url="https://api.emailjs.com/api/v1.0/email/send",
    )
    svc_auth = EmailJSService(auth_only_settings)
    captured_payloads: list[dict[str, object]] = []

    async def _fake_post(url: str, *, json: dict[str, object], headers: dict[str, str]):  # noqa: ARG001
        captured_payloads.append(json)
        return httpx.Response(200, text="OK")

    mock_client = MagicMock()
    mock_client.__aenter__ = AsyncMock(return_value=mock_client)
    mock_client.__aexit__ = AsyncMock(return_value=None)
    mock_client.post = AsyncMock(side_effect=_fake_post)

    with patch("app.services.emailjs_service.httpx.AsyncClient", return_value=mock_client):
        otp_service_id, otp_template_id = await svc_auth.send_registration_otp_email(
            to_email="citizen@example.com",
            to_name="Asha Deshmukh",
            otp_code="482913",
            expiry_minutes=5,
        )
        assert otp_service_id == "service_zftouyo"
        assert otp_template_id == "template_gg_auth"

        await svc_auth.send_password_reset_email(
            to_email="citizen@example.com",
            user_name="Asha Deshmukh",
            reset_link="https://app.grievanceguard.local/reset-password?token=abc",
            expiry_minutes=30,
        )

        with pytest.raises(EmailJSConfigError):
            await svc_auth.send_grievance_notification_email(
                to_email="citizen@example.com",
                to_name="Asha Deshmukh",
                notification_title="Grievance Submitted",
                notification_message="Your complaint has been registered.",
                grievance_id="GRV-2026-00042",
                event_type="GRIEVANCE_SUBMITTED",
                department_name="Water Supply",
                grievance_status="submitted",
                event_date="29 Dec 2026, 12:30 UTC",
                additional_message="Track progress anytime.",
                tracking_url="https://app.grievanceguard.local/track?id=GRV-2026-00042",
            )

    # 2. With EMAILJS_NOTIFICATIONS_ENABLED=true and EMAILJS_AUTH_ENABLED=false,
    #    notifications succeed via template_gg_notification while auth emails are blocked.
    notif_only_settings = Settings(
        emailjs_enabled=True,
        emailjs_auth_enabled=False,
        emailjs_notifications_enabled=True,
        emailjs_service_id="service_zftouyo",
        emailjs_template_auth="template_gg_auth",
        emailjs_template_grievance_notifications="template_gg_notification",
        emailjs_public_key="pub_test_key",
        emailjs_private_key="priv_test_secret_never_log",
        emailjs_api_url="https://api.emailjs.com/api/v1.0/email/send",
    )
    svc_notif = EmailJSService(notif_only_settings)

    with patch("app.services.emailjs_service.httpx.AsyncClient", return_value=mock_client):
        notif_template_id = await svc_notif.send_grievance_notification_email(
            to_email="citizen@example.com",
            to_name="Asha Deshmukh",
            notification_title="Grievance Submitted",
            notification_message="Your complaint has been registered.",
            grievance_id="GRV-2026-00042",
            event_type="GRIEVANCE_SUBMITTED",
            department_name="Water Supply",
            grievance_status="submitted",
            event_date="29 Dec 2026, 12:30 UTC",
            additional_message="Track progress anytime.",
            tracking_url="https://app.grievanceguard.local/track?id=GRV-2026-00042",
        )
        assert notif_template_id == "template_gg_notification"

        with pytest.raises(EmailJSConfigError):
            await svc_notif.send_registration_otp_email(
                to_email="citizen@example.com",
                to_name="Asha Deshmukh",
                otp_code="482913",
                expiry_minutes=5,
            )

    assert len(captured_payloads) == 3

    otp_req = captured_payloads[0]
    assert otp_req["service_id"] == "service_zftouyo"
    assert otp_req["template_id"] == "template_gg_auth"
    otp_params = otp_req["template_params"]
    assert isinstance(otp_params, dict)
    assert otp_params["to_email"] == "citizen@example.com"
    assert otp_params["to_name"] == "Asha Deshmukh"
    assert otp_params["user_name"] == "Asha Deshmukh"
    assert otp_params["email_heading"] == "Verify Your Citizen Registration"
    assert otp_params["message"]
    assert otp_params["otp"] == "482913"
    assert otp_params["otp_expiry"] == "This verification code expires in 5 minutes."
    assert otp_params["otp_code"] == "482913"
    assert otp_params["expiry_minutes"] == 5
    assert otp_params["reset_link"] == ""

    pwd_req = captured_payloads[1]
    assert pwd_req["service_id"] == "service_zftouyo"
    assert pwd_req["template_id"] == "template_gg_auth"
    pwd_params = pwd_req["template_params"]
    assert isinstance(pwd_params, dict)
    assert pwd_params["reset_link"] == "https://app.grievanceguard.local/reset-password?token=abc"
    assert pwd_params["action_url"] == "https://app.grievanceguard.local/reset-password?token=abc"
    assert pwd_params["otp_code"] == ""

    notif_req = captured_payloads[2]
    assert notif_req["service_id"] == "service_zftouyo"
    assert notif_req["template_id"] == "template_gg_notification"

    assert "482913" not in caplog.text
    assert "priv_test_secret_never_log" not in caplog.text


@pytest.mark.anyio
async def test_registration_otp_endpoint_sends_email_via_mock_and_fails_safely() -> None:
    """Verify /register/initiate sends OTP via mocked EmailJS in emailjs mode and invalidates on failure."""
    from unittest.mock import AsyncMock, MagicMock, patch

    import httpx

    fake_db = InMemoryDatabase()
    settings = Settings(
        registration_otp_mode="emailjs",
        registration_otp_expiry_minutes=5,
        registration_otp_max_attempts=3,
        registration_otp_resend_cooldown_seconds=5,
        registration_otp_max_resends=2,
        auth_secret_key="test-secret-key-for-otp-tests-32bytes!",
        emailjs_enabled=True,
        emailjs_auth_enabled=True,
        emailjs_notifications_enabled=False,
        emailjs_service_id="service_zftouyo",
        emailjs_template_auth="template_gg_auth",
        emailjs_public_key="pub_test_key",
        emailjs_private_key="priv_test_secret",
    )
    app.dependency_overrides[get_database] = lambda: fake_db
    app.dependency_overrides[get_settings] = lambda: settings
    client = TestClient(app)

    sent_otps: list[dict[str, object]] = []

    async def _fake_post(url: str, *, json: dict[str, object], headers: dict[str, str]):  # noqa: ARG001
        sent_otps.append(json)
        return httpx.Response(200, text="OK")

    mock_client = MagicMock()
    mock_client.__aenter__ = AsyncMock(return_value=mock_client)
    mock_client.__aexit__ = AsyncMock(return_value=None)
    mock_client.post = AsyncMock(side_effect=_fake_post)

    try:
        with patch("app.services.emailjs_service.httpx.AsyncClient", return_value=mock_client):
            init_resp = client.post("/api/v1/auth/register/initiate", json=_reg_payload("emailjs.otp@example.com"))
            assert init_resp.status_code == 201, init_resp.text
            assert "otp" not in init_resp.json()
            assert len(sent_otps) == 1
            assert sent_otps[0]["service_id"] == "service_zftouyo"
            assert sent_otps[0]["template_id"] == "template_gg_auth"

            # In emailjs mode, DB must not store plaintext otp_value
            otp_doc = await fake_db["registration_otps"].find_one({"email_normalized": "emailjs.otp@example.com"})
            assert otp_doc is not None
            assert otp_doc["otp_value"] is None

            delivered_code = sent_otps[0]["template_params"]["otp_code"]  # type: ignore[index]
            assert len(str(delivered_code)) == 6

            verify_resp = client.post(
                "/api/v1/auth/register/verify",
                json={"email": "emailjs.otp@example.com", "otp": delivered_code},
            )
            assert verify_resp.status_code == 200
            assert verify_resp.json()["user"]["is_active"] is True

        # Simulated EmailJS failure invalidates pending OTP, does not activate user, and returns 503
        mock_client.post = AsyncMock(return_value=httpx.Response(500, text="Server Error"))
        with patch("app.services.emailjs_service.httpx.AsyncClient", return_value=mock_client):
            fail_resp = client.post("/api/v1/auth/register/initiate", json=_reg_payload("fail.otp@example.com"))
            assert fail_resp.status_code == 503
            pending_after_fail = await fake_db["registration_otps"].find_one(
                {"email_normalized": "fail.otp@example.com", "status": "pending"}
            )
            assert pending_after_fail is None
            user_after_fail = await fake_db["users"].find_one({"email_normalized": "fail.otp@example.com"})
            assert user_after_fail is not None
            assert user_after_fail["is_active"] is False
    finally:
        app.dependency_overrides.clear()
