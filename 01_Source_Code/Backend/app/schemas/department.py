"""Pydantic schemas for department foundation and directory reference endpoints."""

from datetime import datetime

from pydantic import BaseModel, Field


class DepartmentCreateRequest(BaseModel):
    """Validated payload for registering a department in future phases."""

    code: str = Field(..., min_length=2, max_length=32)
    name: str = Field(..., min_length=2, max_length=160)
    description: str | None = Field(default=None, max_length=500)
    categories: list[str] = Field(default_factory=list)
    default_sla_hours: int = Field(default=48, ge=1, le=720)
    is_active: bool = True


class DepartmentResponse(BaseModel):
    """Department response payload."""

    code: str
    name: str
    description: str | None = None
    categories: list[str]
    default_sla_hours: int
    is_active: bool
    created_at: datetime
    updated_at: datetime


class DepartmentDirectoryResponse(BaseModel):
    """Read-only department directory reference entry (excludes mock contacts/webhooks)."""

    department_id: str
    department_name: str
    service_scope: str
    jurisdiction_type: str
    jurisdiction_mapping: str
    notes: str | None = None


class DepartmentDirectoryListResponse(BaseModel):
    """Paginated department directory list."""

    items: list[DepartmentDirectoryResponse]
    total: int = Field(..., ge=0)
    page: int = Field(..., ge=1)
    page_size: int = Field(..., ge=1)
    total_pages: int = Field(..., ge=0)
