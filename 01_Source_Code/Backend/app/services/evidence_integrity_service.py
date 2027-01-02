"""Strict byte- and metadata-level camera photo verification (no source guessing)."""

from __future__ import annotations

import io
import logging
import re
import warnings
import xml.etree.ElementTree as ElementTree
from datetime import datetime, timedelta, timezone, tzinfo
from typing import Any, Iterable, Literal
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

import imagehash
from PIL import Image, UnidentifiedImageError

from app.core.config import DEFAULT_EVIDENCE_AGE_HOURS

logger = logging.getLogger(__name__)

MAX_FUTURE_SKEW_MINUTES = 5
CaptureSource = Literal["live_camera", "gallery_upload"]

_CAMERA_FORMATS = {"JPEG", "JPG", "HEIC", "HEIF", "MPO"}
_EDITING_SOFTWARE = re.compile(
    r"(?:photoshop|lightroom|gimp|snapseed|canva|picsart|paint|capcut|"
    r"facetune|pixelmator|affinity|coreldraw|illustrator|meitu|vsco|remini)",
    re.IGNORECASE,
)
_EXIF_DATE_FORMATS = ("%Y:%m:%d %H:%M:%S", "%Y-%m-%dT%H:%M:%S")
_CAMERA_SETTING_TAGS = (33434, 33437, 34855, 37386)  # ExposureTime, FNumber, ISO, FocalLength


class EvidenceImageError(ValueError):
    """Image bytes could not be safely inspected as a valid camera image."""


_OFFSET_PATTERN = re.compile(r"^([+-])(\d{2}):?(\d{2})$")
_DEFAULT_LOCAL_TIMEZONE = "Asia/Kolkata"


def _resolve_local_tzinfo(tz_name: str | None = None) -> tzinfo:
    target = tz_name or _DEFAULT_LOCAL_TIMEZONE
    try:
        return ZoneInfo(target)
    except (ZoneInfoNotFoundError, KeyError, ValueError):
        return datetime.now().astimezone().tzinfo or timezone(timedelta(hours=5, minutes=30))


def _parse_exif_offset(value: object) -> tzinfo | None:
    text = _clean_exif_str(value)
    if not text:
        return None
    if text.upper() == "Z":
        return timezone.utc
    match = _OFFSET_PATTERN.match(text)
    if not match:
        return None
    sign = 1 if match.group(1) == "+" else -1
    hours = int(match.group(2))
    minutes = int(match.group(3))
    if hours > 23 or minutes > 59:
        return None
    return timezone(timedelta(hours=sign * hours, minutes=sign * minutes))


def _parse_datetime(
    value: object,
    *,
    offset_value: object = None,
    default_tz: tzinfo | None = None,
) -> datetime | None:
    if isinstance(value, datetime):
        if value.tzinfo is None:
            tz = _parse_exif_offset(offset_value) or default_tz or _resolve_local_tzinfo()
            return value.replace(tzinfo=tz).astimezone(timezone.utc)
        return value.astimezone(timezone.utc)
    text = _clean_exif_str(value)
    if text is None:
        return None
    local_tz = _parse_exif_offset(offset_value) or default_tz or _resolve_local_tzinfo()
    for candidate in (text, text.replace("Z", "+00:00")):
        try:
            parsed = datetime.fromisoformat(candidate)
            if parsed.tzinfo is None:
                return parsed.replace(tzinfo=local_tz).astimezone(timezone.utc)
            return parsed.astimezone(timezone.utc)
        except ValueError:
            pass
    for date_format in _EXIF_DATE_FORMATS:
        try:
            return datetime.strptime(text, date_format).replace(tzinfo=local_tz).astimezone(timezone.utc)
        except ValueError:
            pass
    return None


def _clean_exif_str(value: object) -> str | None:
    if value is None:
        return None
    if isinstance(value, bytes):
        text = value.decode("utf-8", errors="ignore")
    else:
        text = str(value)
    text = text.strip(" \t\r\n\x00")
    return text or None


def _collect_xmp_text(image: Image.Image) -> str:
    chunks: list[str] = []
    for key, raw in image.info.items():
        if "xmp" not in str(key).lower():
            continue
        try:
            text = raw.decode("utf-8", errors="ignore") if isinstance(raw, (bytes, bytearray)) else str(raw)
        except (TypeError, ValueError):
            continue
        if len(text) <= 1_000_000:
            chunks.append(text)
    return "\n".join(chunks)


def _decode_xmp_create_date(image: Image.Image) -> datetime | None:
    for key, raw in image.info.items():
        if "xmp" not in str(key).lower():
            continue
        try:
            xml_bytes = raw.encode("utf-8") if isinstance(raw, str) else bytes(raw)
            if len(xml_bytes) > 1_000_000:
                continue
            root = ElementTree.fromstring(xml_bytes)
        except (ElementTree.ParseError, TypeError, ValueError):
            continue
        for element in root.iter():
            local_name = element.tag.rsplit("}", 1)[-1].lower()
            if local_name in {"createdate", "datecreated"}:
                parsed = _parse_datetime(element.text)
                if parsed is not None:
                    return parsed
    return None


def extract_exif_data(image: Image.Image) -> dict[str, Any]:
    """Read top-level IFD0 and Exif SubIFD (0x8769) camera metadata defensively."""
    data: dict[str, Any] = {
        "make": None,
        "model": None,
        "software": None,
        "processing_software": None,
        "artist": None,
        "datetime": None,
        "datetime_original": None,
        "datetime_digitized": None,
        "offset_time_original": None,
        "offset_time_digitized": None,
        "offset_time": None,
        "has_subifd_original_time": False,
        "has_camera_settings": False,
        "xmp_text": "",
        "xmp_create_date": None,
    }
    try:
        exif = image.getexif()
        try:
            exif_ifd = exif.get_ifd(0x8769) or {}
        except (AttributeError, KeyError, TypeError, ValueError):
            exif_ifd = {}

        legacy_exif: dict[int, Any] = {}
        if not exif_ifd and hasattr(image, "_getexif"):
            try:
                raw_legacy = image._getexif()  # type: ignore[attr-defined]
                if isinstance(raw_legacy, dict):
                    legacy_exif = raw_legacy
            except (AttributeError, OSError, TypeError, ValueError):
                legacy_exif = {}

        def _get_top(tag_id: int) -> Any:
            val = exif.get(tag_id)
            if val is None and legacy_exif:
                val = legacy_exif.get(tag_id)
            return val

        def _get_sub(tag_id: int) -> Any:
            val = exif_ifd.get(tag_id)
            if val is None:
                val = exif.get(tag_id)
            if val is None and legacy_exif:
                val = legacy_exif.get(tag_id)
            return val

        make = _clean_exif_str(_get_top(271))
        model = _clean_exif_str(_get_top(272))
        dt_original = _clean_exif_str(_get_sub(36867))
        dt_digitized = _clean_exif_str(_get_sub(36868))
        has_subifd_dt_original = exif_ifd.get(36867) is not None or (
            bool(legacy_exif) and legacy_exif.get(36867) is not None
        )
        has_exposure_tag = any(_get_sub(tag) is not None for tag in _CAMERA_SETTING_TAGS)

        data.update(
            {
                "make": make,
                "model": model,
                "software": _clean_exif_str(_get_top(305)),
                "processing_software": _clean_exif_str(_get_top(11)),
                "artist": _clean_exif_str(_get_top(315)),
                "datetime": _clean_exif_str(_get_top(306)),
                "datetime_original": dt_original,
                "datetime_digitized": dt_digitized,
                "offset_time_original": _clean_exif_str(_get_sub(36881)),
                "offset_time_digitized": _clean_exif_str(_get_sub(36882)),
                "offset_time": _clean_exif_str(_get_sub(36880)),
                "has_subifd_original_time": has_subifd_dt_original,
                "has_camera_settings": bool(
                    has_exposure_tag or (make and model and has_subifd_dt_original)
                ),
            }
        )
    except (AttributeError, OSError, TypeError, ValueError):
        logger.debug("Evidence EXIF metadata could not be read.")
    data["xmp_text"] = _collect_xmp_text(image)
    data["xmp_create_date"] = _decode_xmp_create_date(image)
    return data


def _date_value(
    exif_data: dict[str, Any],
    key: str,
    *,
    offset_key: str | None = None,
    default_tz: tzinfo | None = None,
) -> datetime | None:
    offset_val = (
        exif_data.get(offset_key) if offset_key else None
    ) or exif_data.get("offset_time")
    return _parse_datetime(
        exif_data.get(key),
        offset_value=offset_val,
        default_tz=default_tz,
    )


def _image_phash(image: Image.Image) -> str:
    return str(imagehash.phash(image))


def _is_editing_software_present(exif_data: dict[str, Any]) -> bool:
    for field in ("software", "processing_software", "artist", "xmp_text"):
        val = exif_data.get(field)
        if isinstance(val, str) and val and _EDITING_SOFTWARE.search(val):
            return True
    return False


class EvidenceIntegrityService:
    """Strictly verify whether an uploaded image is a fresh, unedited, non-duplicate camera photo."""

    def __init__(
        self,
        *,
        max_age_hours: float = DEFAULT_EVIDENCE_AGE_HOURS,
        max_future_skew_minutes: float = MAX_FUTURE_SKEW_MINUTES,
        strict_reject_stale: bool = False,
        local_timezone: str | tzinfo | None = None,
    ) -> None:
        self.max_age_hours = max_age_hours
        self.max_future_skew_minutes = max_future_skew_minutes
        self.strict_reject_stale = strict_reject_stale
        if isinstance(local_timezone, tzinfo):
            self.local_tz = local_timezone
        else:
            self.local_tz = _resolve_local_tzinfo(local_timezone)

    def inspect_image(
        self,
        image_bytes: bytes,
        *,
        filename: str,
        sha256: str,
        capture_source: CaptureSource = "gallery_upload",
        server_received_at: datetime | None = None,
        previously_stored_phashes: Iterable[str] = (),
        is_duplicate: bool = False,
        enforce_strict_policy: bool = True,
        compute_phash: bool = True,
    ) -> dict[str, Any]:
        """Return a structured camera verification report; image bytes remain in memory only."""
        _ = filename  # Filename is intentionally ignored so we never guess image source.
        received = server_received_at or datetime.now(timezone.utc)
        if received.tzinfo is None:
            received = received.replace(tzinfo=timezone.utc)
        else:
            received = received.astimezone(timezone.utc)

        try:
            with warnings.catch_warnings():
                warnings.simplefilter("error", Image.DecompressionBombWarning)
                with Image.open(io.BytesIO(image_bytes)) as image:
                    image.load()
                    exif_data = extract_exif_data(image)
                    image_format = (image.format or "").upper()
                    phash = _image_phash(image) if compute_phash or previously_stored_phashes else None
        except (
            UnidentifiedImageError,
            OSError,
            ValueError,
            Image.DecompressionBombError,
            Image.DecompressionBombWarning,
        ) as exc:
            raise EvidenceImageError("This file could not be verified as a valid image.") from exc

        # Perceptual hash duplicate check (supplementing exact SHA-256)
        current_hash = imagehash.hex_to_hash(phash) if phash else None
        recycled_match = False
        for previous_hash in previously_stored_phashes:
            try:
                if current_hash is not None and current_hash - imagehash.hex_to_hash(previous_hash) <= 10:
                    recycled_match = True
                    break
            except (TypeError, ValueError):
                continue
        duplicate_detected = bool(is_duplicate or recycled_match)

        camera_make = exif_data.get("make")
        camera_model = exif_data.get("model")
        has_camera_make_model = bool(camera_make and camera_model)
        has_camera_settings = bool(exif_data.get("has_camera_settings"))
        format_valid = image_format in _CAMERA_FORMATS

        # Capture time: strictly DateTimeOriginal, fallback DateTimeDigitized (never DateTime/lastModified)
        captured_dt = _date_value(
            exif_data,
            "datetime_original",
            offset_key="offset_time_original",
            default_tz=self.local_tz,
        ) or _date_value(
            exif_data,
            "datetime_digitized",
            offset_key="offset_time_digitized",
            default_tz=self.local_tz,
        )
        has_capture_time = captured_dt is not None

        age_hours: float | None = None
        within_age_limit = False
        future_timestamp = False
        if captured_dt is not None:
            delta = received - captured_dt
            age_hours = round(delta.total_seconds() / 3600, 2)
            future_timestamp = delta < -timedelta(minutes=self.max_future_skew_minutes)
            within_age_limit = not future_timestamp and delta <= timedelta(hours=self.max_age_hours)

        no_editing_software = not _is_editing_software_present(exif_data)
        not_duplicate = not duplicate_detected

        checks = {
            "format_valid": format_valid,
            "has_camera_make_model": has_camera_make_model,
            "has_camera_settings": has_camera_settings,
            "has_capture_time": has_capture_time,
            "within_age_limit": within_age_limit,
            "no_editing_software": no_editing_software,
            "not_duplicate": not_duplicate,
        }

        reasons: list[str] = []
        if not format_valid:
            reasons.append("Unsupported image format for direct camera evidence.")
        if not has_camera_make_model or not has_camera_settings:
            reasons.append(
                "Camera details (device make/model or exposure settings) are missing."
            )
        if not no_editing_software:
            reasons.append("Photo appears edited or re-saved with image software.")
        if not has_capture_time:
            reasons.append("Original camera capture time is missing.")
        elif future_timestamp:
            reasons.append("Photo timestamp is in the future.")
        elif not within_age_limit:
            amount, unit = (self.max_age_hours, "hour")
            if amount % 24 == 0:
                amount, unit = amount / 24, "day"
            limit = f"{amount:g} {unit}" + ("" if amount == 1 else "s")
            reasons.append(f"Photo was captured more than {limit} ago.")
        if not not_duplicate:
            reasons.append("This image has already been uploaded before.")

        is_real_camera = all(checks.values())
        status: Literal["verified_camera", "rejected"] = (
            "verified_camera" if is_real_camera else "rejected"
        )
        trust_level = "high" if is_real_camera else "suspicious"

        if enforce_strict_policy and self.strict_reject_stale and not is_real_camera:
            raise EvidenceImageError(
                reasons[0] if reasons else "This image could not be verified as a fresh camera photo."
            )

        captured_at_iso = captured_dt.isoformat() if captured_dt else None
        uploaded_at_iso = received.isoformat()

        return {
            "status": status,
            "is_real_camera": is_real_camera,
            "captured_at": captured_at_iso,
            "uploaded_at": uploaded_at_iso,
            "camera_make": camera_make,
            "camera_model": camera_model,
            "is_duplicate": duplicate_detected,
            "checks": checks,
            "reasons": reasons,
            # Backwards-compatible internal metadata fields
            "trust_level": trust_level,
            "trust_score": 100 if is_real_camera else 0,
            "age_hours": age_hours,
            "max_age_hours": self.max_age_hours,
            "original_time": captured_at_iso,
            "modified_time": (
                _date_value(exif_data, "datetime").isoformat()
                if _date_value(exif_data, "datetime")
                else None
            ),
            "server_received_at": uploaded_at_iso,
            "source_flags": [],
            "phash": phash,
            "sha256": sha256,
            "recycled_match": recycled_match,
            "capture_source": capture_source,
            "image_format": image_format,
            "max_age_policy": {
                "max_age_hours": self.max_age_hours,
                "strict_reject_stale": self.strict_reject_stale,
                "auto_approval_blocked": not is_real_camera,
                "review_label": None,
            },
        }
