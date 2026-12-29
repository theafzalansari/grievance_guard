"""Agent protocols, RAG integration seams, and safety sanitization helpers."""

from __future__ import annotations

import re
from typing import Any, Protocol, runtime_checkable

from pydantic import BaseModel, Field

from app.models.grievance import GrievanceLanguage

_SAFE_DEPARTMENT_FIELDS: tuple[str, ...] = (
    "department_id",
    "department_name",
    "service_scope",
    "jurisdiction_type",
    "jurisdiction_mapping",
    "notes",
)

_EMAIL_RE = re.compile(r"\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b")
_PHONE_RE = re.compile(r"\b(?:\+?\d[\d\s\-]{7,14}\d)\b")
_URL_RE = re.compile(r"https?://\S+", re.IGNORECASE)
_GRIEVANCE_ID_RE = re.compile(r"\bGG-\d{4}-\d+\b", re.IGNORECASE)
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


class RetrievedPrecedent(BaseModel):
    """Advisory historical grievance precedent returned by an optional RAG provider."""

    grievance_id: str | None = None
    category_id: str | None = None
    category: str | None = None
    subcategory: str | None = None
    department_id: str | None = None
    resolution_text: str | None = None
    priority: str | None = None
    sensitive: bool = False
    identity_hiding: bool = False
    similarity_score: float = Field(default=0.0, ge=0.0, le=1.0)


class AdvisoryPrecedentSummary(BaseModel):
    """Sanitized RAG precedent metadata safe for workflow output (no IDs, contacts, or raw text)."""

    category_id: str | None = None
    category: str | None = None
    subcategory: str | None = None
    department_id: str | None = None
    similarity_score: float = Field(default=0.0, ge=0.0, le=1.0)


@runtime_checkable
class PrecedentRetrieverProtocol(Protocol):
    """Clean async interface for the future MongoDB Vector Search RAG module."""

    async def retrieve(
        self,
        *,
        query_text: str,
        language: GrievanceLanguage | None = None,
        top_k: int = 5,
    ) -> list[RetrievedPrecedent]:
        """Return similar historical cases for advisory classification context."""


class NoOpPrecedentRetriever:
    """Default no-op retriever used when RAG is not configured."""

    async def retrieve(
        self,
        *,
        query_text: str,  # noqa: ARG002
        language: GrievanceLanguage | None = None,  # noqa: ARG002
        top_k: int = 5,  # noqa: ARG002
    ) -> list[RetrievedPrecedent]:
        return []


def sanitize_precedents(
    precedents: list[RetrievedPrecedent],
    *,
    sensitive_category_ids: set[str] | None = None,
) -> list[RetrievedPrecedent]:
    """Exclude sensitive or identity-protected historical grievances from AI context."""
    blocked_cats = sensitive_category_ids or set()
    return [
        item
        for item in precedents
        if not item.sensitive
        and not item.identity_hiding
        and (item.category_id is None or item.category_id not in blocked_cats)
    ]


def sanitize_untrusted_precedent_text(text: str | None, max_len: int = 160) -> str:
    """Strip delimiters, IDs, contacts/PII, and injection markers from historical text."""
    if not text:
        return ""
    from app.services.input_safety import directive
    if directive(text):
        return "[redacted-id] [filtered]" if _GRIEVANCE_ID_RE.search(text) else "[filtered]"
    cleaned = text.replace("<", " ").replace(">", " ")
    cleaned = _GRIEVANCE_ID_RE.sub("[redacted-id]", cleaned)
    cleaned = _EMAIL_RE.sub("[redacted-email]", cleaned)
    cleaned = _PHONE_RE.sub("[redacted-phone]", cleaned)
    cleaned = _URL_RE.sub("[redacted-url]", cleaned)
    cleaned = _INJECTION_PHRASE_RE.sub("[filtered]", cleaned)
    cleaned = re.sub(r"\s+", " ", cleaned).strip()
    return cleaned[:max_len]


def to_advisory_precedent_summaries(
    precedents: list[RetrievedPrecedent],
) -> list[AdvisoryPrecedentSummary]:
    """Convert sanitized precedents into output-safe summaries without grievance IDs or raw text."""
    return [
        AdvisoryPrecedentSummary(
            category_id=item.category_id,
            category=item.category,
            subcategory=item.subcategory,
            department_id=item.department_id,
            similarity_score=item.similarity_score,
        )
        for item in precedents
    ]


def sanitize_department_doc(dept_doc: dict[str, Any] | None) -> dict[str, Any] | None:
    """Project only non-contact department directory fields, stripping mock contacts."""
    if dept_doc is None:
        return None
    return {
        field: dept_doc[field]
        for field in _SAFE_DEPARTMENT_FIELDS
        if field in dept_doc
    }
