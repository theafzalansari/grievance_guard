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
GrievancePriority = Literal["low", "medium", "high", "critical"]

ALLOWED_STATUS_TRANSITIONS: dict[str, frozenset[str]] = {
    "submitted": frozenset({"triaged", "in_review", "escalated"}),
    "triaged": frozenset({"in_review", "escalated", "resolved"}),
    "in_review": frozenset({"escalated", "resolved"}),
    "escalated": frozenset({"in_review", "resolved"}),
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
    is_sensitive: bool = False
    identity_hiding_required: bool = False
    auto_resolution_allowed: bool = False
    submission_date: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))
    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))
    updated_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))
