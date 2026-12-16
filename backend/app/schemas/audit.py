"""Pydantic schemas for the append-only audit trail system."""

from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, Field

AuditActorType = Literal["system", "officer", "citizen"]


class AuditEventResponse(BaseModel):
    """Single structured audit log event."""

    event_id: str
    event_type: str
    actor_type: AuditActorType
    actor_id: str | None = None
    entity_type: str
    entity_id: str
    timestamp: datetime
    metadata: dict[str, Any] = Field(default_factory=dict)
    correlation_id: str | None = None


class AuditLogListResponse(BaseModel):
    """Paginated audit log list response."""

    items: list[AuditEventResponse]
    total: int = Field(..., ge=0)
    page: int = Field(..., ge=1)
    page_size: int = Field(..., ge=1)
    total_pages: int = Field(..., ge=0)


class AuditLogSummaryResponse(BaseModel):
    """Aggregate summary of audit activity."""

    total_events: int = Field(..., ge=0)
    by_event_type: dict[str, int] = Field(default_factory=dict)
    by_actor_type: dict[str, int] = Field(default_factory=dict)
    latest_event_at: datetime | None = None
