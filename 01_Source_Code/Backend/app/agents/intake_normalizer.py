"""Input normalization and authoritative reference catalog loading."""

from __future__ import annotations

import logging
import re
from typing import Any

from app.database.reference_repository import ReferenceRepository
from app.models.grievance import GrievanceLanguage

logger = logging.getLogger(__name__)

_MAX_COMPLAINT_LENGTH = 5000
_VALID_LANGUAGES: frozenset[str] = frozenset({"Marathi", "Hindi", "English"})


def validate_and_normalize_intake(
    *,
    raw_text: str,
    language_hint: GrievanceLanguage | None = None,
) -> tuple[str, str, GrievanceLanguage | None]:
    """Validate intake bounds and normalize whitespace while preserving `raw_text` verbatim.

    Short/unclear text (>= 1 non-whitespace character) is accepted so `validate_relevance`
    can request clarification politely instead of crashing with a validation error.
    """
    if not isinstance(raw_text, str) or not raw_text.strip():
        raise ValueError("Complaint text must not be empty.")
    if len(raw_text.strip()) > _MAX_COMPLAINT_LENGTH:
        raise ValueError(f"Complaint text must not exceed {_MAX_COMPLAINT_LENGTH} characters.")
    if language_hint is not None and language_hint not in _VALID_LANGUAGES:
        raise ValueError("Language hint must be one of: Marathi, Hindi, English.")

    normalized = re.sub(r"[ \t]+", " ", raw_text.strip())
    normalized = re.sub(r"\n{3,}", "\n\n", normalized)
    return raw_text, normalized, language_hint


async def load_category_catalog(
    reference_repository: ReferenceRepository,
) -> tuple[list[dict[str, Any]], bool]:
    """Load authoritative grievance categories from MongoDB, failing safely if unavailable."""
    try:
        categories, _ = await reference_repository.list_categories(page=1, page_size=100)
    except Exception as exc:
        logger.warning("Failed to retrieve grievance_categories: %s", type(exc).__name__)
        return [], True

    if not categories:
        logger.warning("grievance_categories collection returned empty catalog.")
        return [], True

    return categories, False
