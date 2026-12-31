"""Read-only grievance category master reference endpoints."""

from typing import Any

from fastapi import APIRouter, Depends, Query

from app.database.client import get_database
from app.database.reference_repository import ReferenceRepository
from app.schemas.category import CategoryListResponse
from app.services.reference_service import ReferenceService

router = APIRouter(prefix="/categories", tags=["categories"])


def get_reference_service(database: Any = Depends(get_database)) -> ReferenceService:
    """Provide a ReferenceService wired to the active MongoDB database."""
    return ReferenceService(ReferenceRepository(database))


@router.get(
    "",
    response_model=CategoryListResponse,
    summary="List grievance category master reference records",
)
async def list_categories(
    category: str | None = Query(default=None, min_length=1, max_length=120),
    department_id: str | None = Query(default=None, min_length=1, max_length=32),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=50, ge=1, le=100),
    service: ReferenceService = Depends(get_reference_service),
) -> CategoryListResponse:
    """Return paginated read-only category master definitions."""
    return await service.list_categories(
        category=category,
        department_id=department_id,
        page=page,
        page_size=page_size,
    )
