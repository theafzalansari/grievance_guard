from __future__ import annotations

import asyncio
import base64
import hashlib
import io
from datetime import datetime, timedelta, timezone
from types import SimpleNamespace

import pytest
from fastapi import FastAPI
from httpx import ASGITransport, AsyncClient
from PIL import Image, ImageDraw
from PIL.TiffImagePlugin import IFDRational

from app.api.auth_deps import get_current_user  # noqa: E402
from app.api.grievances import get_grievance_service, router as grievances_router  # noqa: E402
from app.database.client import get_database  # noqa: E402
from app.models.grievance import GrievanceAttachment  # noqa: E402
from app.services.evidence_integrity_service import (  # noqa: E402
    CaptureSource,
    EvidenceImageError,
    EvidenceIntegrityService,
)
from app.services.evidence_storage_service import EvidenceValidationError  # noqa: E402
from app.services.grievance_service import GrievanceService  # noqa: E402

IST = timezone(timedelta(hours=5, minutes=30))
SERVER_RECEIVED_AT = datetime(2026, 12, 30, 12, 0, tzinfo=timezone.utc)


def make_image(
    *,
    fmt: str = "JPEG",
    size: tuple[int, int] = (640, 480),
    captured_at: datetime | None = None,
    modified_at: datetime | None = None,
    offset_time_original: str | None = None,
    software: str | None = None,
    camera: bool = True,
    camera_settings: bool = True,
    draw_scene: bool = False,
) -> bytes:
    image = Image.new("RGB", size, (32, 96, 160))
    if draw_scene:
        draw = ImageDraw.Draw(image)
        draw.rectangle(
            (size[0] // 4, size[1] // 4, size[0] * 3 // 4, size[1] * 3 // 4),
            fill="orange",
        )
        draw.ellipse(
            (size[0] // 3, size[1] // 3, size[0] * 2 // 3, size[1] * 2 // 3),
            fill="navy",
        )
    exif = Image.Exif()
    if camera:
        exif[271] = "Example Camera Maker"
        exif[272] = "Example Camera Model"
    if modified_at:
        exif[306] = modified_at.strftime("%Y:%m:%d %H:%M:%S")
    if software:
        exif[305] = software
    sub_ifd: dict[int, object] = {}
    if captured_at:
        local_dt = captured_at.astimezone(IST) if captured_at.tzinfo else captured_at
        sub_ifd[36867] = local_dt.strftime("%Y:%m:%d %H:%M:%S")
        sub_ifd[36868] = local_dt.strftime("%Y:%m:%d %H:%M:%S")
    if offset_time_original:
        sub_ifd[36881] = offset_time_original
    if camera_settings:
        sub_ifd[33434] = IFDRational(1, 120)
        sub_ifd[33437] = IFDRational(18, 10)
        sub_ifd[34855] = 100
        sub_ifd[37386] = IFDRational(26, 10)
    if sub_ifd:
        exif[0x8769] = sub_ifd
    output = io.BytesIO()
    image.save(output, format=fmt, exif=exif)
    return output.getvalue()


def inspect(
    image_bytes: bytes,
    filename: str = "upload.jpg",
    *,
    service: EvidenceIntegrityService | None = None,
    capture_source: CaptureSource = "gallery_upload",
    previous_phashes: tuple[str, ...] = (),
    is_duplicate: bool = False,
) -> dict[str, object]:
    return (service or EvidenceIntegrityService()).inspect_image(
        image_bytes,
        filename=filename,
        sha256="a" * 64,
        capture_source=capture_source,
        server_received_at=SERVER_RECEIVED_AT,
        previously_stored_phashes=previous_phashes,
        is_duplicate=is_duplicate,
    )


def _assert_no_guessed_labels(report: dict[str, object]) -> None:
    text = str(report["reasons"]).lower()
    for banned in ("whatsapp", "screenshot", "downloaded"):
        assert banned not in text


def test_fresh_real_camera_jpeg_is_verified_camera() -> None:
    capture_time = SERVER_RECEIVED_AT - timedelta(hours=1)
    report = inspect(
        make_image(captured_at=capture_time, modified_at=capture_time),
        "fresh-camera.jpg",
        capture_source="live_camera",
    )

    assert report["status"] == "verified_camera"
    assert report["is_real_camera"] is True
    assert report["captured_at"] == capture_time.isoformat()
    assert report["uploaded_at"] == SERVER_RECEIVED_AT.isoformat()
    assert report["camera_make"] == "Example Camera Maker"
    assert report["camera_model"] == "Example Camera Model"
    assert report["is_duplicate"] is False
    assert all(report["checks"].values())
    assert report["reasons"] == []


def test_oppo_null_padded_exif_and_subifd_are_verified() -> None:
    image = Image.new("RGB", (640, 480), (32, 96, 160))
    exif = Image.Exif()
    exif[271] = "OPPO\x00\x00"
    exif[272] = "OPPO A5 5G\x00\x00"
    exif[305] = "MediaTek Camera Application\x00\x00"
    exif[306] = "2026:12:31 03:39:46\x00\x00"
    exif[0x8769] = {
        33434: IFDRational(1, 120),
        33437: IFDRational(18, 10),
        34855: 100,
        37386: IFDRational(26, 10),
        36867: "2026:12:31 03:39:46\x00\x00",
        36868: "2026:12:31 03:39:46\x00\x00",
        36881: "+05:30\x00\x00",
    }
    output = io.BytesIO()
    image.save(output, format="JPEG", exif=exif)

    report = EvidenceIntegrityService(local_timezone=IST).inspect_image(
        output.getvalue(),
        filename="wetwsf.jpg",
        sha256="f" * 64,
        server_received_at=datetime(2026, 12, 30, 22, 10, tzinfo=timezone.utc),
    )

    assert report["status"] == "verified_camera"
    assert report["is_real_camera"] is True
    assert report["camera_make"] == "OPPO"
    assert report["camera_model"] == "OPPO A5 5G"
    assert report["captured_at"] == "2026-12-30T22:09:46+00:00"


def test_ist_naive_and_offset_camera_timestamps_are_verified() -> None:
    # Uploaded at 03:30:26 IST = 22:00:26 UTC (prev day)
    uploaded_utc = datetime(2026, 12, 30, 22, 0, 26, tzinfo=timezone.utc)
    captured_ist = datetime(2026, 12, 31, 3, 29, 49, tzinfo=IST)

    service = EvidenceIntegrityService(local_timezone=IST)

    naive_report = service.inspect_image(
        make_image(captured_at=captured_ist, camera_settings=True),
        filename="ist-naive.jpg",
        sha256="b" * 64,
        server_received_at=uploaded_utc,
    )
    assert naive_report["status"] == "verified_camera"
    assert naive_report["is_real_camera"] is True
    assert naive_report["checks"]["within_age_limit"] is True
    assert naive_report["captured_at"] == captured_ist.astimezone(timezone.utc).isoformat()

    offset_report = service.inspect_image(
        make_image(
            captured_at=captured_ist,
            offset_time_original="+05:30",
            camera_settings=False,  # Make + Model + SubIFD DateTimeOriginal still passes
        ),
        filename="ist-offset.jpg",
        sha256="c" * 64,
        server_received_at=uploaded_utc,
    )
    assert offset_report["status"] == "verified_camera"
    assert offset_report["is_real_camera"] is True
    assert offset_report["captured_at"] == naive_report["captured_at"]

    stale_ist = uploaded_utc.astimezone(IST) - timedelta(days=5, seconds=1)
    stale_report = service.inspect_image(
        make_image(captured_at=stale_ist),
        filename="ist-stale.jpg",
        sha256="d" * 64,
        server_received_at=uploaded_utc,
    )
    assert stale_report["status"] == "rejected"
    assert "Photo was captured more than 5 days ago." in stale_report["reasons"]

    future_ist = uploaded_utc.astimezone(IST) + timedelta(minutes=30)
    future_report = service.inspect_image(
        make_image(captured_at=future_ist),
        filename="ist-future.jpg",
        sha256="e" * 64,
        server_received_at=uploaded_utc,
    )
    assert future_report["status"] == "rejected"
    assert "Photo timestamp is in the future." in future_report["reasons"]


def test_stripped_exif_jpeg_and_png_are_rejected_without_guessing_source() -> None:
    for fmt, name in (("JPEG", "random_123.jpg"), ("PNG", "random_456.png")):
        report = inspect(
            make_image(fmt=fmt, camera=False, camera_settings=False),
            name,
        )
        assert report["status"] == "rejected"
        assert report["is_real_camera"] is False
        assert report["captured_at"] is None
        assert report["uploaded_at"] == SERVER_RECEIVED_AT.isoformat()
        assert report["checks"]["has_capture_time"] is False
        assert report["checks"]["has_camera_make_model"] is False
        assert "Original camera capture time is missing." in report["reasons"]
        assert "Camera details (device make/model or exposure settings) are missing." in report["reasons"]
        _assert_no_guessed_labels(report)


def test_camera_jpeg_with_editing_software_is_rejected() -> None:
    capture_time = SERVER_RECEIVED_AT - timedelta(hours=1)
    report = inspect(
        make_image(
            captured_at=capture_time,
            modified_at=capture_time,
            software="Adobe Photoshop",
        ),
        "edited.jpg",
    )
    assert report["status"] == "rejected"
    assert report["is_real_camera"] is False
    assert report["checks"]["no_editing_software"] is False
    assert "Photo appears edited or re-saved with image software." in report["reasons"]
    _assert_no_guessed_labels(report)


def test_stale_camera_jpeg_and_future_timestamp_are_rejected() -> None:
    # Check the unrounded UTC delta at both sides of the inclusive limit.
    for age in (timedelta(hours=6), timedelta(days=5)):
        allowed = inspect(make_image(captured_at=SERVER_RECEIVED_AT - age))
        assert allowed["max_age_hours"] == 120
        assert allowed["checks"]["within_age_limit"] is True
        assert allowed["status"] == "verified_camera"

    stale_time = SERVER_RECEIVED_AT - timedelta(days=5, seconds=1)
    stale_bytes = make_image(captured_at=stale_time, modified_at=stale_time)
    report = inspect(stale_bytes, "old-camera.jpg")
    assert report["status"] == "rejected"
    assert report["is_real_camera"] is False
    assert report["checks"]["within_age_limit"] is False
    assert "Photo was captured more than 5 days ago." in report["reasons"]
    _assert_no_guessed_labels(report)

    strict = EvidenceIntegrityService(strict_reject_stale=True)
    with pytest.raises(EvidenceImageError, match="5 days"):
        inspect(stale_bytes, "old-camera.jpg", service=strict)

    future_time = SERVER_RECEIVED_AT + timedelta(minutes=20)
    future_report = inspect(make_image(captured_at=future_time), "future.jpg")
    assert future_report["status"] == "rejected"
    assert future_report["checks"]["within_age_limit"] is False
    assert "Photo timestamp is in the future." in future_report["reasons"]


def test_reused_sha256_or_phash_photo_is_rejected_as_duplicate() -> None:
    capture_time = SERVER_RECEIVED_AT - timedelta(hours=1)
    fresh_bytes = make_image(captured_at=capture_time, modified_at=capture_time, draw_scene=True)

    sha_report = inspect(fresh_bytes, "dup.jpg", is_duplicate=True)
    assert sha_report["status"] == "rejected"
    assert sha_report["is_real_camera"] is False
    assert sha_report["is_duplicate"] is True
    assert sha_report["checks"]["not_duplicate"] is False
    assert "This image has already been uploaded before." in sha_report["reasons"]

    prior = inspect(fresh_bytes, "orig.jpg")
    phash_report = inspect(
        fresh_bytes,
        "reupload.jpg",
        previous_phashes=(str(prior["phash"]),),
    )
    assert phash_report["is_duplicate"] is True
    assert phash_report["status"] == "rejected"


def test_legacy_base64_attachments_are_stamped_and_strict_mode_rejects_stale() -> None:
    received_at = datetime.now(timezone.utc)
    fresh_bytes = make_image(
        captured_at=received_at - timedelta(hours=1),
        modified_at=received_at - timedelta(hours=1),
    )
    attachment = GrievanceAttachment(
        id="fresh",
        filename="fresh-camera.jpg",
        mime_type="image/jpeg",
        data_base64=base64.b64encode(fresh_bytes).decode("ascii"),
        size_bytes=len(fresh_bytes),
    )
    service = object.__new__(GrievanceService)
    service._evidence_integrity = EvidenceIntegrityService()
    service._repository = SimpleNamespace(_collection=None)

    inspected = asyncio.run(service._inspect_legacy_attachments([attachment]))
    assert inspected[0].integrity_report is not None
    assert inspected[0].integrity_report["status"] == "verified_camera"
    assert inspected[0].integrity_report["sha256"] == hashlib.sha256(fresh_bytes).hexdigest()

    stale_bytes = make_image(
        captured_at=received_at - timedelta(days=5, seconds=1),
        modified_at=received_at - timedelta(days=5, seconds=1),
    )
    stale = attachment.model_copy(
        update={
            "filename": "stale-camera.jpg",
            "data_base64": base64.b64encode(stale_bytes).decode("ascii"),
            "size_bytes": len(stale_bytes),
        }
    )
    service._evidence_integrity = EvidenceIntegrityService(strict_reject_stale=True)
    with pytest.raises(EvidenceValidationError) as error:
        asyncio.run(service._inspect_legacy_attachments([stale]))
    assert error.value.status_code == 422


class _EmptyAsyncCursor:
    def limit(self, _count: int) -> "_EmptyAsyncCursor":
        return self

    async def __aiter__(self):
        if False:
            yield {}


class _PrecheckCollection:
    def __init__(self, *, duplicate: bool = False) -> None:
        self.duplicate = duplicate
        self.lookup_count = 0

    def find(self, _query: dict[str, object], _projection: dict[str, int]) -> _EmptyAsyncCursor:
        return _EmptyAsyncCursor()

    async def find_one(
        self,
        _query: dict[str, object],
        _projection: dict[str, int],
    ) -> dict[str, str] | None:
        self.lookup_count += 1
        return {"_id": "existing"} if self.duplicate else None


def _precheck_service(*, duplicate: bool = False, strict: bool = False) -> GrievanceService:
    service = object.__new__(GrievanceService)
    service._evidence_integrity = EvidenceIntegrityService(strict_reject_stale=strict)
    service._repository = SimpleNamespace(
        _collection=_PrecheckCollection(duplicate=duplicate),
    )
    return service


@pytest.mark.anyio
async def test_precheck_skips_perceptual_hash_but_checks_exact_duplicates(monkeypatch):
    from unittest.mock import AsyncMock
    from app.services import evidence_integrity_service as integrity

    service = _precheck_service()
    photo = make_image(captured_at=datetime.now(timezone.utc) - timedelta(minutes=1))
    lookup = AsyncMock(return_value=True)
    monkeypatch.setattr(service, "_is_duplicate_evidence_sha256", lookup)
    monkeypatch.setattr(integrity, "_image_phash", lambda _: pytest.fail("unexpected perceptual hash"))
    result = await service.precheck_evidence(photo, filename="camera.jpg")
    lookup.assert_awaited_once_with(hashlib.sha256(photo).hexdigest())
    assert result["is_duplicate"] and result["status"] == "rejected"
    assert result["checks"]["has_capture_time"]


@pytest.mark.anyio
async def test_precheck_endpoint_requires_auth_and_returns_strict_schema() -> None:
    app = FastAPI()
    app.include_router(grievances_router, prefix="/api/v1")
    service = _precheck_service()
    app.dependency_overrides[get_database] = lambda: None
    app.dependency_overrides[get_grievance_service] = lambda: service

    captured = datetime.now(timezone.utc) - timedelta(days=4)
    image_bytes = make_image(captured_at=captured, modified_at=captured)
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        unauthorized = await client.post(
            "/api/v1/grievances/evidence/precheck",
            files={"file": ("fresh.jpg", image_bytes, "image/jpeg")},
        )
        assert unauthorized.status_code == 401

        async def authenticated_user() -> object:
            return object()

        app.dependency_overrides[get_current_user] = authenticated_user
        response = await client.post(
            "/api/v1/grievances/evidence/precheck",
            files={"file": ("fresh.jpg", image_bytes, "image/jpeg")},
        )
        recent_capture = datetime.now(timezone.utc) - timedelta(minutes=1)
        large_image = make_image(captured_at=recent_capture, modified_at=recent_capture)
        large_image += bytes(2_500_000 - len(large_image))
        large_response = await client.post(
            "/api/v1/grievances/evidence/precheck",
            files={"file": ("large-camera.jpg", large_image, "image/jpeg")},
        )
        oversized_image = make_image(captured_at=recent_capture, modified_at=recent_capture)
        oversized_image += bytes(5 * 1024 * 1024 + 1 - len(oversized_image))
        oversized_response = await client.post(
            "/api/v1/grievances/evidence/precheck",
            files={"file": ("oversized-camera.jpg", oversized_image, "image/jpeg")},
        )

    app.dependency_overrides.clear()
    assert response.status_code == 200
    body = response.json()
    assert body["status"] == "verified_camera"
    assert body["is_real_camera"] is True
    assert body["captured_at"] is not None
    assert body["uploaded_at"] is not None
    assert body["is_duplicate"] is False
    assert all(body["checks"].values())
    assert body["reasons"] == []
    assert large_response.status_code == 200
    assert large_response.json()["status"] == "verified_camera"
    assert large_response.json()["is_real_camera"] is True
    assert oversized_response.status_code == 200
    assert oversized_response.json()["status"] == "rejected"
    assert oversized_response.json()["reasons"] == [
        "Choose an image between 1 byte and 5 MB."
    ]
