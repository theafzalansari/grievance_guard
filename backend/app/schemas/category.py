"""Pydantic schemas for read-only grievance category reference endpoints."""

from pydantic import BaseModel, Field


class CategoryReferenceResponse(BaseModel):
    """Read-only grievance category master entry."""

    category_id: str
    category: str
    subcategory: str
    responsible_department_id: str
    responsible_department: str
    default_assignee: str
    sla_days: int
    sensitive: bool
    identity_hiding: bool
    default_priority: str
    auto_resolution_allowed: bool
    policy_note: str | None = None


class CategoryListResponse(BaseModel):
    """Paginated category reference list."""

    items: list[CategoryReferenceResponse]
    total: int = Field(..., ge=0)
    page: int = Field(..., ge=1)
    page_size: int = Field(..., ge=1)
    total_pages: int = Field(..., ge=0)
