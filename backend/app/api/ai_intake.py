"""AI-assisted citizen intake analysis REST endpoint."""

from functools import lru_cache
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status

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
from app.ai.transcription_schemas import TranscribeResponse
from app.ai.transcription_service import TranscriptionInputError, TranscriptionService
from app.core.config import Settings, get_settings
from app.database.client import get_database
from app.database.reference_repository import ReferenceRepository
from app.models.grievance import GrievanceLanguage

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


def get_transcription_service(
    settings: Settings = Depends(get_settings),
) -> TranscriptionService:
    """Provide a TranscriptionService wired to the singleton GeminiClient."""
    client = _get_singleton_gemini_client(
        settings.gemini_api_key,
        settings.gemini_model,
        settings.gemini_timeout_seconds,
    )
    return TranscriptionService(
        gemini_client=client,
        max_audio_bytes=settings.stt_max_audio_bytes,
        max_duration_seconds=settings.stt_max_duration_seconds,
        min_duration_seconds=settings.stt_min_duration_seconds,
        timeout_seconds=settings.stt_timeout_seconds,
    )


async def _read_body_with_limit(request: Request, limit: int) -> bytes:
    """Read the raw request body, aborting early once it exceeds `limit` bytes."""
    declared = request.headers.get("content-length")
    if declared and declared.isdigit() and int(declared) > limit:
        raise TranscriptionInputError(
            413, "The recording is too large. Please record a shorter message."
        )
    chunks: list[bytes] = []
    total = 0
    async for chunk in request.stream():
        total += len(chunk)
        if total > limit:
            raise TranscriptionInputError(
                413, "The recording is too large. Please record a shorter message."
            )
        chunks.append(chunk)
    return b"".join(chunks)


@router.post(
    "/transcribe",
    response_model=TranscribeResponse,
    summary="Transcribe a dictated complaint (WAV body) to editable text (non-persistent)",
)
async def transcribe_citizen_audio(
    request: Request,
    language: GrievanceLanguage | None = Query(default=None),
    service: TranscriptionService = Depends(get_transcription_service),
) -> TranscribeResponse:
    """Return a transcript for citizen review. Never stores audio or creates a grievance."""
    try:
        audio_bytes = await _read_body_with_limit(request, service.max_audio_bytes)
        return await service.transcribe(
            audio_bytes=audio_bytes,
            content_type=request.headers.get("content-type"),
            language=language,
        )
    except TranscriptionInputError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc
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
