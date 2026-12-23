"""GIS Hotspot Mapping REST API endpoints (role- and department-scoped)."""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query, status

from app.api.auth_deps import require_roles
from app.core.config import Settings, get_settings
from app.database.client import get_database
from app.models.grievance import GrievancePriority
from app.schemas.auth import UserPublicResponse
from app.schemas.gis import (
    GisHotspotDetailResponse,
    GisHotspotListResponse,
    VisualizationMode,
)
from app.schemas.sla import SlaStatus
from app.services.cluster_service import ClusterNotFoundError
from app.services.gis_service import GisScopeError, GisService

router = APIRouter(prefix="/gis", tags=["gis"])


@router.get(
    "/hotspots",
    response_model=GisHotspotListResponse,
    summary="Get role-scoped GIS grievance hotspots mapped to taluka centroids",
)
async def list_gis_hotspots(
    category: str | None = Query(default=None, min_length=1, max_length=120),
    sla_status: SlaStatus | None = Query(default=None),
    priority: GrievancePriority | None = Query(default=None),
    visualization_mode: VisualizationMode = Query(default="open_cases"),
    department_id: str | None = Query(default=None, min_length=1, max_length=32),
    user: UserPublicResponse = Depends(require_roles("officer", "department_user", "admin")),
    database: Any = Depends(get_database),
    settings: Settings = Depends(get_settings),
) -> GisHotspotListResponse:
    service = GisService(database=database, settings=settings)
    try:
        return await service.list_hotspots(
            user=user,
            category=category,
            sla_status=sla_status,
            priority=priority,
            visualization_mode=visualization_mode,
            department_id=department_id,
        )
    except GisScopeError as exc:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(exc)) from exc


@router.get(
    "/hotspots/{cluster_id}",
    response_model=GisHotspotDetailResponse,
    summary="Get detailed GIS hotspot info and authorized grievance summaries",
)
async def get_gis_hotspot_detail(
    cluster_id: str,
    user: UserPublicResponse = Depends(require_roles("officer", "department_user", "admin")),
    database: Any = Depends(get_database),
    settings: Settings = Depends(get_settings),
) -> GisHotspotDetailResponse:
    service = GisService(database=database, settings=settings)
    try:
        return await service.get_hotspot_detail(cluster_id, user=user)
    except GisScopeError as exc:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(exc)) from exc
    except ClusterNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
