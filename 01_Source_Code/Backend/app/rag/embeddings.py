
"""Gemini embedding service for historical grievance retrieval."""

import asyncio
import logging
import hashlib
import time
from collections import OrderedDict

from google import genai
from google.genai import types

from app.ai.gemini_client import (
    GeminiAuthError,
    GeminiNotConfiguredError,
    GeminiQuotaError,
    GeminiTimeoutError,
    GeminiUnavailableError,
)
from app.core.config import get_settings

logger = logging.getLogger(__name__)

EMBEDDING_MODEL = "gemini-embedding-001"
EMBEDDING_DIMENSIONS = 3072


class EmbeddingError(RuntimeError):
    """Raised when grievance embedding generation fails."""


class GeminiEmbeddingService:
    """Generate consistent document and query embeddings using Gemini."""

    def __init__(
        self,
        *,
        api_key: str | None = None,
        timeout_seconds: float = 30.0,
    ) -> None:
        settings = get_settings()

        self._api_key = (
            api_key.strip() if api_key else settings.gemini_api_key
        )
        self._timeout_seconds = timeout_seconds
        self._client: genai.Client | None = None
        self._nearby_cache: OrderedDict[bytes, tuple[float, list[float]]] = OrderedDict()

    def _get_client(self) -> genai.Client:
        if not self._api_key or "<" in self._api_key:
            raise GeminiNotConfiguredError(
                "Gemini API key is not configured."
            )

        if self._client is None:
            self._client = genai.Client(
                api_key=self._api_key,
                http_options=types.HttpOptions(
                    timeout=int(self._timeout_seconds * 1000)
                ),
            )

        return self._client

    async def _embed(
        self,
        text: str,
        *,
        task_type: str,
    ) -> list[float]:
        if not text or not text.strip():
            raise ValueError("Embedding input cannot be empty.")

        client = self._get_client()

        try:
            response = await asyncio.wait_for(
                client.aio.models.embed_content(
                    model=EMBEDDING_MODEL,
                    contents=text.strip(),
                    config=types.EmbedContentConfig(
                        task_type=task_type,
                        output_dimensionality=EMBEDDING_DIMENSIONS,
                    ),
                ),
                timeout=self._timeout_seconds + 2,
            )
        except TimeoutError as exc:
            raise GeminiTimeoutError(
                "Gemini embedding request timed out."
            ) from exc
        except Exception as exc:
            # Do not expose API keys or raw provider error details.
            logger.warning(
                "Gemini embedding request failed (%s).",
                type(exc).__name__,
            )
            raise EmbeddingError(
                "Unable to generate grievance embedding."
            ) from exc

        embeddings = getattr(response, "embeddings", None)

        if not embeddings or not embeddings[0].values:
            raise EmbeddingError(
                "Gemini returned an empty embedding."
            )

        vector = [float(value) for value in embeddings[0].values]

        if len(vector) != EMBEDDING_DIMENSIONS:
            raise EmbeddingError(
                f"Expected {EMBEDDING_DIMENSIONS} dimensions, "
                f"received {len(vector)}."
            )

        return vector

    async def embed_document(self, text: str) -> list[float]:
        """Generate an embedding for a historical grievance."""
        return await self._embed(
            text,
            task_type="RETRIEVAL_DOCUMENT",
        )

    async def embed_nearby(self, text: str) -> list[float]:
        """Share successful intake vectors with follow validation without retaining text."""
        key = hashlib.sha256(text.encode()).digest()
        now = time.monotonic()
        while self._nearby_cache and next(iter(self._nearby_cache.values()))[0] <= now:
            self._nearby_cache.popitem(last=False)
        if key in self._nearby_cache:
            return self._nearby_cache[key][1]
        vector = await self.embed_query(text)
        if vector:
            self._nearby_cache[key] = (time.monotonic() + 300, vector)
            self._nearby_cache.move_to_end(key)
            if len(self._nearby_cache) > 128:
                self._nearby_cache.popitem(last=False)
        return vector

    async def embed_query(self, text: str) -> list[float]:
        """Generate an embedding for a new grievance query."""
        return await self._embed(
            text,
            task_type="RETRIEVAL_QUERY",
        )
