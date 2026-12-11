"""Department master data model foundation."""

from datetime import datetime, timezone

from pydantic import BaseModel, Field


class DepartmentModel(BaseModel):
    """Initial department domain model for future master data seeding."""

    code: str = Field(..., min_length=2, max_length=32)
    name: str = Field(..., min_length=2, max_length=160)
    description: str | None = Field(default=None, max_length=500)
    categories: list[str] = Field(default_factory=list)
    default_sla_hours: int = Field(default=48, ge=1)
    is_active: bool = True
    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))
    updated_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))
