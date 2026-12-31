"""Reusable Supabase Storage service for bounded, validated image & video evidence."""

from __future__ import annotations

import asyncio
import hashlib
import json
import logging
import re
import shutil
import struct
import tempfile
import uuid
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, BinaryIO, Literal

import httpx
from fastapi import UploadFile

from app.core.config import Settings
from app.models.grievance import (
    MAX_EVIDENCE_IMAGE_BYTES,
    MAX_VIDEO_DURATION_SECONDS,
    MAX_VIDEO_EVIDENCE_BYTES,
    EvidenceMediaItem,
    EvidenceMediaType,
    EvidenceMimeType,
)

logger = logging.getLogger(__name__)

MAX_IMAGES_PER_SUBMISSION = 3
MAX_VIDEOS_PER_SUBMISSION = 1
STREAM_CHUNK_SIZE = 64 * 1024
SPOOL_MEMORY_LIMIT = 1024 * 1024

IMAGE_MIME_EXTENSIONS: dict[str, str] = {
    "image/jpeg": "jpg",
    "image/png": "png",
    "image/webp": "webp",
}
VIDEO_MIME_EXTENSIONS: dict[str, str] = {
    "video/mp4": "mp4",
    "video/webm": "webm",
    "video/quicktime": "mov",
}
ALLOWED_MIME_EXTENSIONS: dict[str, str] = {
    **IMAGE_MIME_EXTENSIONS,
    **VIDEO_MIME_EXTENSIONS,
}
_SAFE_SEGMENT_RE = re.compile(r"^[A-Za-z0-9_-]{1,64}$")
_MP4_COMPATIBLE_BRANDS = frozenset(
    {"isom", "iso2", "iso5", "iso6", "mp41", "mp42", "avc1", "M4V ", "M4A ", "f4v "}
)


class EvidenceValidationError(ValueError):
    """Raised when an uploaded image or video fails format, size, or duration checks."""

    def __init__(self, message: str, *, status_code: int = 400) -> None:
        super().__init__(message)
        self.status_code = status_code


class EvidenceStorageUnavailableError(RuntimeError):
    """Raised when Supabase Storage is disabled, unconfigured, or returns an upstream failure."""


@dataclass
class PreparedEvidenceFile:
    """Validated, spooled media ready for Supabase upload and optional backend AI image use."""

    evidence_id: str
    storage_path: str
    original_filename: str
    mime_type: EvidenceMimeType
    size_bytes: int
    evidence_type: EvidenceMediaType
    duration_seconds: float | None
    sha256: str
    spool: Any

    def read_image_bytes(self) -> bytes:
        """Read bounded image bytes for integrity verification and transient processing."""
        if self.evidence_type != "image":
            raise ValueError("Only image evidence bytes may be read for AI evaluation.")
        self.spool.seek(0)
        return bytes(self.spool.read(MAX_EVIDENCE_IMAGE_BYTES + 1))

    def close(self) -> None:
        try:
            self.spool.close()
        except Exception:
            pass


def sanitize_evidence_filename(filename: str | None) -> str:
    """Sanitize uploaded filename while keeping only safe basename characters."""
    raw = str(filename or "").replace("\\", "/").rsplit("/", 1)[-1]
    cleaned = re.sub(r"[\x00-\x1f\x7f]", "", raw).strip().strip(".")
    return (cleaned or "evidence")[:120]


def validate_object_segment(segment: str | int) -> str:
    cleaned = str(segment).strip()
    if not _SAFE_SEGMENT_RE.match(cleaned):
        raise EvidenceValidationError("Invalid identifier for evidence storage path.")
    return cleaned


def build_complaint_object_path(grievance_id: str, extension: str) -> str:
    safe_gid = validate_object_segment(grievance_id)
    ext = extension.lower().lstrip(".")
    return f"complaints/{safe_gid}/{uuid.uuid4().hex}.{ext}"


def build_resolution_object_path(grievance_id: str, attempt: int, extension: str) -> str:
    safe_gid = validate_object_segment(grievance_id)
    if attempt < 1:
        raise EvidenceValidationError("Resolution attempt number must be >= 1.")
    ext = extension.lower().lstrip(".")
    return f"resolutions/{safe_gid}/{int(attempt)}/{uuid.uuid4().hex}.{ext}"


def _read_exact_at(fh: BinaryIO, offset: int, size: int) -> bytes:
    fh.seek(offset)
    return fh.read(size)


def _validate_image_stream(fh: BinaryIO, mime_type: str, size_bytes: int) -> None:
    if size_bytes <= 0 or size_bytes > MAX_EVIDENCE_IMAGE_BYTES:
        raise EvidenceValidationError(
            "Image size must be between 1 byte and 5 MB.",
            status_code=413,
        )
    header = _read_exact_at(fh, 0, 32)
    if mime_type == "image/jpeg":
        if not header.startswith(b"\xff\xd8\xff") or size_bytes < 16:
            raise EvidenceValidationError("Invalid JPEG image signature.", status_code=415)
        return
    if mime_type == "image/png":
        if not header.startswith(b"\x89PNG\r\n\x1a\n") or len(header) < 24 or header[12:16] != b"IHDR":
            raise EvidenceValidationError("Invalid PNG image signature.", status_code=415)
        width, height = struct.unpack(">II", header[16:24])
        if width == 0 or height == 0:
            raise EvidenceValidationError("Corrupted PNG dimensions.", status_code=422)
        return
    if mime_type == "image/webp":
        if len(header) < 16 or header[:4] != b"RIFF" or header[8:12] != b"WEBP":
            raise EvidenceValidationError("Invalid WEBP image signature.", status_code=415)
        return
    raise EvidenceValidationError("Unsupported image format.", status_code=415)


def _probe_mp4_mov_duration(fh: BinaryIO, file_size: int, mime_type: str) -> float:
    """Safely parse ISO BMFF (MP4 / QuickTime MOV) boxes and extract mvhd duration."""
    if file_size < 16:
        raise EvidenceValidationError("Malformed or empty video container.", status_code=422)

    offset = 0
    saw_ftyp = False
    moov_duration: float | None = None
    boxes_visited = 0

    while offset + 8 <= file_size and boxes_visited < 256:
        boxes_visited += 1
        hdr = _read_exact_at(fh, offset, 8)
        if len(hdr) < 8:
            break
        box_size, box_type_raw = struct.unpack(">I4s", hdr)
        header_len = 8
        if box_size == 1:
            ext_hdr = _read_exact_at(fh, offset + 8, 8)
            if len(ext_hdr) < 8:
                break
            box_size = struct.unpack(">Q", ext_hdr)[0]
            header_len = 16
        elif box_size == 0:
            box_size = file_size - offset

        if box_size < header_len or offset + box_size > file_size:
            raise EvidenceValidationError("Corrupted MP4/MOV container box bounds.", status_code=422)

        box_type = box_type_raw.decode("latin-1", errors="replace")
        if box_type == "ftyp":
            saw_ftyp = True
            ftyp_payload = _read_exact_at(fh, offset + header_len, min(64, box_size - header_len))
            if len(ftyp_payload) < 8:
                raise EvidenceValidationError("Invalid ftyp box in video file.", status_code=415)
            major_brand = ftyp_payload[:4].decode("latin-1", errors="replace")
            brands = {major_brand}
            for pos in range(8, len(ftyp_payload) - 3, 4):
                brands.add(ftyp_payload[pos : pos + 4].decode("latin-1", errors="replace"))
            if mime_type == "video/mp4" and not (brands & _MP4_COMPATIBLE_BRANDS):
                raise EvidenceValidationError(
                    "Uploaded file header does not match MP4 format.",
                    status_code=415,
                )
            if mime_type == "video/quicktime" and "qt  " not in brands and not (brands & _MP4_COMPATIBLE_BRANDS):
                raise EvidenceValidationError(
                    "Uploaded file header does not match MOV/QuickTime format.",
                    status_code=415,
                )

        if box_type == "moov":
            moov_duration = _parse_moov_mvhd(fh, offset + header_len, offset + box_size)
            break

        offset += box_size

    if not saw_ftyp:
        raise EvidenceValidationError("Invalid MP4/MOV file signature.", status_code=415)
    if moov_duration is None or moov_duration <= 0.0:
        raise EvidenceValidationError("Video metadata (duration) could not be verified.", status_code=422)
    return round(moov_duration, 3)


def _parse_moov_mvhd(fh: BinaryIO, start: int, end: int) -> float | None:
    pos = start
    visited = 0
    while pos + 8 <= end and visited < 128:
        visited += 1
        hdr = _read_exact_at(fh, pos, 8)
        if len(hdr) < 8:
            break
        sub_size, sub_type_raw = struct.unpack(">I4s", hdr)
        hdr_len = 8
        if sub_size == 1:
            ext = _read_exact_at(fh, pos + 8, 8)
            if len(ext) < 8:
                break
            sub_size = struct.unpack(">Q", ext)[0]
            hdr_len = 16
        elif sub_size == 0:
            sub_size = end - pos
        if sub_size < hdr_len or pos + sub_size > end:
            break
        if sub_type_raw == b"mvhd":
            payload = _read_exact_at(fh, pos + hdr_len, min(40, sub_size - hdr_len))
            if len(payload) < 20:
                return None
            version = payload[0]
            if version == 0 and len(payload) >= 20:
                timescale, duration = struct.unpack(">II", payload[12:20])
            elif version == 1 and len(payload) >= 32:
                timescale, duration = struct.unpack(">IQ", payload[20:32])
            else:
                return None
            if timescale == 0:
                return None
            return float(duration) / float(timescale)
        pos += sub_size
    return None


def _read_ebml_vint(buf: bytes, offset: int, *, keep_marker: bool) -> tuple[int, int] | None:
    if offset >= len(buf):
        return None
    first = buf[offset]
    if first == 0:
        return None
    mask = 0x80
    length = 1
    while length <= 8 and not (first & mask):
        mask >>= 1
        length += 1
    if length > 8 or offset + length > len(buf):
        return None
    val = first if keep_marker else (first & ~mask)
    for idx in range(1, length):
        val = (val << 8) | buf[offset + idx]
    return val, offset + length


def _probe_webm_duration(fh: BinaryIO, file_size: int) -> float:
    """Safely parse EBML header + Segment/Info duration from a WebM file."""
    if file_size < 16:
        raise EvidenceValidationError("Malformed or empty WebM video.", status_code=422)
    buf = _read_exact_at(fh, 0, min(file_size, 512 * 1024))
    if not buf.startswith(b"\x1a\x45\xdf\xa3"):
        raise EvidenceValidationError("Invalid WebM file signature.", status_code=415)

    # Parse EBML header element
    pos = 0
    ebml_id = _read_ebml_vint(buf, pos, keep_marker=True)
    if not ebml_id or ebml_id[0] != 0x1A45DFA3:
        raise EvidenceValidationError("Invalid WebM EBML header.", status_code=415)
    ebml_size = _read_ebml_vint(buf, ebml_id[1], keep_marker=False)
    if not ebml_size:
        raise EvidenceValidationError("Malformed WebM header size.", status_code=422)
    ebml_end = min(len(buf), ebml_size[1] + ebml_size[0])
    # Check DocType if present (0x4282)
    scan = ebml_size[1]
    while scan < ebml_end:
        eid = _read_ebml_vint(buf, scan, keep_marker=True)
        if not eid:
            break
        esz = _read_ebml_vint(buf, eid[1], keep_marker=False)
        if not esz:
            break
        data_start, data_end = esz[1], min(ebml_end, esz[1] + esz[0])
        if eid[0] == 0x4282:
            doc_type = buf[data_start:data_end].rstrip(b"\x00").decode("ascii", errors="ignore").lower()
            if doc_type and doc_type != "webm":
                raise EvidenceValidationError(
                    "Uploaded Matroska stream is not a valid WebM video.",
                    status_code=415,
                )
        scan = data_end

    # Scan top-level Segment (0x18538067) -> Info (0x1549A966)
    pos = ebml_end
    timecode_scale = 1_000_000
    duration_units: float | None = None
    elements = 0
    while pos < len(buf) and elements < 64:
        elements += 1
        elem_id = _read_ebml_vint(buf, pos, keep_marker=True)
        if not elem_id:
            break
        elem_size = _read_ebml_vint(buf, elem_id[1], keep_marker=False)
        if not elem_size:
            break
        body_start = elem_size[1]
        if elem_id[0] == 0x18538067:
            # Segment child scan for Info (0x1549A966)
            seg_end = min(len(buf), body_start + elem_size[0]) if elem_size[0] < 0xFFFFFFFFFFFFFF else len(buf)
            sub = body_start
            sub_count = 0
            while sub < seg_end and sub_count < 64:
                sub_count += 1
                cid = _read_ebml_vint(buf, sub, keep_marker=True)
                if not cid:
                    break
                csz = _read_ebml_vint(buf, cid[1], keep_marker=False)
                if not csz:
                    break
                c_start = csz[1]
                c_end = min(seg_end, c_start + csz[0])
                if cid[0] == 0x1549A966:
                    # Parse Info children: TimecodeScale (0x2AD7B1), Duration (0x4489)
                    info_pos = c_start
                    info_count = 0
                    while info_pos < c_end and info_count < 64:
                        info_count += 1
                        iid = _read_ebml_vint(buf, info_pos, keep_marker=True)
                        if not iid:
                            break
                        isz = _read_ebml_vint(buf, iid[1], keep_marker=False)
                        if not isz:
                            break
                        i_start = isz[1]
                        i_end = min(c_end, i_start + isz[0])
                        val_bytes = buf[i_start:i_end]
                        if iid[0] == 0x2AD7B1 and 1 <= len(val_bytes) <= 8:
                            timecode_scale = int.from_bytes(val_bytes, "big")
                        elif iid[0] == 0x4489:
                            if len(val_bytes) == 4:
                                duration_units = struct.unpack(">f", val_bytes)[0]
                            elif len(val_bytes) == 8:
                                duration_units = struct.unpack(">d", val_bytes)[0]
                        info_pos = i_end
                    break
                sub = c_end
            break
        pos = min(len(buf), body_start + elem_size[0])

    if duration_units is None or duration_units <= 0.0 or timecode_scale <= 0:
        raise EvidenceValidationError("WebM video duration could not be verified.", status_code=422)
    seconds = (duration_units * float(timecode_scale)) / 1_000_000_000.0
    return round(seconds, 3)


async def _probe_with_ffprobe_if_available(
    spool: Any, *, timeout_seconds: float
) -> float | None:
    """Use bounded ffprobe subprocess when installed on host; returns None when absent."""
    ffprobe_bin = shutil.which("ffprobe")
    if not ffprobe_bin:
        return None

    tmp_path: str | None = None
    proc: asyncio.subprocess.Process | None = None
    try:
        with tempfile.NamedTemporaryFile(delete=False) as tmp_out:
            tmp_path = tmp_out.name
            spool.seek(0)
            while True:
                chunk = spool.read(STREAM_CHUNK_SIZE)
                if not chunk:
                    break
                tmp_out.write(chunk)

        proc = await asyncio.create_subprocess_exec(
            ffprobe_bin,
            "-v",
            "error",
            "-show_entries",
            "format=duration",
            "-of",
            "json",
            tmp_path,
            stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.PIPE,
        )
        stdout, _ = await asyncio.wait_for(proc.communicate(), timeout=timeout_seconds)
        if proc.returncode != 0:
            raise EvidenceValidationError("Uploaded video could not be decoded.", status_code=422)
        parsed = json.loads(stdout.decode("utf-8", errors="ignore") or "{}")
        fmt = parsed.get("format") or {}
        raw_dur = fmt.get("duration")
        if raw_dur is None:
            return None
        return round(float(raw_dur), 3)
    except TimeoutError as exc:
        if proc is not None and proc.returncode is None:
            proc.kill()
        raise EvidenceValidationError("Media validation timed out.", status_code=422) from exc
    except EvidenceValidationError:
        raise
    except Exception:
        return None
    finally:
        if tmp_path:
            Path(tmp_path).unlink(missing_ok=True)


class EvidenceStorageService:
    """Manages validation, bounded streaming, Supabase Storage I/O, signed URLs, and cleanup."""

    def __init__(
        self,
        *,
        settings: Settings | None = None,
        supabase_url: str | None = None,
        secret_key: str | None = None,
        bucket: str | None = None,
        enabled: bool | None = None,
        timeout_seconds: float | None = None,
        signed_url_ttl_seconds: int | None = None,
        probe_timeout_seconds: float | None = None,
        http_client: httpx.AsyncClient | None = None,
    ) -> None:
        cfg = settings
        raw_url = supabase_url if supabase_url is not None else (cfg.supabase_url if cfg else None)
        raw_key = secret_key if secret_key is not None else (cfg.supabase_secret_key if cfg else None)
        self._url = raw_url.strip().rstrip("/") if isinstance(raw_url, str) and raw_url.strip() else None
        self._secret_key = raw_key.strip() if isinstance(raw_key, str) and raw_key.strip() else None
        self._bucket = (
            bucket
            if bucket is not None
            else (cfg.supabase_storage_bucket if cfg else "grievance-evidence")
        ).strip()
        self._enabled = bool(enabled if enabled is not None else (cfg.supabase_storage_enabled if cfg else False))
        self._timeout_seconds = float(
            timeout_seconds
            if timeout_seconds is not None
            else (cfg.supabase_storage_timeout_seconds if cfg else 15.0)
        )
        self._signed_url_ttl = int(
            signed_url_ttl_seconds
            if signed_url_ttl_seconds is not None
            else (cfg.evidence_signed_url_ttl_seconds if cfg else 300)
        )
        self._probe_timeout = float(
            probe_timeout_seconds
            if probe_timeout_seconds is not None
            else (cfg.evidence_probe_timeout_seconds if cfg else 3.0)
        )
        self._http_client = http_client

    @property
    def is_enabled(self) -> bool:
        return bool(
            self._enabled and self._url and self._bucket
            and self._secret_key and not self._secret_key.startswith("sb_publishable_")
        )

    def _ensure_enabled(self) -> tuple[str, str, str]:
        if not self._enabled or not self._url or not self._secret_key or not self._bucket:
            raise EvidenceStorageUnavailableError(
                "Private evidence storage is disabled or not configured."
            )
        if self._secret_key.startswith("sb_publishable_"):
            logger.error("SUPABASE_SECRET_KEY requires a backend secret or service_role JWT.")
            raise EvidenceStorageUnavailableError("Private evidence storage is misconfigured.")
        return self._url, self._secret_key, self._bucket

    def _auth_headers(self, secret_key: str) -> dict[str, str]:
        headers = {"apikey": secret_key}
        # Only legacy service_role keys are JWTs.
        if secret_key.count(".") == 2 and not secret_key.startswith("sb_secret_"):
            headers["Authorization"] = f"Bearer {secret_key}"
        return headers

    async def prepare_upload(
        self,
        *,
        upload: UploadFile,
        grievance_id: str,
        evidence_scope: Literal["complaint", "resolution"],
        attempt_number: int = 1,
        seen_hashes: set[str] | None = None,
    ) -> PreparedEvidenceFile:
        """Stream, hash, signature-check, and duration-probe one UploadFile with bounded RAM."""
        mime_type = str(upload.content_type or "").split(";", 1)[0].strip().lower()
        if mime_type not in ALLOWED_MIME_EXTENSIONS:
            raise EvidenceValidationError(
                f"Unsupported file type '{mime_type or 'unknown'}'. Allowed: JPEG, PNG, WEBP, MP4, WEBM, MOV.",
                status_code=415,
            )

        is_image = mime_type in IMAGE_MIME_EXTENSIONS
        evidence_type: EvidenceMediaType = "image" if is_image else "video"
        max_bytes = MAX_EVIDENCE_IMAGE_BYTES if is_image else MAX_VIDEO_EVIDENCE_BYTES

        spool = tempfile.SpooledTemporaryFile(max_size=SPOOL_MEMORY_LIMIT)
        hasher = hashlib.sha256()
        total_bytes = 0

        try:
            while True:
                chunk = await upload.read(STREAM_CHUNK_SIZE)
                if not chunk:
                    break
                total_bytes += len(chunk)
                if total_bytes > max_bytes:
                    limit_label = "5 MB" if is_image else "20 MB"
                    raise EvidenceValidationError(
                        f"Uploaded {evidence_type} exceeds the {limit_label} limit.",
                        status_code=413,
                    )
                hasher.update(chunk)
                spool.write(chunk)

            if total_bytes <= 0:
                raise EvidenceValidationError("Uploaded file is empty.", status_code=400)

            digest = hasher.hexdigest()
            if seen_hashes is not None and digest in seen_hashes:
                raise EvidenceValidationError("Duplicate file upload is not permitted.", status_code=409)

            if is_image:
                _validate_image_stream(spool, mime_type, total_bytes)
                duration_seconds: float | None = None
            else:
                if mime_type in {"video/mp4", "video/quicktime"}:
                    container_duration = await asyncio.wait_for(
                        asyncio.to_thread(_probe_mp4_mov_duration, spool, total_bytes, mime_type),
                        timeout=self._probe_timeout,
                    )
                else:
                    container_duration = await asyncio.wait_for(
                        asyncio.to_thread(_probe_webm_duration, spool, total_bytes),
                        timeout=self._probe_timeout,
                    )

                ffprobe_duration = await _probe_with_ffprobe_if_available(
                    spool, timeout_seconds=self._probe_timeout
                )
                duration_seconds = ffprobe_duration if ffprobe_duration is not None else container_duration
                if duration_seconds <= 0.0 or duration_seconds > MAX_VIDEO_DURATION_SECONDS:
                    raise EvidenceValidationError(
                        f"Video duration ({duration_seconds:.1f}s) exceeds the 30-second maximum.",
                        status_code=422,
                    )

            ext = ALLOWED_MIME_EXTENSIONS[mime_type]
            storage_path = (
                build_complaint_object_path(grievance_id, ext)
                if evidence_scope == "complaint"
                else build_resolution_object_path(grievance_id, attempt_number, ext)
            )
            if seen_hashes is not None:
                seen_hashes.add(digest)

            spool.seek(0)
            return PreparedEvidenceFile(
                evidence_id=f"EVD-{uuid.uuid4().hex[:12].upper()}",
                storage_path=storage_path,
                original_filename=sanitize_evidence_filename(upload.filename),
                mime_type=mime_type,  # type: ignore[arg-type]
                size_bytes=total_bytes,
                evidence_type=evidence_type,
                duration_seconds=duration_seconds,
                sha256=digest,
                spool=spool,
            )
        except Exception:
            try:
                spool.close()
            except Exception:
                pass
            raise

    async def upload_prepared(
        self,
        prepared: PreparedEvidenceFile,
        *,
        integrity_report: dict[str, Any] | None = None,
    ) -> EvidenceMediaItem:
        """Stream a validated temporary media file to the private Supabase Storage bucket."""
        base_url, secret_key, bucket = self._ensure_enabled()
        endpoint = f"{base_url}/storage/v1/object/{bucket}/{prepared.storage_path}"

        async def _chunk_generator() -> Any:
            prepared.spool.seek(0)
            while True:
                chunk = prepared.spool.read(STREAM_CHUNK_SIZE)
                if not chunk:
                    break
                yield chunk

        headers = {
            **self._auth_headers(secret_key),
            "Content-Type": prepared.mime_type,
            "x-upsert": "false",
        }
        try:
            if self._http_client is not None:
                resp = await self._http_client.post(
                    endpoint,
                    headers=headers,
                    content=_chunk_generator(),
                    timeout=self._timeout_seconds,
                )
            else:
                async with httpx.AsyncClient(timeout=self._timeout_seconds) as client:
                    resp = await client.post(
                        endpoint,
                        headers=headers,
                        content=_chunk_generator(),
                    )
        except Exception as exc:
            logger.warning("Supabase Storage upload request failed (%s).", type(exc).__name__)
            raise EvidenceStorageUnavailableError("Unable to store evidence file right now.") from exc

        if resp.status_code not in {200, 201}:
            logger.warning("Supabase Storage upload rejected with HTTP %s.", resp.status_code)
            raise EvidenceStorageUnavailableError("Evidence storage service rejected upload.")

        return EvidenceMediaItem(
            evidence_id=prepared.evidence_id,
            storage_path=prepared.storage_path,
            storage_backend="supabase",
            original_filename=prepared.original_filename,
            mime_type=prepared.mime_type,
            size_bytes=prepared.size_bytes,
            evidence_type=prepared.evidence_type,
            duration_seconds=prepared.duration_seconds,
            sha256=prepared.sha256,
            integrity_report=integrity_report,
            uploaded_at=datetime.now(timezone.utc),
        )

    async def download_image_bytes(self, storage_path: str) -> bytes:
        """Retrieve private Supabase image bytes strictly inside backend for AI image analysis."""
        base_url, secret_key, bucket = self._ensure_enabled()
        cleaned = storage_path.strip().lstrip("/")
        if not cleaned or ".." in cleaned or "://" in cleaned:
            raise EvidenceValidationError("Invalid evidence storage path.")

        endpoint = f"{base_url}/storage/v1/object/{bucket}/{cleaned}"
        headers = self._auth_headers(secret_key)
        try:
            if self._http_client is not None:
                resp = await self._http_client.get(
                    endpoint,
                    headers=headers,
                    timeout=self._timeout_seconds,
                )
            else:
                async with httpx.AsyncClient(timeout=self._timeout_seconds) as client:
                    resp = await client.get(endpoint, headers=headers)
        except Exception as exc:
            logger.warning("Supabase Storage download failed (%s).", type(exc).__name__)
            raise EvidenceStorageUnavailableError("Unable to retrieve stored evidence.") from exc

        if resp.status_code != 200:
            raise EvidenceStorageUnavailableError("Stored image could not be retrieved.")
        data = resp.content
        if len(data) > MAX_EVIDENCE_IMAGE_BYTES:
            raise EvidenceValidationError("Retrieved image exceeds maximum allowed size.", status_code=413)
        return data

    async def create_signed_url(
        self,
        storage_path: str,
        *,
        expires_in_seconds: int | None = None,
    ) -> tuple[str, int]:
        """Generate a short-lived signed URL for an already authorized caller."""
        base_url, secret_key, bucket = self._ensure_enabled()
        cleaned = storage_path.strip().lstrip("/")
        if not cleaned or ".." in cleaned or "://" in cleaned:
            raise EvidenceValidationError("Invalid evidence storage path.")
        ttl = int(expires_in_seconds or self._signed_url_ttl)
        ttl = max(30, min(3600, ttl))
        endpoint = f"{base_url}/storage/v1/object/sign/{bucket}/{cleaned}"
        headers = {
            **self._auth_headers(secret_key),
            "Content-Type": "application/json",
        }
        try:
            if self._http_client is not None:
                resp = await self._http_client.post(
                    endpoint,
                    headers=headers,
                    json={"expiresIn": ttl},
                    timeout=self._timeout_seconds,
                )
            else:
                async with httpx.AsyncClient(timeout=self._timeout_seconds) as client:
                    resp = await client.post(endpoint, headers=headers, json={"expiresIn": ttl})
        except Exception as exc:
            logger.warning("Supabase signed URL generation failed (%s).", type(exc).__name__)
            raise EvidenceStorageUnavailableError("Unable to generate evidence access URL.") from exc

        if resp.status_code not in {200, 201}:
            raise EvidenceStorageUnavailableError("Evidence access URL generation failed.")

        try:
            payload = resp.json()
        except ValueError as exc:
            raise EvidenceStorageUnavailableError("Malformed response from evidence storage.") from exc

        raw_signed = str(payload.get("signedURL") or payload.get("signedUrl") or "").strip()
        if not raw_signed:
            raise EvidenceStorageUnavailableError("Missing signed URL in storage response.")

        if raw_signed.startswith("http://") or raw_signed.startswith("https://"):
            full_url = raw_signed
        elif raw_signed.startswith("/storage/v1/"):
            full_url = f"{base_url}{raw_signed}"
        elif raw_signed.startswith("/"):
            full_url = f"{base_url}/storage/v1{raw_signed}"
        else:
            full_url = f"{base_url}/storage/v1/{raw_signed}"
        return full_url, ttl

    async def delete_objects(self, storage_paths: list[str]) -> None:
        """Best-effort cleanup of orphaned Supabase objects when a write fails."""
        if not storage_paths or not self.is_enabled:
            return
        base_url, secret_key, bucket = self._ensure_enabled()
        cleaned_paths = [p.strip().lstrip("/") for p in storage_paths if p and p.strip()]
        if not cleaned_paths:
            return

        endpoint = f"{base_url}/storage/v1/object/{bucket}"
        headers = {
            **self._auth_headers(secret_key),
            "Content-Type": "application/json",
        }
        try:
            if self._http_client is not None:
                await self._http_client.request(
                    "DELETE",
                    endpoint,
                    headers=headers,
                    json={"prefixes": cleaned_paths},
                    timeout=self._timeout_seconds,
                )
            else:
                async with httpx.AsyncClient(timeout=self._timeout_seconds) as client:
                    await client.request(
                        "DELETE",
                        endpoint,
                        headers=headers,
                        json={"prefixes": cleaned_paths},
                    )
        except Exception as exc:
            logger.warning("Best-effort evidence cleanup failed (%s).", type(exc).__name__)
