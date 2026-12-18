"""Centralized, auditable Agentic Action Dispatcher."""

from __future__ import annotations

import uuid
from datetime import datetime, timezone
from typing import Any

from app.database.action_repository import ActionRepository
from app.services.audit_service import AuditService, sanitize_audit_metadata
from app.services.webhook_service import WebhookService


class ActionDispatcher:
    """Dispatches lifecycle events into the unified action_logs and webhook pipeline."""

    def __init__(
        self,
        *,
        action_repository: ActionRepository,
        audit_service: AuditService | None = None,
        webhook_service: WebhookService | None = None,
    ) -> None:
        self._action_repo = action_repository
        self._audit = audit_service
        self._webhooks = webhook_service

    async def dispatch(
        self,
        *,
        event_type: str,
        grievance_id: str,
        actor_type: str,
        actor_id: str | None = None,
        correlation_id: str | None = None,
        trace_id: str | None = None,
        policy_rule_id: str | None = None,
        reasoning_summary: str | None = None,
        payload: dict[str, Any] | None = None,
    ) -> dict[str, Any]:
        """Persist an idempotent action log entry and dispatch any configured webhook."""
        now = datetime.now(timezone.utc)
        action_id = f"ACT-{now.year}-{uuid.uuid4().hex[:10].upper()}"
        sanitized_payload = sanitize_audit_metadata(payload)

        action_doc: dict[str, Any] = {
            "action_id": action_id,
            "event_type": event_type,
            "grievance_id": grievance_id,
            "actor_type": actor_type,
            "actor_id": actor_id,
            "correlation_id": correlation_id,
            "trace_id": trace_id,
            "policy_rule_id": policy_rule_id,
            "reasoning_summary": reasoning_summary[:300] if isinstance(reasoning_summary, str) else None,
            "execution_status": "SUCCEEDED",
            "retry_count": 0,
            "error_summary": None,
            "payload_summary": sanitized_payload,
            "timestamp": now,
        }

        persisted, created = await self._action_repo.insert_action_if_absent(action_doc)
        if not created:
            return persisted

        if self._webhooks is not None and self._webhooks.is_eligible_event(event_type):
            wh_result = await self._webhooks.deliver_event(
                action_id=action_id,
                event_type=event_type,
                grievance_id=grievance_id,
                payload=sanitized_payload,
                idempotency_key=f"{grievance_id}:{event_type}:{correlation_id or action_id}",
            )
            if wh_result is not None and wh_result.get("delivery_status") == "FAILED":
                persisted["retry_count"] = wh_result.get("retry_count", 0)
                persisted["error_summary"] = wh_result.get("error_summary")

        return persisted
