"""Read-only business logic for category and department reference data."""

import math
from typing import Any

from app.database.reference_repository import ReferenceRepository
from app.schemas.category import CategoryListResponse, CategoryReferenceResponse
from app.schemas.department import (
    DepartmentDirectoryListResponse,
    DepartmentDirectoryResponse,
)


def _to_category_response(doc: dict[str, Any]) -> CategoryReferenceResponse:
    return CategoryReferenceResponse(
        category_id=doc["category_id"],
        category=doc["category"],
        subcategory=doc["subcategory"],
        responsible_department_id=doc["responsible_department_id"],
        responsible_department=doc["responsible_department"],
        default_assignee=doc["default_assignee"],
        sla_days=int(doc["sla_days"]),
        sensitive=bool(doc["sensitive"]),
        identity_hiding=bool(doc["identity_hiding"]),
        default_priority=doc["default_priority"],
        auto_resolution_allowed=bool(doc["auto_resolution_allowed"]),
        policy_note=doc.get("policy_note"),
    )


def _to_department_directory_response(doc: dict[str, Any]) -> DepartmentDirectoryResponse:
    return DepartmentDirectoryResponse(
        department_id=doc["department_id"],
        department_name=doc["department_name"],
        service_scope=doc["service_scope"],
        jurisdiction_type=doc["jurisdiction_type"],
        jurisdiction_mapping=doc["jurisdiction_mapping"],
        notes=doc.get("notes"),
    )


class ReferenceService:
    """Provides read-only access to Phase 1 category and department reference data."""

    def __init__(self, repository: ReferenceRepository) -> None:
        self._repository = repository

    async def list_categories(
        self,
        *,
        category: str | None = None,
        department_id: str | None = None,
        page: int = 1,
        page_size: int = 50,
    ) -> CategoryListResponse:
        docs, total = await self._repository.list_categories(
            category=category,
            department_id=department_id,
            page=page,
            page_size=page_size,
        )
        total_pages = math.ceil(total / page_size) if total > 0 else 0
        return CategoryListResponse(
            items=[_to_category_response(doc) for doc in docs],
            total=total,
            page=page,
            page_size=page_size,
            total_pages=total_pages,
        )

    async def list_departments(
        self,
        *,
        page: int = 1,
        page_size: int = 50,
    ) -> DepartmentDirectoryListResponse:
        docs, total = await self._repository.list_departments(
            page=page,
            page_size=page_size,
        )
        total_pages = math.ceil(total / page_size) if total > 0 else 0
        return DepartmentDirectoryListResponse(
            items=[_to_department_directory_response(doc) for doc in docs],
            total=total,
            page=page,
            page_size=page_size,
            total_pages=total_pages,
        )
