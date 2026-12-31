"""Centralized append-only audit trail service with secret/PII sanitization."""

import logging
import math
import uuid
from datetime import datetime, timezone
from typing import Any

from app.database.audit_repository import AuditRepository
from app.schemas.audit import (
    AuditActorType,
    AuditEventResponse,
    AuditLogListResponse,
    AuditLogSummaryResponse,
)

logger = logging.getLogger(__name__)

_FORBIDDEN_METADATA_KEYS = frozenset(
    {
        "password",
        "api_key",
        "secret",
        "token",
        "raw_token",
        "analysis_token",
        "authorization",
        "mongodb_uri",
        "gemini_api_key",
        "langfuse_secret_key",
        "complaint_text",
        "description",
        "raw_text",
        "phone",
        "email",
        "aadhaar",
        "dispute_reason",
        "full_name",
        "citizen_name", "citizen_id", "recipient_user_id", "citizen_email", "citizen_phone",
        "submitted_by_user_id",
        "assigned_staff_user_id",
        "actor_id",
        "author_name",
    }
)


class AuditEventNotFoundError(LookupError):
    """Raised when an audit event_id is not found."""


def sanitize_audit_metadata(metadata: dict[str, Any] | None) -> dict[str, Any]:
    """Strip sensitive keys and truncate oversized strings from audit metadata."""
    if not metadata:
        return {}
    cleaned: dict[str, Any] = {}
    for key, value in metadata.items():
        lowered = key.strip().lower()
        if lowered in _FORBIDDEN_METADATA_KEYS or any(
            bad in lowered for bad in ("secret", "password", "api_key", "token")
        ):
            continue
        if isinstance(value, dict):
            cleaned[key] = sanitize_audit_metadata(value)
        elif isinstance(value, list):
            cleaned[key] = [sanitize_audit_metadata(item) if isinstance(item, dict) else item
                            for item in value]
        elif isinstance(value, str) and len(value) > 240:
            cleaned[key] = value[:240]
        else:
            cleaned[key] = value
    return cleaned


def _to_audit_response(doc: dict[str, Any]) -> AuditEventResponse:
    return AuditEventResponse(
        event_id=doc["event_id"],
        event_type=doc["event_type"],
        actor_type=doc["actor_type"],
        actor_id=doc.get("actor_id") if doc.get("actor_type") == "AI_SYSTEM" else None,
        actor_role=doc.get("actor_role"),
        action=doc.get("action") or doc["event_type"],
        entity_type=doc["entity_type"],
        entity_id=doc["entity_id"],
        grievance_id=doc.get("grievance_id") or (doc["entity_id"] if doc.get("entity_type") == "grievance" else None),
        model_provider=doc.get("model_provider"),
        model_name=doc.get("model_name"),
        model_version=doc.get("model_version"),
        confidence=doc.get("confidence"),
        reasoning_summary=doc.get("reasoning_summary"),
        policy_rule_id=doc.get("policy_rule_id"),
        policy_rule_version=doc.get("policy_rule_version"),
        previous_state=doc.get("previous_state"),
        new_state=doc.get("new_state"),
        timestamp=doc["timestamp"],
        metadata=sanitize_audit_metadata(doc.get("metadata")),
        correlation_id=doc.get("correlation_id"),
        trace_id=doc.get("trace_id"),
        action_result=doc.get("action_result"),
        action_metadata=sanitize_audit_metadata(doc.get("action_metadata")),
    )


class AuditService:
    """Records and queries sanitized, append-only audit events."""

    def __init__(self, repository: AuditRepository) -> None:
        self._repository = repository

    async def record_event(
        self,
        *,
        event_type: str,
        actor_type: AuditActorType,
        entity_type: str,
        entity_id: str,
        actor_id: str | None = None,
        actor_role: str | None = None,
        action: str | None = None,
        grievance_id: str | None = None,
        model_provider: str | None = None,
        model_name: str | None = None,
        model_version: str | None = None,
        confidence: str | float | None = None,
        reasoning_summary: str | None = None,
        policy_rule_id: str | None = None,
        policy_rule_version: str | None = None,
        previous_state: str | None = None,
        new_state: str | None = None,
        metadata: dict[str, Any] | None = None,
        correlation_id: str | None = None,
        trace_id: str | None = None,
        action_result: str | None = None,
        action_metadata: dict[str, Any] | None = None,
    ) -> AuditEventResponse | None:
        """Append an audit event safely without blocking the primary workflow on DB failure."""
        now = datetime.now(timezone.utc)
        event_id = f"AUD-{now.year}-{uuid.uuid4().hex[:10].upper()}"
        if actor_type == "AI_SYSTEM" and not correlation_id:
            correlation_id = f"CORR-{uuid.uuid4().hex}"
        resolved_actor_id = actor_id or ("grievanceguard-ai-system" if actor_type == "AI_SYSTEM" else None)
        resolved_actor_role = actor_role or ("AI_SYSTEM" if actor_type == "AI_SYSTEM" else actor_type)
        resolved_grievance_id = grievance_id or (entity_id if entity_type == "grievance" else None)
        doc: dict[str, Any] = {
            "event_id": event_id,
            "event_type": event_type,
            "actor_type": actor_type,
            "actor_id": resolved_actor_id,
            "actor_role": resolved_actor_role,
            "action": action or event_type,
            "entity_type": entity_type,
            "entity_id": entity_id,
            "grievance_id": resolved_grievance_id,
            "model_provider": model_provider,
            "model_name": model_name,
            "model_version": model_version,
            "confidence": confidence,
            "reasoning_summary": reasoning_summary[:300] if isinstance(reasoning_summary, str) else None,
            "policy_rule_id": policy_rule_id,
            "policy_rule_version": policy_rule_version,
            "previous_state": previous_state,
            "new_state": new_state,
            "timestamp": now,
            "metadata": sanitize_audit_metadata(metadata),
            "correlation_id": correlation_id,
            "trace_id": trace_id,
            "action_result": action_result,
            "action_metadata": sanitize_audit_metadata(action_metadata),
        }
        try:
            persisted = await self._repository.insert_event(doc)
            return _to_audit_response(persisted)
        except Exception as exc:
            logger.warning(
                "Audit event '%s' for %s/%s failed (%s).",
                event_type,
                entity_type,
                entity_id,
                type(exc).__name__,
            )
            return None

    async def get_event(self, event_id: str) -> AuditEventResponse:
        """Retrieve a single audit event by event_id."""
        doc = await self._repository.get_by_event_id(event_id)
        if doc is None:
            raise AuditEventNotFoundError(f"Audit event '{event_id}' not found.")
        return _to_audit_response(doc)

    async def list_events(
        self,
        *,
        event_type: str | None = None,
        actor_type: AuditActorType | None = None,
        entity_type: str | None = None,
        entity_id: str | None = None,
        date_from: datetime | None = None,
        date_to: datetime | None = None,
        page: int = 1,
        page_size: int = 20,
    ) -> AuditLogListResponse:
        """Return paginated audit events."""
        docs, total = await self._repository.list_events(
            event_type=event_type,
            actor_type=actor_type,
            entity_type=entity_type,
            entity_id=entity_id,
            date_from=date_from,
            date_to=date_to,
            page=page,
            page_size=page_size,
        )
        total_pages = math.ceil(total / page_size) if total > 0 else 0
        return AuditLogListResponse(
            items=[_to_audit_response(doc) for doc in docs],
            total=total,
            page=page,
            page_size=page_size,
            total_pages=total_pages,
        )

    async def get_summary(self) -> AuditLogSummaryResponse:
        """Return aggregate audit log statistics."""
        stats = await self._repository.get_summary_stats()
        return AuditLogSummaryResponse(**stats)
