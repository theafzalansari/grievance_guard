"""Mocked unit tests for Gemini before/after resolution image comparison."""

from __future__ import annotations

import asyncio
import base64
import datetime
import hashlib
import io
import json
import random
import sys
from pathlib import Path
from types import SimpleNamespace
from typing import Any

import pytest
from google.genai import errors as genai_errors
from PIL import Image
from PIL.TiffImagePlugin import IFDRational
from pydantic import ValidationError

BACKEND_DIR = Path(__file__).resolve().parents[1] / "backend"
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.ai.gemini_client import (  # noqa: E402
    GeminiAuthError,
    GeminiClient,
    GeminiMalformedResponseError,
    GeminiNotConfiguredError,
    GeminiQuotaError,
    GeminiTimeoutError,
)
from app.ai.image_check_prompts import build_image_check_prompt  # noqa: E402
from app.ai.image_check_schemas import (  # noqa: E402
    AI_SUGGESTED_DISCLAIMER,
    MAX_REASONING_WORDS,
    BeforeAfterImageCheckResult,
    GeminiImageComparisonPayload,
)
from app.ai.image_check_service import BeforeAfterImageCheckService  # noqa: E402
from app.models.grievance import GrievanceAttachment  # noqa: E402


def _make_attachment(
    att_id: str, raw_bytes: bytes = b"fake-jpeg-bytes", mime_type: str = "image/jpeg"
) -> GrievanceAttachment:
    seed = int.from_bytes(hashlib.sha256(raw_bytes).digest(), "big")
    pixels = random.Random(seed).randbytes(64 * 64 * 3)
    output = io.BytesIO()
    image = Image.frombytes("RGB", (64, 64), pixels)
    capture_time = _CAMERA_CAPTURE_TIME
    exif = Image.Exif()
    exif[271] = "Example Camera Maker"
    exif[272] = "Example Camera Model"
    exif[0x8769] = {
        36867: capture_time,
        36868: capture_time,
        33434: IFDRational(1, 120),
        33437: IFDRational(18, 10),
        34855: 100,
        37386: IFDRational(26, 10),
    }
    image.save(output, format="JPEG", exif=exif)
    image_bytes = output.getvalue()
    return GrievanceAttachment(
        id=att_id,
        filename=f"{att_id}.jpg",
        mime_type=mime_type,  # type: ignore[arg-type]
        data_base64=base64.b64encode(image_bytes).decode("ascii"),
        size_bytes=len(image_bytes),
    )


_CAMERA_CAPTURE_TIME = (
    datetime.datetime.now(datetime.timezone.utc) + datetime.timedelta(hours=5, minutes=30)
).strftime("%Y:%m:%d %H:%M:%S")


class _FakeAsyncModels:
    def __init__(self, handler: Any) -> None:
        self._handler = handler
        self.calls: list[dict[str, Any]] = []

    async def generate_content(self, **kwargs: Any) -> Any:
        self.calls.append(kwargs)
        return await self._handler(kwargs)


class _FakeGenAIClient:
    def __init__(self, handler: Any) -> None:
        self.models = _FakeAsyncModels(handler)
        self.aio = SimpleNamespace(models=self.models)


def test_schema_enforces_likelihoods_word_cap_and_fixed_disclaimer() -> None:
    long_reasoning = " ".join(f"word{i}" for i in range(1, 60))
    payload = GeminiImageComparisonPayload(
        same_location_likelihood="high",
        apparent_fix_likelihood="medium",
        reasoning=long_reasoning,
    )
    assert len(payload.reasoning.split()) <= MAX_REASONING_WORDS
    assert payload.same_location_likelihood == "high"
    assert payload.apparent_fix_likelihood == "medium"
    assert "additionalProperties" not in json.dumps(GeminiImageComparisonPayload.model_json_schema())

    with pytest.raises(ValidationError):
        GeminiImageComparisonPayload(
            same_location_likelihood="confirmed",  # type: ignore[arg-type]
            apparent_fix_likelihood="high",
            reasoning="Invalid likelihood.",
        )

    with pytest.raises(ValidationError):
        BeforeAfterImageCheckResult(
            status="completed",
            same_location_likelihood="high",
            apparent_fix_likelihood="high",
            reasoning="Looks repaired.",
            disclaimer="Verified by AI",  # type: ignore[arg-type]
        )


def test_service_skips_missing_or_invalid_images_without_calling_gemini() -> None:
    called = False

    class _SpyClient(GeminiClient):
        async def compare_before_after_images(self, **kwargs: Any) -> GeminiImageComparisonPayload:  # noqa: ARG002
            nonlocal called
            called = True
            raise AssertionError("Gemini should not be called when images are missing.")

    service = BeforeAfterImageCheckService(
        gemini_client=_SpyClient(api_key="test-key", model="gemini-2.5-flash")
    )
    before = [_make_attachment("b1", b"before-1")]
    after = [_make_attachment("a1", b"after-1")]

    no_before = asyncio.run(service.evaluate(before_attachments=[], after_attachments=after))
    assert no_before.status == "skipped"
    assert no_before.disclaimer == AI_SUGGESTED_DISCLAIMER
    assert no_before.same_location_likelihood == "uncertain"
    assert no_before.apparent_fix_likelihood == "uncertain"

    no_after = asyncio.run(service.evaluate(before_attachments=before, after_attachments=[]))
    assert no_after.status == "skipped"
    assert no_after.disclaimer == AI_SUGGESTED_DISCLAIMER

    corrupt_dict = {"mime_type": "image/jpeg", "data_base64": "!!!not-base64!!!"}
    bad_data = asyncio.run(
        service.evaluate(before_attachments=[corrupt_dict], after_attachments=after)
    )
    assert bad_data.status == "skipped"
    assert called is False


def test_single_multimodal_call_token_cap_and_hash_reuse() -> None:
    async def _ok_handler(kwargs: dict[str, Any]) -> Any:
        return SimpleNamespace(
            text=json.dumps(
                {
                    "same_location_likelihood": "high",
                    "apparent_fix_likelihood": "high",
                    "reasoning": "Same corner shop and pole visible; pothole surface appears freshly paved and level.",
                }
            )
        )

    fake_sdk = _FakeGenAIClient(_ok_handler)
    gemini_client = GeminiClient(api_key="test-key", model="gemini-2.5-flash", timeout_seconds=15.0)
    gemini_client._client = fake_sdk  # type: ignore[assignment]

    service = BeforeAfterImageCheckService(
        gemini_client=gemini_client,
        max_images_per_side=2,
        max_output_tokens=256,
    )

    before_3 = [
        _make_attachment("b1", b"before-img-1"),
        _make_attachment("b2", b"before-img-2"),
        _make_attachment("b3", b"before-img-3"),
    ]
    after_3 = [
        _make_attachment("a1", b"after-img-1"),
        _make_attachment("a2", b"after-img-2"),
        _make_attachment("a3", b"after-img-3"),
    ]

    result = asyncio.run(
        service.evaluate(
            before_attachments=before_3,
            after_attachments=after_3,
            category="Roads",
            title="Pothole near market",
        )
    )

    # Exactly one multimodal call, capped at 2 before + 2 after parts, max_output_tokens=256
    assert len(fake_sdk.models.calls) == 1
    call_kwargs = fake_sdk.models.calls[0]
    assert call_kwargs["config"].max_output_tokens == 256
    assert call_kwargs["config"].response_mime_type == "application/json"
    assert call_kwargs["config"].response_schema is GeminiImageComparisonPayload
    parts = [p for p in call_kwargs["contents"] if hasattr(p, "inline_data") or type(p).__name__ == "Part"]
    assert len(parts) == 4  # 2 before + 2 after

    assert result.status == "completed"
    assert result.same_location_likelihood == "high"
    assert result.apparent_fix_likelihood == "high"
    assert result.disclaimer == "AI-suggested, not verified"
    assert result.before_count == 2
    assert result.after_count == 2
    assert len(result.reasoning.split()) <= MAX_REASONING_WORDS
    assert result.image_pair_hash is not None

    # Repeat evaluation with matching previous_result reuses cache with zero extra calls
    reused = asyncio.run(
        service.evaluate(
            before_attachments=before_3,
            after_attachments=after_3,
            previous_result=result,
        )
    )
    assert reused == result
    assert len(fake_sdk.models.calls) == 1


def test_gemini_client_and_service_handle_failures_safely() -> None:
    # 1. Missing API key raises GeminiNotConfiguredError in client, degrades safely in service
    unconfigured = GeminiClient(api_key=None, model="gemini-2.5-flash")
    svc_unconfigured = BeforeAfterImageCheckService(gemini_client=unconfigured)
    res_unconfigured = asyncio.run(
        svc_unconfigured.evaluate(
            before_attachments=[_make_attachment("b1", b"b1")],
            after_attachments=[_make_attachment("a1", b"a1")],
        )
    )
    assert res_unconfigured.status == "unavailable"
    assert res_unconfigured.disclaimer == AI_SUGGESTED_DISCLAIMER
    assert res_unconfigured.error_code == "GeminiNotConfiguredError"

    # 2. Timeout, 401/403, 429, and malformed JSON map cleanly and degrade in service
    scenarios: list[tuple[Any, type[Exception], str]] = [
        (TimeoutError("timed out"), GeminiTimeoutError, "GeminiTimeoutError"),
        (
            genai_errors.APIError(403, {"message": "Permission denied for AIzaSecretKey123456789012"}),
            GeminiAuthError,
            "GeminiAuthError",
        ),
        (
            genai_errors.APIError(429, {"message": "Quota exceeded"}),
            GeminiQuotaError,
            "GeminiQuotaError",
        ),
        ("not-valid-json", GeminiMalformedResponseError, "GeminiMalformedResponseError"),
    ]

    for outcome, expected_client_exc, expected_error_code in scenarios:
        async def _fail_handler(_kwargs: dict[str, Any], _outcome: Any = outcome) -> Any:
            if isinstance(_outcome, BaseException):
                raise _outcome
            return SimpleNamespace(text=_outcome)

        client = GeminiClient(api_key="test-key", model="gemini-2.5-flash")
        client._client = _FakeGenAIClient(_fail_handler)  # type: ignore[assignment]

        with pytest.raises(expected_client_exc):
            asyncio.run(
                client.compare_before_after_images(
                    before_images=[(b"b1", "image/jpeg")],
                    after_images=[(b"a1", "image/jpeg")],
                    prompt=build_image_check_prompt(before_count=1, after_count=1),
                )
            )

        svc = BeforeAfterImageCheckService(gemini_client=client)
        res = asyncio.run(
            svc.evaluate(
                before_attachments=[_make_attachment("b1", b"b1")],
                after_attachments=[_make_attachment("a1", b"a1")],
            )
        )
        assert res.status == "unavailable"
        assert res.same_location_likelihood == "uncertain"
        assert res.apparent_fix_likelihood == "uncertain"
        assert res.disclaimer == "AI-suggested, not verified"
        assert res.error_code == expected_error_code
        assert "AIza" not in res.reasoning


@pytest.mark.enforce_auth
@pytest.mark.anyio
async def test_department_propose_resolution_persists_hash_reuses_and_prevents_stale_results() -> None:
    from httpx import ASGITransport, AsyncClient
    from app.api.grievances import get_grievance_service
    from app.core.config import Settings, get_settings
    from app.database.audit_repository import AuditRepository
    from app.database.auth_repository import AuthRepository
    from app.database.client import get_database
    from app.database.grievance_repository import GrievanceRepository
    from app.database.reference_repository import ReferenceRepository
    from app.database.sla_repository import SlaRepository
    from app.main import app
    from app.services.audit_service import AuditService
    from app.services.auth_service import AuthService
    from app.services.emailjs_service import EmailJSService
    from app.services.grievance_service import GrievanceService
    from app.services.notification_service import NotificationService
    from app.services.sla_service import SlaService
    from tests.test_phase14_resolution_dispute import _build_phase14_db, _csrf_headers

    db = _build_phase14_db()
    settings = Settings(
        emailjs_enabled=False,
        auth_secret_key="test-image-check-secret-key-at-least-32-bytes",
    )

    call_outcomes = [
        {
            "same_location_likelihood": "high",
            "apparent_fix_likelihood": "high",
            "reasoning": "Same corner landmark visible; road pothole appears filled.",
        },
        {
            "same_location_likelihood": "medium",
            "apparent_fix_likelihood": "low",
            "reasoning": "Similar street angle, though patch looks incomplete near curb.",
        },
    ]

    async def _handler(_kwargs: dict[str, Any]) -> Any:
        payload = call_outcomes[len(fake_sdk.models.calls) - 1]
        return SimpleNamespace(text=json.dumps(payload))

    fake_sdk = _FakeGenAIClient(_handler)
    gemini_client = GeminiClient(api_key="test-key", model="gemini-2.5-flash")
    gemini_client._client = fake_sdk  # type: ignore[assignment]
    image_check_svc = BeforeAfterImageCheckService(gemini_client=gemini_client)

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
            image_check_service=image_check_svc,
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
            email="admin_ic@grievanceguard.gov", password="AdminStrongPass!2026"
        )
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://testserver") as adm:
            await adm.post(
                "/api/v1/auth/login",
                json={"email": "admin_ic@grievanceguard.gov", "password": "AdminStrongPass!2026"},
            )
            await adm.post(
                "/api/v1/admin/users",
                json={
                    "full_name": "Dept D001 Staff",
                    "email": "d001_ic@grievanceguard.gov",
                    "password": "DeptPassword123!",
                    "role": "department_user",
                    "department_id": "D001",
                },
                headers=_csrf_headers(adm),
            )
            await adm.post(
                "/api/v1/admin/users",
                json={
                    "full_name": "Dept D002 Staff",
                    "email": "d002_ic@grievanceguard.gov",
                    "password": "DeptPassword123!",
                    "role": "department_user",
                    "department_id": "D002",
                },
                headers=_csrf_headers(adm),
            )

        before_photo = _make_attachment("before-1", b"before-pothole-bytes").model_dump()
        after_photo_v1 = _make_attachment("after-1", b"after-fixed-bytes-v1").model_dump()
        after_photo_v1_reupload = _make_attachment("after-1b", b"after-fixed-bytes-v1").model_dump()
        after_photo_v2 = _make_attachment("after-2", b"after-fixed-bytes-v2").model_dump()

        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://testserver") as cit:
            await cit.post(
                "/api/v1/auth/register",
                json={"full_name": "Cit IC", "email": "cit_ic@example.com", "password": "Password123!"},
            )
            created = await cit.post(
                "/api/v1/grievances",
                json={
                    "title": "Deep pothole near ward 2",
                    "description": "Pothole causing traffic hazard near market gate.",
                    "language": "English",
                    "category_id": "C001",
                    "attachments": [before_photo],
                    "location": {"district": "Pune", "taluka": "Haveli", "village_or_city": "Kothrud"},
                },
                headers=_csrf_headers(cit),
            )
            assert created.status_code == 201
            gid = created.json()["grievance_id"]

        # Cross-department user (D002) is blocked before Gemini is ever invoked
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://testserver") as d2:
            await d2.post(
                "/api/v1/auth/login",
                json={"email": "d002_ic@grievanceguard.gov", "password": "DeptPassword123!"},
            )
            forbidden = await d2.post(
                f"/api/v1/department/grievances/{gid}/propose-resolution",
                json={"resolution_remarks": "Cross-dept attempt", "attachments": [after_photo_v1]},
                headers=_csrf_headers(d2),
            )
            assert forbidden.status_code == 403
            assert len(fake_sdk.models.calls) == 0

        # Owning department (D001) moves to in_review and proposes resolution with after photo #1
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://testserver") as d1:
            await d1.post(
                "/api/v1/auth/login",
                json={"email": "d001_ic@grievanceguard.gov", "password": "DeptPassword123!"},
            )
            assert (
                await d1.patch(
                    f"/api/v1/department/grievances/{gid}",
                    json={"status": "in_review"},
                    headers=_csrf_headers(d1),
                )
            ).status_code == 200

            prop1 = await d1.post(
                f"/api/v1/department/grievances/{gid}/propose-resolution",
                json={"resolution_remarks": "Pothole filled and compacted.", "attachments": [after_photo_v1]},
                headers=_csrf_headers(d1),
            )
            assert prop1.status_code == 200
            body1 = prop1.json()
            assert body1["status"] == "pending_citizen_confirmation"
            assert body1["resolution_image_check"]["status"] == "completed"
            assert body1["resolution_image_check"]["same_location_likelihood"] == "high"
            assert body1["resolution_image_check"]["apparent_fix_likelihood"] == "high"
            assert body1["resolution_image_check"]["disclaimer"] == "AI-suggested, not verified"
            assert body1["resolution_history"][0]["image_check"] == body1["resolution_image_check"]
            assert len(fake_sdk.models.calls) == 1

            # Citizen sees assessment in citizen endpoint and retains dispute authority
            async with AsyncClient(transport=ASGITransport(app=app), base_url="http://testserver") as cit2:
                await cit2.post(
                    "/api/v1/auth/login",
                    json={"email": "cit_ic@example.com", "password": "Password123!"},
                )
                cit_det = await cit2.get(f"/api/v1/citizen/grievances/{gid}")
                assert cit_det.status_code == 200
                assert len(cit_det.json()["attachments"]) == 1
                assert len(cit_det.json()["resolution_attachments"]) == 1
                assert cit_det.json()["resolution_image_check"]["disclaimer"] == "AI-suggested, not verified"
                assert cit_det.json()["resolution_image_check"]["apparent_fix_likelihood"] == "high"

                disp1 = await cit2.post(
                    f"/api/v1/citizen/grievances/{gid}/dispute-resolution",
                    json={"dispute_reason": "Edge still uneven after rain."},
                    headers=_csrf_headers(cit2),
                )
                assert disp1.status_code == 200
                assert disp1.json()["status"] == "escalated"

            # Attempt #2 re-submits identical bytes under a new attachment ID -> reuses cached hash (0 extra calls)
            prop2 = await d1.post(
                f"/api/v1/department/grievances/{gid}/propose-resolution",
                json={"resolution_remarks": "Re-verified compacted road.", "attachments": [after_photo_v1_reupload]},
                headers=_csrf_headers(d1),
            )
            assert prop2.status_code == 200
            body2 = prop2.json()
            assert len(fake_sdk.models.calls) == 1
            assert body2["resolution_image_check"]["image_pair_hash"] == body1["resolution_image_check"]["image_pair_hash"]
            assert body2["resolution_history"][1]["image_check"] == body2["resolution_image_check"]

            async with AsyncClient(transport=ASGITransport(app=app), base_url="http://testserver") as cit3:
                await cit3.post(
                    "/api/v1/auth/login",
                    json={"email": "cit_ic@example.com", "password": "Password123!"},
                )
                await cit3.post(
                    f"/api/v1/citizen/grievances/{gid}/dispute-resolution",
                    json={"dispute_reason": "Still pooling water on side."},
                    headers=_csrf_headers(cit3),
                )

            # Attempt #3 uploads a DIFFERENT after photo -> runs fresh check (no stale v1 result)
            prop3 = await d1.post(
                f"/api/v1/department/grievances/{gid}/propose-resolution",
                json={"resolution_remarks": "Added drainage slope patch.", "attachments": [after_photo_v2]},
                headers=_csrf_headers(d1),
            )
            assert prop3.status_code == 200
            body3 = prop3.json()
            assert len(fake_sdk.models.calls) == 2
            assert body3["resolution_image_check"]["same_location_likelihood"] == "medium"
            assert body3["resolution_image_check"]["apparent_fix_likelihood"] == "low"
            assert body3["resolution_image_check"]["image_pair_hash"] != body1["resolution_image_check"]["image_pair_hash"]

            async with AsyncClient(transport=ASGITransport(app=app), base_url="http://testserver") as cit4:
                await cit4.post(
                    "/api/v1/auth/login",
                    json={"email": "cit_ic@example.com", "password": "Password123!"},
                )
                await cit4.post(
                    f"/api/v1/citizen/grievances/{gid}/dispute-resolution",
                    json={"dispute_reason": "Need final check."},
                    headers=_csrf_headers(cit4),
                )

            # Attempt #4 has NO after photo -> updates assessment to skipped (clears stale completed check)
            prop4 = await d1.post(
                f"/api/v1/department/grievances/{gid}/propose-resolution",
                json={"resolution_remarks": "Completed final inspection without photo."},
                headers=_csrf_headers(d1),
            )
            assert prop4.status_code == 200
            body4 = prop4.json()
            assert len(fake_sdk.models.calls) == 2
            assert body4["resolution_image_check"]["status"] == "skipped"
            assert body4["resolution_history"][3]["image_check"]["status"] == "skipped"
    finally:
        app.dependency_overrides.clear()


@pytest.mark.enforce_auth
@pytest.mark.anyio
async def test_department_propose_resolution_survives_ai_failure_and_citizen_can_confirm() -> None:
    from httpx import ASGITransport, AsyncClient
    from app.api.grievances import get_grievance_service
    from app.core.config import Settings, get_settings
    from app.database.audit_repository import AuditRepository
    from app.database.auth_repository import AuthRepository
    from app.database.client import get_database
    from app.database.grievance_repository import GrievanceRepository
    from app.database.reference_repository import ReferenceRepository
    from app.database.sla_repository import SlaRepository
    from app.main import app
    from app.services.audit_service import AuditService
    from app.services.auth_service import AuthService
    from app.services.emailjs_service import EmailJSService
    from app.services.grievance_service import GrievanceService
    from app.services.notification_service import NotificationService
    from app.services.sla_service import SlaService
    from tests.test_phase14_resolution_dispute import _build_phase14_db, _csrf_headers

    db = _build_phase14_db()
    settings = Settings(
        emailjs_enabled=False,
        auth_secret_key="test-image-check-fail-key-at-least-32-bytes",
    )

    async def _timeout_handler(_kwargs: dict[str, Any]) -> Any:
        raise TimeoutError("simulated timeout")

    fake_sdk = _FakeGenAIClient(_timeout_handler)
    gemini_client = GeminiClient(api_key="test-key", model="gemini-2.5-flash")
    gemini_client._client = fake_sdk  # type: ignore[assignment]
    image_check_svc = BeforeAfterImageCheckService(gemini_client=gemini_client)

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
            image_check_service=image_check_svc,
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
            email="admin_fail@grievanceguard.gov", password="AdminStrongPass!2026"
        )
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://testserver") as adm:
            await adm.post(
                "/api/v1/auth/login",
                json={"email": "admin_fail@grievanceguard.gov", "password": "AdminStrongPass!2026"},
            )
            await adm.post(
                "/api/v1/admin/users",
                json={
                    "full_name": "Dept Fail Staff",
                    "email": "d001_fail@grievanceguard.gov",
                    "password": "DeptPassword123!",
                    "role": "department_user",
                    "department_id": "D001",
                },
                headers=_csrf_headers(adm),
            )

        before_photo = _make_attachment("b1", b"before-fail").model_dump()
        after_photo = _make_attachment("a1", b"after-fail").model_dump()

        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://testserver") as cit:
            await cit.post(
                "/api/v1/auth/register",
                json={"full_name": "Cit Fail", "email": "cit_fail@example.com", "password": "Password123!"},
            )
            created = await cit.post(
                "/api/v1/grievances",
                json={
                    "title": "Streetlight broken",
                    "description": "Streetlight has not worked for three nights.",
                    "language": "English",
                    "category_id": "C001",
                    "attachments": [before_photo],
                    "location": {"district": "Pune", "taluka": "Haveli", "village_or_city": "Kothrud"},
                },
                headers=_csrf_headers(cit),
            )
            gid = created.json()["grievance_id"]

        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://testserver") as dept:
            await dept.post(
                "/api/v1/auth/login",
                json={"email": "d001_fail@grievanceguard.gov", "password": "DeptPassword123!"},
            )
            await dept.patch(
                f"/api/v1/department/grievances/{gid}",
                json={"status": "in_review"},
                headers=_csrf_headers(dept),
            )
            prop = await dept.post(
                f"/api/v1/department/grievances/{gid}/propose-resolution",
                json={"resolution_remarks": "Replaced lamp fixture.", "attachments": [after_photo]},
                headers=_csrf_headers(dept),
            )
            assert prop.status_code == 200
            body = prop.json()
            assert body["status"] == "pending_citizen_confirmation"
            assert body["resolution_image_check"]["status"] == "unavailable"
            assert body["resolution_image_check"]["disclaimer"] == "AI-suggested, not verified"
            assert body["resolution_image_check"]["error_code"] == "GeminiTimeoutError"

        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://testserver") as cit2:
            await cit2.post(
                "/api/v1/auth/login",
                json={"email": "cit_fail@example.com", "password": "Password123!"},
            )
            conf = await cit2.post(
                f"/api/v1/citizen/grievances/{gid}/confirm-resolution",
                json={"feedback": "Confirmed working."},
                headers=_csrf_headers(cit2),
            )
            assert conf.status_code == 200
            assert conf.json()["status"] == "closed"
    finally:
        app.dependency_overrides.clear()


@pytest.mark.enforce_auth
@pytest.mark.anyio
async def test_officer_propose_resolution_with_after_photo_runs_check_and_preserves_rbac() -> None:
    from httpx import ASGITransport, AsyncClient
    from app.api.grievances import get_grievance_service
    from app.core.config import Settings, get_settings
    from app.database.audit_repository import AuditRepository
    from app.database.auth_repository import AuthRepository
    from app.database.client import get_database
    from app.database.grievance_repository import GrievanceRepository
    from app.database.reference_repository import ReferenceRepository
    from app.database.sla_repository import SlaRepository
    from app.main import app
    from app.services.audit_service import AuditService
    from app.services.auth_service import AuthService
    from app.services.emailjs_service import EmailJSService
    from app.services.grievance_service import GrievanceService
    from app.services.notification_service import NotificationService
    from app.services.sla_service import SlaService
    from tests.test_phase14_resolution_dispute import _build_phase14_db, _csrf_headers

    db = _build_phase14_db()
    settings = Settings(
        emailjs_enabled=False,
        auth_secret_key="test-officer-image-check-key-at-least-32-bytes",
    )

    async def _ok_handler(_kwargs: dict[str, Any]) -> Any:
        return SimpleNamespace(
            text=json.dumps(
                {
                    "same_location_likelihood": "high",
                    "apparent_fix_likelihood": "medium",
                    "reasoning": "Same streetlight pole visible; lamp glass replaced.",
                }
            )
        )

    fake_sdk = _FakeGenAIClient(_ok_handler)
    gemini_client = GeminiClient(api_key="test-key", model="gemini-2.5-flash")
    gemini_client._client = fake_sdk  # type: ignore[assignment]
    image_check_svc = BeforeAfterImageCheckService(gemini_client=gemini_client)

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
            image_check_service=image_check_svc,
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
            email="admin_off@grievanceguard.gov", password="AdminStrongPass!2026"
        )
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://testserver") as adm:
            await adm.post(
                "/api/v1/auth/login",
                json={"email": "admin_off@grievanceguard.gov", "password": "AdminStrongPass!2026"},
            )
            await adm.post(
                "/api/v1/admin/users",
                json={
                    "full_name": "Officer IC",
                    "email": "off_ic@grievanceguard.gov",
                    "password": "OfficerPassword123!",
                    "role": "officer",
                },
                headers=_csrf_headers(adm),
            )
            await adm.post(
                "/api/v1/admin/users",
                json={
                    "full_name": "Dept IC",
                    "email": "dept_ic@grievanceguard.gov",
                    "password": "DeptPassword123!",
                    "role": "department_user",
                    "department_id": "D001",
                },
                headers=_csrf_headers(adm),
            )

        before_photo = _make_attachment("b-off", b"before-officer-bytes").model_dump()
        after_photo = _make_attachment("a-off", b"after-officer-bytes").model_dump()

        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://testserver") as cit:
            await cit.post(
                "/api/v1/auth/register",
                json={"full_name": "Cit Off", "email": "cit_off@example.com", "password": "Password123!"},
            )
            created = await cit.post(
                "/api/v1/grievances",
                json={
                    "title": "Broken pole lamp",
                    "description": "Pole lamp broken outside community center.",
                    "language": "English",
                    "category_id": "C001",
                    "attachments": [before_photo],
                    "location": {"district": "Pune", "taluka": "Haveli", "village_or_city": "Kothrud"},
                },
                headers=_csrf_headers(cit),
            )
            gid = created.json()["grievance_id"]

            # Citizen cannot call officer propose-resolution endpoint
            cit_prop = await cit.post(
                f"/api/v1/grievances/{gid}/propose-resolution",
                json={"resolution_remarks": "Citizen cannot propose", "attachments": [after_photo]},
                headers=_csrf_headers(cit),
            )
            assert cit_prop.status_code == 403

        # Department user cannot call officer-only /grievances/{gid}/propose-resolution
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://testserver") as dept:
            await dept.post(
                "/api/v1/auth/login",
                json={"email": "dept_ic@grievanceguard.gov", "password": "DeptPassword123!"},
            )
            dept_prop = await dept.post(
                f"/api/v1/grievances/{gid}/propose-resolution",
                json={"resolution_remarks": "Wrong endpoint for dept", "attachments": [after_photo]},
                headers=_csrf_headers(dept),
            )
            assert dept_prop.status_code == 403
            assert len(fake_sdk.models.calls) == 0

        # Officer moves to in_review and proposes resolution with after photo -> pending_citizen_confirmation
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://testserver") as off:
            await off.post(
                "/api/v1/auth/login",
                json={"email": "off_ic@grievanceguard.gov", "password": "OfficerPassword123!"},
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
                json={"resolution_remarks": "Replaced lamp fixture and tested.", "attachments": [after_photo]},
                headers=_csrf_headers(off),
            )
            assert prop.status_code == 200
            body = prop.json()
            assert body["status"] == "pending_citizen_confirmation"
            assert body["resolution_image_check"]["status"] == "completed"
            assert body["resolution_image_check"]["same_location_likelihood"] == "high"
            assert body["resolution_image_check"]["apparent_fix_likelihood"] == "medium"
            assert body["resolution_image_check"]["disclaimer"] == "AI-suggested, not verified"
            assert body["resolution_history"][0]["image_check"] == body["resolution_image_check"]
            assert len(fake_sdk.models.calls) == 1
    finally:
        app.dependency_overrides.clear()
