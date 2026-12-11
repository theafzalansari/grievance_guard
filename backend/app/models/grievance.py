"""Grievance domain model definitions."""

from datetime import datetime, timezone
from typing import Literal

from pydantic import BaseModel, Field

GrievanceLanguage = Literal["Marathi", "Hindi", "English"]
GrievanceStatus = Literal[
    "submitted",
    "triaged",
    "in_review",
    "escalated",
    "resolved",
    "closed",
]
GrievanceUrgency = Literal["low", "medium", "high", "critical"]
GrievanceSeverity = Literal["low", "medium", "high", "critical"]


class LocationModel(BaseModel):
    """Structured civic location for a grievance."""

    district: str = Field(..., min_length=1, max_length=120)
    taluka: str = Field(..., min_length=1, max_length=120)
    village_or_city: str = Field(..., min_length=1, max_length=120)


class GrievanceDocument(BaseModel):
    """Internal MongoDB document representation for a grievance.

    Citizen personal identifiers are intentionally excluded from this model
    and kept separate from public/operational grievance records.
    """

    grievance_id: str
    title: str
    description: str
    language: GrievanceLanguage
    category: str
    location: LocationModel
    urgency: GrievanceUrgency = "medium"
    severity: GrievanceSeverity = "medium"
    affected_population: int | None = None
    assigned_department: str | None = None
    status: GrievanceStatus = "submitted"
    is_sensitive: bool = False
    identity_hiding_required: bool = False
    auto_resolution_allowed: bool = False
    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))
    updated_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))
