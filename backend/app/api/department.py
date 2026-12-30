"""Department Workspace API endpoints (strictly scoped to user's department)."""

from __future__ import annotations

import math
from datetime import datetime, timezone
from typing import Any

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, UploadFile, status
from pydantic import BaseModel, ConfigDict, Field, ValidationError
from pymongo.asynchronous.database import AsyncDatabase

from app.api.auth_deps import require_department_access
from app.api.grievances import get_grievance_service
from app.api.sla import get_sla_service
from app.core.config import Settings, get_settings
from app.database.audit_repository import AuditRepository
from app.database.auth_repository import AuthRepository
from app.database.client import get_database
from app.database.grievance_repository import GrievanceRepository
from app.models.grievance import ALLOWED_STATUS_TRANSITIONS, GrievanceStatus
from app.schemas.auth import UserPublicResponse
from app.schemas.grievance import (
    EvidenceSignedUrlsResponse,
    GrievanceListResponse,
    GrievanceResponse,
    ProposeResolutionRequest,
)
from app.schemas.sla import SlaGrievanceListResponse, SlaStatus
from app.services.audit_service import AuditService
from app.services.auth_service import to_user_public
from app.services.evidence_storage_service import (
    EvidenceStorageUnavailableError,
    EvidenceValidationError,
)
from app.services.grievance_service import (
    ConflictStateError,
    GrievanceNotFoundError,
    GrievanceService,
    InvalidStatusTransitionError,
    OwnershipError,
    _to_grievance_response,
)
from app.services.notification_service import NotificationService
from app.services.sla_service import SlaService

router = APIRouter(prefix="/department", tags=["department"])


class DepartmentGrievanceUpdateRequest(BaseModel):
    """Permitted department workflow update payload (cannot change department_id or policy flags)."""

    model_config = ConfigDict(extra="forbid")

    status: GrievanceStatus | None = None
    assigned_staff_user_id: str | None = Field(default=None, max_length=64)
    progress_note: str | None = Field(default=None, min_length=2, max_length=1000)
    resolution_note: str | None = Field(default=None, min_length=2, max_length=2000)


def _resolve_department_scope(user: UserPublicResponse, requested_dept_id: str | None) -> str:
    if user.role == "admin" and requested_dept_id:
        return requested_dept_id
    if not user.department_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="No department assigned to this account.",
        )
    if requested_dept_id and requested_dept_id != user.department_id and user.role != "admin":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Cross-department access is not permitted.",
        )
    return user.department_id


@router.get("/overview")
async def get_department_overview(
    department_id: str | None = Query(default=None),
    user: UserPublicResponse = Depends(require_department_access),
    database: AsyncDatabase[dict[str, Any]] = Depends(get_database),
    sla_service: SlaService = Depends(get_sla_service),
) -> dict[str, Any]:
    dept_id = _resolve_department_scope(user, department_id)
    repo = GrievanceRepository(database)
    items, total = await repo.list_grievances(
        department_id=dept_id, page=1, page_size=200, department_summary=True
    )

    newly_assigned = sum(1 for d in items if d.get("status") in {"submitted", "triaged"})
    pending_review = sum(1 for d in items if d.get("status") == "in_review")
    escalated = sum(1 for d in items if d.get("status") == "escalated")
    resolved = sum(1 for d in items if d.get("status") in {"resolved", "closed"})

    sla_list = await sla_service.list_sla_grievances(department_id=dept_id, page=1, page_size=200)
    sla_at_risk = sum(1 for s in sla_list.items if s.sla_status == "AT_RISK")
    overdue = sum(1 for s in sla_list.items if s.sla_status == "BREACHED")

    return {
        "department_id": dept_id,
        "department_name": user.department_name,
        "total_assigned": total,
        "newly_assigned": newly_assigned,
        "pending_review": pending_review,
        "in_progress": pending_review + escalated,
        "resolved": resolved,
        "sla_at_risk": sla_at_risk,
        "overdue": overdue,
    }


@router.get("/grievances", response_model=GrievanceListResponse)
async def list_department_grievances(
    search: str | None = Query(default=None),
    status_filter: GrievanceStatus | None = Query(default=None, alias="status"),
    priority: str | None = Query(default=None),
    category_id: str | None = Query(default=None, min_length=1, max_length=32),
    taluka: str | None = Query(default=None, min_length=1, max_length=120),
    sla_risk: str | None = Query(default=None, min_length=1, max_length=32),
    sort_by: str | None = Query(default=None, pattern="^(created_at|priority_score)$"),
    department_id: str | None = Query(default=None),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=10, ge=1, le=50),
    user: UserPublicResponse = Depends(require_department_access),
    database: AsyncDatabase[dict[str, Any]] = Depends(get_database),
) -> GrievanceListResponse:
    dept_id = _resolve_department_scope(user, department_id)
    repo = GrievanceRepository(database)
    items, total = await repo.list_grievances(
        search=search,
        status=status_filter,
        priority=priority,
        category_id=category_id,
        taluka=taluka,
        sla_risk=sla_risk,
        sort_by=sort_by,
        department_id=dept_id,
        page=page,
        page_size=page_size,
    )
    total_pages = math.ceil(total / page_size) if total > 0 else 0
    return GrievanceListResponse(
        items=[_to_grievance_response(d) for d in items],
        total=total,
        page=page,
        page_size=page_size,
        total_pages=total_pages,
    )


@router.patch("/grievances/{grievance_id}", response_model=GrievanceResponse)
async def update_department_grievance(
    grievance_id: str,
    payload: DepartmentGrievanceUpdateRequest,
    user: UserPublicResponse = Depends(require_department_access),
    database: AsyncDatabase[dict[str, Any]] = Depends(get_database),
    settings: Settings = Depends(get_settings),
) -> GrievanceResponse:
    dept_id = _resolve_department_scope(user, None)
    repo = GrievanceRepository(database)
    existing = await repo.get_by_grievance_id(grievance_id)
    if existing is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Grievance not found.")
    if existing.get("department_id") != dept_id and user.role != "admin":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You cannot modify grievances assigned to another department.",
        )

    updates: dict[str, Any] = {"updated_at": datetime.now(timezone.utc)}

    if payload.status is not None and payload.status != existing["status"]:
        allowed = ALLOWED_STATUS_TRANSITIONS.get(existing["status"], frozenset())
        if payload.status not in allowed:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"Cannot transition from '{existing['status']}' to '{payload.status}'.",
            )
        updates["status"] = payload.status

    if payload.assigned_staff_user_id is not None:
        auth_repo = AuthRepository(database)
        staff_doc = await auth_repo.get_user_by_id(payload.assigned_staff_user_id)
        if staff_doc is None or staff_doc.get("department_id") != existing.get("department_id"):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Assigned staff must be an active member of this department.",
            )
        updates["assigned_staff_user_id"] = payload.assigned_staff_user_id

    if payload.resolution_note is not None:
        updates["resolution_note"] = payload.resolution_note.strip()

    if payload.progress_note is not None:
        notes = list(existing.get("progress_notes") or [])
        notes.append(
            {
                "note": payload.progress_note.strip(),
                "author_name": user.full_name,
                "author_role": user.role,
                "created_at": datetime.now(timezone.utc).isoformat(),
            }
        )
        updates["progress_notes"] = notes

    updated_doc = await repo.update_fields(grievance_id, updates, actor=user)
    if updated_doc is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Grievance not found.")

    audit = AuditService(AuditRepository(database))
    await audit.record_event(
        event_type="DEPARTMENT_GRIEVANCE_UPDATED",
        actor_type="officer",
        actor_id=user.user_id,
        entity_type="grievance",
        entity_id=grievance_id,
        metadata={
            "department_id": existing.get("department_id"),
            "status": updated_doc.get("status"),
            "assigned_staff_user_id": updated_doc.get("assigned_staff_user_id"),
        },
    )
    if payload.status is not None and payload.status != existing.get("status"):
        try:
            notifier = NotificationService(database=database, settings=settings)
            if payload.status == "escalated":
                await notifier.notify_grievance_escalated(updated_doc)
            elif payload.status == "resolved":
                await notifier.notify_lifecycle_event(
                    event_type="RESOLUTION_PROPOSED",
                    grievance_doc=updated_doc,
                    title="Resolution Proposed",
                    message=f"Grievance {grievance_id} has been marked as resolved.",
                )
        except Exception:
            pass
    return _to_grievance_response(updated_doc)


@router.post("/grievances/{grievance_id}/propose-resolution", response_model=GrievanceResponse)
async def propose_department_grievance_resolution(
    grievance_id: str,
    payload: ProposeResolutionRequest,
    user: UserPublicResponse = Depends(require_department_access),
    database: AsyncDatabase[dict[str, Any]] = Depends(get_database),
    service: GrievanceService = Depends(get_grievance_service),
) -> GrievanceResponse:
    dept_id = _resolve_department_scope(user, None)
    repo = GrievanceRepository(database)
    existing = await repo.get_by_grievance_id(grievance_id)
    if existing is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Grievance not found.")
    if existing.get("department_id") != dept_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You can only propose resolution for grievances assigned to your department.",
        )
    try:
        return await service.propose_resolution(grievance_id, payload, actor=user)
    except GrievanceNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except (InvalidStatusTransitionError, ConflictStateError) as exc:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc)) from exc


@router.post(
    "/grievances/{grievance_id}/propose-resolution/with-evidence",
    response_model=GrievanceResponse,
)
async def propose_department_grievance_resolution_with_evidence(
    grievance_id: str,
    resolution_remarks: str = Form(...),
    images: list[UploadFile] = File(default_factory=list),
    video: UploadFile | None = File(default=None),
    user: UserPublicResponse = Depends(require_department_access),
    database: AsyncDatabase[dict[str, Any]] = Depends(get_database),
    service: GrievanceService = Depends(get_grievance_service),
) -> GrievanceResponse:
    dept_id = _resolve_department_scope(user, None)
    repo = GrievanceRepository(database)
    existing = await repo.get_by_grievance_id(grievance_id)
    if existing is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Grievance not found.")
    if existing.get("department_id") != dept_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You can only propose resolution for grievances assigned to your department.",
        )
    try:
        payload = ProposeResolutionRequest(resolution_remarks=resolution_remarks)
    except ValidationError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail=str(exc),
        ) from exc
    try:
        return await service.propose_resolution(
            grievance_id,
            payload,
            actor=user,
            image_uploads=images,
            video_upload=video,
        )
    except GrievanceNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except EvidenceValidationError as exc:
        raise HTTPException(status_code=exc.status_code, detail=str(exc)) from exc
    except EvidenceStorageUnavailableError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=str(exc),
        ) from exc
    except (InvalidStatusTransitionError, ConflictStateError) as exc:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc)) from exc


@router.get(
    "/grievances/{grievance_id}/evidence-urls",
    response_model=EvidenceSignedUrlsResponse,
)
async def get_department_evidence_urls(
    grievance_id: str,
    user: UserPublicResponse = Depends(require_department_access),
    service: GrievanceService = Depends(get_grievance_service),
) -> EvidenceSignedUrlsResponse:
    """Return short-lived signed evidence URLs scoped strictly to the user's department."""
    try:
        return await service.get_evidence_signed_urls(grievance_id, actor=user)
    except GrievanceNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except OwnershipError as exc:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(exc)) from exc
    except EvidenceStorageUnavailableError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=str(exc),
        ) from exc


@router.get("/team")
async def get_department_team(
    department_id: str | None = Query(default=None),
    user: UserPublicResponse = Depends(require_department_access),
    database: AsyncDatabase[dict[str, Any]] = Depends(get_database),
) -> dict[str, Any]:
    dept_id = _resolve_department_scope(user, department_id)
    auth_repo = AuthRepository(database)
    members, total, _ = await auth_repo.list_users(
        role="department_user",
        department_id=dept_id,
        page=1,
        page_size=100,
    )
    return {
        "department_id": dept_id,
        "members": [to_user_public(m).model_dump() for m in members],
        "total": total,
    }


@router.get("/reports")
async def get_department_reports(
    department_id: str | None = Query(default=None),
    user: UserPublicResponse = Depends(require_department_access),
    database: AsyncDatabase[dict[str, Any]] = Depends(get_database),
    sla_service: SlaService = Depends(get_sla_service),
) -> dict[str, Any]:
    dept_id = _resolve_department_scope(user, department_id)
    repo = GrievanceRepository(database)
    items, total = await repo.list_grievances(
        department_id=dept_id, page=1, page_size=200, department_summary=True
    )
    sla_list = await sla_service.list_sla_grievances(department_id=dept_id, page=1, page_size=200)

    resolved_count = sum(1 for d in items if d.get("status") in {"resolved", "closed"})
    pending_workload = total - resolved_count
    breached_count = sum(1 for s in sla_list.items if s.sla_status == "BREACHED")
    compliance = round(((total - breached_count) / total) * 100, 1) if total > 0 else 100.0

    by_category: dict[str, int] = {}
    for d in items:
        cat = str(d.get("category") or "Uncategorized")
        by_category[cat] = by_category.get(cat, 0) + 1

    return {
        "department_id": dept_id,
        "total_volume": total,
        "resolved_count": resolved_count,
        "pending_workload": pending_workload,
        "sla_compliance_percentage": compliance,
        "category_distribution": by_category,
    }


@router.get("/sla", response_model=SlaGrievanceListResponse)
async def get_department_sla(
    sla_status: SlaStatus | None = Query(default=None),
    priority: str | None = Query(default=None),
    department_id: str | None = Query(default=None),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    user: UserPublicResponse = Depends(require_department_access),
    sla_service: SlaService = Depends(get_sla_service),
) -> SlaGrievanceListResponse:
    """Return SLA deadlines and statuses strictly scoped to the user's department."""
    dept_id = _resolve_department_scope(user, department_id)
    return await sla_service.list_sla_grievances(
        sla_status=sla_status,
        department_id=dept_id,
        priority=priority,
        page=page,
        page_size=page_size,
    )


@router.get("/activity")
async def get_department_activity(
    department_id: str | None = Query(default=None),
    limit: int = Query(default=25, ge=1, le=100),
    user: UserPublicResponse = Depends(require_department_access),
    database: AsyncDatabase[dict[str, Any]] = Depends(get_database),
) -> dict[str, Any]:
    """Return audit activity events strictly scoped to grievances in this department."""
    dept_id = _resolve_department_scope(user, department_id)
    repo = GrievanceRepository(database)
    dept_items, _ = await repo.list_grievances(
        department_id=dept_id, page=1, page_size=200, department_summary=True
    )
    dept_gids = [item["grievance_id"] for item in dept_items if "grievance_id" in item]
    if not dept_gids:
        return {"department_id": dept_id, "items": [], "total": 0}

    audit_col = database["audit_logs"]
    cursor = (
        audit_col.find({"entity_id": {"$in": dept_gids}}, {"_id": 0})
        .sort("timestamp", -1)
        .limit(limit)
    )
    events = await cursor.to_list(length=limit)
    return {"department_id": dept_id, "items": events, "total": len(events)}


@router.get("/grievances/{grievance_id}/explainability")
async def get_department_grievance_explainability(
    grievance_id: str,
    user: UserPublicResponse = Depends(require_department_access),
    database: AsyncDatabase[dict[str, Any]] = Depends(get_database),
    settings: Settings = Depends(get_settings),
):
    """Return Glass-Box Case Card strictly scoped to the user's department."""
    from app.database.action_repository import ActionRepository
    from app.database.audit_repository import AuditRepository
    from app.database.sla_repository import SlaRepository
    from app.services.explainability_service import ExplainabilityService

    dept_id = _resolve_department_scope(user, None)
    repo = GrievanceRepository(database)
    existing = await repo.get_by_grievance_id(grievance_id)
    if existing is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Grievance not found.")
    if existing.get("department_id") != dept_id and user.role != "admin":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Cross-department explainability access is not permitted.",
        )
    service = ExplainabilityService(
        grievance_repository=repo,
        audit_repository=AuditRepository(database),
        action_repository=ActionRepository(database),
        sla_repository=SlaRepository(database),
        settings=settings,
    )
    return await service.get_case_card(grievance_id)
