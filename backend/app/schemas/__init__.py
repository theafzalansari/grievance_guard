"""Pydantic request and response schemas."""

from app.schemas.department import DepartmentCreateRequest, DepartmentResponse
from app.schemas.grievance import (
    GrievanceCreateRequest,
    GrievanceListResponse,
    GrievanceResponse,
    LocationSchema,
)
from app.schemas.health import DatabaseHealthStatus, HealthResponse

__all__ = [
    "DatabaseHealthStatus",
    "DepartmentCreateRequest",
    "DepartmentResponse",
    "GrievanceCreateRequest",
    "GrievanceListResponse",
    "GrievanceResponse",
    "HealthResponse",
    "LocationSchema",
]
