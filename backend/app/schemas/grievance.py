"""Pydantic schemas for grievance API requests and responses."""

from datetime import datetime

from pydantic import BaseModel, Field, field_validator

from app.models.grievance import (
    GrievanceLanguage,
    GrievanceSeverity,
    GrievanceStatus,
    GrievanceUrgency,
)


class LocationSchema(BaseModel):
    """Validated civic location payload."""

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
    """Validated payload for creating a grievance (development stage)."""

    title: str = Field(..., min_length=3, max_length=240)
    description: str = Field(..., min_length=10, max_length=5000)
    language: GrievanceLanguage
    category: str = Field(..., min_length=2, max_length=120)
    location: LocationSchema
    urgency: GrievanceUrgency = "medium"
    severity: GrievanceSeverity = "medium"
    affected_population: int | None = Field(default=None, ge=1, le=10_000_000)
    assigned_department: str | None = Field(default=None, max_length=120)
    is_sensitive: bool = False
    identity_hiding_required: bool = False
    auto_resolution_allowed: bool = False

    @field_validator("title", "description", "category")
    @classmethod
    def strip_text(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Field must not be blank.")
        return cleaned

    @field_validator("assigned_department")
    @classmethod
    def strip_optional_department(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned or None


class GrievanceResponse(BaseModel):
    """Public/operational grievance response without personal citizen identifiers."""

    grievance_id: str
    title: str
    description: str
    language: GrievanceLanguage
    category: str
    location: LocationSchema
    urgency: GrievanceUrgency
    severity: GrievanceSeverity
    affected_population: int | None = None
    assigned_department: str | None = None
    status: GrievanceStatus
    is_sensitive: bool
    identity_hiding_required: bool
    auto_resolution_allowed: bool
    created_at: datetime
    updated_at: datetime


class GrievanceListResponse(BaseModel):
    """Paginated grievance list response."""

    items: list[GrievanceResponse]
    total: int = Field(..., ge=0)
    page: int = Field(..., ge=1)
    page_size: int = Field(..., ge=1)
    total_pages: int = Field(..., ge=0)
