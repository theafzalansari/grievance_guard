"""Pydantic schemas for the append-only audit trail system."""

from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, Field

AuditActorType = Literal["AI_SYSTEM", "system", "officer", "citizen"]


class AuditEventResponse(BaseModel):
    """Single structured audit log event."""

    event_id: str
    event_type: str
    actor_type: AuditActorType
    actor_id: str | None = None
    actor_role: str | None = None
    action: str | None = None
    entity_type: str
    entity_id: str
    grievance_id: str | None = None
    model_provider: str | None = None
    model_name: str | None = None
    model_version: str | None = None
    confidence: str | float | None = None
    reasoning_summary: str | None = None
    policy_rule_id: str | None = None
    policy_rule_version: str | None = None
    previous_state: str | None = None
    new_state: str | None = None
    timestamp: datetime
    metadata: dict[str, Any] = Field(default_factory=dict)
    correlation_id: str | None = None
    trace_id: str | None = None
    action_result: str | None = None
    action_metadata: dict[str, Any] = Field(default_factory=dict)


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
