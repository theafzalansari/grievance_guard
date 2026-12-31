"""LangGraph state definition and structured workflow output schemas."""

from __future__ import annotations

import operator
from typing import Annotated, Any, Literal, TypedDict

from pydantic import BaseModel, Field

from app.agents.contracts import AdvisoryPrecedentSummary, RetrievedPrecedent
from app.agents.policy_guard import RecommendedStatus, RoutingDecision
from app.agents.relevance_validator import RelevanceStatus
from app.ai.intake_schemas import (
    ConfidenceLevel,
    ExtractedGrievanceFields,
    GeminiExtractedPayload,
    IntakeAnalyzeResponse,
)
from app.models.grievance import GrievanceLanguage
from app.policies.schemas import PolicyEvaluationResult

IntakeChannel = Literal["web", "voice_transcript", "api"]
RagStatus = Literal["skipped", "ok", "unavailable", "error"]
ClassificationStatus = Literal["pending", "succeeded", "failed", "skipped"]


class GrievanceWorkflowResult(BaseModel):
    """Structured final result produced by the GrievanceGuard LangGraph workflow."""

    success: bool
    grievance_id: str | None = None
    original_text: str
    relevance_status: RelevanceStatus = "relevant"
    detected_language: GrievanceLanguage | None = None
    summary: str = ""
    extracted_fields: ExtractedGrievanceFields
    relevant_entities: list[str] = Field(default_factory=list)
    missing_information: list[str] = Field(default_factory=list)
    requires_clarification: bool = False
    clarification_questions: list[str] = Field(default_factory=list)
    confidence: ConfidenceLevel = "low"
    explanation: str = ""
    requires_human_review: bool = True
    is_sensitive_category: bool = False
    identity_hiding_required: bool = False
    auto_resolution_allowed: bool = False
    sla_days: int | None = None
    routing_decision: RoutingDecision
    recommended_status: RecommendedStatus
    policy_evaluation: PolicyEvaluationResult | None = None
    rag_enabled: bool = False
    rag_status: RagStatus = "skipped"
    retrieved_precedents: list[AdvisoryPrecedentSummary] = Field(default_factory=list)
    error: str | None = None
    error_type: str | None = None
    execution_trace: list[str] = Field(default_factory=list)
    warnings: list[str] = Field(default_factory=list)
    trace_id: str | None = None

    def to_intake_analyze_response(
        self,
        *,
        analysis_token: str | None = None,
    ) -> IntakeAnalyzeResponse:
        """Convert a relevant or unclear workflow result into IntakeAnalyzeResponse."""
        if not self.success or self.relevance_status == "irrelevant":
            raise ValueError(
                "Cannot convert a failed or irrelevant workflow result into IntakeAnalyzeResponse."
            )
        if self.relevance_status == "relevant" and self.policy_evaluation is None:
            raise ValueError(
                "Cannot convert an incomplete relevant workflow result into IntakeAnalyzeResponse."
            )

        extracted = self.extracted_fields
        if self.relevance_status == "unclear" and not extracted.description:
            extracted = extracted.model_copy(
                update={"description": self.original_text[:5000]}
            )

        return IntakeAnalyzeResponse(
            success=True,
            original_text=self.original_text,
            relevance_status=self.relevance_status,
            detected_language=self.detected_language,
            summary=self.summary or self.explanation,
            extracted_fields=extracted,
            relevant_entities=self.relevant_entities,
            missing_information=self.missing_information,
            requires_clarification=self.requires_clarification,
            clarification_questions=self.clarification_questions,
            confidence=self.confidence,
            explanation=self.explanation,
            requires_human_review=self.requires_human_review,
            is_sensitive_category=self.is_sensitive_category,
            identity_hiding_required=self.identity_hiding_required,
            routing_decision=self.routing_decision,
            recommended_status=self.recommended_status,
            analysis_token=analysis_token,
            policy_evaluation=self.policy_evaluation,
            trace_id=getattr(self, "trace_id", None),
        )


class GrievanceGraphState(TypedDict, total=False):
    """Shared typed state passed across LangGraph nodes."""

    # Input metadata (immutable after intake)
    grievance_id: str | None
    raw_text: str
    language_hint: GrievanceLanguage | None
    channel: IntakeChannel

    # Normalization & pre-classification relevance validation
    normalized_text: str
    relevance_status: RelevanceStatus
    relevance_reason: str | None

    # Authoritative catalog context
    categories_catalog: list[dict[str, Any]]
    category_lookup_failed: bool

    # Optional RAG extension seam
    rag_enabled: bool
    rag_status: RagStatus
    rag_error: str | None
    retrieved_precedents: list[RetrievedPrecedent]

    # LLM classification state
    classification_status: ClassificationStatus
    classification_error: str | None
    classification_error_type: str | None
    classification_exception: Exception | None
    ai_payload: GeminiExtractedPayload | None
    detected_language: GrievanceLanguage | None
    confidence: ConfidenceLevel

    # Authoritative category & department grounding
    matched_category_doc: dict[str, Any] | None
    matched_department_doc: dict[str, Any] | None
    category_id: str | None
    category_name: str | None
    subcategory: str | None
    department_id: str | None
    assigned_department: str | None
    sla_days: int | None
    default_priority: str | None
    location_required_for_routing: bool
    missing_information: list[str]

    # Separate clarification vs human review & safety decisions
    policy_evaluation: PolicyEvaluationResult | None
    uncertain_sensitivity: bool
    is_sensitive: bool
    identity_hiding_required: bool
    requires_clarification: bool
    clarification_questions: list[str]
    requires_human_review: bool
    auto_resolution_allowed: bool
    routing_decision: RoutingDecision
    recommended_status: RecommendedStatus

    # Observability & final structured output
    execution_trace: Annotated[list[str], operator.add]
    warnings: Annotated[list[str], operator.add]
    workflow_result: GrievanceWorkflowResult | None
