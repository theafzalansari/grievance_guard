"""Business logic service for grievance CRUD and controlled status lifecycle."""

import math
from datetime import datetime, timezone
from typing import Any

from app.database.grievance_repository import GrievanceRepository
from app.database.reference_repository import ReferenceRepository
from app.models.grievance import ALLOWED_STATUS_TRANSITIONS, GrievanceDocument
from app.schemas.grievance import (
    GrievanceCreateRequest,
    GrievanceListResponse,
    GrievanceResponse,
    GrievanceStatusUpdateRequest,
    GrievanceUpdateRequest,
    LocationSchema,
)


class GrievanceNotFoundError(LookupError):
    """Raised when a requested grievance_id does not exist."""


class InvalidReferenceError(ValueError):
    """Raised when a supplied category_id or department_id does not exist in reference data."""


class InvalidStatusTransitionError(ValueError):
    """Raised when a requested status transition is not permitted."""


def _to_grievance_response(doc: dict[str, Any]) -> GrievanceResponse:
    """Map a MongoDB document into a public/operational GrievanceResponse."""
    location_data = doc.get("location", {})
    created_at = doc["created_at"]
    submission_date = doc.get("submission_date", created_at)
    return GrievanceResponse(
        grievance_id=doc["grievance_id"],
        title=doc["title"],
        description=doc["description"],
        complaint_text=doc.get("complaint_text") or doc["description"],
        attachments=doc.get("attachments", []),
        language=doc["language"],
        category_id=doc.get("category_id"),
        category=doc["category"],
        subcategory=doc.get("subcategory"),
        department_id=doc.get("department_id"),
        assigned_department=doc.get("assigned_department"),
        location=LocationSchema(
            district=location_data["district"],
            taluka=location_data["taluka"],
            village_or_city=location_data["village_or_city"],
        ),
        broad_location_taluka=doc.get("broad_location_taluka") or location_data.get("taluka"),
        broad_location_locality=(
            doc.get("broad_location_locality") or location_data.get("village_or_city")
        ),
        urgency=doc.get("urgency", "medium"),
        severity=doc.get("severity", "medium"),
        priority=doc.get("priority", "medium"),
        affected_population=doc.get("affected_population"),
        status=doc["status"],
        is_sensitive=bool(doc.get("is_sensitive", False)),
        identity_hiding_required=bool(doc.get("identity_hiding_required", False)),
        auto_resolution_allowed=bool(doc.get("auto_resolution_allowed", False)),
        submission_date=submission_date,
        created_at=created_at,
        updated_at=doc["updated_at"],
    )


class GrievanceService:
    """Coordinates grievance creation, validation, retrieval, updates, and status transitions."""

    def __init__(
        self,
        repository: GrievanceRepository,
        reference_repository: ReferenceRepository | None = None,
    ) -> None:
        self._repository = repository
        self._reference_repo = reference_repository

    async def _resolve_category_reference(
        self,
        category_id: str | None,
        category: str | None,
        subcategory: str | None,
    ) -> tuple[str | None, str | None, str | None, dict[str, Any] | None]:
        if category_id and self._reference_repo is not None:
            cat_doc = await self._reference_repo.get_category_by_id(category_id)
            if cat_doc is None:
                raise InvalidReferenceError(
                    f"Category ID '{category_id}' does not exist in grievance_categories."
                )
            return (
                category_id,
                category or cat_doc["category"],
                subcategory or cat_doc.get("subcategory"),
                cat_doc,
            )
        return category_id, category, subcategory, None

    async def _resolve_department_reference(
        self,
        department_id: str | None,
        assigned_department: str | None,
    ) -> tuple[str | None, str | None]:
        if department_id and self._reference_repo is not None:
            dept_doc = await self._reference_repo.get_department_by_id(department_id)
            if dept_doc is None:
                raise InvalidReferenceError(
                    f"Department ID '{department_id}' does not exist in department_directory."
                )
            return department_id, assigned_department or dept_doc["department_name"]
        return department_id, assigned_department

    async def create_grievance(self, payload: GrievanceCreateRequest) -> GrievanceResponse:
        """Create and persist a new grievance with a unique ID and initial submitted status."""
        (
            resolved_cat_id,
            resolved_cat,
            resolved_subcat,
            cat_doc,
        ) = await self._resolve_category_reference(
            payload.category_id, payload.category, payload.subcategory
        )
        if not resolved_cat:
            raise InvalidReferenceError("A valid 'category' or 'category_id' is required.")

        resolved_dept_id, resolved_dept_name = await self._resolve_department_reference(
            payload.department_id, payload.assigned_department
        )

        # Enforce authoritative category master policy flags on backend
        is_sensitive = payload.is_sensitive or bool(
            cat_doc.get("sensitive", False) if cat_doc else False
        )
        identity_hiding_required = payload.identity_hiding_required or bool(
            cat_doc.get("identity_hiding", False) if cat_doc else False
        )
        auto_resolution_allowed = (
            payload.auto_resolution_allowed
            and bool(cat_doc.get("auto_resolution_allowed", False) if cat_doc else False)
            and not is_sensitive
        )

        now = datetime.now(timezone.utc)
        grievance_id = await self._repository.generate_unique_grievance_id()

        document = GrievanceDocument(
            grievance_id=grievance_id,
            title=payload.title,
            description=payload.description,
            complaint_text=payload.complaint_text or payload.description,
            attachments=payload.attachments,
            language=payload.language,
            category_id=resolved_cat_id,
            category=resolved_cat,
            subcategory=resolved_subcat,
            department_id=resolved_dept_id,
            assigned_department=resolved_dept_name,
            location=payload.location.model_dump(),
            broad_location_taluka=payload.location.taluka,
            broad_location_locality=payload.location.village_or_city,
            urgency=payload.urgency,
            severity=payload.severity,
            priority=payload.priority,
            affected_population=payload.affected_population,
            status="submitted",
            is_sensitive=is_sensitive,
            identity_hiding_required=identity_hiding_required,
            auto_resolution_allowed=auto_resolution_allowed,
            submission_date=now,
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
        search: str | None = None,
        status: str | None = None,
        category_id: str | None = None,
        category: str | None = None,
        department_id: str | None = None,
        department: str | None = None,
        priority: str | None = None,
        language: str | None = None,
        date_from: datetime | None = None,
        date_to: datetime | None = None,
        page: int = 1,
        page_size: int = 20,
    ) -> GrievanceListResponse:
        """Return paginated grievances and metadata."""
        docs, total = await self._repository.list_grievances(
            search=search,
            status=status,
            category_id=category_id,
            category=category,
            department_id=department_id,
            department=department,
            priority=priority,
            language=language,
            date_from=date_from,
            date_to=date_to,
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

    async def update_grievance(
        self,
        grievance_id: str,
        payload: GrievanceUpdateRequest,
    ) -> GrievanceResponse:
        """Apply validated partial updates to an existing grievance."""
        existing = await self._repository.get_by_grievance_id(grievance_id)
        if existing is None:
            raise GrievanceNotFoundError(f"Grievance '{grievance_id}' not found.")

        updates = payload.model_dump(exclude_unset=True)
        if "category_id" in updates or "category" in updates or "subcategory" in updates:
            cat_id, cat_name, subcat, _cat_doc = await self._resolve_category_reference(
                updates.get("category_id"),
                updates.get("category"),
                updates.get("subcategory"),
            )
            if "category_id" in updates:
                updates["category_id"] = cat_id
                if cat_name and "category" not in updates:
                    updates["category"] = cat_name
                if subcat and "subcategory" not in updates:
                    updates["subcategory"] = subcat

        if "department_id" in updates or "assigned_department" in updates:
            dept_id, dept_name = await self._resolve_department_reference(
                updates.get("department_id"),
                updates.get("assigned_department"),
            )
            if "department_id" in updates:
                updates["department_id"] = dept_id
                if dept_name and "assigned_department" not in updates:
                    updates["assigned_department"] = dept_name

        if "location" in updates and updates["location"] is not None:
            loc = updates["location"]
            updates["broad_location_taluka"] = loc["taluka"]
            updates["broad_location_locality"] = loc["village_or_city"]

        if "description" in updates and "complaint_text" not in updates:
            updates["complaint_text"] = updates["description"]

        updates["updated_at"] = datetime.now(timezone.utc)

        updated = await self._repository.update_fields(grievance_id, updates)
        if updated is None:
            raise GrievanceNotFoundError(f"Grievance '{grievance_id}' not found.")
        return _to_grievance_response(updated)

    async def update_grievance_status(
        self,
        grievance_id: str,
        payload: GrievanceStatusUpdateRequest,
    ) -> GrievanceResponse:
        """Perform a controlled status transition with strict transition validation."""
        existing = await self._repository.get_by_grievance_id(grievance_id)
        if existing is None:
            raise GrievanceNotFoundError(f"Grievance '{grievance_id}' not found.")

        current_status = existing["status"]
        target_status = payload.status
        allowed_targets = ALLOWED_STATUS_TRANSITIONS.get(current_status, frozenset())

        if target_status not in allowed_targets:
            raise InvalidStatusTransitionError(
                f"Cannot transition grievance '{grievance_id}' from '{current_status}' to '{target_status}'."
            )

        updated = await self._repository.update_fields(
            grievance_id,
            {
                "status": target_status,
                "updated_at": datetime.now(timezone.utc),
            },
        )
        if updated is None:
            raise GrievanceNotFoundError(f"Grievance '{grievance_id}' not found.")
        return _to_grievance_response(updated)
