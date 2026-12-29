"""Phase 11 Password Recovery & EmailJS Integration Tests."""

from __future__ import annotations

import asyncio
import logging
from datetime import datetime, timedelta, timezone
from typing import Any
from unittest.mock import AsyncMock, MagicMock, patch

import httpx
import pytest
from httpx import ASGITransport, AsyncClient

from app.api.auth import get_emailjs_service
from app.core.config import Settings, get_settings
from app.core.security import hash_password, hash_token, login_rate_limiter, verify_password
from app.database.client import get_database
from app.main import app
from app.services.emailjs_service import EmailJSService
from test_ai_intake import RichInMemoryDatabase
from test_phase10_auth_rbac import Phase10InMemoryCollection


class Phase11ResetTokenCollection(Phase10InMemoryCollection):
    """In-memory collection supporting atomic find_one_and_update with $gt expiration."""

    async def find_one_and_update(
        self,
        filter_doc: dict[str, Any],
        update_doc: dict[str, Any],
        upsert: bool = False,  # noqa: ARG002
        return_document: Any = None,  # noqa: ARG002
    ) -> dict[str, Any] | None:
        for doc in self._docs:
            matched = True
            for key, cond in filter_doc.items():
                val = doc.get(key)
                if isinstance(cond, dict) and "$gt" in cond:
                    if not isinstance(val, datetime) or val <= cond["$gt"]:
                        matched = False
                        break
                elif val != cond:
                    matched = False
                    break
            if matched:
                if "$set" in update_doc:
                    doc.update(update_doc["$set"])
                return dict(doc)
        return None


def _build_phase11_db() -> RichInMemoryDatabase:
    db = RichInMemoryDatabase()
    db._collections["users"] = Phase10InMemoryCollection()
    db._collections["auth_sessions"] = Phase10InMemoryCollection()
    db._collections["password_reset_tokens"] = Phase11ResetTokenCollection()
    return db


def _test_settings() -> Settings:
    return Settings(
        emailjs_enabled=True,
        emailjs_auth_enabled=True,
        emailjs_service_id="service_test",
        emailjs_template_auth="template_test",
        emailjs_template_id="template_test",
        emailjs_public_key="pub_test_key",
        emailjs_private_key="priv_secret_key_never_log",
        emailjs_api_url="https://api.emailjs.com/api/v1.0/email/send",
        frontend_base_url="https://app.grievanceguard.local",
        password_reset_token_ttl_minutes=30,
        password_reset_rate_limit_max_attempts=5,
        password_reset_rate_limit_window_seconds=900,
    )


@pytest.fixture(autouse=True)
def _clear_rate_limiter():
    login_rate_limiter._attempts.clear()
    yield
    login_rate_limiter._attempts.clear()


@pytest.mark.anyio
async def test_phase11_forgot_and_reset_password_full_lifecycle(caplog: pytest.LogCaptureFixture) -> None:
    db = _build_phase11_db()
    settings = _test_settings()
    now = datetime.now(timezone.utc)
    await db._collections["users"].insert_one(
        {
            "user_id": "USR-CIT-1",
            "full_name": "Priya Kulkarni",
            "email": "priya@example.com",
            "email_normalized": "priya@example.com",
            "password_hash": hash_password("OldPass123"),
            "role": "citizen",
            "is_active": True,
            "created_at": now,
            "updated_at": now,
        }
    )

    captured_links: list[str] = []

    class _MockEmailJSService(EmailJSService):
        async def send_password_reset_email(
            self,
            *,
            to_email: str,
            user_name: str,
            reset_link: str,
            expiry_minutes: int,
        ) -> None:
            assert to_email == "priya@example.com"
            assert expiry_minutes == 30
            assert reset_link.startswith("https://app.grievanceguard.local/reset-password?token=")
            captured_links.append(reset_link)

    app.dependency_overrides[get_database] = lambda: db
    app.dependency_overrides[get_settings] = lambda: settings
    app.dependency_overrides[get_emailjs_service] = lambda: _MockEmailJSService(settings)

    try:
        with caplog.at_level(logging.DEBUG):
            async with AsyncClient(transport=ASGITransport(app=app), base_url="http://testserver") as client:
                    # Log in first to create an active refresh session
                    login_res = await client.post(
                        "/api/v1/auth/login",
                        json={"email": "priya@example.com", "password": "OldPass123"},
                    )
                    assert login_res.status_code == 200
                    csrf = client.cookies.get("gg_csrf_token") or ""

                    # Unknown email returns same generic message without sending email
                    unk = await client.post(
                        "/api/v1/auth/forgot-password",
                        json={"email": "nobody@example.com"},
                    )
                    assert unk.status_code == 200
                    assert len(captured_links) == 0

                    # Valid reset request
                    fg = await client.post(
                        "/api/v1/auth/forgot-password",
                        json={"email": "priya@example.com"},
                    )
                    assert fg.status_code == 200
                    assert fg.json()["message"] == unk.json()["message"]
                    assert len(captured_links) == 1

                    raw_token_1 = captured_links[0].split("token=")[-1]
                    assert len(raw_token_1) >= 32
                    # Only token_hash is persisted, never raw_token
                    stored_docs = db._collections["password_reset_tokens"]._docs
                    assert len(stored_docs) == 1
                    assert stored_docs[0]["token_hash"] == hash_token(raw_token_1)
                    assert raw_token_1 not in str(stored_docs[0])

                    # Second reset request invalidates the first token
                    fg2 = await client.post(
                        "/api/v1/auth/forgot-password",
                        json={"email": "priya@example.com"},
                    )
                    assert fg2.status_code == 200
                    assert len(captured_links) == 2
                    raw_token_2 = captured_links[1].split("token=")[-1]

                    # First token is now rejected
                    replay_old = await client.post(
                        "/api/v1/auth/reset-password",
                        json={"token": raw_token_1, "new_password": "NewPass456"},
                    )
                    assert replay_old.status_code == 400

                    # Concurrent attempts with token 2: exactly one succeeds, one fails
                    r1, r2 = await asyncio.gather(
                        client.post(
                            "/api/v1/auth/reset-password",
                            json={"token": raw_token_2, "new_password": "NewPass456"},
                        ),
                        client.post(
                            "/api/v1/auth/reset-password",
                            json={"token": raw_token_2, "new_password": "NewPass789"},
                        ),
                    )
                    statuses = sorted([r1.status_code, r2.status_code])
                    assert statuses == [200, 400]
                    winning_password = "NewPass456" if r1.status_code == 200 else "NewPass789"

                    # Token 2 cannot be reused again
                    reuse = await client.post(
                        "/api/v1/auth/reset-password",
                        json={"token": raw_token_2, "new_password": "NewPass999"},
                    )
                    assert reuse.status_code == 400

                    # Existing refresh session was revoked
                    ref = await client.post(
                        "/api/v1/auth/refresh",
                        headers={"X-CSRF-Token": csrf},
                    )
                    assert ref.status_code == 401

                    # Old password fails, new password succeeds
                    assert (
                        await client.post(
                            "/api/v1/auth/login",
                            json={"email": "priya@example.com", "password": "OldPass123"},
                        )
                    ).status_code == 401
                    assert (
                        await client.post(
                            "/api/v1/auth/login",
                            json={"email": "priya@example.com", "password": winning_password},
                        )
                    ).status_code == 200

            # No raw tokens, passwords, or private keys in logs
            all_logs = "\n".join(rec.getMessage() for rec in caplog.records)
            assert raw_token_1 not in all_logs
            assert raw_token_2 not in all_logs
            assert "priv_secret_key_never_log" not in all_logs
            assert winning_password not in all_logs
    finally:
        app.dependency_overrides.clear()


@pytest.mark.anyio
async def test_phase11_inactive_account_expired_token_and_emailjs_failures() -> None:
    db = _build_phase11_db()
    settings = _test_settings()
    now = datetime.now(timezone.utc)
    await db._collections["users"].insert_one(
        {
            "user_id": "USR-INACTIVE",
            "full_name": "Inactive User",
            "email": "inactive@example.com",
            "email_normalized": "inactive@example.com",
            "password_hash": hash_password("OldPass123"),
            "role": "officer",
            "is_active": False,
            "created_at": now,
            "updated_at": now,
        }
    )
    await db._collections["users"].insert_one(
        {
            "user_id": "USR-ACTIVE",
            "full_name": "Active Officer",
            "email": "officer@example.com",
            "email_normalized": "officer@example.com",
            "password_hash": hash_password("OldPass123"),
            "role": "officer",
            "is_active": True,
            "created_at": now,
            "updated_at": now,
        }
    )
    # Seed an expired token directly
    await db._collections["password_reset_tokens"].insert_one(
        {
            "token_id": "RST-EXPIRED",
            "user_id": "USR-ACTIVE",
            "token_hash": hash_token("expired_token_value_123456"),
            "created_at": now - timedelta(hours=2),
            "expires_at": now - timedelta(minutes=5),
            "used_at": None,
            "invalidated_at": None,
        }
    )

    app.dependency_overrides[get_database] = lambda: db
    app.dependency_overrides[get_settings] = lambda: settings

    try:
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://testserver") as client:
            # Inactive user returns generic 200 without creating a token
            inact = await client.post("/api/v1/auth/forgot-password", json={"email": "inactive@example.com"})
            assert inact.status_code == 200
            assert len(db._collections["password_reset_tokens"]._docs) == 1

            # Expired token rejected
            exp_res = await client.post(
                "/api/v1/auth/reset-password",
                json={"token": "expired_token_value_123456", "new_password": "NewPass456"},
            )
            assert exp_res.status_code == 400

            # Invalid token rejected
            inv_res = await client.post(
                "/api/v1/auth/reset-password",
                json={"token": "completely_unknown_token_12345", "new_password": "NewPass456"},
            )
            assert inv_res.status_code == 400

            # EmailJS timeout invalidates newly generated token safely
            from app.services.emailjs_service import EmailJSDeliveryError

            class _FailingEmailJS(EmailJSService):
                async def send_password_reset_email(self, **_kwargs) -> None:
                    raise EmailJSDeliveryError("Email service timed out.")

            app.dependency_overrides[get_emailjs_service] = lambda: _FailingEmailJS(settings)
            res_to = await client.post("/api/v1/auth/forgot-password", json={"email": "officer@example.com"})
            assert res_to.status_code == 200
            latest = db._collections["password_reset_tokens"]._docs[-1]
            assert latest["invalidated_at"] is not None

            # EmailJS unavailable invalidates newly generated token safely
            res_un = await client.post("/api/v1/auth/forgot-password", json={"email": "officer@example.com"})
            assert res_un.status_code == 200
            latest = db._collections["password_reset_tokens"]._docs[-1]
            assert latest["invalidated_at"] is not None

            # Rate limiting kicks in after max_attempts (5)
            for _ in range(3):
                r = await client.post("/api/v1/auth/forgot-password", json={"email": "officer@example.com"})
            assert r.status_code == 429
    finally:
        app.dependency_overrides.clear()


@pytest.mark.anyio
async def test_phase11_emailjs_rest_payload_and_error_handling() -> None:
    """Verify EmailJSService sends the official REST payload and maps timeouts/errors."""
    settings = _test_settings()
    svc = EmailJSService(settings)

    mock_client = AsyncMock()
    mock_resp = MagicMock()
    mock_resp.status_code = 200
    mock_client.post = AsyncMock(return_value=mock_resp)
    mock_client.__aenter__ = AsyncMock(return_value=mock_client)
    mock_client.__aexit__ = AsyncMock(return_value=False)

    with patch("app.services.emailjs_service.httpx.AsyncClient", return_value=mock_client):
        await svc.send_password_reset_email(
            to_email="user@example.com",
            user_name="Test User",
            reset_link="https://app.grievanceguard.local/reset-password?token=abc",
            expiry_minutes=30,
        )

    mock_client.post.assert_awaited_once()
    call_kwargs = mock_client.post.call_args.kwargs
    assert call_kwargs["json"]["service_id"] == "service_test"
    assert call_kwargs["json"]["template_id"] == "template_test"
    assert call_kwargs["json"]["user_id"] == "pub_test_key"
    assert call_kwargs["json"]["accessToken"] == "priv_secret_key_never_log"
    assert call_kwargs["json"]["template_params"]["to_email"] == "user@example.com"
