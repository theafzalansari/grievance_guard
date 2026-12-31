"""MongoDB Atlas Vector Search precedent retriever for GrievanceGuard."""

from __future__ import annotations

import logging
import re
from typing import Any

from app.database.client import db_manager
from app.models.grievance import GrievanceLanguage
from app.rag.embeddings import EMBEDDING_DIMENSIONS, GeminiEmbeddingService
from app.rag.ingestion import (
    PRECEDENT_VECTORS_COLLECTION,
    _is_explicitly_false_flag,
    sanitize_complaint_text,
)

# Temporary compatibility seam:
# `app.agents.contracts` (defining `PrecedentRetrieverProtocol` and `RetrievedPrecedent`)
# lives on `origin/phase-7-langgraph` and is not yet present on the current branch.
# Once merged, `_ContractRetrievedPrecedent` resolves automatically and `retrieve()`
# returns actual `RetrievedPrecedent` Pydantic models without duplicating the protocol.
try:
    from app.agents.contracts import RetrievedPrecedent as _ContractRetrievedPrecedent
except ImportError:  # pragma: no cover - active until phase-7-langgraph merges
    _ContractRetrievedPrecedent = None

logger = logging.getLogger(__name__)

VECTOR_SEARCH_INDEX_NAME = "grievance_precedent_index"
VECTOR_FIELD_NAME = "embedding"
MAX_TOP_K = 20
MAX_RETURNED_RESOLUTION_CHARS = 240

_GRIEVANCE_ID_RE = re.compile(r"\b(?:GG-\d{4}-\d+|GRV-\d+)\b", re.IGNORECASE)
_INJECTION_PHRASE_RE = re.compile(
    r"("
    r"(?:ignore|disregard|forget)\s+(?:all\s+)?(?:previous|prior|above)\s+(?:instructions|rules)|"
    r"new\s+instructions\s*:|"
    r"override\s+(?:policy|category|department|rules)|"
    r"you\s+are\s+now|"
    r"(?:system|assistant|developer|tool|role)\s*:|"
    r"auto_resolution_allowed"
    r")",
    re.IGNORECASE,
)


class PrecedentRetrievalError(RuntimeError):
    """Raised when Atlas Vector Search precedent retrieval fails."""


def sanitize_returned_resolution_text(
    text: str | None,
    *,
    max_chars: int = MAX_RETURNED_RESOLUTION_CHARS,
) -> str | None:
    """Sanitize returned precedent resolution text to strip PII, raw IDs, and delimiters."""
    if not text:
        return None
    cleaned = sanitize_complaint_text(text, max_chars=max_chars)
    if not cleaned:
        return None
    cleaned = cleaned.replace("<", " ").replace(">", " ")
    cleaned = _GRIEVANCE_ID_RE.sub("[REDACTED_ID]", cleaned)
    cleaned = _INJECTION_PHRASE_RE.sub("[FILTERED]", cleaned)
    cleaned = re.sub(r"\s+", " ", cleaned).strip()
    if max_chars > 0 and len(cleaned) > max_chars:
        cleaned = cleaned[:max_chars].rstrip()
    return cleaned or None


def _clamp_similarity_score(raw_score: Any) -> float:
    """Clamp Atlas vectorSearchScore into [0.0, 1.0]."""
    try:
        numeric = float(raw_score)
    except (TypeError, ValueError):
        return 0.0
    if numeric < 0.0:
        return 0.0
    if numeric > 1.0:
        return 1.0
    return numeric


class MongoPrecedentRetriever:
    """Async MongoDB Atlas Vector Search retriever following PrecedentRetrieverProtocol."""

    def __init__(
        self,
        *,
        database: Any | None = None,
        embedding_service: GeminiEmbeddingService | None = None,
        index_name: str = VECTOR_SEARCH_INDEX_NAME,
        collection_name: str = PRECEDENT_VECTORS_COLLECTION,
        num_candidates_multiplier: int = 10,
        min_num_candidates: int = 50,
    ) -> None:
        if num_candidates_multiplier < 1:
            raise ValueError("num_candidates_multiplier must be >= 1.")
        if min_num_candidates < 1:
            raise ValueError("min_num_candidates must be >= 1.")

        self._database = database
        self._embedding_service = embedding_service or GeminiEmbeddingService()
        self._index_name = index_name
        self._collection_name = collection_name
        self._num_candidates_multiplier = num_candidates_multiplier
        self._min_num_candidates = min_num_candidates

    def _resolve_database(self) -> Any:
        if self._database is not None:
            return self._database
        return db_manager.database

    def _build_vector_search_pipeline(
        self,
        *,
        query_vector: list[float],
        top_k: int,
    ) -> list[dict[str, Any]]:
        num_candidates = max(top_k * self._num_candidates_multiplier, self._min_num_candidates)
        return [
            {
                "$vectorSearch": {
                    "index": self._index_name,
                    "path": VECTOR_FIELD_NAME,
                    "queryVector": query_vector,
                    "numCandidates": num_candidates,
                    "limit": top_k,
                    "filter": {
                        "sensitive": {"$eq": False},
                        "identity_hiding": {"$eq": False},
                    },
                }
            },
            {
                "$project": {
                    "_id": 0,
                    "category_id": 1,
                    "category": 1,
                    "subcategory": 1,
                    "department_id": 1,
                    "resolution_text": 1,
                    "priority": 1,
                    "sensitive": 1,
                    "identity_hiding": 1,
                    "similarity_score": {"$meta": "vectorSearchScore"},
                }
            },
        ]

    @staticmethod
    def _format_precedent_item(doc: dict[str, Any]) -> Any:
        """Build a RetrievedPrecedent model when available, or a compatible dict otherwise."""
        payload = {
            # Raw grievance IDs are intentionally omitted from retrieved precedent payloads.
            "grievance_id": None,
            "category_id": doc.get("category_id"),
            "category": doc.get("category"),
            "subcategory": doc.get("subcategory"),
            "department_id": doc.get("department_id"),
            "resolution_text": sanitize_returned_resolution_text(doc.get("resolution_text")),
            "priority": doc.get("priority"),
            "sensitive": False,
            "identity_hiding": False,
            "similarity_score": _clamp_similarity_score(doc.get("similarity_score")),
        }
        if _ContractRetrievedPrecedent is not None:
            return _ContractRetrievedPrecedent.model_validate(payload)
        return payload

    async def retrieve(
        self,
        *,
        query_text: str,
        language: GrievanceLanguage | None = None,  # noqa: ARG002 - Gemini embeddings are multilingual
        top_k: int = 5,
    ) -> list[Any]:
        """Return similar non-sensitive historical precedents via Atlas Vector Search.

        Implements the exact async signature of `PrecedentRetrieverProtocol.retrieve`.
        When `app.agents.contracts.RetrievedPrecedent` is merged into the branch, each
        returned item is a `RetrievedPrecedent` instance; until then, each item is a
        temporarily compatible dictionary matching `RetrievedPrecedent` field-for-field.
        """
        if top_k < 1:
            raise ValueError("top_k must be >= 1.")
        effective_top_k = min(top_k, MAX_TOP_K)

        sanitized_query = sanitize_complaint_text(query_text)
        if not sanitized_query:
            raise ValueError("Query text cannot be empty after sanitization.")

        database = self._resolve_database()

        query_vector = await self._embedding_service.embed_query(sanitized_query)
        if len(query_vector) != EMBEDDING_DIMENSIONS:
            raise PrecedentRetrievalError(
                f"Expected {EMBEDDING_DIMENSIONS}-dim query vector, received {len(query_vector)}."
            )

        pipeline = self._build_vector_search_pipeline(
            query_vector=query_vector,
            top_k=effective_top_k,
        )
        vectors_collection = database[self._collection_name]

        try:
            cursor = await vectors_collection.aggregate(pipeline)
            raw_docs = await cursor.to_list(length=effective_top_k)
        except Exception as exc:
            logger.warning(
                "MongoDB Atlas Vector Search precedent query failed (%s).",
                type(exc).__name__,
            )
            raise PrecedentRetrievalError(
                "Unable to retrieve historical grievance precedents."
            ) from exc

        results: list[Any] = []
        for doc in raw_docs:
            # Defense-in-depth: strictly exclude sensitive or identity-hidden documents.
            if not _is_explicitly_false_flag(doc.get("sensitive")):
                continue
            if not _is_explicitly_false_flag(doc.get("identity_hiding")):
                continue
            results.append(self._format_precedent_item(doc))

        return results
