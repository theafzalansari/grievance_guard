"""Pydantic schemas for the GrievanceGuard Voice Companion."""

from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.models.grievance import GrievanceLanguage

VoiceIntent = Literal[
    "submit_grievance",
    "track_grievance",
    "check_grievance_status",
    "explain_process",
    "identify_department",
    "provide_missing_information",
    "general_help",
]


class VoiceTranscribeResponse(BaseModel):
    """Groq Whisper transcription result (audio is never stored)."""

    transcript: str = Field(..., min_length=1, max_length=5000)
    detected_language: GrievanceLanguage
    confidence: float = Field(default=0.9, ge=0.0, le=1.0)
    duration_seconds: float = Field(..., ge=0.0)
    provider: Literal["groq"] = "groq"
    model: str


class VoiceChatRequest(BaseModel):
    """Citizen conversational turn sent to the Voice Companion."""

    model_config = ConfigDict(extra="forbid")

    session_id: str | None = Field(default=None, max_length=64)
    message: str = Field(..., min_length=1, max_length=3000)
    language: GrievanceLanguage = "English"

    @field_validator("message")
    @classmethod
    def clean_message(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Message cannot be empty.")
        return cleaned


class VoiceDraftSummary(BaseModel):
    """Server-controlled grievance draft built through conversation."""

    title: str | None = None
    description: str | None = None
    language: GrievanceLanguage = "English"
    category_id: str | None = None
    category: str | None = None
    subcategory: str | None = None
    department_id: str | None = None
    department_name: str | None = None
    district: str | None = None
    taluka: str | None = None
    village_or_city: str | None = None
    missing_fields: list[str] = Field(default_factory=list)
    ready_for_confirmation: bool = False
    policy_requires_human_review: bool | None = None
    policy_warnings: list[str] = Field(default_factory=list)


class VoiceChatResponse(BaseModel):
    """Structured Voice Companion response."""

    session_id: str
    intent: VoiceIntent
    assistant_reply: str
    language: GrievanceLanguage
    draft: VoiceDraftSummary | None = None
    grievance_status: dict[str, Any] | None = None
    department_info: dict[str, Any] | None = None
    requires_confirmation: bool = False


class VoiceConfirmSubmitRequest(BaseModel):
    """Explicit citizen confirmation payload to submit a Voice Companion grievance."""

    model_config = ConfigDict(extra="forbid")

    session_id: str = Field(..., min_length=4, max_length=64)
    title: str = Field(..., min_length=3, max_length=200)
    description: str = Field(..., min_length=10, max_length=5000)
    language: GrievanceLanguage = "English"
    category_id: str = Field(..., min_length=2, max_length=32)
    subcategory: str | None = Field(default=None, max_length=120)
    district: str = Field(..., min_length=2, max_length=120)
    taluka: str = Field(..., min_length=2, max_length=120)
    village_or_city: str = Field(..., min_length=2, max_length=120)
    confirm_submission: bool = Field(
        ...,
        description="Must be explicitly true to create the grievance record.",
    )


class VoiceTtsRequest(BaseModel):
    """Text-to-speech synthesis request."""

    model_config = ConfigDict(extra="forbid")

    text: str = Field(..., min_length=1, max_length=1500)
    language: GrievanceLanguage = "English"

    @field_validator("text")
    @classmethod
    def clean_text(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Text for speech synthesis cannot be empty.")
        return cleaned
