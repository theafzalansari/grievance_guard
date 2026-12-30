"""Development-stage grievance CRUD and controlled status REST endpoints."""

import json
from uuid import UUID
from datetime import datetime, timezone
from typing import Any

from fastapi import APIRouter, Depends, File, Form, Header, HTTPException, Query, Request, UploadFile, status
from pydantic import ValidationError

from app.ai.ai_image_detection_schemas import AIImageDetectionResponse
from app.ai.ai_image_detection_service import AIImageDetectionService
from app.ai.gemini_client import GeminiClient
from app.ai.image_check_service import BeforeAfterImageCheckService
from app.api.auth_deps import (
    get_current_user,
    get_optional_current_user,
    require_officer_route_access,
    require_roles,
    user_can_access_full_grievance,
)
from app.core.rate_limit import limiter
from app.api.clusters import get_cluster_service
from app.schemas.cluster import NearbyIncidentSuggestion
from app.schemas.grievance import NearbyReviewRequest
from app.services.cluster_service import ClusterService
from app.services.input_safety import directive
from app.api.sla import get_sla_service
from app.core.config import Settings, get_settings
from app.database.action_repository import ActionRepository
from app.database.audit_repository import AuditRepository
from app.database.client import get_database
from app.database.grievance_repository import GrievanceRepository
from app.database.reference_repository import ReferenceRepository
from app.database.sla_repository import SlaRepository
from app.schemas.observability import ActionLogListResponse, ActionLogResponse, GlassBoxCaseCardResponse
from app.services.action_dispatcher import ActionDispatcher
from app.services.explainability_service import ExplainabilityService
from app.services.webhook_service import WebhookService
from app.schemas.auth import UserPublicResponse
from app.services.audit_service import AuditService
from app.models.grievance import (
    MAX_EVIDENCE_IMAGE_BYTES,
    GrievanceLanguage,
    GrievancePriority,
    GrievanceStatus,
)
from app.policies.analysis_token import InvalidAnalysisTokenError
from app.schemas.grievance import (
    EvidencePrecheckResponse,
    EvidenceSignedUrlsResponse,
    GrievanceCreateRequest,
    GrievanceListResponse,
    GrievanceResponse,
    GrievanceStatusUpdateRequest,
    GrievanceUpdateRequest,
    ProposeResolutionRequest,
)
from app.services.evidence_storage_service import (
    EvidenceStorageService,
    EvidenceStorageUnavailableError,
    EvidenceValidationError,
)
from app.services.evidence_integrity_service import CaptureSource, EvidenceIntegrityService
from app.services.grievance_service import (
    SubmissionConflict,
    ConflictStateError,
    GrievanceNotFoundError,
    GrievanceService,
    InvalidReferenceError,
    InvalidStatusTransitionError,
    OwnershipError,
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
    action_repo = ActionRepository(database)
    webhook_service = WebhookService(action_repository=action_repo, settings=settings)
    action_dispatcher = ActionDispatcher(
        action_repository=action_repo,
        audit_service=audit_service,
        webhook_service=webhook_service,
    )
    image_check_service = BeforeAfterImageCheckService(
        gemini_client=GeminiClient(
            api_key=settings.gemini_api_key,
            model=settings.gemini_model,
            timeout_seconds=settings.gemini_timeout_seconds,
        )
    )
    ai_image_detection_service: AIImageDetectionService | None = None
    if settings.ai_image_detection_enabled:
        ai_image_detection_service = AIImageDetectionService(
            gemini_client=GeminiClient(
                api_key=settings.gemini_api_key,
                model=settings.gemini_model,
                timeout_seconds=settings.ai_image_detection_timeout_seconds,
            ),
            timeout_seconds=settings.ai_image_detection_timeout_seconds,
            max_images_per_request=settings.ai_image_detection_max_images_per_side,
        )
    return GrievanceService(
        repository=GrievanceRepository(database),
        reference_repository=ReferenceRepository(database),
        audit_service=audit_service,
        cluster_service=cluster_service,
        notification_service=notification_service,
        sla_service=sla_service,
        action_dispatcher=action_dispatcher,
        image_check_service=image_check_service,
        ai_image_detection_service=ai_image_detection_service,
        evidence_storage_service=EvidenceStorageService(settings=settings),
        evidence_integrity_service=EvidenceIntegrityService(
            max_age_hours=settings.max_evidence_age_hours,
            strict_reject_stale=settings.strict_reject_stale_evidence,
        ),
    )


@router.post(
    "/evidence/precheck",
    response_model=EvidencePrecheckResponse,
    summary="Check an image for evidence integrity before grievance submission",
)
@limiter.limit("30/minute")
async def precheck_grievance_evidence(
    request: Request,
    file: UploadFile = File(...),
    capture_source: CaptureSource = Form(default="gallery_upload"),
    service: GrievanceService = Depends(get_grievance_service),
    _current_user: UserPublicResponse = Depends(get_current_user),
) -> EvidencePrecheckResponse:
    """Inspect an in-memory photo without storing it or creating a grievance."""
    try:
        image_bytes = await file.read(MAX_EVIDENCE_IMAGE_BYTES + 1)
        result = await service.precheck_evidence(
            image_bytes,
            filename=file.filename or "evidence",
            capture_source=capture_source,
        )
        return EvidencePrecheckResponse.model_validate(result)
    finally:
        await file.close()


def _normalize_utc(dt: datetime | None) -> datetime | None:
    if dt is None:
        return None
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def _public_tracking_response(record: GrievanceResponse) -> GrievanceResponse:
    """Return a redacted public tracking view safe for unauthenticated visitors.

    Keeps only the non-sensitive fields rendered by the public Track Grievance
    page (tracking id, title, status, category, department, dates, SLA flags)
    while stripping complaint narrative, attachments, submitter/staff
    identifiers, internal notes, resolution/dispute details, and predictions.
    """
    sensitive = record.identity_protected or record.is_sensitive or record.identity_hiding_required
    location = record.location
    broad_locality = record.broad_location_locality
    if sensitive:
        location = location.model_copy(update=dict.fromkeys(("district", "taluka", "village_or_city"), "Restricted"))
        broad_locality = None
    return record.model_copy(
        update={
            "title": (
                "Restricted case — details available to authorized personnel"
                if sensitive
                else record.title
            ),
            "linked_incident": None,
            "subcategory": None if sensitive else record.subcategory,
            "description": (
                "Complaint details are available to the complainant "
                "and assigned officers."
            ),
            "complaint_text": None,
            "attachments": [],
            "complaint_evidence": [],
            "location": location,
            "broad_location_locality": broad_locality,
            "broad_location_taluka": None if sensitive else record.broad_location_taluka,
            "requires_human_review": False,
            "routing_decision": None,
            "auto_resolution_allowed": False,
            "potential_duplicates": [],
            "followed_cluster_id": None,
            "follow_cluster_status": None,
            "follow_cluster_message": None,
            "submitted_by_user_id": None,
            "assigned_staff_user_id": None,
            "assignment_history": [],
            "progress_notes": [],
            "resolution_note": None,
            "resolution_proposed_by_user_id": None,
            "resolution_proposed_by_name": None,
            "resolution_proposed_at": None,
            "resolution_attachments": [],
            "resolution_evidence": [],
            "resolution_image_check": None,
            "resolution_history": [],
            "citizen_confirmation_status": None,
            "citizen_confirmed_at": None,
            "dispute_reason": None,
            "dispute_explanation": None,
            "disputed_at": None,
            "reopened_at": None,
            "escalation_reason": None,
            "priority_score": None,
            "priority_band": None,
            "priority_explanation": None,
            "sla_prediction": None,
            "latest_sla_alert_at": None,
        }
    )


@router.post("/nearby", response_model=NearbyIncidentSuggestion | None)
@limiter.limit("15/minute")
async def check_nearby_before_review(
    request: Request,
    payload: NearbyReviewRequest,
    citizen: UserPublicResponse = Depends(require_roles("citizen")),
    service: ClusterService = Depends(get_cluster_service),
):
    """Use the final form values even when AI intake was skipped or edited."""
    if directive(payload.title) or directive(payload.description):
        return None
    return await service.find_nearby_incident(
        text=f"{payload.title} {payload.description}", owner=citizen.user_id,
        category_id=payload.category_id, **payload.location.model_dump(),
    )


@router.post(
    "",
    response_model=GrievanceResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Create a grievance (development stage)",
)
@limiter.limit("15/minute")
async def create_grievance(
    request: Request,
    payload: GrievanceCreateRequest,
    idempotency_key: UUID | None = Header(default=None),
    service: GrievanceService = Depends(get_grievance_service),
    current_user: UserPublicResponse | None = Depends(get_optional_current_user),
) -> GrievanceResponse:
    """Validate and persist a new grievance with a unique grievance_id."""
    try:
        result = await service.create_grievance(
            payload,
            idempotency_key=idempotency_key,
            submitted_by_user_id=current_user.user_id if current_user else None,
            submitter_name=current_user.full_name if current_user else None,
        )
        if result._replayed and current_user is None:
            return _public_tracking_response(result)
        return result
    except SubmissionConflict as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    except (InvalidReferenceError, InvalidAnalysisTokenError) as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(exc),
        ) from exc


@router.post(
    "/with-evidence",
    response_model=GrievanceResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Create a grievance via multipart/form-data with streamed image/video evidence",
)
@limiter.limit("15/minute")
async def create_grievance_with_evidence(
    request: Request,
    payload_json: str = Form(...),
    idempotency_key: UUID | None = Header(default=None),
    images: list[UploadFile] = File(default_factory=list),
    video: UploadFile | None = File(default=None),
    capture_source: list[CaptureSource] = Form(default_factory=list),
    service: GrievanceService = Depends(get_grievance_service),
    current_user: UserPublicResponse | None = Depends(get_optional_current_user),
) -> GrievanceResponse:
    """Validate and persist a grievance alongside private Supabase-backed media evidence."""
    try:
        raw_obj = json.loads(payload_json)
        payload = GrievanceCreateRequest.model_validate(raw_obj)
    except (ValueError, ValidationError) as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail=str(exc),
        ) from exc

    try:
        result = await service.create_grievance(
            payload,
            idempotency_key=idempotency_key,
            submitted_by_user_id=current_user.user_id if current_user else None,
            submitter_name=current_user.full_name if current_user else None,
            image_uploads=images,
            video_upload=video,
            capture_sources=capture_source,
        )
        if result._replayed and current_user is None:
            return _public_tracking_response(result)
        return result
    except EvidenceValidationError as exc:
        raise HTTPException(status_code=exc.status_code, detail=str(exc)) from exc
    except EvidenceStorageUnavailableError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=str(exc),
        ) from exc
    except SubmissionConflict as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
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
    actor: UserPublicResponse | None = Depends(require_officer_route_access),
) -> GrievanceListResponse:
    """Return paginated grievances matching MongoDB query filters."""
    result = await service.list_grievances(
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
    if actor is None:
        result.items = [_public_tracking_response(item) if item.identity_protected else item
                        for item in result.items]
    return result


@router.get(
    "/assignable-staff",
    summary="List active staff eligible for grievance assignment within officer scope",
)
async def list_assignable_staff(
    department_id: str | None = Query(default=None, min_length=1, max_length=32),
    actor: UserPublicResponse = Depends(require_roles("officer", "admin")),
    database: Any = Depends(get_database),
    settings: Settings = Depends(get_settings),
) -> dict[str, Any]:
    from app.services.admin_ops_service import AdminOpsService, OfficerAssignmentScopeError

    try:
        items = await AdminOpsService(database=database, settings=settings).list_assignable_staff(
            actor_user=actor, department_id=department_id
        )
        return {"items": items, "total": len(items)}
    except OfficerAssignmentScopeError as exc:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(exc)) from exc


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
    """Retrieve a single grievance or return 404 if not found.

    Unauthenticated visitors receive a redacted public tracking view.
    Authenticated staff (admin/officer, or department_user within their own
    department) and the owning citizen receive the full record; any other
    authenticated user receives 403.
    """
    try:
        record = await service.get_grievance(grievance_id, viewer=current_user)
    except GrievanceNotFoundError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=str(exc),
        ) from exc
    if current_user is None:
        return _public_tracking_response(record)
    if not user_can_access_full_grievance(
        current_user,
        department_id=record.department_id,
        submitted_by_user_id=record.submitted_by_user_id,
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
    actor: UserPublicResponse | None = Depends(require_officer_route_access),
    service: GrievanceService = Depends(get_grievance_service),
) -> GrievanceResponse:
    """Partially update permitted operational fields on an existing grievance."""
    try:
        if actor is None and (await service.get_grievance(grievance_id)).identity_protected:
            raise HTTPException(status_code=403, detail="Authenticated reviewer required.")
        result = await service.update_grievance(grievance_id, payload)
        return _public_tracking_response(result) if actor is None and result.identity_protected else result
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
)
async def update_grievance_status(
    grievance_id: str,
    payload: GrievanceStatusUpdateRequest,
    actor: UserPublicResponse | None = Depends(require_officer_route_access),
    service: GrievanceService = Depends(get_grievance_service),
) -> GrievanceResponse:
    """Validate and apply a controlled status transition."""
    try:
        if actor is None and (await service.get_grievance(grievance_id)).identity_protected:
            raise HTTPException(status_code=403, detail="Authenticated reviewer required.")
        return await service.update_grievance_status(grievance_id, payload, actor=actor)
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


@router.post(
    "/{grievance_id}/propose-resolution/with-evidence",
    response_model=GrievanceResponse,
    summary="Officer proposes resolution via multipart/form-data with image/video evidence",
)
async def propose_grievance_resolution_with_evidence(
    grievance_id: str,
    resolution_remarks: str = Form(...),
    images: list[UploadFile] = File(default_factory=list),
    video: UploadFile | None = File(default=None),
    capture_source: list[CaptureSource] = Form(default_factory=list),
    officer: UserPublicResponse = Depends(require_roles("officer", "admin")),
    service: GrievanceService = Depends(get_grievance_service),
) -> GrievanceResponse:
    try:
        payload = ProposeResolutionRequest(resolution_remarks=resolution_remarks)
    except ValidationError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail=str(exc),
        ) from exc

    if officer.role == "officer" and officer.department_id:
        existing = await service._repository.get_by_grievance_id(grievance_id)
        if existing is not None and existing.get("department_id") not in {None, officer.department_id}:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Officers cannot propose resolution for another department's grievance.",
            )

    try:
        return await service.propose_resolution(
            grievance_id,
            payload,
            actor=officer,
            image_uploads=images,
            video_upload=video,
            capture_sources=capture_source,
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
    "/{grievance_id}/evidence-urls",
    response_model=EvidenceSignedUrlsResponse,
    summary="Generate short-lived signed URLs for private grievance evidence after RBAC verification",
)
async def get_grievance_evidence_urls(
    grievance_id: str,
    current_user: UserPublicResponse = Depends(get_current_user),
    service: GrievanceService = Depends(get_grievance_service),
) -> EvidenceSignedUrlsResponse:
    """Return short-lived signed access URLs only for authorized owner, dept, officer, or admin."""
    try:
        return await service.get_evidence_signed_urls(grievance_id, actor=current_user)
    except GrievanceNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except OwnershipError as exc:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(exc)) from exc
    except EvidenceStorageUnavailableError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=str(exc),
        ) from exc


@router.post(
    "/{grievance_id}/assign",
    response_model=GrievanceResponse,
    summary="Assign or reassign a grievance within authorized officer/admin scope",
)
async def assign_grievance_as_officer(
    grievance_id: str,
    payload: dict[str, Any],
    actor: UserPublicResponse = Depends(require_roles("officer", "admin")),
    database: Any = Depends(get_database),
    settings: Settings = Depends(get_settings),
) -> GrievanceResponse:
    from app.schemas.admin_ops import AdminAssignGrievanceRequest
    from app.services.admin_ops_service import (
        AdminOpsService,
        InvalidStaffAssignmentError,
        OfficerAssignmentScopeError,
        ReassignmentReasonRequiredError,
    )

    try:
        validated = AdminAssignGrievanceRequest(**payload)
        result = await AdminOpsService(database=database, settings=settings).assign_or_reassign_grievance(
            grievance_id, validated, admin_user=actor
        )
        return GrievanceResponse(**result)
    except OfficerAssignmentScopeError as exc:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(exc)) from exc
    except GrievanceNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except (InvalidReferenceError, InvalidStaffAssignmentError, ReassignmentReasonRequiredError, ValueError) as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc


@router.get(
    "/{grievance_id}/image-detection",
    response_model=AIImageDetectionResponse,
    summary="Get staff-only advisory AI image screening results for a grievance",
)
async def get_grievance_image_detection(
    grievance_id: str,
    actor: UserPublicResponse = Depends(require_roles("officer", "admin")),
    service: GrievanceService = Depends(get_grievance_service),
    settings: Settings = Depends(get_settings),
) -> AIImageDetectionResponse:
    """Return staff-only advisory AI screening verdicts for current complaint and resolution photos."""
    try:
        return await service.get_image_detection_report(
            grievance_id,
            actor=actor,
            feature_enabled=settings.ai_image_detection_enabled,
        )
    except GrievanceNotFoundError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=str(exc),
        ) from exc
    except OwnershipError as exc:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=str(exc),
        ) from exc


async def _check_observability_scope(
    database: Any, grievance_id: str, actor: UserPublicResponse | None
) -> None:
    record = await GrievanceRepository(database).get_by_grievance_id(grievance_id)
    if not record:
        raise HTTPException(status_code=404, detail="Grievance not found.")
    if (actor and actor.role == "officer" and actor.department_id
            and actor.department_id != record.get("department_id")):
        raise HTTPException(status_code=403, detail="Outside department scope.")
    if actor is None and (record.get("is_sensitive") or record.get("identity_hiding_required")):
        raise HTTPException(status_code=403, detail="Authenticated reviewer required.")


@router.get(
    "/{grievance_id}/explainability",
    response_model=GlassBoxCaseCardResponse,
    summary="Get Glass-Box AI & Policy Explainability Case Card for a grievance",
)
async def get_grievance_explainability(
    grievance_id: str,
    actor: UserPublicResponse | None = Depends(require_officer_route_access),
    database: Any = Depends(get_database),
    settings: Settings = Depends(get_settings),
) -> GlassBoxCaseCardResponse:
    await _check_observability_scope(database, grievance_id, actor)
    service = ExplainabilityService(
        grievance_repository=GrievanceRepository(database),
        audit_repository=AuditRepository(database),
        action_repository=ActionRepository(database),
        sla_repository=SlaRepository(database),
        settings=settings,
    )
    try:
        return await service.get_case_card(grievance_id)
    except GrievanceNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc


@router.get(
    "/{grievance_id}/actions",
    response_model=ActionLogListResponse,
    summary="Get paginated action log history for a grievance",
)
async def list_grievance_actions(
    grievance_id: str,
    actor: UserPublicResponse | None = Depends(require_officer_route_access),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    database: Any = Depends(get_database),
) -> ActionLogListResponse:
    import math
    await _check_observability_scope(database, grievance_id, actor)
    repo = ActionRepository(database)
    items, total = await repo.list_actions(grievance_id=grievance_id, page=page, page_size=page_size)
    total_pages = math.ceil(total / page_size) if total > 0 else 0
    return ActionLogListResponse(
        items=[ActionLogResponse(**{**item, "actor_id": None, "payload_summary": {}, "error_summary": None}) for item in items],
        total=total,
        page=page,
        page_size=page_size,
        total_pages=total_pages,
    )


@router.get("/{grievance_id}/field-review")
async def field_review(grievance_id: str, actor=Depends(get_current_user),
                       service=Depends(get_grievance_service), database=Depends(get_database),
                       settings=Depends(get_settings)):
    """Read-only comparison of synthetic evidence, explicitly enabled for the local demo."""
    from app.ai.image_check_service import _extract_decoded_images
    from app.live_policy.snapshot import PolicyError
    from app.live_policy.store import PolicyStore
    from app.live_policy.gates import evaluate_record
    if actor.role not in {"officer", "admin"}:
        raise HTTPException(403, "Staff review required")
    doc = await database["grievances"].find_one({"grievance_id": grievance_id})
    if not doc or (actor.role != "admin" and actor.department_id and actor.department_id != doc.get("department_id")):
        raise HTTPException(404, "Case unavailable")
    policy = await PolicyStore(database).active()
    try:
        decision = evaluate_record(policy, doc)
    except PolicyError as exc:
        raise HTTPException(409, "Complete the case policy details before review.") from exc
    permitted = (settings.field_demo_enabled and not decision.identity_hiding
                 and doc.get("is_sensitive") is False
                 and doc.get("identity_hiding_required") is False
                 and decision.evidence_mode in {"original", "before_after"})
    result = None
    if permitted:
        from app.field_verification.adapter import Evidence, compare

        before = await service._resolve_before_image_attachments(doc)
        after = await service._resolve_before_image_attachments({
            "attachments": doc.get("resolution_attachments"), "complaint_evidence": doc.get("resolution_evidence")})
        def first(items):
            decoded = _extract_decoded_images(items[:1], max_images=1)
            if not decoded:
                return Evidence(b"", "image/jpeg")
            raw, mime, _ = decoded[0]
            return Evidence(raw, mime)
        result = compare(first(before), first(after), evidence_mode="demo", sensitive=False, identity_hiding=False)
    return {"policy": {"department_id": decision.department_id, "assignee": decision.assignee,
            "sla_days": decision.sla_days, "due_at": decision.due_date, "escalation_hours": decision.escalation_hours[0],
            "requires_human_review": decision.require_review, "identity_hiding": decision.identity_hiding,
            "sensitive": decision.sensitive or doc.get("is_sensitive") is not False, "field_definitions": [],
            "missing_fields": decision.missing_fields, "invalid_fields": decision.invalid_fields,
            "evidence_mode": "demo" if permitted else "disabled"}, "result": result}
