
"""Advisory AI-generated image detection schemas."""

from datetime import datetime, timezone
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.ai.image_check_schemas import clamp_reasoning_words


AI_IMAGE_DISCLAIMER = "AI-suggested, not verified"
ALLOWED_DETECTION_MIME_TYPES = frozenset({"image/jpeg", "image/png", "image/webp"})

DetectionStatus = Literal[
    "completed", "skipped", "unavailable"
]

DetectionVerdict = Literal[
    "suspicious", "no_strong_signals", "uncertain"
]


def is_valid_image_bytes(raw_bytes: bytes, mime_type: str) -> bool:
    """Validate actual image file magic bytes against declared MIME type."""
    if not raw_bytes:
        return False
    if mime_type == "image/jpeg":
        return raw_bytes.startswith(b"\xff\xd8\xff")
    if mime_type == "image/png":
        return raw_bytes.startswith(b"\x89PNG\r\n\x1a\n")
    if mime_type == "image/webp":
        return (
            len(raw_bytes) >= 12
            and raw_bytes[:4] == b"RIFF"
            and raw_bytes[8:12] == b"WEBP"
        )
    return False


class GeminiAIImageDetectionPayload(BaseModel):
    """Structured response from Gemini visual screening."""

    verdict: DetectionVerdict
    reasoning: str = Field(
        ..., min_length=1, max_length=400
    )

    @field_validator("reasoning", mode="before")
    @classmethod
    def normalize_reasoning(cls, value: object) -> str:
        from app.services.ai_scope import blocked
        if isinstance(value, str) and blocked(value):
            raise ValueError("Unrelated image assessment.")
        if not isinstance(value, str):
            raise ValueError("Reasoning must be text.")

        cleaned = clamp_reasoning_words(value)

        if not cleaned:
            raise ValueError("Reasoning must not be blank.")

        return cleaned


class AIImageDetectionResult(GeminiAIImageDetectionPayload):
    """Stored advisory detection result."""

    model_config = ConfigDict(extra="forbid")

    status: DetectionStatus
    verdict: DetectionVerdict = "uncertain"

    disclaimer: Literal[
        "AI-suggested, not verified"
    ] = AI_IMAGE_DISCLAIMER

    image_hash: str | None = Field(
        default=None, max_length=64
    )

    error_code: str | None = Field(
        default=None, max_length=64
    )

    checked_at: datetime = Field(
        default_factory=lambda: datetime.now(timezone.utc)
    )


class AIImageDetectionAttachmentItem(BaseModel):
    """Staff-only advisory AI screening status for a single image attachment."""

    model_config = ConfigDict(extra="forbid")

    attachment_id: str = Field(..., min_length=1, max_length=128)
    filename: str = Field(..., min_length=1, max_length=120)
    source: Literal["complaint", "resolution"]
    image_hash: str | None = Field(default=None, max_length=64)
    status: DetectionStatus
    verdict: DetectionVerdict = "uncertain"
    reasoning: str = Field(..., min_length=1, max_length=400)
    disclaimer: Literal["AI-suggested, not verified"] = AI_IMAGE_DISCLAIMER
    error_code: str | None = Field(default=None, max_length=64)
    checked_at: datetime | None = None

    @field_validator("reasoning", mode="before")
    @classmethod
    def normalize_reasoning(cls, value: object) -> str:
        if not isinstance(value, str):
            raise ValueError("Reasoning must be text.")
        cleaned = clamp_reasoning_words(value)
        if not cleaned:
            raise ValueError("Reasoning must not be blank.")
        return cleaned


class AIImageDetectionResponse(BaseModel):
    """Typed staff-only response for GET /api/v1/grievances/{grievance_id}/image-detection."""

    model_config = ConfigDict(extra="forbid")

    grievance_id: str = Field(..., min_length=1, max_length=64)
    feature_enabled: bool = False
    screening_skipped_for_privacy: bool = False
    disclaimer: Literal["AI-suggested, not verified"] = AI_IMAGE_DISCLAIMER
    metadata_provenance_note: str = (
        "Metadata and C2PA provenance checks are unavailable because browser uploads "
        "re-encode images to protect citizen privacy."
    )
    complaint_images: list[AIImageDetectionAttachmentItem] = Field(default_factory=list)
    resolution_images: list[AIImageDetectionAttachmentItem] = Field(default_factory=list)
    generated_at: datetime = Field(
        default_factory=lambda: datetime.now(timezone.utc)
    )
