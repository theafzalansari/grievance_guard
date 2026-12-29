"""Signed short-lived policy analysis tokens binding /analyze decisions to /grievances."""

from __future__ import annotations

import base64
import hashlib
import hmac
import json
import secrets
import time
from functools import lru_cache
from typing import Literal

from pydantic import BaseModel, ValidationError

from app.core.config import get_settings
from app.models.grievance import GrievanceStatus
from app.policies.schemas import PolicyStatus

DEFAULT_ANALYSIS_TOKEN_TTL_SECONDS = 1800  # 30 minutes


class InvalidAnalysisTokenError(ValueError):
    """Raised when an analysis_token is malformed, expired, tampered, or mismatched."""


class AnalysisTokenClaims(BaseModel):
    """Validated claims carried inside an HMAC-signed analysis token (no raw text or PII)."""

    analysis_id: str | None = None
    high_confidence: bool = False
    text_sha256: str
    category_id: str | None = None
    department_id: str | None = None
    recommended_status: GrievanceStatus
    routing_decision: str
    requires_human_review: bool
    requires_clarification: bool = False
    is_sensitive: bool = False
    identity_hiding_required: bool = False
    auto_resolution_allowed: bool = False
    policy_status: PolicyStatus | Literal["skipped"] = "requires_review"
    iat: int
    exp: int


@lru_cache
def _process_ephemeral_key() -> bytes:
    """Fallback per-process signing secret when ANALYSIS_TOKEN_SECRET is unset."""
    return secrets.token_bytes(32)


def _get_signing_key() -> bytes:
    settings = get_settings()
    configured = getattr(settings, "analysis_token_secret", None)
    if isinstance(configured, str) and configured.strip():
        return configured.strip().encode("utf-8")
    return _process_ephemeral_key()


def hash_complaint_text(text: str) -> str:
    """Compute a deterministic SHA-256 digest of normalized complaint text without storing raw text."""
    normalized = " ".join(text.strip().split())
    return hashlib.sha256(normalized.encode("utf-8")).hexdigest()


def _b64url_encode(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode("ascii")


def _b64url_decode(encoded: str) -> bytes:
    padding = "=" * (-len(encoded) % 4)
    return base64.urlsafe_b64decode((encoded + padding).encode("ascii"))


def create_analysis_token(
    *,
    original_text: str,
    category_id: str | None,
    department_id: str | None,
    recommended_status: GrievanceStatus,
    routing_decision: str,
    requires_human_review: bool,
    requires_clarification: bool,
    is_sensitive: bool,
    identity_hiding_required: bool,
    auto_resolution_allowed: bool,
    policy_status: PolicyStatus | Literal["skipped"],
    analysis_id: str | None = None,
    high_confidence: bool = False,
    ttl_seconds: int = DEFAULT_ANALYSIS_TOKEN_TTL_SECONDS,
) -> str:
    """Mint an HMAC-SHA256 signed analysis token without embedding raw complaint text or PII."""
    now = int(time.time())
    claims = AnalysisTokenClaims(
        analysis_id=analysis_id,
        high_confidence=high_confidence,
        text_sha256=hash_complaint_text(original_text),
        category_id=category_id,
        department_id=department_id,
        recommended_status=recommended_status,
        routing_decision=routing_decision,
        requires_human_review=requires_human_review,
        requires_clarification=requires_clarification,
        is_sensitive=is_sensitive,
        identity_hiding_required=identity_hiding_required,
        auto_resolution_allowed=auto_resolution_allowed,
        policy_status=policy_status,
        iat=now,
        exp=now + max(60, ttl_seconds),
    )
    payload_bytes = json.dumps(claims.model_dump(), separators=(",", ":"), sort_keys=True).encode(
        "utf-8"
    )
    payload_b64 = _b64url_encode(payload_bytes)
    sig = hmac.new(_get_signing_key(), payload_b64.encode("ascii"), hashlib.sha256).digest()
    return f"{payload_b64}.{_b64url_encode(sig)}"


def verify_analysis_token(
    token: str,
    *,
    complaint_text: str,
    category_id: str | None,
) -> AnalysisTokenClaims:
    """Verify signature, expiry, complaint text digest, and category match."""
    if not token or "." not in token:
        raise InvalidAnalysisTokenError("Invalid analysis token format.")

    parts = token.split(".", 1)
    if len(parts) != 2 or not parts[0] or not parts[1]:
        raise InvalidAnalysisTokenError("Invalid analysis token format.")

    payload_b64, sig_b64 = parts
    expected_sig = hmac.new(
        _get_signing_key(),
        payload_b64.encode("ascii"),
        hashlib.sha256,
    ).digest()

    try:
        actual_sig = _b64url_decode(sig_b64)
    except Exception as exc:
        raise InvalidAnalysisTokenError("Invalid analysis token signature encoding.") from exc

    if not hmac.compare_digest(actual_sig, expected_sig):
        raise InvalidAnalysisTokenError("Analysis token signature verification failed.")

    try:
        raw_json = _b64url_decode(payload_b64).decode("utf-8")
        claims = AnalysisTokenClaims.model_validate_json(raw_json)
    except (UnicodeDecodeError, ValidationError, ValueError) as exc:
        raise InvalidAnalysisTokenError("Invalid analysis token payload.") from exc

    if int(time.time()) > claims.exp:
        raise InvalidAnalysisTokenError("Analysis token has expired. Please re-analyze or submit manually.")

    if not hmac.compare_digest(claims.text_sha256, hash_complaint_text(complaint_text)):
        raise InvalidAnalysisTokenError(
            "Analysis token does not match the submitted complaint text."
        )

    if claims.category_id != category_id:
        raise InvalidAnalysisTokenError(
            "Analysis token does not match the selected grievance category."
        )

    return claims
