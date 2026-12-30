"""Typed schemas for Gemini before/after resolution image comparison."""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

AI_SUGGESTED_DISCLAIMER = "AI-suggested, not verified"
MAX_REASONING_WORDS = 40

LikelihoodLevel = Literal["high", "medium", "low", "uncertain"]
ImageCheckStatus = Literal["completed", "skipped", "unavailable"]


def clamp_reasoning_words(
    text: str,
    *,
    max_words: int = MAX_REASONING_WORDS,
    max_chars: int = 400,
) -> str:
    """Normalize whitespace and clamp reasoning to at most `max_words` words and `max_chars` chars."""
    words = text.strip().split()
    if not words:
        return ""
    if len(words) > max_words:
        words = words[:max_words]
    clamped = " ".join(words)
    if len(clamped) > max_chars:
        clamped = clamped[:max_chars].rsplit(" ", 1)[0].strip() or clamped[:max_chars].strip()
    if len(words) == MAX_REASONING_WORDS or len(" ".join(text.strip().split())) > len(clamped):
        clamped = clamped.rstrip(",;:")
        if clamped and not clamped.endswith((".", "!", "?")) and len(clamped) < max_chars:
            clamped = f"{clamped}."
    return clamped


class GeminiImageComparisonPayload(BaseModel):
    """Compact structured JSON returned by Gemini multimodal comparison."""

    same_location_likelihood: LikelihoodLevel
    apparent_fix_likelihood: LikelihoodLevel
    reasoning: str = Field(..., min_length=1, max_length=400)

    @field_validator("reasoning", mode="before")
    @classmethod
    def normalize_reasoning(cls, value: object) -> str:
        from app.services.ai_scope import blocked
        if isinstance(value, str) and blocked(value):
            raise ValueError("Unrelated image assessment.")
        if not isinstance(value, str):
            raise ValueError("Reasoning must be text.")
        cleaned = clamp_reasoning_words(value, max_words=MAX_REASONING_WORDS)
        if not cleaned:
            raise ValueError("Reasoning must not be blank.")
        return cleaned


class BeforeAfterImageCheckResult(BaseModel):
    """Advisory before/after visual comparison result with fixed disclaimer."""

    model_config = ConfigDict(extra="forbid")

    status: ImageCheckStatus
    same_location_likelihood: LikelihoodLevel = "uncertain"
    apparent_fix_likelihood: LikelihoodLevel = "uncertain"
    reasoning: str = Field(..., min_length=1, max_length=400)
    disclaimer: Literal["AI-suggested, not verified"] = AI_SUGGESTED_DISCLAIMER
    before_count: int = Field(default=0, ge=0)
    after_count: int = Field(default=0, ge=0)
    image_pair_hash: str | None = Field(default=None, max_length=64)
    error_code: str | None = Field(default=None, max_length=64)
    checked_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))

    @field_validator("reasoning", mode="before")
    @classmethod
    def normalize_reasoning(cls, value: object) -> str:
        if not isinstance(value, str):
            raise ValueError("Reasoning must be text.")
        cleaned = clamp_reasoning_words(value, max_words=MAX_REASONING_WORDS)
        if not cleaned:
            raise ValueError("Reasoning must not be blank.")
        return cleaned
