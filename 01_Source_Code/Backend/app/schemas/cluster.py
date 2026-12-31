"""Pydantic schemas for duplicate detection and incident clustering."""

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

ClusterStatus = Literal["active", "monitoring", "resolved", "archived"]


class DuplicateCandidate(BaseModel):
    """Advisory potential duplicate match for officer review."""

    grievance_id: str
    source: Literal["operational", "historical"]
    similarity_score: float = Field(..., ge=0.0, le=1.0)
    category_id: str | None = None
    category: str | None = None
    district: str | None = None
    taluka: str | None = None
    title: str | None = None


class ClusterLocation(BaseModel):
    """Broad geographic scope of an incident cluster."""

    district: str
    taluka: str | None = None
    village_or_city: str | None = None


class IncidentClusterResponse(BaseModel):
    """Operational incident cluster referencing related grievance IDs."""

    cluster_id: str
    title: str
    summary: str
    grievance_ids: list[str]
    grievance_count: int = Field(..., ge=0)
    category_id: str | None = None
    category: str
    location: ClusterLocation
    average_similarity: float = Field(..., ge=0.0, le=1.0)
    status: ClusterStatus
    created_at: datetime
    updated_at: datetime


class IncidentClusterListResponse(BaseModel):
    """Paginated incident cluster list response."""

    items: list[IncidentClusterResponse]
    total: int = Field(..., ge=0)
    page: int = Field(..., ge=1)
    page_size: int = Field(..., ge=1)
    total_pages: int = Field(..., ge=0)


class ClusterDetectRequest(BaseModel):
    """Optional parameters to trigger incident cluster detection."""

    model_config = ConfigDict(extra="forbid")

    grievance_id: str | None = Field(default=None, max_length=64)
    min_similarity: float | None = Field(default=None, ge=0.3, le=0.99)


class ClusterDetectResponse(BaseModel):
    """Result of running duplicate and cluster detection."""

    evaluated_grievances: int = Field(..., ge=0)
    clusters_created: int = Field(..., ge=0)
    clusters_updated: int = Field(..., ge=0)
    clusters: list[IncidentClusterResponse] = Field(default_factory=list)
    advisory_duplicates: list[DuplicateCandidate] = Field(default_factory=list)


class AddGrievanceToClusterRequest(BaseModel):
    """Payload to attach an existing grievance to an active cluster."""

    model_config = ConfigDict(extra="forbid")

    grievance_id: str = Field(..., min_length=3, max_length=64)
    similarity_score: float | None = Field(default=None, ge=0.0, le=1.0)


class ClusterUpdateRequest(BaseModel):
    """Allowed officer updates on an incident cluster."""

    model_config = ConfigDict(extra="forbid")

    title: str | None = Field(default=None, min_length=3, max_length=240)
    summary: str | None = Field(default=None, min_length=5, max_length=2000)
    status: ClusterStatus | None = None

    
class NearbyIncidentSuggestion(BaseModel):
    """Privacy-safe advisory incident suggestion for citizen intake."""

    model_config = ConfigDict(extra="forbid")

    cluster_id: str
    category: str
    district: str
    taluka: str
    similarity_score: float = Field(..., ge=0.0, le=1.0, exclude=True)
    summary: str
    department: str
    reported_at: datetime
    related_count: int
    status: Literal["active", "monitoring"]


class LinkedIncidentSummary(BaseModel):
    """Privacy-safe aggregate status of a followed incident cluster for citizen tracking."""

    model_config = ConfigDict(extra="forbid")

    cluster_id: str
    category: str
    district: str
    taluka: str | None = None
    status: ClusterStatus
    affected_grievances_count: int = Field(..., ge=1)
    progress_summary: str
    updated_at: datetime
