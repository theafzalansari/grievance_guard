"""Async Groq REST client for Whisper STT and multilingual conversational AI.

Security & Privacy:
- Reads GROQ_API_KEY exclusively from backend Settings.
- Never logs API keys, raw audio bytes, or citizen transcripts.
"""

from __future__ import annotations

import json
import logging
from typing import Any

import httpx

from app.models.grievance import GrievanceLanguage

logger = logging.getLogger(__name__)

GROQ_BASE_URL = "https://api.groq.com/openai/v1"

_LANG_TO_ISO: dict[GrievanceLanguage, str] = {
    "Marathi": "mr",
    "Hindi": "hi",
    "English": "en",
}

_ISO_TO_LANG: dict[str, GrievanceLanguage] = {
    "mr": "Marathi",
    "mar": "Marathi",
    "marathi": "Marathi",
    "hi": "Hindi",
    "hin": "Hindi",
    "hindi": "Hindi",
    "en": "English",
    "eng": "English",
    "english": "English",
}


class GroqError(Exception):
    """Base error for Groq API failures."""


class GroqNotConfiguredError(GroqError):
    """Raised when GROQ_API_KEY is missing or Voice Companion is disabled."""


class GroqAuthError(GroqError):
    """Raised when Groq rejects the configured API key."""


class GroqRateLimitError(GroqError):
    """Raised when Groq free-tier rate limit / quota is hit."""


class GroqTimeoutError(GroqError):
    """Raised when Groq does not respond within the configured timeout."""


class GroqUnavailableError(GroqError):
    """Raised when Groq is unreachable or returns 5xx."""


class GroqMalformedResponseError(GroqError):
    """Raised when Groq returns unexpected or unparseable JSON."""


def _map_groq_http_error(status_code: int) -> GroqError:
    if status_code in (401, 403):
        return GroqAuthError("Voice service authentication failed.")
    if status_code == 429:
        return GroqRateLimitError(
            "Voice service rate limit reached. Please wait a moment and try again."
        )
    if status_code in (408, 504):
        return GroqTimeoutError("Voice service timed out. Please try again.")
    if status_code >= 500:
        return GroqUnavailableError("Voice service is temporarily unavailable.")
    return GroqMalformedResponseError(f"Voice service rejected the request (HTTP {status_code}).")


def normalize_groq_language(raw: str | None, fallback: GrievanceLanguage) -> GrievanceLanguage:
    if not raw:
        return fallback
    return _ISO_TO_LANG.get(raw.strip().lower(), fallback)


class GroqClient:
    """Thin async client for Groq Whisper STT and Chat Completions."""

    def __init__(
        self,
        *,
        api_key: str | None,
        stt_model: str = "whisper-large-v3-turbo",
        chat_model: str = "openai/gpt-oss-120b",
        timeout_seconds: float = 30.0,
    ) -> None:
        self._api_key = (api_key or "").strip()
        self._stt_model = stt_model
        self._chat_model = chat_model
        self._timeout = timeout_seconds

    @property
    def is_configured(self) -> bool:
        return bool(self._api_key) and not any(
            marker in self._api_key.lower() for marker in ("your_groq_api_key", "placeholder", "<")
        )

    def _require_key(self) -> str:
        if not self.is_configured:
            raise GroqNotConfiguredError(
                "Voice Companion is not configured (GROQ_API_KEY missing)."
            )
        return self._api_key

    async def transcribe_audio(
        self,
        *,
        audio_bytes: bytes,
        filename: str = "recording.wav",
        content_type: str = "audio/wav",
        language_hint: GrievanceLanguage | None = None,
    ) -> tuple[str, GrievanceLanguage]:
        """Transcribe in-memory audio using Groq Whisper and return (transcript, language)."""
        api_key = self._require_key()
        data: dict[str, str] = {
            "model": self._stt_model,
            "response_format": "verbose_json",
        }
        if language_hint is not None:
            data["language"] = _LANG_TO_ISO[language_hint]

        try:
            async with httpx.AsyncClient(timeout=self._timeout) as client:
                resp = await client.post(
                    f"{GROQ_BASE_URL}/audio/transcriptions",
                    headers={"Authorization": f"Bearer {api_key}"},
                    data=data,
                    files={"file": (filename, audio_bytes, content_type)},
                )
        except httpx.TimeoutException as exc:
            raise GroqTimeoutError("Speech recognition timed out. Please try again.") from exc
        except httpx.RequestError as exc:
            logger.warning("Groq STT request error: %s", type(exc).__name__)
            raise GroqUnavailableError("Unable to reach the speech recognition service.") from exc

        if resp.status_code != 200:
            logger.warning("Groq STT returned HTTP %s", resp.status_code)
            raise _map_groq_http_error(resp.status_code)

        try:
            payload = resp.json()
        except ValueError as exc:
            raise GroqMalformedResponseError("Speech service returned invalid JSON.") from exc

        if not isinstance(payload, dict):
            raise GroqMalformedResponseError("Invalid speech response.")
        transcript = str(payload.get("text") or "").strip()
        if not transcript:
            raise GroqMalformedResponseError("No speech was detected in the recording.")

        detected = normalize_groq_language(
            str(payload.get("language") or ""),
            language_hint or "English",
        )
        return transcript, detected

    async def chat_json(
        self,
        *,
        messages: list[dict[str, str]],
        temperature: float = 0.2,
        max_tokens: int = 900,
    ) -> dict[str, Any]:
        """Call Groq Chat Completions with JSON object output and return parsed dict."""
        api_key = self._require_key()
        body = {
            "model": self._chat_model,
            "messages": messages,
            "temperature": temperature,
            "max_tokens": max_tokens,
            "response_format": {"type": "json_object"},
        }
        try:
            async with httpx.AsyncClient(timeout=self._timeout) as client:
                resp = await client.post(
                    f"{GROQ_BASE_URL}/chat/completions",
                    headers={
                        "Authorization": f"Bearer {api_key}",
                        "Content-Type": "application/json",
                    },
                    json=body,
                )
        except httpx.TimeoutException as exc:
            raise GroqTimeoutError("Voice assistant timed out. Please try again.") from exc
        except httpx.RequestError as exc:
            logger.warning("Groq Chat request error: %s", type(exc).__name__)
            raise GroqUnavailableError("Unable to reach the conversational AI service.") from exc

        if resp.status_code != 200:
            logger.warning("Groq Chat returned HTTP %s", resp.status_code)
            raise _map_groq_http_error(resp.status_code)

        try:
            payload = resp.json()
            raw_content = payload["choices"][0]["message"]["content"]
            parsed = json.loads(raw_content)
        except (KeyError, IndexError, TypeError, ValueError) as exc:
            raise GroqMalformedResponseError("Assistant returned an invalid response format.") from exc

        if not isinstance(parsed, dict):
            raise GroqMalformedResponseError("Assistant response must be a JSON object.")
        return parsed
