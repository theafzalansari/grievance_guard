"""Pydantic schemas for grievance API requests and responses."""

from datetime import datetime
from typing import Any

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from app.models.grievance import (
    GrievanceLanguage,
    GrievanceAttachment,
    GrievancePriority,
    GrievanceSeverity,
    GrievanceStatus,
    GrievanceUrgency,
)
from app.schemas.cluster import DuplicateCandidate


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


class GrievanceCreateRequest(BaseModel):
    """Validated payload for creating a grievance."""

    model_config = ConfigDict(extra="forbid")

    title: str = Field(..., min_length=3, max_length=240)
    description: str = Field(..., min_length=10, max_length=5000)
    complaint_text: str | None = Field(default=None, min_length=10, max_length=5000)
    attachments: list[GrievanceAttachment] = Field(default_factory=list, max_length=3)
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
    is_sensitive: bool = False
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


class GrievanceResponse(BaseModel):
    """Public/operational grievance response without personal citizen identifiers."""

    grievance_id: str
    title: str
    description: str
    complaint_text: str | None = None
    attachments: list[GrievanceAttachment] = Field(default_factory=list, max_length=3)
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
    submitted_by_user_id: str | None = None
    assigned_staff_user_id: str | None = None
    progress_notes: list[dict[str, Any]] = Field(default_factory=list)
    resolution_note: str | None = None


class GrievanceListResponse(BaseModel):
    """Paginated grievance list response."""

    items: list[GrievanceResponse]
    total: int = Field(..., ge=0)
    page: int = Field(..., ge=1)
    page_size: int = Field(..., ge=1)
    total_pages: int = Field(..., ge=0)
