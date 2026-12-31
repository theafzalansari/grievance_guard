"""Schemas for Phase 16 Agentic Action Log, Webhook Deliveries, and Glass-Box Explainability."""

from __future__ import annotations

from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, Field

ActionExecutionStatus = Literal["SUCCEEDED", "FAILED", "SKIPPED", "PENDING"]
WebhookDeliveryStatus = Literal["DELIVERED", "FAILED", "SKIPPED", "BLOCKED_SSRF"]


class ActionLogResponse(BaseModel):
    """Unified action log record reconstructing who/what, why, policy, and outcome."""

    action_id: str
    event_type: str
    grievance_id: str
    actor_type: str
    actor_id: str | None = None
    correlation_id: str | None = None
    trace_id: str | None = None
    policy_rule_id: str | None = None
    reasoning_summary: str | None = None
    execution_status: ActionExecutionStatus
    retry_count: int = 0
    error_summary: str | None = None
    payload_summary: dict[str, Any] = Field(default_factory=dict)
    timestamp: datetime


class ActionLogListResponse(BaseModel):
    """Paginated action log list."""

    items: list[ActionLogResponse]
    total: int = Field(..., ge=0)
    page: int = Field(..., ge=1)
    page_size: int = Field(..., ge=1)
    total_pages: int = Field(..., ge=0)


class WebhookDeliveryResponse(BaseModel):
    """Sanitized outgoing webhook delivery record (secrets never included)."""

    delivery_id: str
    action_id: str | None = None
    event_type: str
    grievance_id: str
    endpoint_label: str
    delivery_status: WebhookDeliveryStatus
    http_status: int | None = None
    retry_count: int = 0
    idempotency_key: str
    error_summary: str | None = None
    timestamp: datetime


class WebhookDeliveryListResponse(BaseModel):
    """Paginated webhook delivery monitoring list."""

    items: list[WebhookDeliveryResponse]
    total: int = Field(..., ge=0)
    page: int = Field(..., ge=1)
    page_size: int = Field(..., ge=1)
    total_pages: int = Field(..., ge=0)


class GlassBoxIntakeSection(BaseModel):
    """Stage A: AI Intake provenance."""

    executed: bool = False
    original_language: str | None = None
    detected_language: str | None = None
    ai_summary: str | None = None
    predicted_category: str | None = None
    predicted_category_id: str | None = None
    confidence: str | float | None = None
    model_provider: str | None = None
    model_name: str | None = None


class GlassBoxRagPrecedent(BaseModel):
    """Sanitized historical precedent reference."""

    grievance_id: str
    category: str | None = None
    similarity_score: float | None = None
    summary: str | None = None


class GlassBoxRagSection(BaseModel):
    """Stage B: Historical RAG retrieval provenance."""

    executed: bool = False
    rag_status: Literal[
        "executed_matches",
        "executed_no_matches",
        "not_executed",
        "disabled",
        "unavailable",
    ] = "not_executed"
    status_detail: str | None = None
    vector_corpus_count: int | None = None
    retrieval_service: str | None = None
    similar_cases_count: int = 0
    precedents: list[GlassBoxRagPrecedent] = Field(default_factory=list)
    retrieved_at: datetime | None = None


class GlassBoxPolicySection(BaseModel):
    """Stage C: Deterministic policy evaluation & priority."""

    executed: bool = False
    applied_rule_ids: list[str] = Field(default_factory=list)
    rule_explanations: list[str] = Field(default_factory=list)
    category_master_id: str | None = None
    is_sensitive: bool = False
    requires_human_review: bool = False
    human_review_reason: str | None = None
    priority_score: int | None = None
    priority_band: str | None = None
    priority_explanation: str | None = None


class GlassBoxDecisionSection(BaseModel):
    """Stage D: Routing & SLA decision."""

    selected_department: str | None = None
    department_id: str | None = None
    routing_reason: str | None = None
    decision_confidence: str | float | None = None
    decision_timestamp: datetime | None = None
    sla_risk: str | None = None
    sla_explanation: str | None = None


class GlassBoxActionSection(BaseModel):
    """Stage E: Executed actions, escalations, resolution, and webhooks."""

    assignment_result: str | None = None
    escalations: list[dict[str, Any]] = Field(default_factory=list)
    resolution_status: str | None = None
    citizen_confirmation_status: str | None = None
    dispute_reason: str | None = None
    actions: list[ActionLogResponse] = Field(default_factory=list)
    webhook_deliveries: list[WebhookDeliveryResponse] = Field(default_factory=list)


class GlassBoxObservabilitySection(BaseModel):
    """Stage F: Traceability & Langfuse correlation."""

    internal_trace_id: str | None = None
    langfuse_trace_id: str | None = None
    langfuse_trace_url: str | None = None
    langfuse_public_url: str | None = None
    trace_status: str = "Not available"
    action_ids: list[str] = Field(default_factory=list)
    audit_timeline: list[dict[str, Any]] = Field(default_factory=list)


class GlassBoxCaseCardResponse(BaseModel):
    """Complete Glass-Box Explainability Case Card for authorized roles."""

    grievance_id: str
    status: str
    is_sensitive: bool
    identity_hiding_required: bool
    evidence_integrity: list[dict[str, Any]] = Field(default_factory=list)
    intake: GlassBoxIntakeSection
    historical_rag: GlassBoxRagSection
    policy: GlassBoxPolicySection
    decision: GlassBoxDecisionSection
    action: GlassBoxActionSection
    observability: GlassBoxObservabilitySection
