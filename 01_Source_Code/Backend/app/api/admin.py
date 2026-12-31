"""Administrator-only user provisioning and account management API."""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pymongo.asynchronous.database import AsyncDatabase

from app.api.auth import get_auth_service
from app.api.auth_deps import require_admin
from app.core.config import Settings, get_settings
from app.database.auth_repository import DuplicateUserEmailError
from app.database.client import get_database
from app.database.action_repository import ActionRepository
from app.schemas.notification import AdminNotificationListResponse
from app.schemas.observability import (
    ActionLogListResponse,
    ActionLogResponse,
    WebhookDeliveryListResponse,
    WebhookDeliveryResponse,
)
from app.services.notification_service import NotificationService
from app.schemas.auth import (
    AdminCreateUserRequest,
    AdminUpdateUserRequest,
    AdminUserListResponse,
    UserPublicResponse,
    UserRole,
)
from app.services.auth_service import (
    AuthService,
    InvalidDepartmentReferenceError,
    UserNotFoundError,
)

router = APIRouter(prefix="/admin", tags=["admin"])


@router.get(
    "/users",
    response_model=AdminUserListResponse,
    summary="List platform user accounts (Admin only)",
)
async def list_users(
    role: UserRole | None = Query(default=None),
    department_id: str | None = Query(default=None),
    is_active: bool | None = Query(default=None),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    _admin: UserPublicResponse = Depends(require_admin),
    service: AuthService = Depends(get_auth_service),
) -> AdminUserListResponse:
    return await service.admin_list_users(
        role=role,
        department_id=department_id,
        is_active=is_active,
        page=page,
        page_size=page_size,
    )


@router.post(
    "/users",
    response_model=UserPublicResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Provision an officer, department_user, admin, or citizen account (Admin only)",
)
async def create_user(
    payload: AdminCreateUserRequest,
    admin: UserPublicResponse = Depends(require_admin),
    service: AuthService = Depends(get_auth_service),
) -> UserPublicResponse:
    try:
        return await service.admin_create_user(payload, admin_user_id=admin.user_id)
    except DuplicateUserEmailError as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=str(exc),
        ) from exc
    except InvalidDepartmentReferenceError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(exc),
        ) from exc


@router.get(
    "/notifications",
    response_model=AdminNotificationListResponse,
    summary="System-wide notification and email delivery monitoring (Admin only)",
)
async def list_admin_notifications(
    event_type: str | None = Query(default=None),
    email_delivery_status: str | None = Query(default=None),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    _admin: UserPublicResponse = Depends(require_admin),
    database: AsyncDatabase[dict[str, Any]] = Depends(get_database),
    settings: Settings = Depends(get_settings),
) -> AdminNotificationListResponse:
    service = NotificationService(database=database, settings=settings)
    return await service.list_all_admin(
        event_type=event_type,
        email_delivery_status=email_delivery_status,
        page=page,
        page_size=page_size,
    )


@router.get("/observability/actions", response_model=ActionLogListResponse)
async def list_admin_action_logs(
    grievance_id: str | None = Query(default=None),
    event_type: str | None = Query(default=None),
    actor_type: str | None = Query(default=None),
    execution_status: str | None = Query(default=None),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    _admin: UserPublicResponse = Depends(require_admin),
    database: AsyncDatabase[dict[str, Any]] = Depends(get_database),
) -> ActionLogListResponse:
    import math
    repo = ActionRepository(database)
    items, total = await repo.list_actions(
        grievance_id=grievance_id,
        event_type=event_type,
        actor_type=actor_type,
        execution_status=execution_status,
        page=page,
        page_size=page_size,
    )
    total_pages = math.ceil(total / page_size) if total > 0 else 0
    return ActionLogListResponse(
        items=[ActionLogResponse(**item) for item in items],
        total=total,
        page=page,
        page_size=page_size,
        total_pages=total_pages,
    )


@router.get("/observability/webhooks", response_model=WebhookDeliveryListResponse)
async def list_admin_webhook_deliveries(
    grievance_id: str | None = Query(default=None),
    event_type: str | None = Query(default=None),
    delivery_status: str | None = Query(default=None),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    _admin: UserPublicResponse = Depends(require_admin),
    database: AsyncDatabase[dict[str, Any]] = Depends(get_database),
) -> WebhookDeliveryListResponse:
    import math
    repo = ActionRepository(database)
    items, total = await repo.list_webhook_deliveries(
        grievance_id=grievance_id,
        event_type=event_type,
        delivery_status=delivery_status,
        page=page,
        page_size=page_size,
    )
    total_pages = math.ceil(total / page_size) if total > 0 else 0
    return WebhookDeliveryListResponse(
        items=[WebhookDeliveryResponse(**item) for item in items],
        total=total,
        page=page,
        page_size=page_size,
        total_pages=total_pages,
    )


@router.get("/overview")
async def get_admin_overview(
    _admin: UserPublicResponse = Depends(require_admin),
    database: AsyncDatabase[dict[str, Any]] = Depends(get_database),
    settings: Settings = Depends(get_settings),
):
    from app.services.admin_ops_service import AdminOpsService

    return await AdminOpsService(database=database, settings=settings).get_overview()


@router.get("/departments")
async def list_admin_departments(
    _admin: UserPublicResponse = Depends(require_admin),
    database: AsyncDatabase[dict[str, Any]] = Depends(get_database),
    settings: Settings = Depends(get_settings),
):
    from app.services.admin_ops_service import AdminOpsService

    overview = await AdminOpsService(database=database, settings=settings).get_overview()
    return {"items": overview.departments, "total": len(overview.departments)}


@router.get("/departments/{department_id}")
async def get_admin_department_detail(
    department_id: str,
    _admin: UserPublicResponse = Depends(require_admin),
    database: AsyncDatabase[dict[str, Any]] = Depends(get_database),
    settings: Settings = Depends(get_settings),
):
    from app.services.admin_ops_service import AdminOpsService
    from app.services.grievance_service import InvalidReferenceError

    try:
        return await AdminOpsService(database=database, settings=settings).get_department_detail(department_id)
    except InvalidReferenceError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc


@router.get("/officers")
async def list_admin_officers(
    _admin: UserPublicResponse = Depends(require_admin),
    database: AsyncDatabase[dict[str, Any]] = Depends(get_database),
    settings: Settings = Depends(get_settings),
):
    from app.services.admin_ops_service import AdminOpsService

    overview = await AdminOpsService(database=database, settings=settings).get_overview()
    return {"items": overview.officers, "total": len(overview.officers)}


@router.get("/officers/{user_id}")
async def get_admin_officer_detail(
    user_id: str,
    _admin: UserPublicResponse = Depends(require_admin),
    database: AsyncDatabase[dict[str, Any]] = Depends(get_database),
    settings: Settings = Depends(get_settings),
):
    from app.services.admin_ops_service import AdminOpsService
    from app.services.grievance_service import GrievanceNotFoundError

    try:
        return await AdminOpsService(database=database, settings=settings).get_officer_detail(user_id)
    except GrievanceNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc


@router.post("/grievances/{grievance_id}/assign")
async def admin_assign_grievance(
    grievance_id: str,
    payload: dict[str, Any],
    admin: UserPublicResponse = Depends(require_admin),
    database: AsyncDatabase[dict[str, Any]] = Depends(get_database),
    settings: Settings = Depends(get_settings),
):
    from app.schemas.admin_ops import AdminAssignGrievanceRequest
    from app.services.admin_ops_service import (
        AdminOpsService,
        InvalidStaffAssignmentError,
        ReassignmentReasonRequiredError,
    )
    from app.services.grievance_service import GrievanceNotFoundError, InvalidReferenceError

    try:
        validated = AdminAssignGrievanceRequest(**payload)
        return await AdminOpsService(database=database, settings=settings).assign_or_reassign_grievance(
            grievance_id, validated, admin_user=admin
        )
    except GrievanceNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except (InvalidReferenceError, InvalidStaffAssignmentError, ReassignmentReasonRequiredError, ValueError) as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc


@router.get("/activity")
async def list_admin_activity(
    actor_type: str | None = Query(default=None),
    actor_id: str | None = Query(default=None),
    event_type: str | None = Query(default=None),
    grievance_id: str | None = Query(default=None),
    include_ai_system: bool = Query(default=False),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    _admin: UserPublicResponse = Depends(require_admin),
    database: AsyncDatabase[dict[str, Any]] = Depends(get_database),
):
    import math
    from app.database.audit_repository import AuditRepository

    repo = AuditRepository(database)
    items, total = await repo.list_events(
        actor_type=actor_type,
        entity_id=grievance_id,
        event_type=event_type,
        page=page,
        page_size=100 if (actor_id or not include_ai_system) else page_size,
    )
    if actor_id:
        items = [e for e in items if e.get("actor_id") == actor_id]
    if not include_ai_system and not actor_type:
        items = [e for e in items if e.get("actor_type") != "AI_SYSTEM"]
    total = len(items)
    start = (page - 1) * page_size
    paged = items[start : start + page_size]
    return {
        "items": paged,
        "total": total,
        "page": page,
        "page_size": page_size,
        "total_pages": math.ceil(total / page_size) if total > 0 else 0,
    }


@router.patch(
    "/users/{user_id}",
    response_model=UserPublicResponse,
    summary="Update account role, department membership, or active status (Admin only)",
)
async def update_user(
    user_id: str,
    payload: AdminUpdateUserRequest,
    admin: UserPublicResponse = Depends(require_admin),
    service: AuthService = Depends(get_auth_service),
) -> UserPublicResponse:
    try:
        return await service.admin_update_user(
            target_user_id=user_id,
            payload=payload,
            admin_user_id=admin.user_id,
        )
    except UserNotFoundError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=str(exc),
        ) from exc
    except InvalidDepartmentReferenceError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(exc),
        ) from exc


@router.get(
    "/notifications",
    response_model=AdminNotificationListResponse,
    summary="System-wide notification and email delivery monitoring (Admin only)",
)
async def list_admin_notifications(
    event_type: str | None = Query(default=None),
    email_delivery_status: str | None = Query(default=None),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    _admin: UserPublicResponse = Depends(require_admin),
    database: AsyncDatabase[dict[str, Any]] = Depends(get_database),
    settings: Settings = Depends(get_settings),
) -> AdminNotificationListResponse:
    service = NotificationService(database=database, settings=settings)
    return await service.list_all_admin(
        event_type=event_type,
        email_delivery_status=email_delivery_status,
        page=page,
        page_size=page_size,
    )


@router.get("/observability/actions", response_model=ActionLogListResponse)
async def list_admin_action_logs(
    grievance_id: str | None = Query(default=None),
    event_type: str | None = Query(default=None),
    actor_type: str | None = Query(default=None),
    execution_status: str | None = Query(default=None),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    _admin: UserPublicResponse = Depends(require_admin),
    database: AsyncDatabase[dict[str, Any]] = Depends(get_database),
) -> ActionLogListResponse:
    import math
    repo = ActionRepository(database)
    items, total = await repo.list_actions(
        grievance_id=grievance_id,
        event_type=event_type,
        actor_type=actor_type,
        execution_status=execution_status,
        page=page,
        page_size=page_size,
    )
    total_pages = math.ceil(total / page_size) if total > 0 else 0
    return ActionLogListResponse(
        items=[ActionLogResponse(**item) for item in items],
        total=total,
        page=page,
        page_size=page_size,
        total_pages=total_pages,
    )


@router.get("/observability/webhooks", response_model=WebhookDeliveryListResponse)
async def list_admin_webhook_deliveries(
    grievance_id: str | None = Query(default=None),
    event_type: str | None = Query(default=None),
    delivery_status: str | None = Query(default=None),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    _admin: UserPublicResponse = Depends(require_admin),
    database: AsyncDatabase[dict[str, Any]] = Depends(get_database),
) -> WebhookDeliveryListResponse:
    import math
    repo = ActionRepository(database)
    items, total = await repo.list_webhook_deliveries(
        grievance_id=grievance_id,
        event_type=event_type,
        delivery_status=delivery_status,
        page=page,
        page_size=page_size,
    )
    total_pages = math.ceil(total / page_size) if total > 0 else 0
    return WebhookDeliveryListResponse(
        items=[WebhookDeliveryResponse(**item) for item in items],
        total=total,
        page=page,
        page_size=page_size,
        total_pages=total_pages,
    )


@router.get("/overview")
async def get_admin_overview(
    _admin: UserPublicResponse = Depends(require_admin),
    database: AsyncDatabase[dict[str, Any]] = Depends(get_database),
    settings: Settings = Depends(get_settings),
):
    from app.services.admin_ops_service import AdminOpsService

    return await AdminOpsService(database=database, settings=settings).get_overview()


@router.get("/departments")
async def list_admin_departments(
    _admin: UserPublicResponse = Depends(require_admin),
    database: AsyncDatabase[dict[str, Any]] = Depends(get_database),
    settings: Settings = Depends(get_settings),
):
    from app.services.admin_ops_service import AdminOpsService

    overview = await AdminOpsService(database=database, settings=settings).get_overview()
    return {"items": overview.departments, "total": len(overview.departments)}


@router.get("/departments/{department_id}")
async def get_admin_department_detail(
    department_id: str,
    _admin: UserPublicResponse = Depends(require_admin),
    database: AsyncDatabase[dict[str, Any]] = Depends(get_database),
    settings: Settings = Depends(get_settings),
):
    from app.services.admin_ops_service import AdminOpsService
    from app.services.grievance_service import InvalidReferenceError

    try:
        return await AdminOpsService(database=database, settings=settings).get_department_detail(department_id)
    except InvalidReferenceError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc


@router.get("/officers")
async def list_admin_officers(
    _admin: UserPublicResponse = Depends(require_admin),
    database: AsyncDatabase[dict[str, Any]] = Depends(get_database),
    settings: Settings = Depends(get_settings),
):
    from app.services.admin_ops_service import AdminOpsService

    overview = await AdminOpsService(database=database, settings=settings).get_overview()
    return {"items": overview.officers, "total": len(overview.officers)}


@router.get("/officers/{user_id}")
async def get_admin_officer_detail(
    user_id: str,
    _admin: UserPublicResponse = Depends(require_admin),
    database: AsyncDatabase[dict[str, Any]] = Depends(get_database),
    settings: Settings = Depends(get_settings),
):
    from app.services.admin_ops_service import AdminOpsService
    from app.services.grievance_service import GrievanceNotFoundError

    try:
        return await AdminOpsService(database=database, settings=settings).get_officer_detail(user_id)
    except GrievanceNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc


@router.post("/grievances/{grievance_id}/assign")
async def admin_assign_grievance(
    grievance_id: str,
    payload: dict[str, Any],
    admin: UserPublicResponse = Depends(require_admin),
    database: AsyncDatabase[dict[str, Any]] = Depends(get_database),
    settings: Settings = Depends(get_settings),
):
    from app.schemas.admin_ops import AdminAssignGrievanceRequest
    from app.services.admin_ops_service import (
        AdminOpsService,
        InvalidStaffAssignmentError,
        ReassignmentReasonRequiredError,
    )
    from app.services.grievance_service import GrievanceNotFoundError, InvalidReferenceError

    try:
        validated = AdminAssignGrievanceRequest(**payload)
        return await AdminOpsService(database=database, settings=settings).assign_or_reassign_grievance(
            grievance_id, validated, admin_user=admin
        )
    except GrievanceNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except (InvalidReferenceError, InvalidStaffAssignmentError, ReassignmentReasonRequiredError, ValueError) as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc


@router.get("/activity")
async def list_admin_activity(
    actor_type: str | None = Query(default=None),
    actor_id: str | None = Query(default=None),
    event_type: str | None = Query(default=None),
    grievance_id: str | None = Query(default=None),
    include_ai_system: bool = Query(default=False),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    _admin: UserPublicResponse = Depends(require_admin),
    database: AsyncDatabase[dict[str, Any]] = Depends(get_database),
):
    import math
    from app.database.audit_repository import AuditRepository

    repo = AuditRepository(database)
    items, total = await repo.list_events(
        actor_type=actor_type,
        entity_id=grievance_id,
        event_type=event_type,
        page=page,
        page_size=100 if (actor_id or not include_ai_system) else page_size,
    )
    if actor_id:
        items = [e for e in items if e.get("actor_id") == actor_id]
    if not include_ai_system and not actor_type:
        items = [e for e in items if e.get("actor_type") != "AI_SYSTEM"]
    total = len(items)
    start = (page - 1) * page_size
    paged = items[start : start + page_size]
    return {
        "items": paged,
        "total": total,
        "page": page,
        "page_size": page_size,
        "total_pages": math.ceil(total / page_size) if total > 0 else 0,
    }


@router.post("/grievances/{gid}/verify-routing")
async def verify_routing(gid: str, no_remaining_work: bool = False,
                         admin=Depends(require_admin), database=Depends(get_database)):
    from app.services.administrative import resolve
    try:
        return await resolve(database, gid, admin, no_remaining_work)
    except ValueError as exc:
        raise HTTPException(409, "Routing evidence or policy requires review") from exc
