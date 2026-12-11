"""Read-only department directory reference endpoints."""

from typing import Any

from fastapi import APIRouter, Depends, Query

from app.database.client import get_database
from app.database.reference_repository import ReferenceRepository
from app.schemas.department import DepartmentDirectoryListResponse
from app.services.reference_service import ReferenceService

router = APIRouter(prefix="/departments", tags=["departments"])


def get_reference_service(database: Any = Depends(get_database)) -> ReferenceService:
    """Provide a ReferenceService wired to the active MongoDB database."""
    return ReferenceService(ReferenceRepository(database))


@router.get(
    "",
    response_model=DepartmentDirectoryListResponse,
    summary="List synthetic department directory reference records",
)
async def list_departments(
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=50, ge=1, le=100),
    service: ReferenceService = Depends(get_reference_service),
) -> DepartmentDirectoryListResponse:
    """Return paginated read-only department directory entries."""
    return await service.list_departments(page=page, page_size=page_size)
