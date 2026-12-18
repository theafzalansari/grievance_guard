"""Development-stage grievance CRUD and controlled status REST endpoints."""

from datetime import datetime, timezone
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query, status

from app.api.auth_deps import get_optional_current_user, require_officer_route_access, require_roles
from app.api.clusters import get_cluster_service
from app.api.sla import get_sla_service
from app.core.config import Settings, get_settings
from app.database.audit_repository import AuditRepository
from app.database.client import get_database
from app.database.grievance_repository import GrievanceRepository
from app.database.reference_repository import ReferenceRepository
from app.schemas.auth import UserPublicResponse
from app.services.audit_service import AuditService
from app.models.grievance import (
    GrievanceLanguage,
    GrievancePriority,
    GrievanceStatus,
)
from app.policies.analysis_token import InvalidAnalysisTokenError
from app.schemas.grievance import (
    GrievanceCreateRequest,
    GrievanceListResponse,
    GrievanceResponse,
    GrievanceStatusUpdateRequest,
    GrievanceUpdateRequest,
    ProposeResolutionRequest,
)
from app.services.grievance_service import (
    ConflictStateError,
    GrievanceNotFoundError,
    GrievanceService,
    InvalidReferenceError,
    InvalidStatusTransitionError,
)
from app.services.notification_service import NotificationService

router = APIRouter(prefix="/grievances", tags=["grievances"])


def get_grievance_service(
    database: Any = Depends(get_database),
    settings: Settings = Depends(get_settings),
) -> GrievanceService:
    """Provide a GrievanceService wired to operational, reference, audit, and cluster services."""
    audit_service = AuditService(AuditRepository(database))
    cluster_service = get_cluster_service(database=database, settings=settings)
    notification_service = NotificationService(database=database, settings=settings)
    sla_service = get_sla_service(database=database, settings=settings)
    return GrievanceService(
        repository=GrievanceRepository(database),
        reference_repository=ReferenceRepository(database),
        audit_service=audit_service,
        cluster_service=cluster_service,
        notification_service=notification_service,
        sla_service=sla_service,
    )


def _normalize_utc(dt: datetime | None) -> datetime | None:
    if dt is None:
        return None
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


@router.post(
    "",
    response_model=GrievanceResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Create a grievance (development stage)",
)
async def create_grievance(
    payload: GrievanceCreateRequest,
    service: GrievanceService = Depends(get_grievance_service),
    current_user: UserPublicResponse | None = Depends(get_optional_current_user),
) -> GrievanceResponse:
    """Validate and persist a new grievance with a unique grievance_id."""
    try:
        return await service.create_grievance(
            payload,
            submitted_by_user_id=current_user.user_id if current_user else None,
        )
    except (InvalidReferenceError, InvalidAnalysisTokenError) as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(exc),
        ) from exc


@router.get(
    "",
    response_model=GrievanceListResponse,
    summary="List grievances with pagination, search, and filtering",
    dependencies=[Depends(require_officer_route_access)],
)
async def list_grievances(
    search: str | None = Query(default=None, min_length=1, max_length=64),
    status_filter: GrievanceStatus | None = Query(default=None, alias="status"),
    category_id: str | None = Query(default=None, min_length=1, max_length=32),
    category: str | None = Query(default=None, min_length=1, max_length=120),
    department_id: str | None = Query(default=None, min_length=1, max_length=32),
    department: str | None = Query(default=None, min_length=1, max_length=120),
    priority: GrievancePriority | None = Query(default=None),
    language: GrievanceLanguage | None = Query(default=None),
    taluka: str | None = Query(default=None, min_length=1, max_length=120),
    sla_risk: str | None = Query(default=None, min_length=1, max_length=32),
    sort_by: str | None = Query(default=None, pattern="^(created_at|priority_score)$"),
    date_from: datetime | None = Query(default=None),
    date_to: datetime | None = Query(default=None),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    service: GrievanceService = Depends(get_grievance_service),
) -> GrievanceListResponse:
    """Return paginated grievances matching MongoDB query filters."""
    return await service.list_grievances(
        search=search,
        status=status_filter,
        category_id=category_id,
        category=category,
        department_id=department_id,
        department=department,
        priority=priority,
        language=language,
        taluka=taluka,
        sla_risk=sla_risk,
        sort_by=sort_by,
        date_from=_normalize_utc(date_from),
        date_to=_normalize_utc(date_to),
        page=page,
        page_size=page_size,
    )


@router.get(
    "/{grievance_id}",
    response_model=GrievanceResponse,
    summary="Get a single grievance by grievance_id",
)
async def get_grievance(
    grievance_id: str,
    service: GrievanceService = Depends(get_grievance_service),
    current_user: UserPublicResponse | None = Depends(get_optional_current_user),
) -> GrievanceResponse:
    """Retrieve a single grievance or return 404 if not found."""
    try:
        record = await service.get_grievance(grievance_id)
    except GrievanceNotFoundError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=str(exc),
        ) from exc
    if (
        current_user is not None
        and current_user.role == "citizen"
        and record.submitted_by_user_id
        and record.submitted_by_user_id != current_user.user_id
    ):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You do not have permission to view this grievance.",
        )
    return record


@router.patch(
    "/{grievance_id}",
    response_model=GrievanceResponse,
    summary="Partially update permitted grievance fields",
    dependencies=[Depends(require_officer_route_access)],
)
async def update_grievance(
    grievance_id: str,
    payload: GrievanceUpdateRequest,
    service: GrievanceService = Depends(get_grievance_service),
) -> GrievanceResponse:
    """Partially update permitted operational fields on an existing grievance."""
    try:
        return await service.update_grievance(grievance_id, payload)
    except GrievanceNotFoundError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=str(exc),
        ) from exc
    except InvalidReferenceError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(exc),
        ) from exc


@router.patch(
    "/{grievance_id}/status",
    response_model=GrievanceResponse,
    summary="Controlled status transition for a grievance",
    dependencies=[Depends(require_officer_route_access)],
)
async def update_grievance_status(
    grievance_id: str,
    payload: GrievanceStatusUpdateRequest,
    service: GrievanceService = Depends(get_grievance_service),
) -> GrievanceResponse:
    """Validate and apply a controlled status transition."""
    try:
        return await service.update_grievance_status(grievance_id, payload)
    except GrievanceNotFoundError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=str(exc),
        ) from exc
    except InvalidStatusTransitionError as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=str(exc),
        ) from exc


@router.post(
    "/{grievance_id}/propose-resolution",
    response_model=GrievanceResponse,
    summary="Officer proposes resolution, entering pending_citizen_confirmation",
)
async def propose_grievance_resolution(
    grievance_id: str,
    payload: ProposeResolutionRequest,
    officer: UserPublicResponse = Depends(require_roles("officer", "admin")),
    service: GrievanceService = Depends(get_grievance_service),
) -> GrievanceResponse:
    try:
        return await service.propose_resolution(grievance_id, payload, actor=officer)
    except GrievanceNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except (InvalidStatusTransitionError, ConflictStateError) as exc:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc)) from exc
