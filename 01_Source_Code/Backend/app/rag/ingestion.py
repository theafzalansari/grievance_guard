"""RAG ingestion pipeline for indexing non-sensitive historical grievances."""

from __future__ import annotations

import asyncio
import hashlib
import logging
import random
import re
from dataclasses import dataclass, field
from datetime import datetime, timezone
from typing import Any

from pymongo import ASCENDING, UpdateOne

from app.ai.gemini_client import (
    GeminiAuthError,
    GeminiNotConfiguredError,
    GeminiQuotaError,
    GeminiTimeoutError,
    GeminiUnavailableError,
)
from app.database.client import db_manager
from app.rag.embeddings import (
    EMBEDDING_DIMENSIONS,
    EMBEDDING_MODEL,
    EmbeddingError,
    GeminiEmbeddingService,
)

logger = logging.getLogger(__name__)

GRIEVANCE_HISTORY_COLLECTION = "grievance_history"
PRECEDENT_VECTORS_COLLECTION = "grievance_precedent_vectors"
APPROVED_DATA_ORIGINS = frozenset({"SYNTHETIC_DEMO"})
MAX_EMBEDDING_TEXT_CHARS = 4000

_EXPLICITLY_FALSE_STRINGS = frozenset({"false", "0", "no"})
_AUTH_ERROR_MARKERS = (
    "api_key_invalid",
    "api key not valid",
    "invalid api key",
    "api key expired",
    "permission_denied",
    "unauthenticated",
    "unauthorized",
)

_CONTROL_CHARS_RE = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]")
_WHITESPACE_RE = re.compile(r"\s+")
_CREDENTIAL_URI_RE = re.compile(r"(?i)\b(?:mongodb(?:\+srv)?|postgres(?:ql)?|mysql|redis)://[^\s]+")
_API_KEY_RE = re.compile(
    r"(?:\bAIza[0-9A-Za-z_-]{20,}\b|"
    r"(?i:\bBearer\s+[A-Za-z0-9._~+/-]+=*)|"
    r"(?i:\b(?:api[_-]?key|x-goog-api-key|secret|token|password)\s*[:=]\s*['\"]?[^\s,'\";]+))"
)
_URL_RE = re.compile(r"(?i)\b(?:https?://|www\.)\S+")
_EMAIL_RE = re.compile(r"\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b")
_AADHAAR_RE = re.compile(r"(?<!\d)\d{4}[\s-]?\d{4}[\s-]?\d{4}(?!\d)")
_PAN_RE = re.compile(r"\b[A-Z]{5}\d{4}[A-Z]\b")
_GOV_ID_LABELED_RE = re.compile(
    r"(?i)\b(?:aadhaar|aadhar|pan|passport|voter\s*id|ration\s*card|driving\s*licen[cs]e)"
    r"\s*(?:no\.?|number|num|id|#|:)?\s*[:\-]?\s*[A-Z0-9\-]{6,20}\b"
)
_LABELED_PHONE_RE = re.compile(
    r"(?i)\b(?:phone|mobile|mob|contact|call|tel|whatsapp)\s*(?:no\.?|number|#|:)?\s*[:\-]?"
    r"\s*\+?\d[\d\s.\-()]{6,15}\d\b"
)
_INDIAN_MOBILE_RE = re.compile(r"(?<!\w)(?:\+?91[\s.\-]?|0)?[6-9]\d{4}[\s.\-]?\d{5}(?!\w)")
_INTL_PHONE_RE = re.compile(r"(?<!\w)\+\d{1,3}[\s.\-]?\d{6,12}(?!\w)")


def _is_explicitly_false_flag(value: Any) -> bool:
    """Return True only when a sensitivity/identity flag is explicitly falsy."""
    if isinstance(value, bool):
        return value is False
    if isinstance(value, int):
        return value == 0
    if isinstance(value, float):
        return value == 0.0
    if isinstance(value, str):
        return value.strip().lower() in _EXPLICITLY_FALSE_STRINGS
    return False


def is_eligible_precedent_record(
    record: dict[str, Any],
    *,
    approved_data_origins: frozenset[str] = APPROVED_DATA_ORIGINS,
) -> bool:
    """Return True only when a historical grievance is safe, synthetic, and valid for RAG."""
    if not _is_explicitly_false_flag(record.get("sensitive")):
        return False
    if not _is_explicitly_false_flag(record.get("identity_hiding")):
        return False

    data_origin = record.get("data_origin")
    if not isinstance(data_origin, str) or data_origin.strip() not in approved_data_origins:
        return False

    grievance_id = record.get("grievance_id")
    complaint_text = record.get("complaint_text")
    if not isinstance(grievance_id, str) or not grievance_id.strip():
        return False
    if not isinstance(complaint_text, str) or not complaint_text.strip():
        return False
    return True


def sanitize_complaint_text(
    text: str,
    *,
    max_chars: int = MAX_EMBEDDING_TEXT_CHARS,
) -> str:
    """Redact PII, credentials, and control characters before sending text to Gemini."""
    if not text:
        return ""

    cleaned = _CONTROL_CHARS_RE.sub(" ", text)
    cleaned = _CREDENTIAL_URI_RE.sub("[REDACTED_CREDENTIAL]", cleaned)
    cleaned = _API_KEY_RE.sub("[REDACTED_CREDENTIAL]", cleaned)
    cleaned = _URL_RE.sub("[REDACTED_URL]", cleaned)
    cleaned = _EMAIL_RE.sub("[REDACTED_EMAIL]", cleaned)
    cleaned = _GOV_ID_LABELED_RE.sub("[REDACTED_ID]", cleaned)
    cleaned = _AADHAAR_RE.sub("[REDACTED_ID]", cleaned)
    cleaned = _PAN_RE.sub("[REDACTED_ID]", cleaned)
    cleaned = _LABELED_PHONE_RE.sub("[REDACTED_PHONE]", cleaned)
    cleaned = _INDIAN_MOBILE_RE.sub("[REDACTED_PHONE]", cleaned)
    cleaned = _INTL_PHONE_RE.sub("[REDACTED_PHONE]", cleaned)
    cleaned = _WHITESPACE_RE.sub(" ", cleaned).strip()

    if max_chars > 0 and len(cleaned) > max_chars:
        cleaned = cleaned[:max_chars].rstrip()

    return cleaned


def build_precedent_embedding_text(
    record: dict[str, Any],
    *,
    sanitized_complaint: str | None = None,
    sanitized_resolution: str | None = None,
) -> str:
    """Construct canonical multilingual embedding text from a sanitized grievance record."""
    complaint = (
        sanitized_complaint
        if sanitized_complaint is not None
        else sanitize_complaint_text(str(record.get("complaint_text") or ""))
    )
    if not complaint:
        raise ValueError("Sanitized complaint text is empty.")

    parts: list[str] = [f"Complaint: {complaint}"]

    category = str(record.get("category") or "").strip()
    subcategory = str(record.get("subcategory") or "").strip()
    if category:
        cat_text = f"Category: {category}"
        if subcategory:
            cat_text = f"{cat_text} ({subcategory})"
        parts.append(cat_text)

    taluka = sanitize_complaint_text(str(record.get("broad_location_taluka") or ""), max_chars=120)
    locality = sanitize_complaint_text(str(record.get("broad_location_locality") or ""), max_chars=120)
    location_parts = [part for part in (locality, taluka) if part]
    if location_parts:
        parts.append(f"Location: {', '.join(location_parts)}")

    resolution_raw = record.get("resolution_text")
    resolution = (
        sanitized_resolution
        if sanitized_resolution is not None
        else (sanitize_complaint_text(str(resolution_raw)) if resolution_raw else "")
    )
    if resolution:
        parts.append(f"Resolution: {resolution}")

    return "\n".join(parts)


def compute_content_hash(
    embedding_text: str,
    *,
    model: str = EMBEDDING_MODEL,
    dimensions: int = EMBEDDING_DIMENSIONS,
) -> str:
    """Compute a deterministic hash so unchanged precedents are not re-embedded."""
    payload = f"{model}:{dimensions}:{embedding_text}".encode("utf-8")
    return hashlib.sha256(payload).hexdigest()


@dataclass(frozen=True)
class PrecedentIngestionReport:
    """Summary metrics and non-sensitive error details for a RAG ingestion run."""

    source_collection: str = GRIEVANCE_HISTORY_COLLECTION
    target_collection: str = PRECEDENT_VECTORS_COLLECTION
    scanned_records: int = 0
    eligible_records: int = 0
    excluded_records: int = 0
    skipped_existing: int = 0
    embedded_records: int = 0
    inserted_records: int = 0
    updated_records: int = 0
    failed_records: int = 0
    aborted: bool = False
    abort_reason: str | None = None
    errors: list[str] = field(default_factory=list)


def _extract_error_text(exc: BaseException) -> str:
    """Collect safe, non-secret status/message metadata from an exception for classification."""
    parts: list[str] = []
    for attr in ("status", "message"):
        val = getattr(exc, attr, None)
        if isinstance(val, str) and val:
            parts.append(val)
    details = getattr(exc, "details", None)
    if details is not None:
        parts.append(str(details))
    parts.append(str(exc))
    return " ".join(parts).lower()


def _classify_embedding_exception(exc: Exception) -> tuple[bool, bool, str]:
    """Return (is_fatal_auth_or_config, is_retryable, safe_error_label)."""
    if isinstance(exc, (GeminiNotConfiguredError, GeminiAuthError)):
        return True, False, type(exc).__name__

    if isinstance(exc, (GeminiQuotaError, GeminiTimeoutError, GeminiUnavailableError)):
        return False, True, type(exc).__name__

    if isinstance(exc, ValueError):
        return False, False, "ValueError"

    # Walk __cause__ / __context__ chain because GeminiEmbeddingService wraps
    # google.genai.errors.APIError inside EmbeddingError.
    current: BaseException | None = exc
    visited: set[int] = set()
    while current is not None and id(current) not in visited:
        visited.add(id(current))

        if isinstance(current, (GeminiNotConfiguredError, GeminiAuthError)):
            return True, False, type(current).__name__
        if isinstance(current, (GeminiQuotaError, GeminiTimeoutError, GeminiUnavailableError)):
            return False, True, type(current).__name__

        status_code = getattr(current, "code", None)
        error_text = _extract_error_text(current)
        if any(marker in error_text for marker in _AUTH_ERROR_MARKERS):
            code_suffix = f"({status_code})" if status_code is not None else ""
            return True, False, f"InvalidAPIKeyOrAuthError{code_suffix}"

        if status_code in {401, 403}:
            return True, False, f"AuthError({status_code})"
        if status_code in {429, 500, 502, 503, 504}:
            return False, True, f"TransientAPIError({status_code})"
        if isinstance(status_code, int) and 400 <= status_code < 500:
            return False, False, f"ClientAPIError({status_code})"

        if isinstance(current, (TimeoutError, ConnectionError, OSError)):
            return False, True, type(current).__name__

        current = getattr(current, "__cause__", None) or getattr(current, "__context__", None)

    if isinstance(exc, EmbeddingError):
        cause = getattr(exc, "__cause__", None)
        cause_name = type(cause).__name__ if cause is not None else "UnknownCause"
        return False, True, f"EmbeddingError({cause_name})"

    return False, False, type(exc).__name__


class PrecedentVectorIngestionService:
    """Ingests eligible grievance_history records into grievance_precedent_vectors."""

    def __init__(
        self,
        *,
        database: Any | None = None,
        embedding_service: GeminiEmbeddingService | None = None,
        approved_data_origins: frozenset[str] = APPROVED_DATA_ORIGINS,
        max_concurrency: int = 3,
        batch_size: int = 25,
        max_retries: int = 3,
        base_backoff_seconds: float = 1.0,
        max_backoff_seconds: float = 16.0,
        min_request_interval_seconds: float = 0.0,
    ) -> None:
        if max_concurrency < 1:
            raise ValueError("max_concurrency must be >= 1.")
        if batch_size < 1:
            raise ValueError("batch_size must be >= 1.")
        if max_retries < 0:
            raise ValueError("max_retries must be >= 0.")

        self._database = database
        self._embedding_service = embedding_service or GeminiEmbeddingService()
        self._approved_data_origins = approved_data_origins
        self._max_concurrency = max_concurrency
        self._batch_size = batch_size
        self._max_retries = max_retries
        self._base_backoff_seconds = base_backoff_seconds
        self._max_backoff_seconds = max_backoff_seconds
        self._min_request_interval_seconds = min_request_interval_seconds

    def _resolve_database(self) -> Any:
        if self._database is not None:
            return self._database
        return db_manager.database

    async def ensure_indexes(self) -> None:
        """Ensure unique and filter indexes on grievance_precedent_vectors."""
        database = self._resolve_database()
        vectors = database[PRECEDENT_VECTORS_COLLECTION]
        await vectors.create_index([("grievance_id", ASCENDING)], unique=True)
        await vectors.create_index([("category_id", ASCENDING)])
        await vectors.create_index([("department_id", ASCENDING)])
        await vectors.create_index([("status", ASCENDING)])
        await vectors.create_index([("content_hash", ASCENDING)])

    async def _embed_with_retry(self, text: str) -> list[float]:
        """Call GeminiEmbeddingService with bounded exponential backoff on rate limits."""
        last_exc: Exception | None = None
        for attempt in range(self._max_retries + 1):
            if self._min_request_interval_seconds > 0:
                await asyncio.sleep(self._min_request_interval_seconds)

            try:
                return await self._embedding_service.embed_document(text)
            except Exception as exc:
                is_fatal, is_retryable, _label = _classify_embedding_exception(exc)
                last_exc = exc
                if is_fatal or not is_retryable or attempt >= self._max_retries:
                    raise

                delay = min(
                    self._max_backoff_seconds,
                    self._base_backoff_seconds * (2**attempt),
                )
                jitter = random.uniform(0.0, delay * 0.25)
                await asyncio.sleep(delay + jitter)

        assert last_exc is not None  # pragma: no cover - defensive
        raise last_exc

    async def _fetch_history_records(
        self,
        database: Any,
        *,
        limit: int | None = None,
    ) -> list[dict[str, Any]]:
        """Read source grievance_history records without mutating them."""
        history_collection = database[GRIEVANCE_HISTORY_COLLECTION]
        # Query-level safety filter; Python-side filtering also enforces exclusion.
        query = {
            "sensitive": {"$ne": True},
            "identity_hiding": {"$ne": True},
            "data_origin": {"$in": sorted(self._approved_data_origins)},
        }
        cursor = history_collection.find(query)
        if limit is not None and limit > 0:
            cursor = cursor.limit(limit)
            return await cursor.to_list(length=limit)
        return await cursor.to_list(length=None)

    async def _fetch_existing_vector_metadata(
        self,
        database: Any,
        grievance_ids: list[str],
    ) -> dict[str, dict[str, Any]]:
        """Fetch existing vector metadata to skip unchanged records idempotently."""
        if not grievance_ids:
            return {}

        vectors_collection = database[PRECEDENT_VECTORS_COLLECTION]
        cursor = vectors_collection.find(
            {"grievance_id": {"$in": grievance_ids}},
            {
                "grievance_id": 1,
                "content_hash": 1,
                "embedding_model": 1,
                "embedding_dimensions": 1,
                "embedding": 1,
            },
        )
        docs = await cursor.to_list(length=len(grievance_ids))
        return {
            str(doc["grievance_id"]): doc
            for doc in docs
            if doc.get("grievance_id") is not None
        }

    @staticmethod
    def _is_up_to_date(existing_doc: dict[str, Any] | None, content_hash: str) -> bool:
        if not existing_doc:
            return False
        if existing_doc.get("content_hash") != content_hash:
            return False
        if existing_doc.get("embedding_model") != EMBEDDING_MODEL:
            return False
        if existing_doc.get("embedding_dimensions") != EMBEDDING_DIMENSIONS:
            return False
        embedding = existing_doc.get("embedding")
        return isinstance(embedding, list) and len(embedding) == EMBEDDING_DIMENSIONS

    @staticmethod
    def _build_vector_document(
        *,
        record: dict[str, Any],
        sanitized_complaint: str,
        sanitized_resolution: str | None,
        embedding_text: str,
        content_hash: str,
        vector: list[float],
    ) -> dict[str, Any]:
        return {
            "grievance_id": str(record["grievance_id"]).strip(),
            "complaint_text": sanitized_complaint,
            "embedding_input_text": embedding_text,
            "content_hash": content_hash,
            "embedding": vector,
            "embedding_model": EMBEDDING_MODEL,
            "embedding_dimensions": EMBEDDING_DIMENSIONS,
            "category_id": record.get("category_id"),
            "category": record.get("category"),
            "subcategory": record.get("subcategory"),
            "department_id": record.get("department_id"),
            "broad_location_taluka": (
                sanitize_complaint_text(str(record["broad_location_taluka"]), max_chars=120)
                if record.get("broad_location_taluka")
                else None
            ),
            "broad_location_locality": (
                sanitize_complaint_text(str(record["broad_location_locality"]), max_chars=120)
                if record.get("broad_location_locality")
                else None
            ),
            "status": record.get("status"),
            "resolution_text": sanitized_resolution,
            "resolution_actor": record.get("resolution_actor"),
            "citizen_feedback": record.get("citizen_feedback"),
            "priority": record.get("priority"),
            "sla_days": record.get("sla_days"),
            "ai_auto_closed": bool(record.get("ai_auto_closed", False)),
            "sensitive": False,
            "identity_hiding": False,
            "submission_date": record.get("submission_date"),
            "resolution_date": record.get("resolution_date"),
            "data_origin": record.get("data_origin"),
            "source_collection": GRIEVANCE_HISTORY_COLLECTION,
            "indexed_at": datetime.now(timezone.utc),
        }

    async def ingest_precedents(
        self,
        *,
        limit: int | None = None,
        force_reindex: bool = False,
        dry_run: bool = False,
        ensure_indexes: bool = True,
    ) -> PrecedentIngestionReport:
        """Read grievance_history, sanitize, embed, and upsert into grievance_precedent_vectors."""
        database = self._resolve_database()
        if ensure_indexes and not dry_run:
            await self.ensure_indexes()

        source_docs = await self._fetch_history_records(database, limit=limit)
        scanned_records = len(source_docs)

        eligible_candidates: list[dict[str, Any]] = []
        excluded_records = 0
        for doc in source_docs:
            if not is_eligible_precedent_record(
                doc, approved_data_origins=self._approved_data_origins
            ):
                excluded_records += 1
                continue
            eligible_candidates.append(doc)

        prepared: list[tuple[dict[str, Any], str, str | None, str, str]] = []
        seen_ids: set[str] = set()
        failed_records = 0
        errors: list[str] = []

        for doc in eligible_candidates:
            grievance_id = str(doc["grievance_id"]).strip()
            if grievance_id in seen_ids:
                continue
            seen_ids.add(grievance_id)
            sanitized_complaint = sanitize_complaint_text(str(doc.get("complaint_text") or ""))
            if not sanitized_complaint:
                excluded_records += 1
                continue

            raw_resolution = doc.get("resolution_text")
            sanitized_resolution = (
                sanitize_complaint_text(str(raw_resolution)) if raw_resolution else None
            )
            if sanitized_resolution == "":
                sanitized_resolution = None

            embedding_text = build_precedent_embedding_text(
                doc,
                sanitized_complaint=sanitized_complaint,
                sanitized_resolution=sanitized_resolution,
            )
            content_hash = compute_content_hash(embedding_text)
            prepared.append(
                (doc, sanitized_complaint, sanitized_resolution, embedding_text, content_hash)
            )

        eligible_records = len(prepared)
        existing_map = await self._fetch_existing_vector_metadata(
            database,
            [str(item[0]["grievance_id"]).strip() for item in prepared],
        )

        to_embed: list[tuple[dict[str, Any], str, str | None, str, str]] = []
        skipped_existing = 0
        for item in prepared:
            grievance_id = str(item[0]["grievance_id"]).strip()
            if not force_reindex and self._is_up_to_date(existing_map.get(grievance_id), item[4]):
                skipped_existing += 1
                continue
            to_embed.append(item)

        if dry_run:
            return PrecedentIngestionReport(
                scanned_records=scanned_records,
                eligible_records=eligible_records,
                excluded_records=excluded_records,
                skipped_existing=skipped_existing,
                embedded_records=0,
                inserted_records=0,
                updated_records=0,
                failed_records=failed_records,
                errors=errors,
            )

        semaphore = asyncio.Semaphore(self._max_concurrency)
        vectors_collection = database[PRECEDENT_VECTORS_COLLECTION]
        embedded_records = 0
        inserted_records = 0
        updated_records = 0
        aborted = False
        abort_reason: str | None = None

        async def _embed_item(
            item: tuple[dict[str, Any], str, str | None, str, str],
        ) -> tuple[str, dict[str, Any] | None, str | None, bool]:
            doc, sanitized_complaint, sanitized_resolution, embedding_text, content_hash = item
            grievance_id = str(doc["grievance_id"]).strip()
            async with semaphore:
                try:
                    vector = await self._embed_with_retry(embedding_text)
                except Exception as exc:
                    is_fatal, _retryable, label = _classify_embedding_exception(exc)
                    logger.warning(
                        "Precedent embedding failed for %s (%s).",
                        grievance_id,
                        label,
                    )
                    return grievance_id, None, label, is_fatal

            vector_doc = self._build_vector_document(
                record=doc,
                sanitized_complaint=sanitized_complaint,
                sanitized_resolution=sanitized_resolution,
                embedding_text=embedding_text,
                content_hash=content_hash,
                vector=vector,
            )
            return grievance_id, vector_doc, None, False

        for start in range(0, len(to_embed), self._batch_size):
            batch = to_embed[start : start + self._batch_size]
            results = await asyncio.gather(*(_embed_item(item) for item in batch))

            operations: list[UpdateOne] = []
            for grievance_id, vector_doc, err_label, is_fatal in results:
                if is_fatal and not aborted:
                    aborted = True
                    abort_reason = f"Embedding aborted due to {err_label}."
                elif err_label in {"GeminiQuotaError", "TransientAPIError(429)"} and not aborted:
                    aborted = True
                    abort_reason = (
                        "Embedding paused safely due to Gemini API quota/rate-limit exhaustion; "
                        "re-run ingestion to resume remaining records."
                    )
                if err_label is not None or vector_doc is None:
                    failed_records += 1
                    errors.append(f"{grievance_id}: {err_label}")
                    continue

                embedded_records += 1
                operations.append(
                    UpdateOne(
                        {"grievance_id": grievance_id},
                        {"$set": vector_doc},
                        upsert=True,
                    )
                )

            if operations:
                try:
                    bulk_result = await vectors_collection.bulk_write(operations, ordered=False)
                    inserted_records += int(getattr(bulk_result, "upserted_count", 0) or 0)
                    updated_records += int(getattr(bulk_result, "modified_count", 0) or 0)
                except Exception as exc:
                    failed_records += len(operations)
                    err_name = type(exc).__name__
                    logger.error("Failed writing precedent vector batch: %s", err_name)
                    errors.append(f"batch_write_failed: {err_name}")

            if aborted:
                break

        return PrecedentIngestionReport(
            scanned_records=scanned_records,
            eligible_records=eligible_records,
            excluded_records=excluded_records,
            skipped_existing=skipped_existing,
            embedded_records=embedded_records,
            inserted_records=inserted_records,
            updated_records=updated_records,
            failed_records=failed_records,
            aborted=aborted,
            abort_reason=abort_reason,
            errors=errors,
        )
