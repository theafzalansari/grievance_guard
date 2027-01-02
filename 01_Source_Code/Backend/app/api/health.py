"""Health and database readiness endpoints."""

from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, status

from app.ai.gemini_client import GeminiClient
from app.core.config import Settings, get_settings
from app.database.client import db_manager
from app.services.evidence_storage_service import EvidenceStorageService
from app.schemas.health import AIHealthStatus, DatabaseHealthStatus, HealthResponse

router = APIRouter(tags=["health"])


def _build_health_payload(settings: Settings) -> HealthResponse:
    connected = db_manager.is_connected
    gemini_configured = not GeminiClient._is_placeholder_key(
        settings.gemini_api_key.strip() if settings.gemini_api_key else None
    )
    return HealthResponse(
        status="ok",
        service=settings.app_name,
        version=settings.app_version,
        environment=settings.app_env,
        timestamp=datetime.now(timezone.utc),
        database=DatabaseHealthStatus(
            connected=connected,
            status="connected" if connected else "disconnected",
            database=settings.mongodb_database,
            error=None if connected else (
                "Database unavailable" if settings.app_env == "production" else db_manager.last_error
            ),
        ),
        ai=AIHealthStatus(
            gemini_configured=gemini_configured,
            gemini_model=settings.gemini_model,
        ),
        evidence_storage_enabled=EvidenceStorageService(settings=settings).is_enabled,
    )


@router.get("/health", response_model=HealthResponse, summary="Service health check")
def health_check(settings: Settings = Depends(get_settings)) -> HealthResponse:
    """Return application liveness and current MongoDB readiness status."""
    return _build_health_payload(settings)


@router.get(
    "/health/ready",
    response_model=HealthResponse,
    summary="Database readiness check",
)
async def readiness_check(settings: Settings = Depends(get_settings)) -> HealthResponse:
    """Verify active MongoDB connectivity and return 503 if unavailable."""
    await db_manager.verify_connection()
    payload = _build_health_payload(settings)
    if not payload.database.connected:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=payload.model_dump(mode="json"),
        )
    return payload
