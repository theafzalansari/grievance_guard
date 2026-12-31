"""GIS Hotspot Mapping REST API endpoints (role- and department-scoped)."""

from __future__ import annotations

import asyncio
import re
import time
from collections import OrderedDict
from typing import Any

import httpx
from app.services.taluka_geo import list_supported_talukas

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
    summary="Get scoped issue pins and approximate incident hotspots",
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


@router.get("/talukas")
async def taluka_centers():
    return list_supported_talukas()


_search_cache = OrderedDict()
_search_lock = asyncio.Lock()
_next_request = 0.0


@router.get("/areas")
async def find_public_area(
    q: str = Query(min_length=3, max_length=100),
    user: UserPublicResponse = Depends(require_roles("citizen", "officer", "department_user", "admin")),
    settings: Settings = Depends(get_settings),
):
    """Explicit public place lookup only. Never forward grievance records or GPS."""
    global _next_request
    query = " ".join(q.split())
    if len(query) < 3 or re.search(r"[@:/]|\d{5}", query):
        raise HTTPException(422, "Search by public area or landmark name.")
    key = query.casefold()
    local = [{"label": f"{c.taluka}, {c.district} · Approximate taluka center",
              "latitude": c.latitude, "longitude": c.longitude, "approximate": True}
             for c in list_supported_talukas()
             if key in {c.taluka.casefold(), f"{c.taluka}, {c.district}".casefold()}]
    if local:
        return local
    url = settings.gis_search_url
    if url is None and settings.app_env == "development":
        url = "https://photon.komoot.io/api/"
    if not url:
        raise HTTPException(503, "Area search disabled.")
    key = (url, key)
    async with _search_lock:
        if key in _search_cache:
            return _search_cache[key]
        if time.monotonic() < _next_request:
            raise HTTPException(429, "Try again in a moment.")
        _next_request = time.monotonic() + 1.1
        try:
            async with httpx.AsyncClient(timeout=4) as client:
                result = await client.get(url,
                    headers={"User-Agent": "GrievanceGuard/1.0 (Maharashtra civic issue picker)"},
                    params={"q": query, "bbox": "68,6,98,37", "limit": 5})
                result.raise_for_status()
                places = []
                for feature in result.json()["features"][:5]:
                    props = feature["properties"]
                    if str(props.get("countrycode", "")).upper() != "IN":
                        continue
                    longitude, latitude = feature["geometry"]["coordinates"]
                    parts = [props.get(k) for k in ("name", "district", "city", "county", "state")]
                    label = ", ".join(dict.fromkeys(part for part in parts if part))
                    if label and 6 <= latitude <= 37 and 68 <= longitude <= 98:
                        places.append(dict(label=label, longitude=longitude, latitude=latitude))
        except (httpx.HTTPError, ValueError, KeyError, TypeError):
            raise HTTPException(503, "Search unavailable. Move the map manually.") from None
        _search_cache[key] = places
        if len(_search_cache) > 256:
            _search_cache.popitem(last=False)
        return places
