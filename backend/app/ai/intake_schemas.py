"""Strict Pydantic schemas for Gemini structured intake extraction and API responses."""

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.models.grievance import GrievanceLanguage, GrievanceStatus
from app.policies.schemas import PolicyEvaluationResult
from app.schemas.cluster import NearbyIncidentSuggestion

ConfidenceLevel = Literal["high", "medium", "low"]


class IntakeAnalyzeRequest(BaseModel):
    """Citizen complaint text submitted for AI-assisted structuring (never persisted)."""

    model_config = ConfigDict(extra="forbid")

    text: str = Field(..., min_length=10, max_length=5000)
    language: GrievanceLanguage | None = Field(
        default=None,
        description="Optional citizen-selected language hint (Marathi, Hindi, or English)",
    )

    @field_validator("text")
    @classmethod
    def strip_non_empty_text(cls, value: str) -> str:
        cleaned = value.strip()
        if len(cleaned) < 10:
            raise ValueError("Complaint text must be at least 10 characters.")
        return cleaned


class GeminiExtractedPayload(BaseModel):
    """Strict structured JSON schema expected from Gemini."""

    original_text: str
    detected_language: GrievanceLanguage
    complaint_summary: str
    suggested_title: str
    issue_description: str
    suggested_category_id: str | None = None
    suggested_category_name: str | None = None
    suggested_subcategory: str | None = None
    suggested_department_id: str | None = None
    suggested_department_name: str | None = None
    district: str | None = None
    taluka: str | None = None
    village_or_city: str | None = None
    relevant_entities: list[str] = Field(default_factory=list)
    missing_information: list[str] = Field(default_factory=list)
    clarification_questions: list[str] = Field(default_factory=list)
    confidence: ConfidenceLevel
    explanation: str


class ExtractedLocation(BaseModel):
    """Extracted broad location fields (null when not stated by citizen)."""

    district: str | None = None
    taluka: str | None = None
    village_or_city: str | None = None


class ExtractedGrievanceFields(BaseModel):
    """Structured suggestions mapped to the citizen intake form contract."""

    title: str
    description: str
    category_id: str | None = None
    category: str | None = None
    subcategory: str | None = None
    department_id: str | None = None
    assigned_department: str | None = None
    location: ExtractedLocation


class IntakeAnalyzeResponse(BaseModel):
    """Validated AI intake analysis response returned to the citizen workspace."""

    success: bool = True
    original_text: str
    relevance_status: Literal["relevant", "irrelevant", "unclear"] = "relevant"
    detected_language: GrievanceLanguage | None = None
    summary: str
    extracted_fields: ExtractedGrievanceFields
    relevant_entities: list[str] = Field(default_factory=list)
    missing_information: list[str] = Field(default_factory=list)
    requires_clarification: bool = False
    clarification_questions: list[str] = Field(default_factory=list)
    confidence: ConfidenceLevel
    explanation: str
    requires_human_review: bool
    is_sensitive_category: bool = False
    identity_hiding_required: bool = False
    routing_decision: str | None = None
    recommended_status: GrievanceStatus | None = None
    analysis_token: str | None = None
    policy_evaluation: PolicyEvaluationResult | None = None
    trace_id: str | None = None
    nearby_incident: NearbyIncidentSuggestion | None = None

