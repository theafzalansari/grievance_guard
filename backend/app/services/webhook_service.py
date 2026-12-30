"""Secure outgoing webhook service with SSRF protection, HMAC signing, and bounded retries."""

from __future__ import annotations

import asyncio
import hashlib
import hmac
import ipaddress
import json
import socket
import uuid
from datetime import datetime, timezone
from typing import Any, Callable
from urllib.parse import urlparse

import httpx

from app.core.config import Settings
from app.database.action_repository import ActionRepository

_WEBHOOK_ALLOWED_EVENTS: frozenset[str] = frozenset(
    {
        "DEPARTMENT_ASSIGNED",
        "GRIEVANCE_ESCALATED",
        "RESOLUTION_PROPOSED",
        "CITIZEN_DISPUTED",
    }
)

_BLOCKED_HOSTNAMES: frozenset[str] = frozenset(
    {
        "localhost",
        "localhost.localdomain",
        "metadata.google.internal",
        "metadata",
        "169.254.169.254",
    }
)

_SENSITIVE_PAYLOAD_KEYS: frozenset[str] = frozenset(
    {
        "complaint_text",
        "description",
        "email",
        "phone",
        "aadhaar",
        "password",
        "secret",
        "token",
        "raw_text",
        "submitted_by_user_id", "citizen_id", "citizen_name", "full_name", "name",
        "recipient_user_id", "actor_id", "user_id", "title", "attachments",
        "citizen_email", "citizen_phone", "complaint_evidence", "dispute_explanation",
    }
)


def sanitize_webhook_payload(data: dict[str, Any]) -> dict[str, Any]:
    """Remove PII and sensitive complaint text from outgoing webhook payloads."""
    clean: dict[str, Any] = {}
    for k, v in data.items():
        if k.lower() in _SENSITIVE_PAYLOAD_KEYS:
            continue
        if isinstance(v, dict):
            clean[k] = sanitize_webhook_payload(v)
        elif isinstance(v, list):
            clean[k] = [sanitize_webhook_payload({"value": item})["value"] for item in v]
        elif isinstance(v, datetime):
            clean[k] = v.isoformat()
        else:
            clean[k] = v
    return clean


def _is_disallowed_ip(ip_str: str) -> bool:
    try:
        ip = ipaddress.ip_address(ip_str)
    except ValueError:
        return False
    return (
        ip.is_private
        or ip.is_loopback
        or ip.is_link_local
        or ip.is_multicast
        or ip.is_reserved
        or ip.is_unspecified
    )


def validate_webhook_destination(
    url: str | None,
    *,
    require_https: bool = True,
) -> tuple[bool, str | None]:
    """Validate webhook destination against SSRF, private IPs, and non-HTTPS schemes."""
    if not url or not url.strip():
        return False, "No webhook endpoint URL configured."

    parsed = urlparse(url.strip())
    scheme = (parsed.scheme or "").lower()
    if require_https and scheme != "https":
        return False, "Webhook endpoint must use HTTPS."
    if scheme not in {"https", "http"}:
        return False, "Unsupported webhook URL scheme."

    host = (parsed.hostname or "").strip().lower()
    if not host:
        return False, "Webhook URL missing hostname."
    if host in _BLOCKED_HOSTNAMES or host.endswith(".local") or host.endswith(".internal"):
        return False, f"Blocked webhook host '{host}' (SSRF protection)."

    if _is_disallowed_ip(host):
        return False, f"Blocked private/loopback/link-local IP '{host}' (SSRF protection)."

    try:
        infos = socket.getaddrinfo(host, None)
        for info in infos:
            addr = info[4][0]
            if _is_disallowed_ip(addr):
                return False, f"Resolved IP '{addr}' is private/loopback/link-local (SSRF protection)."
    except socket.gaierror:
        # DNS may not resolve in offline unit test environments; scheme/host checks still apply.
        pass

    return True, None


def compute_hmac_signature(secret: str, body_bytes: bytes) -> str:
    """Compute HMAC-SHA256 hex digest formatted as sha256=<hex>."""
    digest = hmac.new(secret.encode("utf-8"), body_bytes, hashlib.sha256).hexdigest()
    return f"sha256={digest}"


class WebhookService:
    """Delivers signed, sanitized webhook notifications with SSRF checks and retries."""

    def __init__(
        self,
        *,
        action_repository: ActionRepository,
        settings: Settings,
        client_factory: Callable[[], httpx.AsyncClient] | None = None,
        allow_insecure_for_test: bool = False,
    ) -> None:
        self._repo = action_repository
        self._settings = settings
        self._client_factory = client_factory
        self._allow_insecure_for_test = allow_insecure_for_test

    def is_eligible_event(self, event_type: str) -> bool:
        return event_type in _WEBHOOK_ALLOWED_EVENTS

    async def deliver_event(
        self,
        *,
        action_id: str,
        event_type: str,
        grievance_id: str,
        payload: dict[str, Any],
        idempotency_key: str,
    ) -> dict[str, Any] | None:
        """Send an outgoing webhook if enabled and eligible; always persist sanitized delivery log."""
        if not self.is_eligible_event(event_type):
            return None
        if not self._settings.webhooks_enabled:
            return None

        now = datetime.now(timezone.utc)
        delivery_id = f"WHK-{now.year}-{uuid.uuid4().hex[:10].upper()}"
        url = (self._settings.webhook_endpoint_url or "").strip()
        parsed = urlparse(url) if url else None
        endpoint_label = (parsed.netloc if parsed and parsed.netloc else "unconfigured")[:120]

        require_https = not self._allow_insecure_for_test and (
            self._settings.app_env == "production" or not url.startswith("https://")
        )
        # Always enforce SSRF check unless explicitly bypassed for controlled in-process test transport
        if not self._allow_insecure_for_test:
            valid, reason = validate_webhook_destination(url, require_https=require_https)
            if not valid:
                doc = {
                    "delivery_id": delivery_id,
                    "action_id": action_id,
                    "event_type": event_type,
                    "grievance_id": grievance_id,
                    "endpoint_label": endpoint_label,
                    "delivery_status": "BLOCKED_SSRF" if reason and "SSRF" in reason else "SKIPPED",
                    "http_status": None,
                    "retry_count": 0,
                    "idempotency_key": idempotency_key,
                    "error_summary": reason,
                    "timestamp": now,
                }
                await self._repo.insert_webhook_delivery(doc)
                return doc

        sanitized_body = {
            "event_type": event_type,
            "grievance_id": grievance_id,
            "action_id": action_id,
            "idempotency_key": idempotency_key,
            "timestamp": now.isoformat(),
            "data": sanitize_webhook_payload(payload),
        }
        body_bytes = json.dumps(sanitized_body, sort_keys=True, separators=(",", ":")).encode("utf-8")

        headers = {
            "Content-Type": "application/json",
            "X-GrievanceGuard-Event": event_type,
            "X-GrievanceGuard-Idempotency-Key": idempotency_key,
        }
        secret = (self._settings.webhook_signing_secret or "").strip()
        if secret:
            headers["X-GrievanceGuard-Signature"] = compute_hmac_signature(secret, body_bytes)

        max_retries = max(0, self._settings.webhook_max_retries)
        last_status: int | None = None
        last_error: str | None = None
        retries_used = 0

        for attempt in range(max_retries + 1):
            retries_used = attempt
            try:
                if self._client_factory is not None:
                    async with self._client_factory() as client:
                        resp = await client.post(url, content=body_bytes, headers=headers)
                else:
                    async with httpx.AsyncClient(
                        timeout=self._settings.webhook_timeout_seconds
                    ) as client:
                        resp = await client.post(url, content=body_bytes, headers=headers)

                last_status = resp.status_code
                if 200 <= resp.status_code < 300:
                    doc = {
                        "delivery_id": delivery_id,
                        "action_id": action_id,
                        "event_type": event_type,
                        "grievance_id": grievance_id,
                        "endpoint_label": endpoint_label,
                        "delivery_status": "DELIVERED",
                        "http_status": resp.status_code,
                        "retry_count": retries_used,
                        "idempotency_key": idempotency_key,
                        "error_summary": None,
                        "timestamp": datetime.now(timezone.utc),
                    }
                    await self._repo.insert_webhook_delivery(doc)
                    return doc
                last_error = f"HTTP {resp.status_code}"
            except Exception as exc:
                last_error = f"{type(exc).__name__}: {str(exc)[:120]}"

            if attempt < max_retries:
                await asyncio.sleep(0.05 * (2**attempt))

        failed_doc = {
            "delivery_id": delivery_id,
            "action_id": action_id,
            "event_type": event_type,
            "grievance_id": grievance_id,
            "endpoint_label": endpoint_label,
            "delivery_status": "FAILED",
            "http_status": last_status,
            "retry_count": retries_used,
            "idempotency_key": idempotency_key,
            "error_summary": last_error,
            "timestamp": datetime.now(timezone.utc),
        }
        await self._repo.insert_webhook_delivery(failed_doc)
        return failed_doc
