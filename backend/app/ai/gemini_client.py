"""Google Gen AI SDK client wrapper with explicit error mapping and timeouts."""

import asyncio
import json
import logging
from typing import Any

from google import genai
from google.genai import errors as genai_errors
from google.genai import types
from pydantic import ValidationError

from app.ai.intake_prompts import INTAKE_SYSTEM_INSTRUCTION
from app.ai.intake_schemas import GeminiExtractedPayload

logger = logging.getLogger(__name__)


class GeminiClientError(RuntimeError):
    """Base error for Gemini integration failures."""


class GeminiNotConfiguredError(GeminiClientError):
    """Raised when GEMINI_API_KEY is missing or a placeholder."""


class GeminiAuthError(GeminiClientError):
    """Raised when Gemini rejects authentication credentials."""


class GeminiQuotaError(GeminiClientError):
    """Raised when Gemini API quota or rate limits are exceeded."""


class GeminiTimeoutError(GeminiClientError):
    """Raised when a Gemini request exceeds the configured timeout."""


class GeminiUnavailableError(GeminiClientError):
    """Raised when Gemini service or network is unavailable."""


class GeminiMalformedResponseError(GeminiClientError):
    """Raised when Gemini returns empty, non-JSON, or schema-invalid output."""


class GeminiClient:
    """Reusable async wrapper around the official Google Gen AI SDK."""

    def __init__(
        self,
        *,
        api_key: str | None,
        model: str,
        timeout_seconds: float = 20.0,
    ) -> None:
        self._api_key = api_key.strip() if api_key else None
        self._model = model
        self._timeout_seconds = timeout_seconds
        self._client: genai.Client | None = None

    @staticmethod
    def _is_placeholder_key(key: str | None) -> bool:
        if not key:
            return True
        lowered = key.lower()
        return (
            "your_gemini_api_key" in lowered
            or "placeholder" in lowered
            or "<" in lowered
        )

    def _get_client(self) -> genai.Client:
        if self._is_placeholder_key(self._api_key):
            raise GeminiNotConfiguredError("Gemini API key is not configured.")
        if self._client is None:
            timeout_ms = max(1000, int(self._timeout_seconds * 1000))
            self._client = genai.Client(
                api_key=self._api_key,
                http_options=types.HttpOptions(timeout=timeout_ms),
            )
        return self._client

    async def generate_structured_intake(self, prompt: str) -> GeminiExtractedPayload:
        """Invoke Gemini with structured JSON output and validate against Pydantic schema."""
        client = self._get_client()

        config = types.GenerateContentConfig(
            system_instruction=INTAKE_SYSTEM_INSTRUCTION,
            temperature=0.1,
            response_mime_type="application/json",
            response_schema=GeminiExtractedPayload,
        )

        try:
            response = await asyncio.wait_for(
                client.aio.models.generate_content(
                    model=self._model,
                    contents=prompt,
                    config=config,
                ),
                timeout=self._timeout_seconds + 2.0,
            )
        except TimeoutError as exc:
            logger.warning("Gemini request timed out after %.1fs.", self._timeout_seconds)
            raise GeminiTimeoutError(
                "AI analysis timed out. Please try again or continue manually."
            ) from exc
        except genai_errors.APIError as exc:
            status_code = getattr(exc, "code", None)
            if status_code in {401, 403}:
                logger.error("Gemini authentication failed (HTTP %s).", status_code)
                raise GeminiAuthError(
                    "AI service authentication failed. Manual intake remains available."
                ) from exc
            if status_code == 429:
                logger.warning("Gemini API quota exceeded (HTTP 429).")
                raise GeminiQuotaError(
                    "AI service quota is temporarily exceeded. Please continue manually."
                ) from exc
            if status_code in {503, 504}:
                logger.warning("Gemini service unavailable (HTTP %s).", status_code)
                raise GeminiUnavailableError(
                    "AI service is temporarily unavailable. Please continue manually."
                ) from exc
            logger.error("Gemini API error (HTTP %s).", status_code)
            raise GeminiUnavailableError(
                "AI service encountered an error. Please continue manually."
            ) from exc
        except Exception as exc:  # pragma: no cover - network/SDK defensive boundary
            logger.warning("Unexpected Gemini client failure: %s", type(exc).__name__)
            raise GeminiUnavailableError(
                "Unable to reach AI service. Please continue manually."
            ) from exc

        raw_text = getattr(response, "text", None)
        if not raw_text or not raw_text.strip():
            raise GeminiMalformedResponseError("AI service returned an empty response.")

        try:
            parsed_json: Any = json.loads(raw_text)
        except json.JSONDecodeError as exc:
            raise GeminiMalformedResponseError(
                "AI service returned malformed JSON output."
            ) from exc

        try:
            return GeminiExtractedPayload.model_validate(parsed_json)
        except ValidationError as exc:
            raise GeminiMalformedResponseError(
                "AI service response did not match the expected intake schema."
            ) from exc
