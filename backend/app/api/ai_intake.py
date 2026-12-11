"""AI-assisted citizen intake analysis REST endpoint."""

from functools import lru_cache
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, status

from app.ai.gemini_client import (
    GeminiAuthError,
    GeminiClient,
    GeminiMalformedResponseError,
    GeminiNotConfiguredError,
    GeminiQuotaError,
    GeminiTimeoutError,
    GeminiUnavailableError,
)
from app.ai.intake_schemas import IntakeAnalyzeRequest, IntakeAnalyzeResponse
from app.ai.intake_service import AIIntakeService
from app.core.config import Settings, get_settings
from app.database.client import get_database
from app.database.reference_repository import ReferenceRepository

router = APIRouter(prefix="/ai/intake", tags=["ai-intake"])


@lru_cache
def _get_singleton_gemini_client(
    api_key: str | None,
    model: str,
    timeout_seconds: float,
) -> GeminiClient:
    return GeminiClient(
        api_key=api_key,
        model=model,
        timeout_seconds=timeout_seconds,
    )


def get_ai_intake_service(
    database: Any = Depends(get_database),
    settings: Settings = Depends(get_settings),
) -> AIIntakeService:
    """Provide an AIIntakeService wired to the singleton GeminiClient and ReferenceRepository."""
    client = _get_singleton_gemini_client(
        settings.gemini_api_key,
        settings.gemini_model,
        settings.gemini_timeout_seconds,
    )
    return AIIntakeService(
        gemini_client=client,
        reference_repository=ReferenceRepository(database),
    )


@router.post(
    "/analyze",
    response_model=IntakeAnalyzeResponse,
    summary="Analyze natural-language citizen complaint with Gemini (non-persistent)",
)
async def analyze_citizen_intake(
    payload: IntakeAnalyzeRequest,
    service: AIIntakeService = Depends(get_ai_intake_service),
) -> IntakeAnalyzeResponse:
    """Extract structured grievance suggestions without creating any database record."""
    try:
        return await service.analyze_complaint(payload)
    except (GeminiNotConfiguredError, GeminiAuthError, GeminiUnavailableError) as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=str(exc),
        ) from exc
    except GeminiQuotaError as exc:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=str(exc),
        ) from exc
    except GeminiTimeoutError as exc:
        raise HTTPException(
            status_code=status.HTTP_504_GATEWAY_TIMEOUT,
            detail=str(exc),
        ) from exc
    except GeminiMalformedResponseError as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=str(exc),
        ) from exc
