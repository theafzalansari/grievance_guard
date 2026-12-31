"""Focused tests for advisory AI-generated image detection, RBAC, privacy, caching, and UI safety."""

from __future__ import annotations

import asyncio
import base64
import hashlib
import io
import json
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path
from types import SimpleNamespace
from typing import Any

import pytest
from google.genai import errors as genai_errors
from httpx import ASGITransport, AsyncClient
from PIL import Image
from PIL.TiffImagePlugin import IFDRational
from pydantic import ValidationError

BACKEND_DIR = Path(__file__).resolve().parents[1] / "backend"
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.ai.ai_image_detection_schemas import (  # noqa: E402
    AI_IMAGE_DISCLAIMER,
    AIImageDetectionResponse,
    AIImageDetectionResult,
    GeminiAIImageDetectionPayload,
    is_valid_image_bytes,
)
from app.ai.ai_image_detection_service import (  # noqa: E402
    AIImageDetectionService,
)
from app.ai.gemini_client import (  # noqa: E402
    GeminiAuthError,
    GeminiClient,
    GeminiQuotaError,
    GeminiTimeoutError,
)
from app.ai.image_check_service import BeforeAfterImageCheckService  # noqa: E402
from app.api.auth_deps import get_current_user, get_optional_current_user  # noqa: E402
from app.api.grievances import get_grievance_service  # noqa: E402
from app.core.config import Settings, get_settings  # noqa: E402
from app.database.audit_repository import AuditRepository  # noqa: E402
from app.database.client import get_database  # noqa: E402
from app.database.grievance_repository import GrievanceRepository  # noqa: E402
from app.database.reference_repository import ReferenceRepository  # noqa: E402
from app.database.sla_repository import SlaRepository  # noqa: E402
from app.main import app  # noqa: E402
from app.models.grievance import GrievanceAttachment  # noqa: E402
from app.schemas.auth import UserPublicResponse  # noqa: E402
from app.services.audit_service import AuditService  # noqa: E402
from app.services.emailjs_service import EmailJSService  # noqa: E402
from app.services.grievance_service import GrievanceService  # noqa: E402
from app.services.notification_service import NotificationService  # noqa: E402
from app.services.sla_service import SlaService  # noqa: E402
from tests.test_phase14_resolution_dispute import _build_phase14_db  # noqa: E402

_CAMERA_CAPTURE_TIME = (
    datetime.now(timezone.utc) + timedelta(hours=5, minutes=30)
).strftime("%Y:%m:%d %H:%M:%S")


def _make_test_image(
    image_format: str,
    color: tuple[int, int, int],
    *,
    camera_metadata: bool = False,
) -> bytes:
    output = io.BytesIO()
    image = Image.new("RGB", (8, 8), color)
    options: dict[str, Any] = {}
    if camera_metadata:
        exif = Image.Exif()
        exif[271] = "Example Camera Maker"
        exif[272] = "Example Camera Model"
        exif[0x8769] = {
            36867: _CAMERA_CAPTURE_TIME,
            36868: _CAMERA_CAPTURE_TIME,
            33434: IFDRational(1, 120),
            33437: IFDRational(18, 10),
            34855: 100,
            37386: IFDRational(26, 10),
        }
        options["exif"] = exif
    image.save(output, format=image_format, **options)
    return output.getvalue()


VALID_JPEG_BYTES = _make_test_image("JPEG", (32, 96, 160), camera_metadata=True)
VALID_JPEG_ALT_BYTES = _make_test_image("JPEG", (160, 96, 32), camera_metadata=True)
VALID_JPEG_V2_BYTES = _make_test_image("JPEG", (96, 32, 160), camera_metadata=True)
VALID_PNG_BYTES = _make_test_image("PNG", (32, 160, 96))
VALID_WEBP_BYTES = _make_test_image("WEBP", (96, 32, 160))


def _make_attachment(
    att_id: str,
    raw_bytes: bytes = VALID_JPEG_BYTES,
    mime_type: str = "image/jpeg",
    filename: str | None = None,
) -> GrievanceAttachment:
    ext = "png" if mime_type == "image/png" else "webp" if mime_type == "image/webp" else "jpg"
    return GrievanceAttachment(
        id=att_id,
        filename=filename or f"{att_id}.{ext}",
        mime_type=mime_type,  # type: ignore[arg-type]
        data_base64=base64.b64encode(raw_bytes).decode("ascii"),
        size_bytes=len(raw_bytes),
    )


def _make_user(
    *,
    user_id: str,
    role: str,
    dept_id: str | None = None,
    name: str = "Test User",
) -> UserPublicResponse:
    now = datetime.now(timezone.utc)
    return UserPublicResponse(
        user_id=user_id,
        email=f"{user_id.lower()}@example.gov.in",
        full_name=name,
        role=role,  # type: ignore[arg-type]
        department_id=dept_id,
        department_name="Public Works Department" if dept_id == "D001" else None,
        is_active=True,
        created_at=now,
        updated_at=now,
    )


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


def test_settings_feature_flag_disabled_by_default_and_schemas(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    monkeypatch.delenv("AI_IMAGE_DETECTION_ENABLED", raising=False)
    defaults = Settings(_env_file=None)
    assert defaults.ai_image_detection_enabled is False

    # Verify both standard and UTF-8 BOM/CRLF .env files load the flag cleanly.
    bom_env = tmp_path / ".env"
    bom_env.write_bytes(b"\xef\xbb\xbfAI_IMAGE_DETECTION_ENABLED=true\r\n")
    loaded = Settings(_env_file=str(bom_env))
    assert loaded.ai_image_detection_enabled is True

    long_reason = " ".join(f"token{i}" for i in range(60))
    payload = GeminiAIImageDetectionPayload(verdict="suspicious", reasoning=long_reason)
    assert payload.verdict == "suspicious"
    assert len(payload.reasoning.split()) <= 40

    with pytest.raises(ValidationError):
        AIImageDetectionResult(
            status="completed",
            verdict="suspicious",
            reasoning="Looks synthetic.",
            disclaimer="Definitely AI",  # type: ignore[arg-type]
        )

    resp = AIImageDetectionResponse(grievance_id="GG-2026-000001")
    assert resp.disclaimer == AI_IMAGE_DISCLAIMER
    assert resp.feature_enabled is False


def test_magic_byte_validation_and_invalid_image_skipped_without_gemini_call() -> None:
    assert is_valid_image_bytes(VALID_JPEG_BYTES, "image/jpeg") is True
    assert is_valid_image_bytes(VALID_PNG_BYTES, "image/png") is True
    assert is_valid_image_bytes(VALID_WEBP_BYTES, "image/webp") is True
    assert is_valid_image_bytes(b"not-actually-jpeg", "image/jpeg") is False
    assert is_valid_image_bytes(VALID_PNG_BYTES, "image/jpeg") is False

    called = False

    class _SpyGeminiClient(GeminiClient):
        async def detect_ai_generated_image(self, **kwargs: Any) -> GeminiAIImageDetectionPayload:  # noqa: ARG002
            nonlocal called
            called = True
            raise AssertionError("Gemini must not be invoked on invalid image format.")

    service = AIImageDetectionService(
        gemini_client=_SpyGeminiClient(api_key="test-key", model="gemini-2.5-flash")
    )

    spoofed = _make_attachment("spoof-1", b"<html>not-a-jpeg</html>", "image/jpeg")
    result_spoofed = asyncio.run(service.evaluate(attachment=spoofed))
    assert result_spoofed.status == "skipped"
    assert result_spoofed.verdict == "uncertain"
    assert result_spoofed.disclaimer == AI_IMAGE_DISCLAIMER
    assert called is False

    mismatched = _make_attachment("mismatch-1", VALID_PNG_BYTES, "image/jpeg")
    result_mismatch = asyncio.run(service.evaluate(attachment=mismatched))
    assert result_mismatch.status == "skipped"
    assert called is False


def test_service_sha256_caching_and_gemini_failure_resilience() -> None:
    async def _success_handler(_kwargs: dict[str, Any]) -> Any:
        return SimpleNamespace(
            text=json.dumps(
                {
                    "verdict": "no_strong_signals",
                    "reasoning": "Natural outdoor lighting and consistent pavement texture observed.",
                }
            )
        )

    fake_sdk = _FakeGenAIClient(_success_handler)
    client = GeminiClient(api_key="test-key", model="gemini-2.5-flash")
    client._client = fake_sdk  # type: ignore[assignment]
    service = AIImageDetectionService(gemini_client=client, timeout_seconds=5.0)

    att1 = _make_attachment("img-1", VALID_JPEG_BYTES)
    first = asyncio.run(service.evaluate(attachment=att1))
    assert first.status == "completed"
    assert first.verdict == "no_strong_signals"
    assert first.image_hash == hashlib.sha256(VALID_JPEG_BYTES).hexdigest()
    assert len(fake_sdk.models.calls) == 1

    # Identical bytes under a different attachment ID reuse cached result without another call.
    att1_copy = _make_attachment("img-1-copy", VALID_JPEG_BYTES)
    second = asyncio.run(service.evaluate(attachment=att1_copy, previous_result=first))
    assert second.status == "completed"
    assert second.image_hash == first.image_hash
    assert len(fake_sdk.models.calls) == 1

    # Different bytes bypass stale cache and trigger a fresh screening call.
    att2 = _make_attachment("img-2", VALID_JPEG_ALT_BYTES)
    third = asyncio.run(service.evaluate(attachment=att2, previous_result=first))
    assert third.status == "completed"
    assert third.image_hash == hashlib.sha256(VALID_JPEG_ALT_BYTES).hexdigest()
    assert len(fake_sdk.models.calls) == 2

    # Failure cases degrade gracefully to status="unavailable" without leaking keys.
    for failure_exc, expected_code in (
        (TimeoutError("network timed out"), "GeminiTimeoutError"),
        (genai_errors.APIError(403, {"error": {"message": "AIzaSecretLeakTest"}}), "GeminiAuthError"),
        (genai_errors.APIError(429, {"error": {"message": "quota hit"}}), "GeminiQuotaError"),
    ):
        async def _fail_handler(_kwargs: dict[str, Any], exc: Exception = failure_exc) -> Any:
            raise exc

        fail_client = GeminiClient(api_key="AIzaFakeKey000", model="gemini-2.5-flash")
        fail_client._client = _FakeGenAIClient(_fail_handler)  # type: ignore[assignment]
        fail_service = AIImageDetectionService(gemini_client=fail_client, timeout_seconds=5.0)
        res = asyncio.run(fail_service.evaluate(attachment=att1))
        assert res.status == "unavailable"
        assert res.verdict == "uncertain"
        assert res.error_code == expected_code
        assert res.disclaimer == AI_IMAGE_DISCLAIMER
        assert "AIza" not in res.reasoning


@pytest.mark.enforce_auth
@pytest.mark.anyio
async def test_endpoint_rbac_scope_privacy_staleness_caching_and_no_public_leakage() -> None:
    db = _build_phase14_db()
    settings = Settings(
        emailjs_enabled=False,
        auth_secret_key="test-ai-image-detection-secret-key-32bytes",
        ai_image_detection_enabled=True,
        ai_image_detection_timeout_seconds=8.0,
    )

    detection_calls: list[bytes] = []

    async def _mock_detect(**kwargs: Any) -> GeminiAIImageDetectionPayload:
        img_bytes = kwargs["image_bytes"]
        detection_calls.append(img_bytes)
        if img_bytes == VALID_JPEG_BYTES:
            return GeminiAIImageDetectionPayload(
                verdict="suspicious",
                reasoning="Irregular warped edge geometry near roadway curb.",
            )
        if img_bytes == VALID_JPEG_ALT_BYTES:
            return GeminiAIImageDetectionPayload(
                verdict="no_strong_signals",
                reasoning="Natural grain and consistent lighting across repaired asphalt.",
            )
        return GeminiAIImageDetectionPayload(
            verdict="uncertain",
            reasoning="Limited image detail prevents clear visual assessment.",
        )

    async def _mock_compare(**_kwargs: Any) -> Any:
        from app.ai.image_check_schemas import GeminiImageComparisonPayload

        return GeminiImageComparisonPayload(
            same_location_likelihood="high",
            apparent_fix_likelihood="high",
            reasoning="Same roadside tree visible; surface appears repaired.",
        )

    gemini_client = GeminiClient(api_key="test-key", model="gemini-2.5-flash")
    gemini_client.detect_ai_generated_image = _mock_detect  # type: ignore[method-assign]
    gemini_client.compare_before_after_images = _mock_compare  # type: ignore[method-assign]

    detection_svc = AIImageDetectionService(
        gemini_client=gemini_client,
        timeout_seconds=8.0,
        max_images_per_request=3,
    )
    image_check_svc = BeforeAfterImageCheckService(gemini_client=gemini_client)

    active_user: dict[str, UserPublicResponse | None] = {"user": None}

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
            ai_image_detection_service=detection_svc,
        )

    async def _override_optional_user() -> UserPublicResponse | None:
        return active_user["user"]

    async def _override_current_user() -> UserPublicResponse:
        if active_user["user"] is None:
            from fastapi import HTTPException

            raise HTTPException(status_code=401, detail="Authentication required.")
        return active_user["user"]

    citizen_user = _make_user(user_id="CIT-1", role="citizen")
    dept_user = _make_user(user_id="DEP-D001", role="department_user", dept_id="D001")
    officer_d001 = _make_user(user_id="OFF-D001", role="officer", dept_id="D001")
    officer_d002 = _make_user(user_id="OFF-D002", role="officer", dept_id="D002")
    admin_user = _make_user(user_id="ADM-1", role="admin")

    app.dependency_overrides[get_database] = lambda: db
    app.dependency_overrides[get_settings] = lambda: settings
    app.dependency_overrides[get_grievance_service] = _override_service
    app.dependency_overrides[get_optional_current_user] = _override_optional_user
    app.dependency_overrides[get_current_user] = _override_current_user

    try:
        complaint_img = _make_attachment("c-img-1", VALID_JPEG_BYTES, "image/jpeg").model_dump()
        res_img_v1 = _make_attachment("r-img-1", VALID_JPEG_ALT_BYTES, "image/jpeg").model_dump()
        res_img_v2 = _make_attachment("r-img-2", VALID_JPEG_V2_BYTES, "image/jpeg").model_dump()

        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://testserver") as client:
            # 1. Citizen creates grievance with valid image; public response must NOT leak detection fields
            active_user["user"] = citizen_user
            create_resp = await client.post(
                "/api/v1/grievances",
                json={
                    "title": "Road damaged near junction",
                    "description": "Large pothole blocking morning school buses.",
                    "language": "English",
                    "category_id": "C001",
                    "attachments": [complaint_img],
                    "location": {"district": "Pune", "taluka": "Haveli", "village_or_city": "Kothrud"},
                },
            )
            assert create_resp.status_code == 201
            created_json = create_resp.json()
            gid = created_json["grievance_id"]
            assert "complaint_image_detection" not in created_json
            assert "resolution_image_detection" not in created_json
            assert len(detection_calls) == 1

            # 2. Officer proposes resolution with after photo (Preserves Feature 5 Before/After Check)
            active_user["user"] = officer_d001
            await client.patch(f"/api/v1/grievances/{gid}/status", json={"status": "in_review"})
            prop1 = await client.post(
                f"/api/v1/grievances/{gid}/propose-resolution",
                json={"resolution_remarks": "Surface patched cleanly.", "attachments": [res_img_v1]},
            )
            assert prop1.status_code == 200
            prop1_json = prop1.json()
            assert prop1_json["resolution_image_check"]["status"] == "completed"
            assert "resolution_image_detection" not in prop1_json
            assert "ai_image_detection" not in prop1_json["resolution_history"][0]
            assert len(detection_calls) == 2

            # 3. Citizen endpoints must NOT leak detection metadata
            active_user["user"] = citizen_user
            cit_list = await client.get("/api/v1/citizen/grievances")
            assert cit_list.status_code == 200
            assert "complaint_image_detection" not in cit_list.json()["items"][0]
            for entry in cit_list.json()["items"][0].get("resolution_history", []):
                assert "ai_image_detection" not in entry

            cit_detail = await client.get(f"/api/v1/citizen/grievances/{gid}")
            assert cit_detail.status_code == 200
            assert "complaint_image_detection" not in cit_detail.json()
            assert "resolution_image_detection" not in cit_detail.json()
            assert "ai_image_detection" not in cit_detail.json()["resolution_history"][0]

            # 4. RBAC & Scope checks on GET /api/v1/grievances/{gid}/image-detection
            active_user["user"] = None
            assert (await client.get(f"/api/v1/grievances/{gid}/image-detection")).status_code == 401

            active_user["user"] = citizen_user
            assert (await client.get(f"/api/v1/grievances/{gid}/image-detection")).status_code == 403

            active_user["user"] = dept_user
            assert (await client.get(f"/api/v1/grievances/{gid}/image-detection")).status_code == 403

            active_user["user"] = officer_d002
            assert (await client.get(f"/api/v1/grievances/{gid}/image-detection")).status_code == 403

            # Authorized owning-department officer and admin succeed
            active_user["user"] = officer_d001
            report_resp = await client.get(f"/api/v1/grievances/{gid}/image-detection")
            assert report_resp.status_code == 200
            report = report_resp.json()
            assert report["disclaimer"] == "AI-suggested, not verified"
            assert report["feature_enabled"] is True
            assert report["screening_skipped_for_privacy"] is False
            assert report["complaint_images"][0]["status"] == "completed"
            assert report["complaint_images"][0]["verdict"] == "suspicious"
            assert report["resolution_images"][0]["status"] == "completed"
            assert report["resolution_images"][0]["verdict"] == "no_strong_signals"

            active_user["user"] = admin_user
            assert (await client.get(f"/api/v1/grievances/{gid}/image-detection")).status_code == 200

            # 5. Citizen disputes & officer uploads a DIFFERENT resolution image -> stale result must NOT remain
            active_user["user"] = citizen_user
            disp = await client.post(
                f"/api/v1/citizen/grievances/{gid}/dispute-resolution",
                json={"dispute_reason": "Edge patch still uneven."},
            )
            assert disp.status_code == 200

            active_user["user"] = officer_d001
            prop2 = await client.post(
                f"/api/v1/grievances/{gid}/propose-resolution",
                json={"resolution_remarks": "Re-sealed with asphalt.", "attachments": [res_img_v2]},
            )
            assert prop2.status_code == 200
            assert len(detection_calls) == 3

            report2 = (await client.get(f"/api/v1/grievances/{gid}/image-detection")).json()
            assert len(report2["resolution_images"]) == 1
            assert report2["resolution_images"][0]["verdict"] == "uncertain"
            assert report2["resolution_images"][0]["image_hash"] == hashlib.sha256(VALID_JPEG_V2_BYTES).hexdigest()

            # Re-uploading res_img_v1 on a 3rd attempt reuses history cache (0 extra Gemini calls)
            active_user["user"] = citizen_user
            await client.post(
                f"/api/v1/citizen/grievances/{gid}/dispute-resolution",
                json={"dispute_reason": "Need final edge check."},
            )
            active_user["user"] = officer_d001
            prop3 = await client.post(
                f"/api/v1/grievances/{gid}/propose-resolution",
                json={"resolution_remarks": "Verified previous seal.", "attachments": [res_img_v1]},
            )
            assert prop3.status_code == 200
            assert len(detection_calls) == 3  # Reused SHA-256 cached result from attempt 1
            report3 = (await client.get(f"/api/v1/grievances/{gid}/image-detection")).json()
            assert report3["resolution_images"][0]["verdict"] == "no_strong_signals"

            # 6. Sensitive / identity-protected grievance skips Gemini completely and returns skipped
            await db["grievance_categories"].insert_one(
                {
                    "category_id": "C099",
                    "category": "Harassment",
                    "subcategory": "Workplace",
                    "responsible_department_id": "D001",
                    "responsible_department": "Public Works Department",
                    "sla_days": 2,
                    "sensitive": True,
                    "identity_hiding": True,
                    "auto_resolution_allowed": False,
                    "default_priority": "CRITICAL",
                }
            )
            active_user["user"] = citizen_user
            sens_resp = await client.post(
                "/api/v1/grievances",
                json={
                    "title": "Confidential complaint with evidence",
                    "description": "Protected report requiring strict privacy handling.",
                    "language": "English",
                    "category_id": "C099",
                    "attachments": [complaint_img],
                    "location": {"district": "Pune", "taluka": "Haveli", "village_or_city": "Kothrud"},
                },
            )
            assert sens_resp.status_code == 201
            sens_gid = sens_resp.json()["grievance_id"]
            assert len(detection_calls) == 3  # Zero Gemini calls for sensitive grievance

            active_user["user"] = admin_user
            sens_report = (await client.get(f"/api/v1/grievances/{sens_gid}/image-detection")).json()
            assert sens_report["screening_skipped_for_privacy"] is True
            assert sens_report["complaint_images"][0]["status"] == "skipped"
            assert sens_report["disclaimer"] == "AI-suggested, not verified"

            # 7. Disabled feature flag hides screening safely
            disabled_settings = Settings(
                emailjs_enabled=False,
                auth_secret_key="test-ai-image-detection-secret-key-32bytes",
                ai_image_detection_enabled=False,
            )
            app.dependency_overrides[get_settings] = lambda: disabled_settings
            disabled_report = (await client.get(f"/api/v1/grievances/{gid}/image-detection")).json()
            assert disabled_report["feature_enabled"] is False
            assert disabled_report["complaint_images"][0]["status"] == "skipped"
            assert disabled_report["resolution_images"][0]["status"] == "skipped"
    finally:
        app.dependency_overrides.clear()
