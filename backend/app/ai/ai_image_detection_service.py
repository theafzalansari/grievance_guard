
"""Advisory AI-generated image screening service."""

from __future__ import annotations

import asyncio
import hashlib
import logging
from typing import Any

from app.ai.gemini_client import (
    GeminiClient,
    GeminiClientError,
)
from app.ai.ai_image_detection_schemas import (
    AIImageDetectionResult,
    is_valid_image_bytes,
)
from app.ai.image_check_service import (
    _extract_decoded_images,
)
from app.models.grievance import GrievanceAttachment


logger = logging.getLogger(__name__)

DEFAULT_MAX_OUTPUT_TOKENS = 256
DEFAULT_TIMEOUT_SECONDS = 10.0
DEFAULT_MAX_IMAGES_PER_REQUEST = 3


class AIImageDetectionService:
    """Screen uploaded images without blocking grievances."""

    def __init__(
        self,
        *,
        gemini_client: GeminiClient,
        timeout_seconds: float = DEFAULT_TIMEOUT_SECONDS,
        max_images_per_request: int = DEFAULT_MAX_IMAGES_PER_REQUEST,
        max_output_tokens: int = DEFAULT_MAX_OUTPUT_TOKENS,
    ) -> None:
        if timeout_seconds < 1.0:
            raise ValueError("timeout_seconds must be >= 1.0.")
        if max_images_per_request < 1:
            raise ValueError("max_images_per_request must be >= 1.")
        if max_output_tokens < 64:
            raise ValueError("max_output_tokens must be >= 64.")

        self._gemini = gemini_client
        self._timeout_seconds = timeout_seconds
        self._max_images_per_request = max_images_per_request
        self._max_output_tokens = max_output_tokens

    @property
    def max_images_per_request(self) -> int:
        return self._max_images_per_request

    async def evaluate(
        self,
        *,
        attachment: GrievanceAttachment | dict[str, Any],
        previous_result: AIImageDetectionResult | dict[str, Any] | None = None,
    ) -> AIImageDetectionResult:

        decoded = _extract_decoded_images(
            [attachment],
            max_images=1,
        )

        if not decoded:
            return AIImageDetectionResult(
                status="skipped",
                verdict="uncertain",
                reasoning="Valid image data was not available.",
            )

        image_bytes, mime_type, _ = decoded[0]

        image_hash = hashlib.sha256(
            image_bytes
        ).hexdigest()

        if not is_valid_image_bytes(image_bytes, mime_type):
            return AIImageDetectionResult(
                status="skipped",
                verdict="uncertain",
                reasoning="Actual image format did not match supported JPEG, PNG, or WEBP headers.",
                image_hash=image_hash,
            )

        # Reuse a completed result for the same image.
        if previous_result is not None:
            try:
                cached = AIImageDetectionResult.model_validate(
                    previous_result
                )

                if (
                    cached.status == "completed"
                    and cached.image_hash == image_hash
                ):
                    return cached

            except (ValueError, TypeError):
                pass

        try:
            payload = await asyncio.wait_for(
                self._gemini.detect_ai_generated_image(
                    image_bytes=image_bytes,
                    mime_type=mime_type,
                    timeout_seconds=self._timeout_seconds,
                    max_output_tokens=self._max_output_tokens,
                ),
                timeout=self._timeout_seconds + 3.0,
            )

        except TimeoutError as exc:
            logger.warning("AI image screening timed out.")

            return AIImageDetectionResult(
                status="unavailable",
                verdict="uncertain",
                reasoning=(
                    "Automated image screening timed out. "
                    "Manual review remains possible."
                ),
                image_hash=image_hash,
                error_code=type(exc).__name__,
            )

        except GeminiClientError as exc:
            logger.warning(
                "AI image screening unavailable (%s).",
                type(exc).__name__,
            )

            return AIImageDetectionResult(
                status="unavailable",
                verdict="uncertain",
                reasoning=(
                    "Automated image screening is unavailable. "
                    "Manual review remains possible."
                ),
                image_hash=image_hash,
                error_code=type(exc).__name__,
            )

        except Exception as exc:
            logger.warning(
                "AI image screening failed (%s).",
                type(exc).__name__,
            )

            return AIImageDetectionResult(
                status="unavailable",
                verdict="uncertain",
                reasoning="Image screening could not be completed.",
                image_hash=image_hash,
                error_code=type(exc).__name__,
            )

        return AIImageDetectionResult(
            status="completed",
            verdict=payload.verdict,
            reasoning=payload.reasoning,
            image_hash=image_hash,
        )
