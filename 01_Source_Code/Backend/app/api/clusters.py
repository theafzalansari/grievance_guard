"""Incident clustering and advisory duplicate detection REST API endpoints."""

from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query, status

from app.ai.gemini_client import GeminiClient
from app.api.ai_intake import _get_singleton_embedding_service
from app.api.auth_deps import require_officer_route_access
from app.core.config import Settings, get_settings
from app.database.audit_repository import AuditRepository
from app.database.client import get_database
from app.database.cluster_repository import ClusterRepository
from app.database.grievance_repository import GrievanceRepository
from app.rag.retriever import MongoPrecedentRetriever
from app.schemas.cluster import (
    AddGrievanceToClusterRequest,
    ClusterDetectRequest,
    ClusterDetectResponse,
    ClusterStatus,
    ClusterUpdateRequest,
    IncidentClusterListResponse,
    IncidentClusterResponse,
)
from app.services.audit_service import AuditService
from app.services.cluster_service import (
    ClusterMembershipError,
    ClusterNotFoundError,
    ClusterService,
)
from app.services.grievance_service import GrievanceNotFoundError

router = APIRouter(
    prefix="/clusters",
    tags=["clusters"],
    dependencies=[Depends(require_officer_route_access)],
)


def get_cluster_service(
    database: Any = Depends(get_database),
    settings: Settings = Depends(get_settings),
) -> ClusterService:
    """Provide a ClusterService wired to Cluster, Grievance, Audit, and Phase 6 RAG."""
    embedding_service = None
    retriever = None
    if not GeminiClient._is_placeholder_key(settings.gemini_api_key):
        embedding_service = _get_singleton_embedding_service(
            settings.gemini_api_key,
            settings.rag_embedding_timeout_seconds,
        )
    if settings.rag_enabled and embedding_service:
        retriever = MongoPrecedentRetriever(
            database=database,
            embedding_service=embedding_service,
        )

    from app.services.notification_service import NotificationService
    return ClusterService(
        notifications=NotificationService(database=database, settings=settings),
        cluster_repository=ClusterRepository(database),
        grievance_repository=GrievanceRepository(database),
        embedding_service=embedding_service,
        precedent_retriever=retriever,
        audit_service=AuditService(AuditRepository(database)),
        cluster_similarity_threshold=settings.cluster_similarity_threshold,
        duplicate_similarity_threshold=settings.duplicate_similarity_threshold,
        time_window_days=settings.cluster_time_window_days,
    )


@router.get(
    "",
    response_model=IncidentClusterListResponse,
    summary="List incident clusters with pagination and filters",
)
async def list_clusters(
    status_filter: ClusterStatus | None = Query(default=None, alias="status"),
    category_id: str | None = Query(default=None, min_length=1, max_length=32),
    district: str | None = Query(default=None, min_length=1, max_length=120),
    search: str | None = Query(default=None, min_length=1, max_length=64),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    service: ClusterService = Depends(get_cluster_service),
) -> IncidentClusterListResponse:
    """Return paginated incident clusters."""
    return await service.list_clusters(
        status=status_filter,
        category_id=category_id,
        district=district,
        search=search,
        page=page,
        page_size=page_size,
    )


@router.post(
    "/detect",
    response_model=ClusterDetectResponse,
    summary="Run duplicate and incident cluster detection",
)
async def detect_clusters(
    payload: ClusterDetectRequest | None = None,
    service: ClusterService = Depends(get_cluster_service),
) -> ClusterDetectResponse:
    """Detect related grievances and create/update incident clusters."""
    req = payload or ClusterDetectRequest()
    try:
        return await service.detect_and_cluster(
            grievance_id=req.grievance_id,
            min_similarity=req.min_similarity,
        )
    except GrievanceNotFoundError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=str(exc),
        ) from exc


@router.get(
    "/{cluster_id}",
    response_model=IncidentClusterResponse,
    summary="Get incident cluster details by cluster_id",
)
async def get_cluster(
    cluster_id: str,
    service: ClusterService = Depends(get_cluster_service),
) -> IncidentClusterResponse:
    """Return a single incident cluster or 404 if not found."""
    try:
        return await service.get_cluster(cluster_id)
    except ClusterNotFoundError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=str(exc),
        ) from exc


@router.post(
    "/{cluster_id}/grievances",
    response_model=IncidentClusterResponse,
    summary="Add an existing grievance to an incident cluster",
)
async def add_grievance_to_cluster(
    cluster_id: str,
    payload: AddGrievanceToClusterRequest,
    service: ClusterService = Depends(get_cluster_service),
) -> IncidentClusterResponse:
    """Attach an existing grievance to a cluster."""
    try:
        return await service.add_grievance_to_cluster(cluster_id, payload)
    except (ClusterNotFoundError, GrievanceNotFoundError) as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=str(exc),
        ) from exc
    except ClusterMembershipError as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=str(exc),
        ) from exc


@router.patch(
    "/{cluster_id}",
    response_model=IncidentClusterResponse,
    summary="Update incident cluster metadata or status",
)
async def update_cluster(
    cluster_id: str,
    payload: ClusterUpdateRequest,
    service: ClusterService = Depends(get_cluster_service),
) -> IncidentClusterResponse:
    """Update permitted fields on an incident cluster."""
    try:
        return await service.update_cluster(cluster_id, payload)
    except ClusterNotFoundError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=str(exc),
        ) from exc
