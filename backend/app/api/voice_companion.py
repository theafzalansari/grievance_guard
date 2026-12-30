"""Authenticated Citizen Voice Companion REST endpoints."""

from __future__ import annotations

from functools import lru_cache
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response, status
from pymongo.asynchronous.database import AsyncDatabase

from app.ai.transcription_service import (
    ACCEPTED_CONTENT_TYPES,
    SILENCE_PEAK_THRESHOLD,
    TranscriptionInputError,
    inspect_wav,
    normalize_content_type,
)
from app.services import ai_scope
from app.api.auth_deps import require_roles
from app.core.config import Settings, get_settings
from app.core.rate_limit import limiter
from app.core.security import LoginRateLimiter
from app.database.client import get_database
from app.models.grievance import GrievanceLanguage
from app.schemas.auth import UserPublicResponse
from app.schemas.grievance import GrievanceResponse
from app.services.grievance_service import InvalidReferenceError
from app.voice.companion_schemas import (
    VoiceChatRequest,
    VoiceChatResponse,
    VoiceConfirmSubmitRequest,
    VoiceTranscribeResponse,
    VoiceTtsRequest,
)
from app.voice.companion_service import VoiceCompanionError, VoiceCompanionService
from app.voice.groq_client import (
    GroqAuthError,
    GroqClient,
    GroqMalformedResponseError,
    GroqNotConfiguredError,
    GroqRateLimitError,
    GroqTimeoutError,
    GroqUnavailableError,
)
from app.voice.tts_service import EdgeTtsProvider, TtsUnavailableError

router = APIRouter(prefix="/voice-companion", tags=["voice-companion"])
require_citizen = require_roles("citizen")
voice_rate_limiter = LoginRateLimiter()


@lru_cache
def _get_singleton_groq_client(
    api_key: str | None,
    stt_model: str,
    chat_model: str,
    timeout_seconds: float,
) -> GroqClient:
    return GroqClient(
        api_key=api_key,
        stt_model=stt_model,
        chat_model=chat_model,
        timeout_seconds=timeout_seconds,
    )


def get_groq_client(settings: Settings = Depends(get_settings)) -> GroqClient:
    if not settings.voice_companion_enabled:
        return GroqClient(api_key=None)
    return _get_singleton_groq_client(
        settings.groq_api_key,
        settings.groq_stt_model,
        settings.groq_chat_model,
        settings.groq_timeout_seconds,
    )


def get_tts_provider() -> EdgeTtsProvider:
    return EdgeTtsProvider()


def get_voice_companion_service(
    database: AsyncDatabase[dict[str, Any]] = Depends(get_database),
    groq_client: GroqClient = Depends(get_groq_client),
) -> VoiceCompanionService:
    return VoiceCompanionService(database=database, groq_client=groq_client)


def _enforce_voice_rate_limit(citizen: UserPublicResponse, settings: Settings) -> None:
    if not voice_rate_limiter.check_allowed(
        citizen.user_id,
        max_attempts=settings.voice_rate_limit_max_attempts,
        window_seconds=settings.voice_rate_limit_window_seconds,
    ):
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Too many voice requests. Please wait a moment and try again.",
        )
    voice_rate_limiter.record_failure(
        citizen.user_id,
        window_seconds=settings.voice_rate_limit_window_seconds,
    )


def _raise_for_groq_error(exc: Exception) -> None:
    if isinstance(exc, (GroqNotConfiguredError, GroqAuthError, GroqUnavailableError)):
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc)) from exc
    if isinstance(exc, GroqRateLimitError):
        raise HTTPException(status_code=status.HTTP_429_TOO_MANY_REQUESTS, detail=str(exc)) from exc
    if isinstance(exc, GroqTimeoutError):
        raise HTTPException(status_code=status.HTTP_504_GATEWAY_TIMEOUT, detail=str(exc)) from exc
    if isinstance(exc, GroqMalformedResponseError):
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail=str(exc)) from exc
    raise exc


@router.post(
    "/transcribe",
    response_model=VoiceTranscribeResponse,
    summary="Transcribe citizen voice audio via Groq Whisper (in-memory only)",
)
@limiter.limit("20/minute")
async def transcribe_voice_companion(
    request: Request,
    language: GrievanceLanguage | None = Query(default=None),
    citizen: UserPublicResponse = Depends(require_citizen),
    groq_client: GroqClient = Depends(get_groq_client),
    settings: Settings = Depends(get_settings),
) -> VoiceTranscribeResponse:
    _enforce_voice_rate_limit(citizen, settings)

    content_type = normalize_content_type(request.headers.get("content-type"))
    if content_type not in ACCEPTED_CONTENT_TYPES:
        raise HTTPException(
            status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
            detail="Unsupported audio format. Please record again or type your message.",
        )

    audio_bytes = await request.body()
    if not audio_bytes:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="No audio was received. Please record again.",
        )
    if len(audio_bytes) > settings.stt_max_audio_bytes:
        raise HTTPException(
            status_code=status.HTTP_413_CONTENT_TOO_LARGE,
            detail="Recording is too large. Please keep your message shorter.",
        )

    try:
        duration_seconds, peak = inspect_wav(audio_bytes)
    except TranscriptionInputError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc

    if duration_seconds < settings.stt_min_duration_seconds:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Recording is too short. Please hold the microphone a little longer.",
        )
    if duration_seconds > settings.stt_max_duration_seconds:
        raise HTTPException(
            status_code=status.HTTP_413_CONTENT_TOO_LARGE,
            detail="Recording exceeds the maximum allowed duration.",
        )
    if peak < SILENCE_PEAK_THRESHOLD:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="We could not hear any speech. Please check your microphone and try again.",
        )

    try:
        transcript, detected = await groq_client.transcribe_audio(
            audio_bytes=audio_bytes,
            filename="voice_companion.wav",
            content_type="audio/wav",
            language_hint=language,
        )
    except Exception as exc:
        _raise_for_groq_error(exc)

    if ai_scope.blocked(transcript):
        raise HTTPException(status_code=422, detail=ai_scope.refusal(detected))
    return VoiceTranscribeResponse(
        transcript=transcript,
        detected_language=detected,
        confidence=0.92,
        duration_seconds=round(duration_seconds, 2),
        provider="groq",
        model=settings.groq_stt_model,
    )


@router.post(
    "/chat",
    response_model=VoiceChatResponse,
    summary="Multi-turn conversational turn with Groq AI + GrievanceGuard backend integration",
)
@limiter.limit("20/minute")
async def chat_voice_companion(
    request: Request,
    payload: VoiceChatRequest,
    citizen: UserPublicResponse = Depends(require_citizen),
    service: VoiceCompanionService = Depends(get_voice_companion_service),
    settings: Settings = Depends(get_settings),
) -> VoiceChatResponse:
    _enforce_voice_rate_limit(citizen, settings)
    try:
        return await service.handle_chat(payload=payload, citizen=citizen)
    except Exception as exc:
        _raise_for_groq_error(exc)


@router.post(
    "/confirm-submit",
    response_model=GrievanceResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Explicitly confirm and submit a grievance drafted via Voice Companion",
)
@limiter.limit("20/minute")
async def confirm_submit_voice_companion(
    request: Request,
    payload: VoiceConfirmSubmitRequest,
    citizen: UserPublicResponse = Depends(require_citizen),
    service: VoiceCompanionService = Depends(get_voice_companion_service),
    settings: Settings = Depends(get_settings),
) -> GrievanceResponse:
    _enforce_voice_rate_limit(citizen, settings)
    try:
        return await service.confirm_and_submit(payload=payload, citizen=citizen)
    except VoiceCompanionError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc
    except InvalidReferenceError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc


@router.post(
    "/tts",
    summary="Synthesize assistant response into MP3 audio via Edge TTS",
)
@limiter.limit("20/minute")
async def synthesize_voice_companion_tts(
    request: Request,
    payload: VoiceTtsRequest,
    citizen: UserPublicResponse = Depends(require_citizen),
    tts_provider: EdgeTtsProvider = Depends(get_tts_provider),
    settings: Settings = Depends(get_settings),
) -> Response:
    _enforce_voice_rate_limit(citizen, settings)
    if not settings.voice_companion_enabled or settings.voice_tts_provider != "edge_tts":
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Online TTS is disabled.",
        )
    if not ai_scope.civic_reply(payload.text):
        raise HTTPException(status_code=422, detail=ai_scope.refusal(payload.language))
    try:
        audio_bytes = await tts_provider.synthesize_mp3(
            text=payload.text,
            language=payload.language,
        )
    except TtsUnavailableError as exc:
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc)) from exc

    return Response(
        content=audio_bytes,
        media_type="audio/mpeg",
        headers={"Cache-Control": "no-store"},
    )
