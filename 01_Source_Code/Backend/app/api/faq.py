"""Public Homepage FAQ Assistant REST endpoint (Groq-grounded + curated KB fallback)."""

from __future__ import annotations

from functools import lru_cache

import jwt
from fastapi import APIRouter, Depends, HTTPException, Request, status

from app.core.config import Settings, get_settings
from app.core.rate_limit import limiter
from app.core.security import LoginRateLimiter, decode_access_token, resolve_auth_secret
from app.faq.service import FaqAskRequest, FaqAskResponse, FaqAssistantService
from app.voice.groq_client import GroqClient

router = APIRouter(prefix="/faq", tags=["faq"])

faq_rate_limiter = LoginRateLimiter()
FAQ_RATE_LIMIT_MAX_REQUESTS = 20
FAQ_RATE_LIMIT_WINDOW_SECONDS = 60


@lru_cache
def _get_faq_groq_client(
    api_key: str | None,
    chat_model: str,
    timeout_seconds: float,
) -> GroqClient:
    return GroqClient(
        api_key=api_key,
        chat_model=chat_model,
        timeout_seconds=min(timeout_seconds, 12.0),
    )


def get_faq_groq_client(settings: Settings = Depends(get_settings)) -> GroqClient:
    return _get_faq_groq_client(
        settings.groq_api_key,
        settings.groq_chat_model,
        settings.groq_timeout_seconds,
    )


def _extract_rate_limit_key(request: Request, settings: Settings) -> str:
    forwarded = (request.headers.get("x-forwarded-for") or "").split(",")[0].strip()
    client_ip = forwarded or (request.client.host if request.client else "unknown")

    token = request.cookies.get("gg_access_token")
    if token:
        try:
            payload = decode_access_token(
                token,
                secret=resolve_auth_secret(settings.auth_secret_key),
            )
            sub = str(payload.get("sub") or "").strip()
            if sub:
                return f"faq:{client_ip}:{sub}"
        except (jwt.InvalidTokenError, RuntimeError):
            pass

    return f"faq:{client_ip}"


@router.post("/ask", response_model=FaqAskResponse)
@limiter.limit("20/minute")
async def ask_homepage_faq(
    payload: FaqAskRequest,
    request: Request,
    settings: Settings = Depends(get_settings),
    groq_client: GroqClient = Depends(get_faq_groq_client),
) -> FaqAskResponse:
    """Answer general GrievanceGuard homepage FAQ questions in EN/HI/MR."""
    rate_key = _extract_rate_limit_key(request, settings)
    if not faq_rate_limiter.check_allowed(
        rate_key,
        max_attempts=FAQ_RATE_LIMIT_MAX_REQUESTS,
        window_seconds=FAQ_RATE_LIMIT_WINDOW_SECONDS,
    ):
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Too many FAQ requests. Please wait a moment and try again.",
        )
    faq_rate_limiter.record_failure(rate_key, window_seconds=FAQ_RATE_LIMIT_WINDOW_SECONDS)

    service = FaqAssistantService(groq_client=groq_client)
    return await service.answer_question(payload)
