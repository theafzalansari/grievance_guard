"""Advisory before/after resolution image comparison service using Gemini."""

from __future__ import annotations

import base64
import binascii
import hashlib
import logging
from collections.abc import Sequence
from typing import Any

from app.ai.gemini_client import GeminiClient, GeminiClientError
from app.ai.image_check_prompts import build_image_check_prompt
from app.ai.image_check_schemas import (
    AI_SUGGESTED_DISCLAIMER,
    BeforeAfterImageCheckResult,
)
from app.models.grievance import MAX_ATTACHMENT_BYTES, GrievanceAttachment

logger = logging.getLogger(__name__)

ALLOWED_IMAGE_MIME_TYPES = frozenset({"image/jpeg", "image/png", "image/webp"})
DEFAULT_MAX_IMAGES_PER_SIDE = 2
DEFAULT_MAX_OUTPUT_TOKENS = 256


def _extract_decoded_images(
    attachments: Sequence[GrievanceAttachment | dict[str, Any]],
    *,
    max_images: int,
) -> list[tuple[bytes, str, str]]:
    """Decode up to `max_images` valid attachments into (bytes, mime_type, sha256)."""
    decoded_items: list[tuple[bytes, str, str]] = []
    for item in attachments:
        if len(decoded_items) >= max_images:
            break

        if isinstance(item, GrievanceAttachment):
            mime_type = item.mime_type
            data_b64 = item.data_base64
        elif isinstance(item, dict):
            mime_type = str(item.get("mime_type") or "")
            data_b64 = str(item.get("data_base64") or "")
        else:
            continue

        if mime_type not in ALLOWED_IMAGE_MIME_TYPES or not data_b64:
            continue

        try:
            raw_bytes = base64.b64decode(data_b64, validate=True)
        except (binascii.Error, ValueError):
            continue

        if not raw_bytes or len(raw_bytes) > MAX_ATTACHMENT_BYTES:
            continue

        digest = hashlib.sha256(raw_bytes).hexdigest()
        decoded_items.append((raw_bytes, mime_type, digest))

    return decoded_items


def compute_image_pair_hash(
    before_digests: Sequence[str],
    after_digests: Sequence[str],
) -> str:
    """Compute a deterministic hash for a before/after image set to avoid repeat calls."""
    payload = "|".join(before_digests) + "::" + "|".join(after_digests)
    return hashlib.sha256(payload.encode("utf-8")).hexdigest()


class BeforeAfterImageCheckService:
    """Coordinates token-bounded multimodal image comparison via GeminiClient."""

    def __init__(
        self,
        *,
        gemini_client: GeminiClient,
        max_images_per_side: int = DEFAULT_MAX_IMAGES_PER_SIDE,
        max_output_tokens: int = DEFAULT_MAX_OUTPUT_TOKENS,
    ) -> None:
        if max_images_per_side < 1:
            raise ValueError("max_images_per_side must be >= 1.")
        if max_output_tokens < 64:
            raise ValueError("max_output_tokens must be >= 64.")

        self._gemini = gemini_client
        self._max_images_per_side = max_images_per_side
        self._max_output_tokens = max_output_tokens

    async def evaluate(
        self,
        *,
        before_attachments: Sequence[GrievanceAttachment | dict[str, Any]],
        after_attachments: Sequence[GrievanceAttachment | dict[str, Any]],
        category: str | None = None,
        title: str | None = None,
        previous_result: BeforeAfterImageCheckResult | dict[str, Any] | None = None,
        previous_results: Sequence[BeforeAfterImageCheckResult | dict[str, Any]] | None = None,
    ) -> BeforeAfterImageCheckResult:
        """Compare before and after photos with one multimodal Gemini call, or skip safely."""
        if not before_attachments or not after_attachments:
            return BeforeAfterImageCheckResult(
                status="skipped",
                same_location_likelihood="uncertain",
                apparent_fix_likelihood="uncertain",
                reasoning="Skipped because both before and after photos are required for comparison.",
                disclaimer=AI_SUGGESTED_DISCLAIMER,
                before_count=len(before_attachments),
                after_count=len(after_attachments),
            )

        decoded_before = _extract_decoded_images(
            before_attachments, max_images=self._max_images_per_side
        )
        decoded_after = _extract_decoded_images(
            after_attachments, max_images=self._max_images_per_side
        )

        if not decoded_before or not decoded_after:
            return BeforeAfterImageCheckResult(
                status="skipped",
                same_location_likelihood="uncertain",
                apparent_fix_likelihood="uncertain",
                reasoning="Skipped because valid before and after image data were not available.",
                disclaimer=AI_SUGGESTED_DISCLAIMER,
                before_count=len(decoded_before),
                after_count=len(decoded_after),
            )

        pair_hash = compute_image_pair_hash(
            [item[2] for item in decoded_before],
            [item[2] for item in decoded_after],
        )

        candidates: list[BeforeAfterImageCheckResult | dict[str, Any]] = []
        if previous_result is not None:
            candidates.append(previous_result)
        if previous_results:
            candidates.extend(previous_results)

        for candidate in candidates:
            try:
                cached = (
                    candidate
                    if isinstance(candidate, BeforeAfterImageCheckResult)
                    else BeforeAfterImageCheckResult.model_validate(candidate)
                )
                if cached.status == "completed" and cached.image_pair_hash == pair_hash:
                    return cached
            except Exception:
                continue

        prompt = build_image_check_prompt(
            category=category,
            title=title,
            before_count=len(decoded_before),
            after_count=len(decoded_after),
        )

        try:
            ai_payload = await self._gemini.compare_before_after_images(
                before_images=[(img, mime) for img, mime, _digest in decoded_before],
                after_images=[(img, mime) for img, mime, _digest in decoded_after],
                prompt=prompt,
                max_output_tokens=self._max_output_tokens,
            )
        except GeminiClientError as exc:
            logger.warning("Before/after image check degraded safely (%s).", type(exc).__name__)
            return BeforeAfterImageCheckResult(
                status="unavailable",
                same_location_likelihood="uncertain",
                apparent_fix_likelihood="uncertain",
                reasoning="Automated visual comparison is currently unavailable; citizen confirmation required.",
                disclaimer=AI_SUGGESTED_DISCLAIMER,
                before_count=len(decoded_before),
                after_count=len(decoded_after),
                image_pair_hash=pair_hash,
                error_code=type(exc).__name__,
            )
        except Exception as exc:  # pragma: no cover - defensive boundary
            logger.warning("Unexpected before/after image check error (%s).", type(exc).__name__)
            return BeforeAfterImageCheckResult(
                status="unavailable",
                same_location_likelihood="uncertain",
                apparent_fix_likelihood="uncertain",
                reasoning="Automated visual comparison could not be completed; citizen confirmation required.",
                disclaimer=AI_SUGGESTED_DISCLAIMER,
                before_count=len(decoded_before),
                after_count=len(decoded_after),
                image_pair_hash=pair_hash,
                error_code=type(exc).__name__,
            )

        return BeforeAfterImageCheckResult(
            status="completed",
            same_location_likelihood=ai_payload.same_location_likelihood,
            apparent_fix_likelihood=ai_payload.apparent_fix_likelihood,
            reasoning=ai_payload.reasoning,
            disclaimer=AI_SUGGESTED_DISCLAIMER,
            before_count=len(decoded_before),
            after_count=len(decoded_after),
            image_pair_hash=pair_hash,
        )
