"""Officer dashboard summary REST endpoint."""

from typing import Any

from fastapi import APIRouter, Depends

from app.api.grievances import _public_tracking_response
from app.api.auth_deps import require_officer_route_access
from app.database.client import get_database
from app.database.grievance_repository import GrievanceRepository
from app.database.reference_repository import ReferenceRepository
from app.schemas.dashboard import DashboardSummaryResponse
from app.services.dashboard_service import DashboardService

router = APIRouter(
    prefix="/dashboard",
    tags=["dashboard"],
    dependencies=[Depends(require_officer_route_access)],
)


def get_dashboard_service(database: Any = Depends(get_database)) -> DashboardService:
    """Provide a DashboardService wired to operational and reference repositories."""
    return DashboardService(
        grievance_repository=GrievanceRepository(database),
        reference_repository=ReferenceRepository(database),
    )


@router.get(
    "/summary",
    response_model=DashboardSummaryResponse,
    summary="Get real-time officer dashboard summary metrics",
)
async def get_dashboard_summary(
    service: DashboardService = Depends(get_dashboard_service),
    actor: Any = Depends(require_officer_route_access),
) -> DashboardSummaryResponse:
    """Return live MongoDB grievance aggregates, recent records, and reference counts."""
    result = await service.get_summary()
    if actor is None:
        result.recent_grievances = [_public_tracking_response(item) if item.identity_protected else item
                                    for item in result.recent_grievances]
    return result
