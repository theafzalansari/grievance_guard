"""Business logic service for grievance operations."""

import math
from datetime import datetime, timezone
from typing import Any

from app.database.grievance_repository import GrievanceRepository
from app.models.grievance import GrievanceDocument
from app.schemas.grievance import (
    GrievanceCreateRequest,
    GrievanceListResponse,
    GrievanceResponse,
    LocationSchema,
)


class GrievanceNotFoundError(LookupError):
    """Raised when a requested grievance_id does not exist."""


def _to_grievance_response(doc: dict[str, Any]) -> GrievanceResponse:
    """Map a MongoDB document into a public/operational GrievanceResponse."""
    location_data = doc.get("location", {})
    return GrievanceResponse(
        grievance_id=doc["grievance_id"],
        title=doc["title"],
        description=doc["description"],
        language=doc["language"],
        category=doc["category"],
        location=LocationSchema(
            district=location_data["district"],
            taluka=location_data["taluka"],
            village_or_city=location_data["village_or_city"],
        ),
        urgency=doc.get("urgency", "medium"),
        severity=doc.get("severity", "medium"),
        affected_population=doc.get("affected_population"),
        assigned_department=doc.get("assigned_department"),
        status=doc["status"],
        is_sensitive=bool(doc.get("is_sensitive", False)),
        identity_hiding_required=bool(doc.get("identity_hiding_required", False)),
        auto_resolution_allowed=bool(doc.get("auto_resolution_allowed", False)),
        created_at=doc["created_at"],
        updated_at=doc["updated_at"],
    )


class GrievanceService:
    """Coordinates grievance creation, validation, and retrieval."""

    def __init__(self, repository: GrievanceRepository) -> None:
        self._repository = repository

    async def create_grievance(self, payload: GrievanceCreateRequest) -> GrievanceResponse:
        """Create and persist a new grievance with a unique ID and initial submitted status."""
        now = datetime.now(timezone.utc)
        grievance_id = await self._repository.generate_unique_grievance_id()

        document = GrievanceDocument(
            grievance_id=grievance_id,
            title=payload.title,
            description=payload.description,
            language=payload.language,
            category=payload.category,
            location=payload.location.model_dump(),
            urgency=payload.urgency,
            severity=payload.severity,
            affected_population=payload.affected_population,
            assigned_department=payload.assigned_department,
            status="submitted",
            is_sensitive=payload.is_sensitive,
            identity_hiding_required=payload.identity_hiding_required,
            auto_resolution_allowed=payload.auto_resolution_allowed,
            created_at=now,
            updated_at=now,
        )

        persisted = await self._repository.create(document.model_dump())
        return _to_grievance_response(persisted)

    async def get_grievance(self, grievance_id: str) -> GrievanceResponse:
        """Retrieve a single grievance by grievance_id or raise GrievanceNotFoundError."""
        doc = await self._repository.get_by_grievance_id(grievance_id)
        if doc is None:
            raise GrievanceNotFoundError(f"Grievance '{grievance_id}' not found.")
        return _to_grievance_response(doc)

    async def list_grievances(
        self,
        *,
        status: str | None = None,
        category: str | None = None,
        department: str | None = None,
        language: str | None = None,
        page: int = 1,
        page_size: int = 20,
    ) -> GrievanceListResponse:
        """Return paginated grievances and metadata."""
        docs, total = await self._repository.list_grievances(
            status=status,
            category=category,
            department=department,
            language=language,
            page=page,
            page_size=page_size,
        )
        total_pages = math.ceil(total / page_size) if total > 0 else 0
        return GrievanceListResponse(
            items=[_to_grievance_response(doc) for doc in docs],
            total=total,
            page=page,
            page_size=page_size,
            total_pages=total_pages,
        )
