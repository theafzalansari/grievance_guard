"""Pydantic schemas for the officer dashboard summary endpoint."""

from pydantic import BaseModel, Field

from app.schemas.grievance import GrievanceResponse


class ReferenceCounts(BaseModel):
    """Document counts across Phase 1 reference collections."""

    categories: int = Field(..., ge=0)
    department_directory: int = Field(..., ge=0)
    grievance_history: int = Field(..., ge=0)


class DashboardSummaryResponse(BaseModel):
    """Real-time officer dashboard metrics aggregated from MongoDB."""

    total_grievances: int = Field(..., ge=0)
    pending_review: int = Field(..., ge=0)
    sla_at_risk: int = Field(..., ge=0)
    resolved: int = Field(..., ge=0)
    department_grievance_counts: dict[str, int] = Field(default_factory=dict)
    recent_grievances: list[GrievanceResponse] = Field(default_factory=list)
    reference_counts: ReferenceCounts
