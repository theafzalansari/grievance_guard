"""Optional, privacy-safe Langfuse v5.3.0 observability helpers."""

from __future__ import annotations

import logging
from contextlib import contextmanager
from functools import lru_cache
from typing import Any, Iterator, Literal

from app.core.config import get_settings

logger = logging.getLogger(__name__)

ObservationType = Literal[
    "span",
    "agent",
    "tool",
    "chain",
    "retriever",
    "evaluator",
    "guardrail",
    "generation",
    "embedding",
]

_SAFE_METADATA_KEYS: frozenset[str] = frozenset(
    {
        "channel",
        "language_hint",
        "relevance_status",
        "rag_enabled",
        "rag_status",
        "precedent_count",
        "category_id",
        "department_id",
        "confidence",
        "detected_language",
        "requires_human_review",
        "requires_clarification",
        "is_sensitive_category",
        "identity_hiding_required",
        "auto_resolution_allowed",
        "routing_decision",
        "recommended_status",
        "policy_status",
        "applied_rules",
        "review_priority",
        "classification_status",
        "fallback_mode",
        "error_type",
        "success",
        "execution_trace",
    }
)


def is_placeholder_langfuse_key(value: str | None) -> bool:
    """Return True when a Langfuse key is missing or an unconfigured placeholder."""
    if not value or not value.strip():
        return True
    lowered = value.strip().lower()
    return (
        "your_langfuse" in lowered
        or "placeholder" in lowered
        or "<" in lowered
    )


def sanitize_trace_metadata(metadata: dict[str, Any] | None) -> dict[str, Any]:
    """Allow only non-PII structural metadata keys; never trace complaint text or PII."""
    if not metadata:
        return {}
    safe: dict[str, Any] = {}
    for key, val in metadata.items():
        if key not in _SAFE_METADATA_KEYS:
            continue
        if isinstance(val, (bool, int, float)) or val is None:
            safe[key] = val
        elif isinstance(val, str):
            safe[key] = val[:120]
        elif isinstance(val, (list, tuple)):
            safe[key] = [str(item)[:80] for item in val[:20]]
    return safe


@lru_cache
def _create_langfuse_client(
    public_key: str | None,
    secret_key: str | None,
    host: str,
    environment: str,
    enabled: bool,
) -> Any | None:
    if not enabled:
        return None
    if is_placeholder_langfuse_key(public_key) or is_placeholder_langfuse_key(secret_key):
        return None
    try:
        from langfuse import Langfuse

        return Langfuse(
            public_key=public_key.strip() if public_key else None,
            secret_key=secret_key.strip() if secret_key else None,
            host=host.strip() if host else "https://cloud.langfuse.com",
            environment=environment,
            tracing_enabled=True,
        )
    except Exception as exc:
        logger.warning("Langfuse initialization skipped (%s).", type(exc).__name__)
        return None


def get_langfuse_client() -> Any | None:
    """Return the configured Langfuse v5 client or None when unconfigured/disabled."""
    settings = get_settings()
    return _create_langfuse_client(
        settings.langfuse_public_key,
        settings.langfuse_secret_key,
        settings.langfuse_host,
        settings.app_env,
        settings.langfuse_enabled,
    )


@contextmanager
def observe_safe_step(
    *,
    name: str,
    as_type: ObservationType = "span",
    metadata: dict[str, Any] | None = None,
) -> Iterator[Any | None]:
    """Open a Langfuse v5 observation with structural metadata only; never raises."""
    client = get_langfuse_client()
    if client is None:
        yield None
        return

    safe_meta = sanitize_trace_metadata(metadata)
    cm = None
    try:
        cm = client.start_as_current_observation(
            name=name,
            as_type=as_type,
            metadata=safe_meta,
        )
        span = cm.__enter__()
    except Exception as exc:
        logger.debug("Langfuse observation start skipped (%s).", type(exc).__name__)
        yield None
        return

    try:
        yield client
    finally:
        try:
            cm.__exit__(None, None, None)
        except Exception as exc:
            logger.debug("Langfuse observation exit skipped (%s).", type(exc).__name__)


def update_safe_observation(
    client: Any | None,
    *,
    metadata: dict[str, Any] | None = None,
    level: Literal["DEBUG", "DEFAULT", "WARNING", "ERROR"] | None = None,
) -> None:
    """Attach sanitized structural metadata to the current Langfuse v5 span."""
    if client is None:
        return
    try:
        client.update_current_span(
            metadata=sanitize_trace_metadata(metadata),
            level=level,
        )
    except Exception as exc:
        logger.debug("Langfuse observation update skipped (%s).", type(exc).__name__)


def extract_current_trace_id(client: Any | None) -> str | None:
    """Safely read the active Langfuse trace ID if supported and active."""
    if client is None:
        return None
    try:
        getter = getattr(client, "get_current_trace_id", None)
        if callable(getter):
            val = getter()
            if isinstance(val, str) and val.strip():
                return val.strip()
    except Exception:
        return None
    return None


def build_langfuse_trace_url(
    trace_id: str | None,
    *,
    host: str | None = None,
    project_id: str | None = None,
    enabled: bool = True,
) -> str | None:
    """Construct a valid Langfuse trace URL only when trace_id and host are configured."""
    if not enabled or not trace_id or not trace_id.strip():
        return None
    settings = get_settings()
    if not settings.langfuse_enabled:
        return None
    if is_placeholder_langfuse_key(settings.langfuse_public_key) or is_placeholder_langfuse_key(
        settings.langfuse_secret_key
    ):
        return None
    base = (host or settings.langfuse_host or "").strip().rstrip("/")
    if not base.startswith(("https://", "http://")):
        return None
    proj = (project_id or settings.langfuse_project_id or "").strip()
    if proj:
        return f"{base}/project/{proj}/traces/{trace_id.strip()}"
    return f"{base}/trace/{trace_id.strip()}"


def shutdown_langfuse() -> None:
    """Safely flush and shut down the cached Langfuse client if initialized."""
    try:
        client = get_langfuse_client()
        if client is not None:
            client.shutdown()
    except Exception as exc:
        logger.debug("Langfuse shutdown skipped (%s).", type(exc).__name__)
    finally:
        _create_langfuse_client.cache_clear()
