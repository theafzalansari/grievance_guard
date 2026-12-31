"""Pydantic schemas for multilingual speech-to-text (never persisted)."""

from pydantic import BaseModel, ConfigDict, Field

from app.models.grievance import GrievanceLanguage


class GeminiTranscriptionPayload(BaseModel):
    """Strict structured JSON schema expected from Gemini audio transcription."""

    speech_detected: bool
    transcript: str = ""
    detected_language: GrievanceLanguage | None = None


class TranscribeResponse(BaseModel):
    """Transcript returned to the citizen for review/editing. No grievance is created."""

    model_config = ConfigDict(extra="forbid")

    success: bool = True
    transcript: str = Field(..., min_length=1, max_length=5000)
    detected_language: GrievanceLanguage | None = None
    duration_seconds: float = Field(..., ge=0)
    requires_user_review: bool = True
