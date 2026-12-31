"""Pydantic schemas for GIS Hotspot Mapping."""

from __future__ import annotations

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field

VisualizationMode = Literal["open_cases", "priority_weighted", "recurrence"]


class IssuePin(BaseModel):
    """The public issue site deliberately confirmed by the reporter."""
    latitude: float = Field(strict=True, ge=-85, le=85, allow_inf_nan=False)
    longitude: float = Field(strict=True, ge=-180, le=180, allow_inf_nan=False)


class GisReportPin(IssuePin):
    grievance_id: str
    district: str
    taluka: str
    area: str
    category: str
    priority: str


class GisHotspotItem(BaseModel):
    cluster_id: str
    taluka: str
    district: str
    latitude: float
    longitude: float
    is_approximate: bool = True
    location_precision_label: str
    category_id: str | None = None
    category: str
    department_ids: list[str] = Field(default_factory=list)
    cluster_status: str
    total_grievances: int = 0
    open_grievances: int = 0
    resolved_grievances: int = 0
    priority_distribution: dict[str, int] = Field(default_factory=dict)
    sla_distribution: dict[str, int] = Field(default_factory=dict)
    priority_weight_score: float = 0.0
    recurrence_count: int = 0
    marker_weight: float = 0.0
    latest_activity_at: datetime | None = None
    grievance_ids: list[str] = Field(default_factory=list)


class UnmappedHotspotItem(BaseModel):
    cluster_id: str
    taluka: str | None = None
    category: str
    total_grievances: int = 0
    open_grievances: int = 0
    grievance_ids: list[str] = Field(default_factory=list)
    reason: str


class GisSummaryMetrics(BaseModel):
    total_hotspots: int = 0
    mapped_hotspots: int = 0
    unmapped_hotspots: int = 0
    total_open_grievances: int = 0
    total_resolved_grievances: int = 0


class GisHotspotListResponse(BaseModel):
    visualization_mode: VisualizationMode
    scope_role: str
    scoped_department_id: str | None = None
    summary: GisSummaryMetrics
    report_pins: list[GisReportPin] = Field(default_factory=list)
    hotspots: list[GisHotspotItem] = Field(default_factory=list)
    unmapped_hotspots: list[UnmappedHotspotItem] = Field(default_factory=list)


class GisGrievanceSummary(BaseModel):
    grievance_id: str
    title: str
    category: str
    status: str
    priority: str
    priority_score: int | None = None
    sla_status: str | None = None
    assigned_department: str | None = None
    created_at: datetime


class GisHotspotDetailResponse(BaseModel):
    hotspot: GisHotspotItem
    grievances: list[GisGrievanceSummary] = Field(default_factory=list)
