"""Compare one synthetic before/after pair. Inputs are bytes, never paths or URLs."""

from __future__ import annotations

import base64
from dataclasses import dataclass
from datetime import datetime
from io import BytesIO
from math import asin, cos, radians, sin, sqrt

from PIL import Image, ImageOps, ImageStat

from app.ai.image_check_service import _extract_decoded_images
from app.api.auth_deps import require_officer_or_admin as require_field_verifier
from app.models.grievance import MAX_ATTACHMENT_BYTES

__all__ = ["Evidence", "compare", "require_field_verifier"]


@dataclass(frozen=True)
class Evidence:
    content: bytes
    mime_type: str
    location: tuple[float, float] | None = None
    captured_at: str | None = None


def _coordinates(value):
    try:
        lat, lon = map(float, value)
        if abs(lat) <= 90 and abs(lon) <= 180:
            return lat, lon
    except (TypeError, ValueError, OverflowError):
        pass
    return None


def _gps(exif):
    try:
        gps = exif.get_ifd(34853)
        def degrees(parts):
            d, m, s = map(float, parts)
            return d + m / 60 + s / 3600
        if gps[1] in ("N", "S") and gps[3] in ("E", "W"):
            return _coordinates((degrees(gps[2]) * (-1 if gps[1] == "S" else 1),
                                 degrees(gps[4]) * (-1 if gps[3] == "W" else 1)))
    except (KeyError, ValueError, TypeError, ZeroDivisionError, OverflowError):
        pass
    return None


def _timestamp(value):
    if not isinstance(value, str):
        return False
    try:
        datetime.fromisoformat(value[:10].replace(":", "-") + value[10:])
        return True
    except ValueError:
        return False


def _read(evidence):
    if not isinstance(evidence.content, bytes) or not 0 < len(evidence.content) <= MAX_ATTACHMENT_BYTES:
        return None
    attachment = {"mime_type": evidence.mime_type,
                  "data_base64": base64.b64encode(evidence.content).decode("ascii")}
    items = _extract_decoded_images([attachment], max_images=1)
    if not items:
        return None
    raw, mime, digest = items[0]
    try:
        with Image.open(BytesIO(raw), formats=("JPEG", "PNG", "WEBP")) as image:
            if Image.MIME.get(image.format) != mime or image.width * image.height > 8_000_000:
                return None
            exif = image.getexif()
            dated = any(_timestamp(value) for value in (
                evidence.captured_at, exif.get_ifd(34665).get(36867), exif.get(36867), exif.get(306)))
            location = _coordinates(evidence.location) or _gps(exif)
            gray = ImageOps.exif_transpose(image).convert("L")
            gray.thumbnail((96, 96), Image.Resampling.LANCZOS)
            return digest, gray, location, dated
    except (OSError, ValueError, SyntaxError, TypeError, Image.DecompressionBombError):
        return None


def _similar_region(source, target):
    """Search translated crop windows at several scales using normalized luminance correlation."""
    sample = target.resize((12, 12), Image.Resampling.BOX)
    mean = ImageStat.Stat(sample).mean[0]
    template = [v - mean for v in sample.tobytes()]
    energy = sum(x*x for x in template)
    if min(source.size + target.size) < 12 or energy < 144 * 12**2:
        return False
    aspect = target.width / target.height
    max_width = min(source.width, source.height * aspect)
    # Independent height adjustments cover modest aspect changes during export.
    windows = ((round(max_width * scale / 100), round(max_width * scale / 100 / aspect * stretch))
               for scale in range(100, 39, -5) for stretch in (1, .9, 1.1))
    for w, h in windows:
        if min(w, h) < 12 or h > source.height:
            continue
        for x in range(0, source.width - w + 1, max(1, w // 18)):
            for y in range(0, source.height - h + 1, max(1, h // 18)):
                values = source.resize((12, 12), Image.Resampling.BOX, (x, y, x+w, y+h)).tobytes()
                center = sum(values) / len(values)
                spread = sum((v-center)**2 for v in values)
                if spread < 144 * 12**2:
                    continue
                score = sum(t*(v-center) for t, v in zip(template, values)) / sqrt(energy * spread)
                if score >= .95:
                    return True
    return False


def compare(before: Evidence, after: Evidence, *, evidence_mode: str,
            identity_hiding: bool, sensitive: bool) -> dict:
    """Mode and privacy flags must come from trusted server-side case context."""
    signals, differences, flags = [], [], []
    result = dict(matched_signals=signals, differences=differences, uncertainty_flags=flags,
                  outcome="request_more_evidence")
    if sensitive is not False or identity_hiding is not False or evidence_mode not in ("synthetic", "demo"):
        flags.append("comparison_withheld")
        result["outcome"] = "needs_review"
        return result
    left, right = _read(before), _read(after)
    if left is None or right is None:
        flags.append("image_unavailable")
        return result
    if left[0] == right[0]:
        signals.append("exact_sha256_reuse")
    elif _similar_region(left[1], right[1]) or _similar_region(right[1], left[1]):
        signals.append("possible_cropped_or_resized_copy")
    else:
        flags.append("visual_relationship_uncertain")
    if not (left[3] and right[3]):
        flags.append("missing_or_invalid_capture_timestamp")
    if left[2] is None or right[2] is None:
        flags.append("location_unavailable")
    else:
        lat, lon = map(radians, left[2])
        other_lat, other_lon = map(radians, right[2])
        a = sin((lat-other_lat)/2)**2 + cos(lat)*cos(other_lat)*sin((lon-other_lon)/2)**2
        if 12_742_000 * asin(sqrt(min(1, max(0, a)))) > 100:
            differences.append("reported_locations_over_100m_apart")
    if signals or differences:
        result["outcome"] = "needs_review"
    return result
