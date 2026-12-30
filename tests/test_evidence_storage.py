"""Focused mocked tests for hybrid Supabase evidence storage, video validation, RBAC, and AI safety."""

from __future__ import annotations

import base64
import hashlib
import io
import json
import struct
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path
from types import SimpleNamespace
from typing import Any

import httpx
import pytest
from PIL import Image, ImageDraw
from httpx import ASGITransport, AsyncClient

BACKEND_DIR = Path(__file__).resolve().parents[1] / "backend"
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.ai.ai_image_detection_schemas import GeminiAIImageDetectionPayload  # noqa: E402
from app.ai.ai_image_detection_service import AIImageDetectionService  # noqa: E402
from app.ai.gemini_client import GeminiClient  # noqa: E402
from app.ai.image_check_schemas import GeminiImageComparisonPayload  # noqa: E402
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
from app.schemas.auth import UserPublicResponse  # noqa: E402
from app.services.audit_service import AuditService  # noqa: E402
from app.services.emailjs_service import EmailJSService  # noqa: E402
from app.services.evidence_storage_service import (  # noqa: E402
    MAX_EVIDENCE_IMAGE_BYTES,
    MAX_VIDEO_EVIDENCE_BYTES,
    EvidenceValidationError,
    EvidenceStorageService,
    EvidenceStorageUnavailableError,
)
from app.services.grievance_service import GrievanceService  # noqa: E402
from app.services.notification_service import NotificationService  # noqa: E402
from app.services.sla_service import SlaService  # noqa: E402
from tests.test_phase14_resolution_dispute import _build_phase14_db  # noqa: E402


def _make_valid_jpeg(payload: bytes = b"road-pothole-jpeg") -> bytes:
    output = io.BytesIO()
    image = Image.new("RGB", (64, 64), color=(80, 120, 160))
    draw = ImageDraw.Draw(image)
    seed = hashlib.sha256(payload).digest()
    for index in range(8):
        x = 2 + seed[index] % 48
        y = 2 + seed[index + 8] % 48
        draw.rectangle((x, y, x + 8, y + 8), fill=(220, 80 + index, 40))
    exif = Image.Exif()
    now = datetime.now(timezone(timedelta(hours=5, minutes=30))).strftime("%Y:%m:%d %H:%M:%S")
    exif[271] = "Test Camera"
    exif[272] = "Test Camera Model"
    exif[306] = now
    exif[0x8769] = {36867: now, 36868: now}
    image.save(output, format="JPEG", exif=exif)
    raw = output.getvalue()
    comment = b"\xff\xfe" + (len(payload) + 2).to_bytes(2, "big") + payload
    return raw[:-2] + comment + raw[-2:]


def _make_valid_png(width: int = 16, height: int = 16) -> bytes:
    output = io.BytesIO()
    image = Image.new("RGB", (width, height), color=(80, 120, 160))
    exif = Image.Exif()
    now = datetime.now(timezone.utc).strftime("%Y:%m:%d %H:%M:%S")
    exif[271] = "Test Camera"
    exif[272] = "Test Camera Model"
    exif[306] = now
    exif[0x8769] = {36867: now, 36868: now}
    image.save(output, format="PNG", exif=exif)
    return output.getvalue()


@pytest.mark.anyio
async def test_multipart_image_storage_accepts_2_5mb_and_rejects_over_5mb() -> None:
    service = EvidenceStorageService(
        enabled=True,
        supabase_url="https://mock.supabase.co",
        secret_key="sb_secret_mock_only",
    )
    jpeg = _make_valid_jpeg()

    async def prepare_image(image_bytes: bytes):
        stream = io.BytesIO(image_bytes)

        async def read(size: int = -1) -> bytes:
            return stream.read(size)

        upload = SimpleNamespace(
            filename="camera.jpg",
            content_type="image/jpeg",
            read=read,
        )
        return await service.prepare_upload(
            upload=upload,
            grievance_id="GG-2026-000001",
            evidence_scope="complaint",
        )

    large_photo = jpeg + bytes(2_500_000 - len(jpeg))
    prepared = await prepare_image(large_photo)
    assert prepared.size_bytes == 2_500_000
    prepared.close()

    oversized_photo = jpeg + bytes(MAX_EVIDENCE_IMAGE_BYTES + 1 - len(jpeg))
    with pytest.raises(EvidenceValidationError, match="Uploaded image exceeds the 5 MB limit"):
        await prepare_image(oversized_photo)


def _make_mp4_bytes(duration_seconds: float, *, major_brand: bytes = b"isom") -> bytes:
    ftyp_body = major_brand + b"\x00\x00\x02\x00" + major_brand + b"iso2mp41"
    ftyp = struct.pack(">I4s", 8 + len(ftyp_body), b"ftyp") + ftyp_body

    timescale = 1000
    duration_units = int(duration_seconds * timescale)
    # mvhd v0 payload: version(1)+flags(3)+creation(4)+mod(4)+timescale(4)+duration(4)+tail(76) = 96
    mvhd_body = struct.pack(">IIII", 0, 0, 0, timescale) + struct.pack(">I", duration_units) + (b"\x00" * 76)
    mvhd = struct.pack(">I4s", 8 + len(mvhd_body), b"mvhd") + mvhd_body
    moov = struct.pack(">I4s", 8 + len(mvhd), b"moov") + mvhd
    return ftyp + moov


def _make_webm_bytes(duration_seconds: float) -> bytes:
    # Minimal EBML header with DocType "webm" + Segment -> Info (TimecodeScale=1_000_000, Duration float64)
    doctype = b"\x42\x82" + bytes([0x84]) + b"webm"
    ebml_header = b"\x1a\x45\xdf\xa3" + bytes([0x80 | len(doctype)]) + doctype
    dur_elem = b"\x44\x89" + bytes([0x88]) + struct.pack(">d", float(duration_seconds * 1000.0))
    ts_elem = b"\x2a\xd7\xb1" + bytes([0x83]) + (1_000_000).to_bytes(3, "big")
    info_body = ts_elem + dur_elem
    info_elem = b"\x15\x49\xa9\x66" + bytes([0x80 | len(info_body)]) + info_body
    seg_elem = b"\x18\x53\x80\x67" + bytes([0x80 | len(info_elem)]) + info_elem
    return ebml_header + seg_elem


class FakeSupabaseBackend:
    """In-memory fake Supabase Storage server answering httpx AsyncClient requests."""

    def __init__(self, *, fail_on_upload: bool = False) -> None:
        self.objects: dict[str, tuple[bytes, str]] = {}
        self.deleted_paths: list[str] = []
        self.fail_on_upload = fail_on_upload

    def make_client(self) -> httpx.AsyncClient:
        async def _handler(request: httpx.Request) -> httpx.Response:
            path = request.url.path
            if request.headers.get("apikey") != "sb_secret_mock_only" or "authorization" in request.headers:
                return httpx.Response(401, json={"error": "unauthorized"})

            sign_prefix = "/storage/v1/object/sign/grievance-evidence/"
            obj_prefix = "/storage/v1/object/grievance-evidence/"

            if request.method == "POST" and path.startswith(sign_prefix):
                obj_path = path[len(sign_prefix):]
                return httpx.Response(
                    200,
                    json={"signedURL": f"/object/sign/grievance-evidence/{obj_path}?token=short-ttl-tok"},
                )

            if request.method == "POST" and path.startswith(obj_prefix):
                if self.fail_on_upload:
                    return httpx.Response(500, json={"error": "simulated storage outage"})
                obj_path = path[len(obj_prefix):]
                raw = request.content
                self.objects[obj_path] = (raw, request.headers.get("content-type", "application/octet-stream"))
                return httpx.Response(200, json={"Key": f"grievance-evidence/{obj_path}"})

            if request.method == "GET" and path.startswith(obj_prefix):
                obj_path = path[len(obj_prefix):]
                if obj_path not in self.objects:
                    return httpx.Response(404, json={"error": "not found"})
                raw, mime = self.objects[obj_path]
                return httpx.Response(200, content=raw, headers={"content-type": mime})

            if request.method == "DELETE" and path == "/storage/v1/object/grievance-evidence":
                body = json.loads(request.content.decode("utf-8") or "{}")
                for pref in body.get("prefixes", []):
                    self.deleted_paths.append(pref)
                    self.objects.pop(pref, None)
                return httpx.Response(200, json=[])

            return httpx.Response(404, json={"error": f"unhandled {request.method} {path}"})

        return httpx.AsyncClient(transport=httpx.MockTransport(_handler))


def test_legacy_storage_jwt_headers() -> None:
    key = "mock.service.signature"
    assert EvidenceStorageService()._auth_headers(key) == {
        "apikey": key,
        "Authorization": f"Bearer {key}",
    }


@pytest.mark.anyio
async def test_publishable_key_rejected_before_request(caplog: pytest.LogCaptureFixture) -> None:
    key = "sb_publishable_mock_only"
    service = EvidenceStorageService(
        enabled=True, supabase_url="https://mock.supabase.co", secret_key=key
    )
    with pytest.raises(EvidenceStorageUnavailableError, match="misconfigured"):
        await service.create_signed_url("complaints/test/photo.jpg")
    assert "SUPABASE_SECRET_KEY" in caplog.text
    assert key not in caplog.text


def _make_user(
    *,
    user_id: str,
    role: str,
    dept_id: str | None = None,
) -> UserPublicResponse:
    now = datetime.now(timezone.utc)
    return UserPublicResponse(
        user_id=user_id,
        email=f"{user_id.lower()}@example.gov.in",
        full_name=f"User {user_id}",
        role=role,  # type: ignore[arg-type]
        department_id=dept_id,
        department_name="Public Works Department" if dept_id == "D001" else None,
        is_active=True,
        created_at=now,
        updated_at=now,
    )


def _setup_test_context(
    *,
    supabase_enabled: bool = True,
    fail_on_upload: bool = False,
) -> tuple[Any, Settings, FakeSupabaseBackend, dict[str, UserPublicResponse | None], list[str], list[bytes]]:
    db = _build_phase14_db()
    settings = Settings(
        emailjs_enabled=False,
        auth_secret_key="test-evidence-storage-secret-key-32bytes",
        ai_image_detection_enabled=True,
        supabase_url="https://mock.supabase.co",
        supabase_secret_key="sb_secret_mock_only",
        supabase_storage_bucket="grievance-evidence",
        supabase_storage_enabled=supabase_enabled,
        evidence_signed_url_ttl_seconds=300,
    )
    fake_sb = FakeSupabaseBackend(fail_on_upload=fail_on_upload)
    ai_detect_inputs: list[bytes] = []
    ai_compare_calls: list[str] = []

    async def _mock_detect(**kwargs: Any) -> GeminiAIImageDetectionPayload:
        ai_detect_inputs.append(kwargs["image_bytes"])
        return GeminiAIImageDetectionPayload(
            verdict="no_strong_signals",
            reasoning="Natural pavement texture and lighting observed.",
        )

    async def _mock_compare(**kwargs: Any) -> GeminiImageComparisonPayload:
        ai_compare_calls.append(f"b={len(kwargs['before_images'])},a={len(kwargs['after_images'])}")
        return GeminiImageComparisonPayload(
            same_location_likelihood="high",
            apparent_fix_likelihood="high",
            reasoning="Same intersection curb visible and pothole repaired.",
        )

    gemini_client = GeminiClient(api_key="test-key", model="gemini-2.5-flash")
    gemini_client.detect_ai_generated_image = _mock_detect  # type: ignore[method-assign]
    gemini_client.compare_before_after_images = _mock_compare  # type: ignore[method-assign]

    evidence_svc = EvidenceStorageService(
        settings=settings,
        http_client=fake_sb.make_client(),
    )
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
            image_check_service=BeforeAfterImageCheckService(gemini_client=gemini_client),
            ai_image_detection_service=AIImageDetectionService(gemini_client=gemini_client),
            evidence_storage_service=evidence_svc,
        )

    async def _opt_user() -> UserPublicResponse | None:
        return active_user["user"]

    async def _cur_user() -> UserPublicResponse:
        if active_user["user"] is None:
            from fastapi import HTTPException

            raise HTTPException(status_code=401, detail="Authentication required.")
        return active_user["user"]

    app.dependency_overrides[get_database] = lambda: db
    app.dependency_overrides[get_settings] = lambda: settings
    app.dependency_overrides[get_grievance_service] = _override_service
    app.dependency_overrides[get_optional_current_user] = _opt_user
    app.dependency_overrides[get_current_user] = _cur_user
    return db, settings, fake_sb, active_user, ai_compare_calls, ai_detect_inputs


@pytest.mark.enforce_auth
@pytest.mark.anyio
async def test_hybrid_image_and_video_upload_rbac_ai_preservation_and_legacy_compat() -> None:
    db, _settings, fake_sb, active_user, ai_compare_calls, ai_detect_inputs = _setup_test_context()
    citizen_owner = _make_user(user_id="CIT-OWNER", role="citizen")
    citizen_other = _make_user(user_id="CIT-OTHER", role="citizen")
    dept_d001 = _make_user(user_id="DEP-D001", role="department_user", dept_id="D001")
    dept_d002 = _make_user(user_id="DEP-D002", role="department_user", dept_id="D002")
    officer_d001 = _make_user(user_id="OFF-D001", role="officer", dept_id="D001")
    officer_d002 = _make_user(user_id="OFF-D002", role="officer", dept_id="D002")
    admin_user = _make_user(user_id="ADM-1", role="admin")

    before_jpg = _make_valid_jpeg(b"before-pothole-photo")
    before_vid = _make_mp4_bytes(12.5)
    after_png = _make_valid_png(32, 32)
    after_webm = _make_webm_bytes(8.0)

    payload_dict = {
        "title": "Deep pothole near bus stop",
        "description": "Hazardous road damage blocking buses every morning.",
        "language": "English",
        "category_id": "C001",
        "location": {"district": "Pune", "taluka": "Haveli", "village_or_city": "Kothrud"},
    }

    try:
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://testserver") as client:
            # 1. Citizen submits multipart complaint with 1 image + 1 valid 12.5s MP4 video
            active_user["user"] = citizen_owner
            resp = await client.post(
                "/api/v1/grievances/with-evidence",
                data={"payload_json": json.dumps(payload_dict)},
                files=[
                    ("images", ("before.jpg", before_jpg, "image/jpeg")),
                    ("video", ("road_clip.mp4", before_vid, "video/mp4")),
                ],
            )
            assert resp.status_code == 201
            body = resp.json()
            gid = body["grievance_id"]
            assert body["attachments"] == []
            assert len(body["complaint_evidence"]) == 2
            img_meta = next(i for i in body["complaint_evidence"] if i["evidence_type"] == "image")
            vid_meta = next(i for i in body["complaint_evidence"] if i["evidence_type"] == "video")
            assert img_meta["storage_path"].startswith(f"complaints/{gid}/")
            assert img_meta["storage_path"].endswith(".jpg")
            assert vid_meta["storage_path"].startswith(f"complaints/{gid}/")
            assert vid_meta["storage_path"].endswith(".mp4")
            assert vid_meta["duration_seconds"] == pytest.approx(12.5, abs=0.1)
            assert "signed_url" not in json.dumps(body)
            # Only the image was sent to Gemini AI detection; video NEVER sent to Gemini.
            assert ai_detect_inputs == [before_jpg]

            # 2. Public unauthenticated tracking redacts private evidence & blocks signed URL endpoint
            active_user["user"] = None
            pub_track = await client.get(f"/api/v1/grievances/{gid}")
            assert pub_track.status_code == 200
            assert pub_track.json()["complaint_evidence"] == []
            assert (await client.get(f"/api/v1/grievances/{gid}/evidence-urls")).status_code == 401

            # 3. Signed URL RBAC enforcement
            active_user["user"] = citizen_other
            assert (await client.get(f"/api/v1/grievances/{gid}/evidence-urls")).status_code == 403
            assert (await client.get(f"/api/v1/citizen/grievances/{gid}/evidence-urls")).status_code == 403

            active_user["user"] = dept_d002
            assert (await client.get(f"/api/v1/grievances/{gid}/evidence-urls")).status_code == 403
            assert (await client.get(f"/api/v1/department/grievances/{gid}/evidence-urls")).status_code == 403

            active_user["user"] = officer_d002
            assert (await client.get(f"/api/v1/grievances/{gid}/evidence-urls")).status_code == 403

            # Owning citizen, owning department, owning officer, and admin succeed
            for auth_u, ep in (
                (citizen_owner, f"/api/v1/citizen/grievances/{gid}/evidence-urls"),
                (dept_d001, f"/api/v1/department/grievances/{gid}/evidence-urls"),
                (officer_d001, f"/api/v1/grievances/{gid}/evidence-urls"),
                (admin_user, f"/api/v1/grievances/{gid}/evidence-urls"),
            ):
                active_user["user"] = auth_u
                url_resp = await client.get(ep)
                assert url_resp.status_code == 200
                urls = url_resp.json()["items"]
                assert len(urls) == 2
                assert all("signed_url" in u and "expires_in_seconds" in u for u in urls)

            # 4. Department moves to in_review and proposes resolution with PNG + WEBM video
            active_user["user"] = dept_d001
            await client.patch(
                f"/api/v1/department/grievances/{gid}",
                json={"status": "in_review"},
            )
            prop = await client.post(
                f"/api/v1/department/grievances/{gid}/propose-resolution/with-evidence",
                data={"resolution_remarks": "Filled pothole and compacted asphalt cleanly."},
                files=[
                    ("images", ("after.png", after_png, "image/png")),
                    ("video", ("repair.webm", after_webm, "video/webm")),
                ],
            )
            assert prop.status_code == 200
            prop_body = prop.json()
            assert prop_body["status"] == "pending_citizen_confirmation"
            assert len(prop_body["resolution_evidence"]) == 2
            res_img = next(i for i in prop_body["resolution_evidence"] if i["evidence_type"] == "image")
            res_vid = next(i for i in prop_body["resolution_evidence"] if i["evidence_type"] == "video")
            assert res_img["storage_path"].startswith(f"resolutions/{gid}/1/")
            assert res_vid["storage_path"].endswith(".webm")
            # Before/After Image Comparison fetched Supabase before-image & compared ONLY images!
            assert prop_body["resolution_image_check"]["status"] == "completed"
            assert ai_compare_calls == ["b=1,a=1"]
            # AI detection ran on after image ONLY (not on WebM video)
            assert ai_detect_inputs == [before_jpg, after_png]

            # Officer inspection returns AI image detection for Supabase-backed images (excludes videos)
            active_user["user"] = officer_d001
            det = await client.get(f"/api/v1/grievances/{gid}/image-detection")
            assert det.status_code == 200
            assert len(det.json()["complaint_images"]) == 1
            assert det.json()["complaint_images"][0]["status"] == "completed"
            assert len(det.json()["resolution_images"]) == 1
            assert det.json()["resolution_images"][0]["status"] == "completed"

            # Citizen retains confirm/dispute authority
            active_user["user"] = citizen_owner
            confirm = await client.post(f"/api/v1/citizen/grievances/{gid}/confirm-resolution")
            assert confirm.status_code == 200
            assert confirm.json()["status"] == "closed"

            # 5. Legacy Base64 JSON upload remains 100% compatible
            legacy_b64 = base64.b64encode(before_jpg).decode("ascii")
            legacy_resp = await client.post(
                "/api/v1/grievances",
                json={
                    **payload_dict,
                    "title": "Legacy Base64 photo grievance",
                    "attachments": [
                        {
                            "id": "leg-1",
                            "filename": "legacy.jpg",
                            "mime_type": "image/jpeg",
                            "data_base64": legacy_b64,
                            "size_bytes": len(before_jpg),
                        }
                    ],
                },
            )
            assert legacy_resp.status_code == 201
            assert len(legacy_resp.json()["attachments"]) == 1
            assert legacy_resp.json()["complaint_evidence"] == []
    finally:
        app.dependency_overrides.clear()


@pytest.mark.enforce_auth
@pytest.mark.anyio
async def test_validation_rejections_and_cleanup_on_storage_and_db_failures() -> None:
    db, _settings, fake_sb, active_user, _, _ = _setup_test_context()
    citizen = _make_user(user_id="CIT-VAL", role="citizen")
    active_user["user"] = citizen

    payload_json = json.dumps(
        {
            "title": "Validation test grievance",
            "description": "Testing file format, size, duration, and cleanup guards.",
            "language": "English",
            "category_id": "C001",
            "location": {"district": "Pune", "taluka": "Haveli", "village_or_city": "Kothrud"},
        }
    )

    try:
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://testserver") as client:
            # 1. Invalid spoofed image header -> 415
            bad_img = await client.post(
                "/api/v1/grievances/with-evidence",
                data={"payload_json": payload_json},
                files=[("images", ("fake.jpg", b"<html>not-jpeg</html>", "image/jpeg"))],
            )
            assert bad_img.status_code == 415
            assert len(fake_sb.objects) == 0

            # 2. Unsupported MIME type -> 415
            bad_mime = await client.post(
                "/api/v1/grievances/with-evidence",
                data={"payload_json": payload_json},
                files=[("video", ("script.exe", b"MZ\x90\x00", "application/x-msdownload"))],
            )
            assert bad_mime.status_code == 415

            # 3. Video duration > 30 seconds -> 422
            long_mp4 = _make_mp4_bytes(35.0)
            too_long = await client.post(
                "/api/v1/grievances/with-evidence",
                data={"payload_json": payload_json},
                files=[("video", ("long.mp4", long_mp4, "video/mp4"))],
            )
            assert too_long.status_code == 422
            assert len(fake_sb.objects) == 0

            # 4. Oversized video (> 20 MB) -> 413
            oversized_vid = _make_mp4_bytes(5.0) + (b"\x00" * (MAX_VIDEO_EVIDENCE_BYTES + 100))
            too_big = await client.post(
                "/api/v1/grievances/with-evidence",
                data={"payload_json": payload_json},
                files=[("video", ("huge.mp4", oversized_vid, "video/mp4"))],
            )
            assert too_big.status_code == 413
            assert len(fake_sb.objects) == 0

            # 5. Duplicate image upload in same submission -> 409 and 0 stored objects
            valid_jpg = _make_valid_jpeg(b"same-bytes")
            dup_resp = await client.post(
                "/api/v1/grievances/with-evidence",
                data={"payload_json": payload_json},
                files=[
                    ("images", ("a.jpg", valid_jpg, "image/jpeg")),
                    ("images", ("b.jpg", valid_jpg, "image/jpeg")),
                ],
            )
            assert dup_resp.status_code == 409
            assert len(fake_sb.objects) == 0

            # 6. > 3 images -> 400
            too_many_imgs = await client.post(
                "/api/v1/grievances/with-evidence",
                data={"payload_json": payload_json},
                files=[
                    ("images", (f"{i}.jpg", _make_valid_jpeg(f"p-{i}".encode()), "image/jpeg"))
                    for i in range(4)
                ],
            )
            assert too_many_imgs.status_code == 400

            # 7. DB write failure after Supabase upload -> rolls back & deletes uploaded Supabase objects
            async def _failing_create(_doc: dict[str, Any]) -> dict[str, Any]:
                raise RuntimeError("Simulated MongoDB write failure")

            griev_col = db["grievances"]
            orig_insert = griev_col.insert_one

            async def _broken_insert(_doc: dict[str, Any]) -> Any:
                raise RuntimeError("Simulated DB error")

            griev_col.insert_one = _broken_insert
            with pytest.raises(RuntimeError):
                await client.post(
                    "/api/v1/grievances/with-evidence",
                    data={"payload_json": payload_json},
                    files=[("images", ("cleanup.jpg", _make_valid_jpeg(b"cleanup-test"), "image/jpeg"))],
                )
            griev_col.insert_one = orig_insert
            assert len(fake_sb.objects) == 0
            assert len(fake_sb.deleted_paths) == 1
    finally:
        app.dependency_overrides.clear()

    # 8. Supabase outage on upload -> cleans up partial uploads & returns 503 without persisting grievance
    db2, _s2, fake_sb2, active_user2, _, _ = _setup_test_context(fail_on_upload=True)
    active_user2["user"] = citizen
    try:
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://testserver") as client:
            outage = await client.post(
                "/api/v1/grievances/with-evidence",
                data={"payload_json": payload_json},
                files=[("images", ("outage.jpg", _make_valid_jpeg(b"outage-img"), "image/jpeg"))],
            )
            assert outage.status_code == 503
            assert len(db2["grievances"]._docs) == 0
    finally:
        app.dependency_overrides.clear()
