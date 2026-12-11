"""Health and database readiness endpoints."""

from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, status

from app.core.config import Settings, get_settings
from app.database.client import db_manager
from app.schemas.health import DatabaseHealthStatus, HealthResponse

router = APIRouter(tags=["health"])


def _build_health_payload(settings: Settings) -> HealthResponse:
    connected = db_manager.is_connected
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
            error=None if connected else db_manager.last_error,
        ),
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
