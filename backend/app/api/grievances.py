"""Development-stage grievance REST API endpoints."""

from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query, status

from app.database.client import get_database
from app.database.grievance_repository import GrievanceRepository
from app.models.grievance import GrievanceLanguage, GrievanceStatus
from app.schemas.grievance import (
    GrievanceCreateRequest,
    GrievanceListResponse,
    GrievanceResponse,
)
from app.services.grievance_service import GrievanceNotFoundError, GrievanceService

router = APIRouter(prefix="/grievances", tags=["grievances"])


def get_grievance_service(database: Any = Depends(get_database)) -> GrievanceService:
    """Provide a GrievanceService wired to the active MongoDB database."""
    repository = GrievanceRepository(database)
    return GrievanceService(repository)


@router.post(
    "",
    response_model=GrievanceResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Create a grievance (development stage)",
)
async def create_grievance(
    payload: GrievanceCreateRequest,
    service: GrievanceService = Depends(get_grievance_service),
) -> GrievanceResponse:
    """Validate and persist a new grievance with a unique grievance_id."""
    return await service.create_grievance(payload)


@router.get(
    "",
    response_model=GrievanceListResponse,
    summary="List grievances with pagination and filtering",
)
async def list_grievances(
    status_filter: GrievanceStatus | None = Query(default=None, alias="status"),
    category: str | None = Query(default=None, min_length=1, max_length=120),
    department: str | None = Query(default=None, min_length=1, max_length=120),
    language: GrievanceLanguage | None = Query(default=None),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    service: GrievanceService = Depends(get_grievance_service),
) -> GrievanceListResponse:
    """Return paginated grievances matching optional filter criteria."""
    return await service.list_grievances(
        status=status_filter,
        category=category,
        department=department,
        language=language,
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
) -> GrievanceResponse:
    """Retrieve a single grievance or return 404 if not found."""
    try:
        return await service.get_grievance(grievance_id)
    except GrievanceNotFoundError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=str(exc),
        ) from exc
