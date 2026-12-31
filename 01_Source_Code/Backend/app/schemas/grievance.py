"""Pydantic schemas for grievance API requests and responses."""

from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field, PrivateAttr, field_validator, model_validator

from app.ai.image_check_schemas import BeforeAfterImageCheckResult

from app.models.grievance import (
    EvidenceMediaItem,
    EvidenceMediaType,
    EvidenceMimeType,
    GrievanceAttachment,
    GrievanceLanguage,
    GrievancePriority,
    GrievanceSeverity,
    GrievanceStatus,
    GrievanceUrgency,
)
from app.schemas.cluster import DuplicateCandidate, LinkedIncidentSummary


from app.schemas.gis import IssuePin


class LocationSchema(BaseModel):
    """Validated broad civic location payload."""

    model_config = ConfigDict(extra="forbid")

    district: str = Field(..., min_length=1, max_length=120)
    taluka: str = Field(..., min_length=1, max_length=120)
    village_or_city: str = Field(..., min_length=1, max_length=120)

    @field_validator("district", "taluka", "village_or_city")
    @classmethod
    def strip_non_empty(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Location field must not be blank.")
        return cleaned


class EvidencePrecheckResponse(BaseModel):
    """Non-persistent strict camera verification result returned before submission."""

    status: Literal["verified_camera", "rejected"]
    is_real_camera: bool
    captured_at: str | None = None
    uploaded_at: str
    camera_make: str | None = None
    camera_model: str | None = None
    is_duplicate: bool = False
    checks: dict[str, bool] = Field(default_factory=dict)
    reasons: list[str] = Field(default_factory=list)


class NearbyReviewRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    title: str = Field(min_length=3, max_length=240)
    description: str = Field(min_length=10, max_length=5000)
    category_id: str = Field(min_length=1, max_length=32)
    location: LocationSchema


class GrievanceCreateRequest(BaseModel):
    """Validated payload for creating a grievance."""

    answers_json: dict[str, bool | int | str] = Field(default_factory=dict, max_length=50, strict=True)
    policy_version: str | None = None
    expected_owner: str | None = None

    model_config = ConfigDict(extra="forbid")

    title: str = Field(..., min_length=3, max_length=240)
    description: str = Field(..., min_length=10, max_length=5000)
    complaint_text: str | None = Field(default=None, min_length=10, max_length=5000)
    attachments: list[GrievanceAttachment] = Field(default_factory=list, max_length=3)
    complaint_evidence: list[EvidenceMediaItem] = Field(default_factory=list, max_length=4)
    language: GrievanceLanguage
    category_id: str | None = Field(default=None, max_length=32)
    category: str | None = Field(default=None, min_length=2, max_length=120)
    subcategory: str | None = Field(default=None, max_length=160)
    location: LocationSchema
    urgency: GrievanceUrgency = "medium"
    severity: GrievanceSeverity = "medium"
    priority: GrievancePriority = "medium"
    affected_population: int | None = Field(default=None, ge=1, le=10_000_000)
    department_id: str | None = Field(default=None, max_length=32)
    assigned_department: str | None = Field(default=None, max_length=120)
    analysis_token: str | None = Field(default=None, max_length=2048)
    trace_id: str | None = Field(default=None, max_length=128)
    ai_provenance: dict[str, Any] | None = Field(default=None)
    issue_pin: IssuePin | None = None
    file_independently: bool = False
    follow_cluster_id: str | None = Field(default=None, max_length=64)
    is_sensitive: bool = False
    identity_protected: bool = Field(default=False, strict=True)
    identity_hiding_required: bool = False
    auto_resolution_allowed: bool = False

    @field_validator("title", "description")
    @classmethod
    def strip_required_text(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Field must not be blank.")
        return cleaned

    @field_validator(
        "complaint_text",
        "category_id",
        "category",
        "subcategory",
        "department_id",
        "assigned_department",
        "analysis_token",
        "follow_cluster_id",
    )
    @classmethod
    def strip_optional_text(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned or None

    @model_validator(mode="after")
    def require_category_or_category_id(self) -> "GrievanceCreateRequest":
        if not self.category and not self.category_id:
            raise ValueError("Either 'category_id' or 'category' must be provided.")
        return self


class GrievanceUpdateRequest(BaseModel):
    """Validated partial update payload (excludes protected/policy-derived fields)."""

    answers_json: dict[str, bool | int | str] = Field(default_factory=dict, max_length=50)

    model_config = ConfigDict(extra="forbid")

    title: str | None = Field(default=None, min_length=3, max_length=240)
    description: str | None = Field(default=None, min_length=10, max_length=5000)
    complaint_text: str | None = Field(default=None, min_length=10, max_length=5000)
    category_id: str | None = Field(default=None, max_length=32)
    category: str | None = Field(default=None, min_length=2, max_length=120)
    subcategory: str | None = Field(default=None, max_length=160)
    department_id: str | None = Field(default=None, max_length=32)
    assigned_department: str | None = Field(default=None, max_length=120)
    location: LocationSchema | None = None
    urgency: GrievanceUrgency | None = None
    severity: GrievanceSeverity | None = None
    priority: GrievancePriority | None = None
    affected_population: int | None = Field(default=None, ge=1, le=10_000_000)

    @field_validator("title", "description", "complaint_text", "category", "subcategory")
    @classmethod
    def strip_non_blank_optional(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Updated text field must not be blank.")
        return cleaned

    @field_validator("category_id", "department_id", "assigned_department")
    @classmethod
    def strip_optional_ref(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned or None


class GrievanceStatusUpdateRequest(BaseModel):
    """Validated controlled status transition payload."""

    model_config = ConfigDict(extra="forbid")

    status: GrievanceStatus


class ProposeResolutionRequest(BaseModel):
    """Officer/department resolution proposal entering pending citizen confirmation."""

    model_config = ConfigDict(extra="forbid")

    resolution_remarks: str = Field(..., min_length=5, max_length=2000)
    attachments: list[GrievanceAttachment] = Field(default_factory=list, max_length=3)

    @field_validator("resolution_remarks")
    @classmethod
    def clean_remarks(cls, value: str) -> str:
        cleaned = value.strip()
        if len(cleaned) < 5:
            raise ValueError("Resolution remarks must be at least 5 characters.")
        return cleaned


class CitizenConfirmResolutionRequest(BaseModel):
    """Citizen confirmation of an officer's proposed resolution."""

    model_config = ConfigDict(extra="forbid")

    feedback: str | None = Field(default=None, max_length=1000)


class CitizenDisputeResolutionRequest(BaseModel):
    """Citizen dispute of a proposed resolution, reopening & escalating the grievance."""

    model_config = ConfigDict(extra="forbid")

    dispute_reason: str = Field(..., min_length=5, max_length=500)
    additional_explanation: str | None = Field(default=None, max_length=2000)

    @field_validator("dispute_reason")
    @classmethod
    def clean_reason(cls, value: str) -> str:
        cleaned = value.strip()
        if len(cleaned) < 5:
            raise ValueError("Dispute reason must be at least 5 characters.")
        return cleaned

    @field_validator("additional_explanation")
    @classmethod
    def clean_explanation(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned or None


class GrievanceResponse(BaseModel):
    """Public/operational grievance response without personal citizen identifiers."""

    _replayed: bool = PrivateAttr(default=False)

    grievance_id: str
    title: str
    description: str
    complaint_text: str | None = None
    attachments: list[GrievanceAttachment] = Field(default_factory=list, max_length=3)
    complaint_evidence: list[EvidenceMediaItem] = Field(default_factory=list, max_length=4)
    language: GrievanceLanguage
    category_id: str | None = None
    category: str
    subcategory: str | None = None
    department_id: str | None = None
    assigned_department: str | None = None
    location: LocationSchema
    broad_location_taluka: str | None = None
    broad_location_locality: str | None = None
    urgency: GrievanceUrgency
    severity: GrievanceSeverity
    priority: GrievancePriority = "medium"
    affected_population: int | None = None
    status: GrievanceStatus
    requires_human_review: bool = False
    routing_decision: str | None = None
    is_sensitive: bool
    identity_hiding_required: bool
    auto_resolution_allowed: bool
    submission_date: datetime
    created_at: datetime
    updated_at: datetime
    potential_duplicates: list[DuplicateCandidate] = Field(default_factory=list)
    followed_cluster_id: str | None = None
    follow_cluster_status: Literal["linked", "failed"] | None = None
    follow_cluster_message: str | None = None
    linked_incident: LinkedIncidentSummary | None = None
    identity_protected: bool = False
    submitted_by_user_id: str | None = None
    assigned_staff_user_id: str | None = None
    assignment_history: list[dict[str, Any]] = Field(default_factory=list)
    progress_notes: list[dict[str, Any]] = Field(default_factory=list)
    resolution_note: str | None = None
    resolution_proposed_by_user_id: str | None = None
    resolution_proposed_by_name: str | None = None
    resolution_proposed_at: datetime | None = None
    resolution_attachments: list[GrievanceAttachment] = Field(default_factory=list, max_length=3)
    resolution_evidence: list[EvidenceMediaItem] = Field(default_factory=list, max_length=4)
    resolution_image_check: BeforeAfterImageCheckResult | None = None
    resolution_history: list[dict[str, Any]] = Field(default_factory=list)
    citizen_confirmation_status: str | None = None
    citizen_confirmed_at: datetime | None = None
    dispute_reason: str | None = None
    dispute_explanation: str | None = None
    disputed_at: datetime | None = None
    reopened_count: int = 0
    reopened_at: datetime | None = None
    escalation_reason: str | None = None
    priority_score: int | None = None
    priority_band: GrievancePriority | None = None
    priority_explanation: dict[str, Any] | None = None
    sla_prediction: dict[str, Any] | None = None
    latest_sla_alert_at: datetime | None = None


class GrievanceListResponse(BaseModel):
    """Paginated grievance list response."""

    items: list[GrievanceResponse]
    total: int = Field(..., ge=0)
    page: int = Field(..., ge=1)
    page_size: int = Field(..., ge=1)
    total_pages: int = Field(..., ge=0)


class EvidenceSignedUrlItem(BaseModel):
    """Short-lived signed access URL returned only to authorized users."""

    evidence_id: str
    source: Literal["complaint", "resolution"]
    evidence_type: EvidenceMediaType
    mime_type: EvidenceMimeType
    original_filename: str
    size_bytes: int
    duration_seconds: float | None = None
    signed_url: str
    expires_in_seconds: int


class EvidenceSignedUrlsResponse(BaseModel):
    """Authorized short-lived signed URLs for complaint and resolution evidence."""

    grievance_id: str
    items: list[EvidenceSignedUrlItem] = Field(default_factory=list)
    generated_at: datetime
