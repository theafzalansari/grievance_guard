"""Audit trail REST API endpoints."""

from datetime import datetime, timezone
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query, status

from app.api.auth_deps import require_officer_route_access
from app.database.audit_repository import AuditRepository
from app.database.client import get_database
from app.schemas.audit import (
    AuditActorType,
    AuditEventResponse,
    AuditLogListResponse,
    AuditLogSummaryResponse,
)
from app.services.audit_service import AuditEventNotFoundError, AuditService

router = APIRouter(
    prefix="/audit-logs",
    tags=["audit-logs"],
    dependencies=[Depends(require_officer_route_access)],
)


def get_audit_service(database: Any = Depends(get_database)) -> AuditService:
    """Provide an AuditService wired to the active MongoDB database."""
    return AuditService(AuditRepository(database))


def _normalize_utc(dt: datetime | None) -> datetime | None:
    if dt is None:
        return None
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


@router.get(
    "/summary",
    response_model=AuditLogSummaryResponse,
    summary="Get audit log activity summary",
)
async def get_audit_summary(
    service: AuditService = Depends(get_audit_service),
) -> AuditLogSummaryResponse:
    """Return aggregate counts of audit events by type and actor."""
    return await service.get_summary()


@router.get(
    "",
    response_model=AuditLogListResponse,
    summary="List audit events with filtering and pagination",
)
async def list_audit_logs(
    event_type: str | None = Query(default=None, min_length=1, max_length=100),
    actor_type: AuditActorType | None = Query(default=None),
    entity_type: str | None = Query(default=None, min_length=1, max_length=64),
    entity_id: str | None = Query(default=None, min_length=1, max_length=64),
    date_from: datetime | None = Query(default=None),
    date_to: datetime | None = Query(default=None),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    service: AuditService = Depends(get_audit_service),
) -> AuditLogListResponse:
    """Return paginated audit log events."""
    return await service.list_events(
        event_type=event_type,
        actor_type=actor_type,
        entity_type=entity_type,
        entity_id=entity_id,
        date_from=_normalize_utc(date_from),
        date_to=_normalize_utc(date_to),
        page=page,
        page_size=page_size,
    )


@router.get(
    "/{event_id}",
    response_model=AuditEventResponse,
    summary="Retrieve a single audit event by event_id",
)
async def get_audit_log_detail(
    event_id: str,
    service: AuditService = Depends(get_audit_service),
) -> AuditEventResponse:
    """Return a single audit event or 404 if not found."""
    try:
        return await service.get_event(event_id)
    except AuditEventNotFoundError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=str(exc),
        ) from exc
