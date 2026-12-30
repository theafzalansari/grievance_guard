"""SLA monitoring and escalation REST API endpoints."""

from typing import Any

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query, status

from app.api.auth_deps import (
    get_optional_current_user,
    require_officer_route_access,
    user_can_access_full_grievance,
)
from app.core.config import Settings, get_settings
from app.database.audit_repository import AuditRepository
from app.database.client import get_database
from app.database.grievance_repository import GrievanceRepository
from app.database.reference_repository import ReferenceRepository
from app.database.sla_repository import SlaRepository
from app.models.grievance import GrievancePriority
from app.schemas.auth import UserPublicResponse
from app.schemas.sla import (
    HistoricalValidationResponse,
    SlaAlertListResponse,
    SlaBatchEvaluationResponse,
    SlaEscalationListResponse,
    SlaGrievanceDetail,
    SlaGrievanceListResponse,
    SlaStatus,
    SlaSummaryResponse,
)
from app.services.audit_service import AuditService
from app.services.grievance_service import GrievanceNotFoundError
from app.services.notification_service import NotificationService
from app.services.sla_service import SlaService

router = APIRouter(prefix="/sla", tags=["sla"])


def get_sla_service(
    database: Any = Depends(get_database),
    settings: Settings = Depends(get_settings),
) -> SlaService:
    """Provide an SlaService wired to operational, reference, SLA, and audit repositories."""
    async def lookup(case):
        from app.live_policy.store import PolicyStore
        from app.live_policy.gates import evaluate_record
        decision = evaluate_record(await PolicyStore(database).active(), case)
        owners = {}
        for stage, role in (("supervisor", "officer"), ("senior", "admin")):
            base_query = {"role": role, "is_active": True, "user_id": {"$ne": case.get("assigned_staff_user_id")}}
            user = None
            if stage == "supervisor":
                # Prefer a department-scoped officer; fall back to district-wide officers (department_id null/empty).
                user = await database["users"].find_one(
                    {**base_query, "department_id": decision.department_id},
                    {"user_id": 1},
                    sort=[("user_id", 1)],
                )
                if user is None:
                    user = await database["users"].find_one(
                        {**base_query, "department_id": {"$in": [None, ""]}},
                        {"user_id": 1},
                        sort=[("user_id", 1)],
                    )
            else:
                user = await database["users"].find_one(base_query, {"user_id": 1}, sort=[("user_id", 1)])
            owners[stage] = user["user_id"] if user else None
        return dict(version=decision.policy_version, sla_days=decision.sla_days,
                    escalation_hours=decision.escalation_hours, assignee=decision.assignee, owners=owners)

    return SlaService(
        policy_lookup=lookup,
        grievance_repository=GrievanceRepository(database),
        reference_repository=ReferenceRepository(database),
        sla_repository=SlaRepository(database),
        audit_service=AuditService(AuditRepository(database)),
        notification_service=NotificationService(database=database, settings=settings),
        database=database,
        at_risk_ratio=settings.sla_at_risk_ratio,
        at_risk_hours_threshold=settings.sla_at_risk_hours_threshold,
        early_warning_ratio=settings.sla_early_warning_ratio,
        high_risk_ratio=settings.sla_high_risk_ratio,
        min_samples_taluka=settings.sla_prediction_min_samples_taluka,
        min_samples_district=settings.sla_prediction_min_samples_district,
        min_samples_category=settings.sla_prediction_min_samples_category,
        model_version=settings.sla_prediction_model_version,
        priority_version=settings.priority_scoring_version,
    )


@router.get(
    "/summary",
    response_model=SlaSummaryResponse,
    summary="Get real-time SLA compliance summary",
    dependencies=[Depends(require_officer_route_access)],
)
async def get_sla_summary(
    background_tasks: BackgroundTasks,
    service: SlaService = Depends(get_sla_service),
) -> SlaSummaryResponse:
    """Return aggregate SLA counts and compliance percentage."""
    return await service.get_summary(defer=background_tasks.add_task)


@router.get(
    "/grievances",
    response_model=SlaGrievanceListResponse,
    summary="List grievances with computed SLA status and deadlines",
    dependencies=[Depends(require_officer_route_access)],
)
async def list_sla_grievances(
    background_tasks: BackgroundTasks,
    sla_status: SlaStatus | None = Query(default=None),
    department_id: str | None = Query(default=None, min_length=1, max_length=32),
    priority: GrievancePriority | None = Query(default=None),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    service: SlaService = Depends(get_sla_service),
) -> SlaGrievanceListResponse:
    """Return paginated SLA-evaluated grievances."""
    return await service.list_sla_grievances(
        defer=background_tasks.add_task,
        sla_status=sla_status,
        department_id=department_id,
        priority=priority,
        page=page,
        page_size=page_size,
    )


@router.get(
    "/escalations",
    response_model=SlaEscalationListResponse,
    summary="List recorded SLA escalation events",
    dependencies=[Depends(require_officer_route_access)],
)
async def list_sla_escalations(
    sla_status: SlaStatus | None = Query(default=None),
    department_id: str | None = Query(default=None, min_length=1, max_length=32),
    grievance_id: str | None = Query(default=None, min_length=1, max_length=64),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    service: SlaService = Depends(get_sla_service),
) -> SlaEscalationListResponse:
    """Return paginated SLA escalation history."""
    return await service.list_escalations(
        sla_status=sla_status,
        department_id=department_id,
        grievance_id=grievance_id,
        page=page,
        page_size=page_size,
    )


@router.get(
    "/alerts",
    response_model=SlaAlertListResponse,
    summary="List proactive predictive SLA alerts",
    dependencies=[Depends(require_officer_route_access)],
)
async def list_sla_alerts(
    active_only: bool = Query(default=True),
    department_id: str | None = Query(default=None, min_length=1, max_length=32),
    grievance_id: str | None = Query(default=None, min_length=1, max_length=64),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    service: SlaService = Depends(get_sla_service),
) -> SlaAlertListResponse:
    """Return paginated proactive predictive SLA alerts."""
    return await service.list_alerts(
        active_only=active_only,
        department_id=department_id,
        grievance_id=grievance_id,
        page=page,
        page_size=page_size,
    )


@router.post(
    "/evaluate",
    response_model=SlaBatchEvaluationResponse,
    summary="Run predictive SLA & proactive alert batch evaluation",
    dependencies=[Depends(require_officer_route_access)],
)
async def run_sla_batch_evaluation(
    service: SlaService = Depends(get_sla_service),
) -> SlaBatchEvaluationResponse:
    """Trigger idempotent batch predictive SLA evaluation and proactive alert generation."""
    return await service.run_batch_predictive_evaluation()


@router.get(
    "/validation",
    response_model=HistoricalValidationResponse,
    summary="Get time-holdout validation metrics for historical duration predictor",
    dependencies=[Depends(require_officer_route_access)],
)
async def get_sla_validation_metrics(
    service: SlaService = Depends(get_sla_service),
) -> HistoricalValidationResponse:
    """Return chronological 80/20 holdout validation metrics and dataset limitations."""
    return await service.get_validation_metrics()


def _public_sla_response(detail: SlaGrievanceDetail, *, sensitive: bool) -> SlaGrievanceDetail:
    """Return a redacted public SLA view keeping only deadline/status fields."""
    return detail.model_copy(
        update={
            "title": (
                "Restricted case — details available to authorized personnel"
                if sensitive
                else detail.title
            ),
            "priority_score": None,
            "priority_band": None,
            "predicted_duration_hours": None,
            "predicted_completion_date": None,
            "predicted_remaining_hours": None,
            "historical_median_hours": None,
            "historical_p25_hours": None,
            "historical_p75_hours": None,
            "historical_sample_count": 0,
            "historical_ratio_to_sla": None,
            "prediction_grouping_level": None,
            "prediction_confidence": None,
            "risk_classification": None,
            "risk_explanation": None,
            "prediction_model_version": None,
            "prediction_evaluated_at": None,
            "latest_alert_at": None,
        }
    )


@router.get(
    "/grievances/{grievance_id}",
    response_model=SlaGrievanceDetail,
    summary="Get computed SLA detail for a single grievance",
)
async def get_grievance_sla_detail(
    grievance_id: str,
    service: SlaService = Depends(get_sla_service),
    current_user: UserPublicResponse | None = Depends(get_optional_current_user),
    database: Any = Depends(get_database),
) -> SlaGrievanceDetail:
    """Return SLA deadline and status for a single grievance or 404 if not found.

    Unauthenticated visitors receive a redacted view containing only the
    public deadline/status fields used by ticket tracking. Authenticated
    staff and the owning citizen receive the full SLA internals; any other
    authenticated user receives 403.
    """
    try:
        detail = await service.get_grievance_sla(grievance_id)
    except GrievanceNotFoundError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=str(exc),
        ) from exc

    doc = await GrievanceRepository(database).get_by_grievance_id(grievance_id)
    doc = doc or {}
    department_id = detail.department_id or doc.get("department_id")
    submitted_by_user_id = doc.get("submitted_by_user_id")

    if current_user is None:
        sensitive = bool(doc.get("is_sensitive") or doc.get("identity_hiding_required"))
        return _public_sla_response(detail, sensitive=sensitive)

    if not user_can_access_full_grievance(
        current_user,
        department_id=department_id,
        submitted_by_user_id=submitted_by_user_id,
    ):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You do not have permission to view this grievance.",
        )
    return detail
