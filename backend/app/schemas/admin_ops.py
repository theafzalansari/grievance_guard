"""Pydantic schemas for Administrator Operational Control Centre."""

from __future__ import annotations

from datetime import datetime
from typing import Any

from pydantic import BaseModel, ConfigDict, Field, field_validator


class AdminOverviewKpis(BaseModel):
    total_grievances: int = 0
    submitted: int = 0
    in_progress: int = 0
    pending_citizen_confirmation: int = 0
    resolved: int = 0
    escalated: int = 0
    overdue_breached: int = 0


class DepartmentPerformanceItem(BaseModel):
    department_id: str
    department_name: str
    staff_count: int = 0
    total_assigned: int = 0
    pending: int = 0
    resolved: int = 0
    overdue: int = 0
    escalated: int = 0
    resolution_rate: float = 0.0
    avg_resolution_hours: float | None = None


class OfficerPerformanceItem(BaseModel):
    user_id: str
    full_name: str
    email: str
    role: str
    department_id: str | None = None
    department_name: str | None = None
    is_active: bool = True
    assigned_grievances: int = 0
    pending: int = 0
    resolved: int = 0
    overdue: int = 0
    escalated: int = 0
    avg_resolution_hours: float | None = None
    last_activity_at: datetime | None = None


class PriorityAttentionItem(BaseModel):
    grievance_id: str
    title: str
    bucket: str
    status: str
    priority_score: int | None = None
    priority_band: str | None = None
    assigned_department: str | None = None
    sla_status: str | None = None
    created_at: datetime


class OperationalActivityItem(BaseModel):
    event_id: str
    event_type: str
    actor_type: str
    actor_id: str | None = None
    actor_role: str | None = None
    grievance_id: str | None = None
    reasoning_summary: str | None = None
    timestamp: datetime


class AdminOverviewResponse(BaseModel):
    kpis: AdminOverviewKpis
    departments: list[DepartmentPerformanceItem]
    officers: list[OfficerPerformanceItem]
    priority_attention: list[PriorityAttentionItem]
    recent_activity: list[OperationalActivityItem]


class AdminDepartmentDetailResponse(BaseModel):
    summary: DepartmentPerformanceItem
    officers: list[OfficerPerformanceItem]
    grievances: list[dict[str, Any]]
    recent_activity: list[OperationalActivityItem]


class AdminOfficerDetailResponse(BaseModel):
    officer: OfficerPerformanceItem
    grievances: list[dict[str, Any]]
    recent_activity: list[OperationalActivityItem]


class AdminAssignGrievanceRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    department_id: str = Field(..., min_length=1, max_length=32)
    assigned_staff_user_id: str | None = Field(default=None, max_length=64)
    reason: str | None = Field(default=None, max_length=500)

    @field_validator("department_id")
    @classmethod
    def clean_dept(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("department_id must not be blank.")
        return cleaned

    @field_validator("reason", "assigned_staff_user_id")
    @classmethod
    def clean_optional(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned or None
