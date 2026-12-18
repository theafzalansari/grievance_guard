"""Pydantic schemas for SLA intelligence, deadlines, and escalation tracking."""

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field

SlaStatus = Literal["ON_TRACK", "AT_RISK", "BREACHED", "RESOLVED"]
SlaEscalationLevel = Literal["AT_RISK", "BREACHED", "CITIZEN_DISPUTED"]


class SlaGrievanceDetail(BaseModel):
    """Computed SLA status and deadline metrics for a single grievance."""

    grievance_id: str
    title: str
    category_id: str | None = None
    category: str
    department_id: str | None = None
    assigned_department: str | None = None
    priority: str = "medium"
    grievance_status: str
    sla_days: int | None = None
    submission_timestamp: datetime | None = None
    due_date: datetime | None = None
    elapsed_hours: float = 0.0
    remaining_hours: float = 0.0
    overdue_hours: float = 0.0
    sla_status: SlaStatus
    policy_available: bool = True


class SlaSummaryResponse(BaseModel):
    """Aggregate SLA metrics across operational grievances."""

    total_grievances: int = Field(..., ge=0)
    total_active: int = Field(..., ge=0)
    on_track: int = Field(..., ge=0)
    at_risk: int = Field(..., ge=0)
    breached: int = Field(..., ge=0)
    resolved: int = Field(..., ge=0)
    compliance_percentage: float = Field(..., ge=0.0, le=100.0)


class SlaGrievanceListResponse(BaseModel):
    """Paginated SLA-evaluated grievances list."""

    items: list[SlaGrievanceDetail]
    total: int = Field(..., ge=0)
    page: int = Field(..., ge=1)
    page_size: int = Field(..., ge=1)
    total_pages: int = Field(..., ge=0)


class SlaEscalationResponse(BaseModel):
    """Recorded SLA escalation event."""

    escalation_id: str
    grievance_id: str
    escalation_level: SlaEscalationLevel
    sla_status: SlaStatus
    category_id: str | None = None
    department_id: str | None = None
    assigned_department: str | None = None
    due_date: datetime | None = None
    overdue_hours: float = 0.0
    created_at: datetime


class SlaEscalationListResponse(BaseModel):
    """Paginated SLA escalation history list."""

    items: list[SlaEscalationResponse]
    total: int = Field(..., ge=0)
    page: int = Field(..., ge=1)
    page_size: int = Field(..., ge=1)
    total_pages: int = Field(..., ge=0)
