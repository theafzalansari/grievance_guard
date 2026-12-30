"""PII sanitization helpers for AI Staff Copilot model contexts."""

from __future__ import annotations

from app.services.identity import protected, operational_title
import re
from typing import Any

_AADHAAR_RE = re.compile(r"\b\d{4}[\s-]?\d{4}[\s-]?\d{4}\b")
_PHONE_RE = re.compile(r"(?:\+91[\s-]?)?\b[6-9]\d{9}\b")
_EMAIL_RE = re.compile(r"\b[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}\b")
_SECRET_RE = re.compile(
    r"(?:Bearer\s+[A-Za-z0-9._-]+|gsk_[A-Za-z0-9]+|sk-[A-Za-z0-9-]+|AIza[A-Za-z0-9_-]+)",
    re.IGNORECASE,
)


def sanitize_copilot_text(text: str | None, *, max_chars: int = 1000) -> str:
    """Strip Aadhaar numbers, phone numbers, email addresses, and tokens from text."""
    if not text:
        return ""
    cleaned = str(text)
    cleaned = _SECRET_RE.sub("[REDACTED_SECRET]", cleaned)
    cleaned = _AADHAAR_RE.sub("[REDACTED_AADHAAR]", cleaned)
    cleaned = _PHONE_RE.sub("[REDACTED_PHONE]", cleaned)
    cleaned = _EMAIL_RE.sub("[REDACTED_EMAIL]", cleaned)
    cleaned = re.sub(r"\s+", " ", cleaned).strip()
    if max_chars > 0 and len(cleaned) > max_chars:
        cleaned = cleaned[:max_chars].rstrip() + "..."
    return cleaned


def sanitize_grievance_for_llm(
    doc: dict[str, Any],
    *,
    sla_status: str | None = None,
) -> dict[str, Any]:
    """Extract only safe operational fields from a grievance document for LLM grounding."""
    if protected(doc):
        doc = {**doc, "title": operational_title(doc), "description": "", "complaint_text": "",
               "location": {}, "broad_location_taluka": None, "broad_location_locality": None,
               "resolution_note": None, "subcategory": None, "priority_explanation": None}
    loc = doc.get("location") if isinstance(doc.get("location"), dict) else {}
    taluka = doc.get("broad_location_taluka") or loc.get("taluka")
    district = loc.get("district")
    locality = doc.get("broad_location_locality") or loc.get("village_or_city")

    raw_desc = doc.get("description") or doc.get("complaint_text") or ""
    # For identity-hiding sensitive cases, keep summary minimal.
    max_desc = 280 if doc.get("identity_hiding_required") else 600

    return {
        "grievance_id": doc.get("grievance_id"),
        "title": sanitize_copilot_text(doc.get("title"), max_chars=180),
        "description_excerpt": sanitize_copilot_text(raw_desc, max_chars=max_desc),
        "language": doc.get("language"),
        "category_id": doc.get("category_id"),
        "category": doc.get("category"),
        "subcategory": doc.get("subcategory"),
        "department_id": doc.get("department_id"),
        "assigned_department": doc.get("assigned_department"),
        "assigned_staff_user_id": doc.get("assigned_staff_user_id"),
        "location": {
            "district": district,
            "taluka": taluka,
            "locality": locality,
        },
        "status": doc.get("status"),
        "priority": doc.get("priority"),
        "priority_score": doc.get("priority_score"),
        "priority_band": doc.get("priority_band"),
        "priority_explanation": doc.get("priority_explanation"),
        "is_sensitive": bool(doc.get("is_sensitive", False)),
        "identity_hiding_required": bool(doc.get("identity_hiding_required", False)),
        "auto_resolution_allowed": bool(doc.get("auto_resolution_allowed", False)),
        "sla_status": sla_status,
        "resolution_note": sanitize_copilot_text(doc.get("resolution_note"), max_chars=300)
        if doc.get("resolution_note")
        else None,
        "created_at": doc["created_at"].isoformat() if doc.get("created_at") else None,
        "updated_at": doc["updated_at"].isoformat() if doc.get("updated_at") else None,
    }
