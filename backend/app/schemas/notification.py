"""Pydantic schemas for unified citizen email and role-based in-app notifications."""

from __future__ import annotations

from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, Field

from app.schemas.auth import UserRole

NotificationEventType = Literal[
    "GRIEVANCE_SUBMITTED",
    "DEPARTMENT_ASSIGNED",
    "GRIEVANCE_ESCALATED",
    "SLA_AT_RISK",
    "SLA_BREACHED",
    "RESOLUTION_PROPOSED",
    "RESOLUTION_AWAITING_CONFIRMATION",
    "RESOLUTION_CONFIRMED",
    "DISPUTE_REGISTERED",
    "GRIEVANCE_REOPENED",
    "NEW_GRIEVANCE_ASSIGNED",
    "INCIDENT_LINKED",
    "INCIDENT_PROGRESS",
]

EmailDeliveryStatus = Literal["pending", "sent", "failed", "not_applicable"]


class NotificationResponse(BaseModel):
    """Single user-scoped notification record."""

    notification_id: str
    recipient_user_id: str
    recipient_role: UserRole
    grievance_id: str
    event_type: NotificationEventType
    title: str
    message: str
    created_at: datetime
    read_at: datetime | None = None
    is_read: bool = False
    action_url: str
    metadata: dict[str, Any] = Field(default_factory=dict)
    email_delivery_status: EmailDeliveryStatus = "not_applicable"


class NotificationListResponse(BaseModel):
    """Paginated notification list for the authenticated user."""

    items: list[NotificationResponse]
    total: int = Field(..., ge=0)
    unread_count: int = Field(..., ge=0)
    page: int = Field(..., ge=1)
    page_size: int = Field(..., ge=1)
    total_pages: int = Field(..., ge=0)


class UnreadCountResponse(BaseModel):
    """Unread notification count for the authenticated user."""

    unread_count: int = Field(..., ge=0)


class AdminNotificationMonitoringItem(BaseModel):
    """Sanitized system-wide notification & delivery monitoring row (no citizen emails)."""

    notification_id: str
    recipient_user_id: str
    recipient_role: UserRole
    grievance_id: str
    event_type: NotificationEventType
    title: str
    created_at: datetime
    is_read: bool = False
    email_delivery_status: EmailDeliveryStatus = "not_applicable"
    email_retry_count: int = 0
    email_last_attempted_at: datetime | None = None
    email_delivered_at: datetime | None = None
    email_last_error: str | None = None
    email_template_id_used: str | None = None


class AdminNotificationListResponse(BaseModel):
    """Paginated admin notification monitoring list."""

    items: list[AdminNotificationMonitoringItem]
    total: int = Field(..., ge=0)
    page: int = Field(..., ge=1)
    page_size: int = Field(..., ge=1)
    total_pages: int = Field(..., ge=0)
