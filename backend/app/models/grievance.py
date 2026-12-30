"""Grievance domain model definitions."""
from app.ai.ai_image_detection_schemas import AIImageDetectionResult
import base64
import binascii
import re
from datetime import datetime, timezone
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from app.ai.image_check_schemas import BeforeAfterImageCheckResult

GrievanceLanguage = Literal["Marathi", "Hindi", "English"]
GrievanceStatus = Literal[
    "submitted",
    "triaged",
    "in_review",
    "escalated",
    "pending_citizen_confirmation",
    "reopened",
    "resolved",
    "closed",
]
GrievanceUrgency = Literal["low", "medium", "high", "critical"]
GrievanceSeverity = Literal["low", "medium", "high", "critical"]
GrievancePriority = Literal["low", "medium", "high", "critical"]
MAX_ATTACHMENT_BYTES = 1_000_000  # Legacy JSON attachments remain bounded for MongoDB documents.
MAX_EVIDENCE_IMAGE_BYTES = 5 * 1024 * 1024
MAX_VIDEO_EVIDENCE_BYTES = 20 * 1024 * 1024
MAX_VIDEO_DURATION_SECONDS = 30.0
EvidenceMimeType = Literal[
    "image/jpeg",
    "image/png",
    "image/webp",
    "video/mp4",
    "video/webm",
    "video/quicktime",
]
EvidenceMediaType = Literal["image", "video"]


class GrievanceAttachment(BaseModel):
    """Validated evidence image attached to a grievance."""

    model_config = ConfigDict(extra="forbid")

    id: str = Field(..., min_length=1, max_length=128)
    filename: str = Field(..., min_length=1, max_length=120)
    mime_type: Literal["image/jpeg", "image/png", "image/webp"]
    data_base64: str = Field(..., min_length=1, max_length=1_333_336)
    size_bytes: int = Field(..., ge=1, le=MAX_ATTACHMENT_BYTES)
    integrity_report: dict[str, object] | None = None

    @field_validator("filename", mode="before")
    @classmethod
    def sanitize_filename(cls, value: object) -> str:
        if not isinstance(value, str):
            raise ValueError("Attachment filename must be text.")
        name = value.replace("\\", "/").rsplit("/", 1)[-1]
        name = re.sub(r"[\x00-\x1f\x7f]", "", name).strip().strip(".")
        if not name:
            raise ValueError("Attachment filename must not be empty.")
        return name[:120]

    @model_validator(mode="after")
    def validate_encoded_data(self) -> "GrievanceAttachment":
        try:
            decoded = base64.b64decode(self.data_base64, validate=True)
        except (binascii.Error, ValueError) as exc:
            raise ValueError("Attachment data must be valid base64.") from exc
        if len(decoded) > MAX_ATTACHMENT_BYTES:
            raise ValueError("Attachment image must be at most 1,000,000 bytes.")
        if len(decoded) != self.size_bytes:
            raise ValueError("Attachment size_bytes must match the decoded image size.")
        return self


class EvidenceMediaItem(BaseModel):
    """Metadata and private Supabase object reference for uploaded image or video evidence."""

    model_config = ConfigDict(extra="forbid")

    evidence_id: str = Field(..., min_length=1, max_length=128)
    storage_path: str = Field(..., min_length=1, max_length=512)
    storage_backend: Literal["supabase"] = "supabase"
    original_filename: str = Field(..., min_length=1, max_length=120)
    mime_type: EvidenceMimeType
    size_bytes: int = Field(..., ge=1, le=MAX_VIDEO_EVIDENCE_BYTES)
    evidence_type: EvidenceMediaType
    duration_seconds: float | None = Field(default=None, gt=0.0, le=MAX_VIDEO_DURATION_SECONDS)
    sha256: str | None = Field(default=None, max_length=64)
    integrity_report: dict[str, object] | None = None
    uploaded_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))

    @field_validator("storage_path")
    @classmethod
    def validate_relative_storage_path(cls, value: str) -> str:
        cleaned = value.strip().lstrip("/")
        if not cleaned or ".." in cleaned or "://" in cleaned or "?" in cleaned:
            raise ValueError("storage_path must be a clean relative object path without tokens.")
        return cleaned

ALLOWED_STATUS_TRANSITIONS: dict[str, frozenset[str]] = {
    "submitted": frozenset({"triaged", "in_review", "escalated"}),
    "triaged": frozenset({"in_review", "escalated", "pending_citizen_confirmation", "resolved"}),
    "in_review": frozenset({"escalated", "pending_citizen_confirmation", "resolved"}),
    "escalated": frozenset({"in_review", "pending_citizen_confirmation", "resolved"}),
    # Officers cannot bypass citizen verification via PATCH /status
    "pending_citizen_confirmation": frozenset(),
    "reopened": frozenset({"in_review", "escalated", "pending_citizen_confirmation"}),
    "resolved": frozenset({"closed", "in_review"}),
    "closed": frozenset(),
}


class LocationModel(BaseModel):
    """Structured civic location for a grievance (broad locality only)."""

    district: str = Field(..., min_length=1, max_length=120)
    taluka: str = Field(..., min_length=1, max_length=120)
    village_or_city: str = Field(..., min_length=1, max_length=120)


class GrievanceDocument(BaseModel):
    """Internal MongoDB document representation for an operational grievance.

    Citizen personal identifiers are intentionally excluded from this model
    and kept separate from public/operational grievance records.
    """

    grievance_id: str
    title: str
    description: str
    complaint_text: str | None = None
    attachments: list[GrievanceAttachment] = Field(default_factory=list, max_length=3)
    complaint_evidence: list[EvidenceMediaItem] = Field(default_factory=list, max_length=4)
    complaint_image_detection: dict[str, AIImageDetectionResult] = Field(
        default_factory=dict
    )
    language: GrievanceLanguage
    category_id: str | None = None
    category: str
    subcategory: str | None = None
    department_id: str | None = None
    assigned_department: str | None = None
    location: LocationModel
    broad_location_taluka: str | None = None
    broad_location_locality: str | None = None
    urgency: GrievanceUrgency = "medium"
    severity: GrievanceSeverity = "medium"
    priority: GrievancePriority = "medium"
    affected_population: int | None = None
    status: GrievanceStatus = "submitted"
    requires_human_review: bool = False
    routing_decision: str | None = None
    is_sensitive: bool = False
    identity_protected: bool = False
    identity_protection_enabled_at: datetime | None = None
    identity_protection_policy_version: str | None = None
    identity_hiding_required: bool = False
    auto_resolution_allowed: bool = False
    followed_cluster_id: str | None = None
    submission_date: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))
    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))
    updated_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))
    # Phase 14: Citizen-Verified Resolution, Dispute & Reopening
    resolution_note: str | None = None
    resolution_proposed_by_user_id: str | None = None
    resolution_proposed_by_name: str | None = None
    resolution_proposed_at: datetime | None = None
    resolution_attachments: list[GrievanceAttachment] = Field(default_factory=list, max_length=3)
    resolution_evidence: list[EvidenceMediaItem] = Field(default_factory=list, max_length=4)
    resolution_image_check: BeforeAfterImageCheckResult | None = None
    resolution_image_detection: dict[str, AIImageDetectionResult] = Field(
        default_factory=dict
    )
    resolution_history: list[dict[str, object]] = Field(default_factory=list)
    citizen_confirmation_status: Literal["pending", "confirmed", "disputed"] | None = None
    citizen_confirmed_at: datetime | None = None
    dispute_reason: str | None = None
    dispute_explanation: str | None = None
    disputed_at: datetime | None = None
    reopened_count: int = 0
    reopened_at: datetime | None = None
    escalation_reason: str | None = None
    # Phase 15: Holistic Priority & Predictive SLA Intelligence
    priority_score: int | None = None
    priority_band: GrievancePriority | None = None
    priority_explanation: dict[str, object] | None = None
    sla_prediction: dict[str, object] | None = None
    latest_sla_alert_at: datetime | None = None
