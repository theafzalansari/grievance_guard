"""Authenticated Citizen Dashboard API endpoints (strictly scoped to own grievances)."""

from __future__ import annotations

import math
import hashlib
import json
from uuid import UUID
from typing import Any

from fastapi import Response, APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel
from pymongo.asynchronous.database import AsyncDatabase

from app.api.auth_deps import require_roles
from app.api.grievances import get_grievance_service
from app.api.sla import get_sla_service
from app.database.client import get_database
from app.database.cluster_repository import ClusterRepository
from app.database.grievance_repository import GrievanceRepository
from app.models.grievance import GrievanceStatus
from app.schemas.auth import UserPublicResponse
from app.schemas.grievance import (
    CitizenConfirmResolutionRequest,
    CitizenDisputeResolutionRequest,
    EvidenceSignedUrlsResponse,
    GrievanceResponse,
)
from app.services.evidence_storage_service import EvidenceStorageUnavailableError
from app.services.cluster_service import ClusterService
from app.services.grievance_service import (
    ConflictStateError,
    GrievanceNotFoundError,
    GrievanceService,
    OwnershipError,
    _to_grievance_response,
)
from app.services.identity import protected, redact
from app.services.community import Observation, verify
from app.services.sla_service import SlaService

router = APIRouter(prefix="/citizen", tags=["citizen"])
require_citizen = require_roles("citizen")


@router.get("/grievances/{gid}/community")
async def community_summary(gid: str, citizen: UserPublicResponse = Depends(require_citizen),
                            db: Any = Depends(get_database)):
    return await verify(db, gid, citizen.user_id)


@router.post("/grievances/{gid}/community")
async def community_observation(gid: str, body: Observation,
                                citizen: UserPublicResponse = Depends(require_citizen),
                                db: Any = Depends(get_database)):
    return await verify(db, gid, citizen.user_id, body)


class CitizenOverviewResponse(BaseModel):
    total_submitted: int
    pending_count: int
    in_progress_count: int
    resolved_count: int
    recent_grievances: list[dict[str, Any]]


class CitizenGrievanceListResponse(BaseModel):
    items: list[dict[str, Any]]
    total: int
    page: int
    page_size: int
    total_pages: int


def _to_citizen_safe_grievance(doc: dict[str, Any]) -> dict[str, Any]:
    """Return citizen-visible grievance fields without internal AI/officer metadata."""
    resp: GrievanceResponse = _to_grievance_response(doc)
    return {
        "grievance_id": resp.grievance_id,
        "identity_protected": resp.identity_protected,
        "title": resp.title,
        "description": resp.description,
        "language": resp.language,
        "category": resp.category,
        "subcategory": resp.subcategory,
        "assigned_department": resp.assigned_department,
        "location": resp.location.model_dump(),
        "priority": resp.priority,
        "status": resp.status,
        "submission_date": resp.submission_date,
        "created_at": resp.created_at,
        "updated_at": resp.updated_at,
        "progress_notes": resp.progress_notes,
        "attachments": [a.model_dump() for a in resp.attachments],
        "complaint_evidence": [e.model_dump(mode="json") for e in resp.complaint_evidence],
        "followed_cluster_id": resp.followed_cluster_id,
        "resolution_note": resp.resolution_note,
        "resolution_proposed_by_name": resp.resolution_proposed_by_name,
        "resolution_proposed_at": resp.resolution_proposed_at,
        "resolution_attachments": [a.model_dump() for a in resp.resolution_attachments],
        "resolution_evidence": [e.model_dump(mode="json") for e in resp.resolution_evidence],
        "resolution_image_check": (
            resp.resolution_image_check.model_dump(mode="json")
            if resp.resolution_image_check is not None
            else None
        ),
        "resolution_history": resp.resolution_history,
        "citizen_confirmation_status": resp.citizen_confirmation_status,
        "citizen_confirmed_at": resp.citizen_confirmed_at,
        "dispute_reason": resp.dispute_reason,
        "dispute_explanation": resp.dispute_explanation,
        "disputed_at": resp.disputed_at,
        "reopened_count": resp.reopened_count,
        "reopened_at": resp.reopened_at,
    }


@router.get("/overview", response_model=CitizenOverviewResponse)
async def get_citizen_overview(
    citizen: UserPublicResponse = Depends(require_citizen),
    database: AsyncDatabase[dict[str, Any]] = Depends(get_database),
) -> CitizenOverviewResponse:
    repo = GrievanceRepository(database)
    counts, rows = await repo.citizen_overview(citizen.user_id)

    return CitizenOverviewResponse(
        total_submitted=sum(counts.values()),
        pending_count=counts["submitted"] + counts["triaged"],
        in_progress_count=counts["in_review"] + counts["escalated"] + counts["reopened"] + counts["pending_citizen_confirmation"],
        resolved_count=counts["resolved"] + counts["closed"],
        recent_grievances=[
            {"grievance_id": row["grievance_id"], "title": row["title"],
             "category": row["category"], "assigned_department": row.get("assigned_department"),
             "status": row["status"], "updated_at": row["updated_at"],
             "identity_protected": protected(row)}
            for row in rows
        ],
    )


def _citizen_row(row: dict[str, Any], owner: str) -> dict[str, Any]:
    hidden = protected(row)
    return {
        "grievance_id": row["grievance_id"],
        "identity_protected": hidden,
        "title": redact(row["title"], owner) if hidden else row["title"],
        "category": row["category"],
        "assigned_department": row.get("assigned_department"),
        "status": row["status"],
    }


@router.get("/grievances", response_model=CitizenGrievanceListResponse)
async def list_my_grievances(
    search: str | None = Query(default=None),
    status_filter: GrievanceStatus | None = Query(default=None, alias="status"),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=10, ge=1, le=50),
    citizen: UserPublicResponse = Depends(require_citizen),
    database: AsyncDatabase[dict[str, Any]] = Depends(get_database),
) -> CitizenGrievanceListResponse:
    repo = GrievanceRepository(database)
    items, total = await repo.list_grievances(
        search=search,
        status=status_filter,
        submitted_by_user_id=citizen.user_id,
        citizen_summary=True,
        page=page,
        page_size=page_size,
    )
    total_pages = math.ceil(total / page_size) if total > 0 else 0
    return CitizenGrievanceListResponse(
        items=[_citizen_row(row, citizen.user_id) for row in items],
        total=total,
        page=page,
        page_size=page_size,
        total_pages=total_pages,
    )


@router.get("/grievances/{grievance_id}")
async def get_my_grievance_detail(
    grievance_id: str,
    citizen: UserPublicResponse = Depends(require_citizen),
    database: AsyncDatabase[dict[str, Any]] = Depends(get_database),
    sla_service: SlaService = Depends(get_sla_service),
) -> dict[str, Any]:
    repo = GrievanceRepository(database)
    if hasattr(repo, "get_by_grievance_id_for_citizen_detail"):
        doc = await repo.get_by_grievance_id_for_citizen_detail(grievance_id)
    else:
        doc = await repo.get_by_grievance_id(grievance_id)
    if doc is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Grievance not found.")
    if doc.get("submitted_by_user_id") != citizen.user_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You can only view grievances submitted by your account.",
        )
    data = _to_citizen_safe_grievance(doc)
    followed_cid = doc.get("followed_cluster_id")
    if followed_cid:
        try:
            cluster_service = ClusterService(
                cluster_repository=ClusterRepository(database),
                grievance_repository=repo,
            )
            linked = await cluster_service.get_linked_incident_summary(str(followed_cid))
            data["linked_incident"] = linked.model_dump(mode="json") if linked else None
        except Exception:
            data["linked_incident"] = None
    else:
        data["linked_incident"] = None
    try:
        sla = await sla_service.get_grievance_sla(grievance_id, doc=doc)
        data["sla"] = {
            "risk_classification": sla.risk_classification,
            "stage": doc.get("sla_stage", "duty"),
            "humanAttention": bool(doc.get("human_attention_required")),
            "notification": (doc.get("sla_notifications") or [{}])[-1].get("status"),
            "sla_status": sla.sla_status,
            "sla_days": sla.sla_days,
            "due_date": sla.due_date,
        }
    except Exception:
        data["sla"] = None
    return data


@router.get("/notifications")
async def get_citizen_notifications(
    citizen: UserPublicResponse = Depends(require_citizen),
    database: AsyncDatabase[dict[str, Any]] = Depends(get_database),
) -> dict[str, Any]:
    if not citizen.user_id:
        raise HTTPException(status_code=403, detail="Missing citizen identity")
    projection = dict.fromkeys((
        "grievance_id", "title", "status", "assigned_department", "updated_at", "resolution_note",
    ), 1)
    cursor = database["grievances"].find(
        {"submitted_by_user_id": citizen.user_id}, {"_id": 0, **projection}
    )
    items = await cursor.sort("created_at", -1).limit(20).to_list(length=20)
    notifications = [
        {
            "grievance_id": d["grievance_id"],
            "title": d["title"],
            "status": d["status"],
            "assigned_department": d.get("assigned_department"),
            "updated_at": d["updated_at"],
            "resolution_note": d.get("resolution_note"),
        }
        for d in items
    ]
    return {"items": notifications, "total": len(notifications)}


@router.post("/grievances/{grievance_id}/confirm-resolution", response_model=GrievanceResponse)
async def confirm_grievance_resolution(
    grievance_id: str,
    payload: CitizenConfirmResolutionRequest | None = None,
    citizen: UserPublicResponse = Depends(require_citizen),
    service: GrievanceService = Depends(get_grievance_service),
) -> GrievanceResponse:
    try:
        return await service.citizen_confirm_resolution(
            grievance_id,
            payload or CitizenConfirmResolutionRequest(),
            citizen=citizen,
        )
    except GrievanceNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except OwnershipError as exc:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(exc)) from exc
    except ConflictStateError as exc:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc)) from exc


@router.get("/grievances/{grievance_id}/evidence-urls", response_model=EvidenceSignedUrlsResponse)
async def get_my_grievance_evidence_urls(
    grievance_id: str,
    citizen: UserPublicResponse = Depends(require_citizen),
    service: GrievanceService = Depends(get_grievance_service),
) -> EvidenceSignedUrlsResponse:
    """Return short-lived signed evidence URLs strictly for grievances owned by this citizen."""
    try:
        return await service.get_evidence_signed_urls(grievance_id, actor=citizen)
    except GrievanceNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except OwnershipError as exc:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(exc)) from exc
    except EvidenceStorageUnavailableError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=str(exc),
        ) from exc


@router.post("/grievances/{grievance_id}/dispute-resolution", response_model=GrievanceResponse)
async def dispute_grievance_resolution(
    grievance_id: str,
    payload: CitizenDisputeResolutionRequest,
    citizen: UserPublicResponse = Depends(require_citizen),
    service: GrievanceService = Depends(get_grievance_service),
) -> GrievanceResponse:
    try:
        return await service.citizen_dispute_resolution(
            grievance_id,
            payload,
            citizen=citizen,
        )
    except GrievanceNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except OwnershipError as exc:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(exc)) from exc
    except ConflictStateError as exc:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc)) from exc


@router.get("/grievances/{grievance_id}/evidence-urls", response_model=EvidenceSignedUrlsResponse)
async def get_my_grievance_evidence_urls(
    grievance_id: str,
    citizen: UserPublicResponse = Depends(require_citizen),
    service: GrievanceService = Depends(get_grievance_service),
) -> EvidenceSignedUrlsResponse:
    """Return short-lived signed evidence URLs strictly for grievances owned by this citizen."""
    try:
        return await service.get_evidence_signed_urls(grievance_id, actor=citizen)
    except GrievanceNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except OwnershipError as exc:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(exc)) from exc
    except EvidenceStorageUnavailableError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=str(exc),
        ) from exc


@router.get("/submissions/{key}")
async def submission_receipt(key: UUID, response: Response,
                             citizen=Depends(require_citizen), database=Depends(get_database)):
    from app.services.grievance_service import _to_grievance_response
    response.headers["Cache-Control"] = "private, no-store"
    scope = json.dumps([citizen.user_id, key.hex])
    doc = await database["grievances"].find_one({
        "_id": "submission:" + hashlib.sha256(scope.encode()).hexdigest(),
        "submitted_by_user_id": citizen.user_id})
    if not doc:
        return "absent"
    receipt = _to_grievance_response(doc)
    if receipt.followed_cluster_id:
        service = ClusterService(cluster_repository=ClusterRepository(database),
                                 grievance_repository=GrievanceRepository(database))
        receipt.linked_incident = await service.get_linked_incident_summary(receipt.followed_cluster_id)
    return receipt
