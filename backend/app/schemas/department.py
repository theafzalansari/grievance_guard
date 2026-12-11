"""Pydantic schemas for department foundation."""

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
