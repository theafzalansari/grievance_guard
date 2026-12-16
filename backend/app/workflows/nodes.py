"""LangGraph node implementations delegating to GrievanceGuard agents and policies."""

from __future__ import annotations

import logging
from dataclasses import dataclass

from app.agents.classification_agent import ClassificationAgent
from app.agents.contracts import (
    NoOpPrecedentRetriever,
    PrecedentRetrieverProtocol,
    RetrievedPrecedent,
    sanitize_precedents,
    to_advisory_precedent_summaries,
)
from app.agents.department_router import resolve_authoritative_routing
from app.agents.intake_normalizer import (
    load_category_catalog,
    validate_and_normalize_intake,
)
from app.agents.observability import observe_safe_step, update_safe_observation
from app.agents.policy_guard import PolicyGuardAgent
from app.agents.relevance_validator import (
    has_sensitivity_indicators,
    validate_relevance,
)
from app.ai.gemini_client import (
    GeminiAuthError,
    GeminiClient,
    GeminiClientError,
    GeminiMalformedResponseError,
    GeminiNotConfiguredError,
    GeminiQuotaError,
    GeminiTimeoutError,
    GeminiUnavailableError,
)
from app.ai.intake_schemas import ExtractedGrievanceFields, ExtractedLocation
from app.database.reference_repository import ReferenceRepository
from app.policies.engine import DeterministicPolicyEngine
from app.policies.schemas import PolicyEvaluationResult
from app.workflows.state import GrievanceGraphState, GrievanceWorkflowResult

logger = logging.getLogger(__name__)


def _safe_citizen_error_message(exc: Exception) -> str:
    """Map technical exceptions to safe citizen-facing messages without leaking internals."""
    if isinstance(exc, GeminiTimeoutError):
        return "AI analysis timed out. An officer will review your grievance."
    if isinstance(exc, GeminiQuotaError):
        return "AI service capacity is temporarily limited. An officer will review your grievance."
    if isinstance(exc, GeminiMalformedResponseError):
        return "Automated classification returned an invalid format. An officer will review your grievance."
    if isinstance(exc, (GeminiNotConfiguredError, GeminiAuthError, GeminiUnavailableError)):
        return "AI analysis is temporarily unavailable. An officer will review your grievance."
    return "Automated classification could not be completed. An officer will review your grievance."


@dataclass
class WorkflowDependencies:
    """Injected collaborators for the GrievanceGuard LangGraph workflow."""

    gemini_client: GeminiClient
    reference_repository: ReferenceRepository
    policy_engine: DeterministicPolicyEngine | None = None
    precedent_retriever: PrecedentRetrieverProtocol | None = None


class GrievanceWorkflowNodes:
    """Independently testable async node callables for the grievance graph."""

    def __init__(self, deps: WorkflowDependencies) -> None:
        self._reference_repo = deps.reference_repository
        self._classifier = ClassificationAgent(deps.gemini_client)
        self._policy_guard = PolicyGuardAgent(deps.policy_engine)
        self._retriever: PrecedentRetrieverProtocol = (
            deps.precedent_retriever or NoOpPrecedentRetriever()
        )

    async def receive_grievance(self, state: GrievanceGraphState) -> dict[str, object]:
        """Validate citizen input and initialize fail-safe governance defaults."""
        raw_text = state["raw_text"]
        language_hint = state.get("language_hint")
        verbatim_text, normalized_text, validated_language = validate_and_normalize_intake(
            raw_text=raw_text,
            language_hint=language_hint,
        )
        return {
            "raw_text": verbatim_text,
            "normalized_text": normalized_text,
            "language_hint": validated_language,
            "relevance_status": "relevant",
            "relevance_reason": None,
            "classification_status": "pending",
            "classification_error": None,
            "classification_error_type": None,
            "classification_exception": None,
            "rag_enabled": not isinstance(self._retriever, NoOpPrecedentRetriever),
            "rag_status": "skipped",
            "rag_error": None,
            "retrieved_precedents": [],
            "uncertain_sensitivity": False,
            "is_sensitive": False,
            "identity_hiding_required": False,
            "requires_clarification": False,
            "clarification_questions": [],
            "requires_human_review": True,
            "auto_resolution_allowed": False,
            "recommended_status": "in_review",
            "execution_trace": ["receive_grievance"],
        }

    async def validate_relevance(self, state: GrievanceGraphState) -> dict[str, object]:
        """Distinguish relevant civic grievances from irrelevant or unclear input."""
        query_text = state.get("normalized_text") or state["raw_text"]
        assessment = validate_relevance(query_text)
        return {
            "relevance_status": assessment.status,
            "relevance_reason": assessment.reason,
            "clarification_questions": list(assessment.clarification_questions),
            "requires_clarification": assessment.status == "unclear",
            "execution_trace": ["validate_relevance"],
        }

    async def handle_irrelevant_input(self, state: GrievanceGraphState) -> dict[str, object]:
        """Stop classification for clearly irrelevant input and prepare a polite retry response."""
        return {
            "classification_status": "skipped",
            "detected_language": state.get("language_hint"),
            "confidence": "low",
            "requires_clarification": False,
            "clarification_questions": [],
            "requires_human_review": False,
            "is_sensitive": False,
            "identity_hiding_required": False,
            "auto_resolution_allowed": False,
            "routing_decision": "rejected_irrelevant",
            "recommended_status": "submitted",
            "execution_trace": ["handle_irrelevant_input"],
        }

    async def handle_unclear_input(self, state: GrievanceGraphState) -> dict[str, object]:
        """Request polite clarification for unclear/insufficient input without rejecting."""
        questions = list(state.get("clarification_questions", []))
        if not questions:
            questions = [
                "Could you please share more details about the civic issue you are experiencing?"
            ]
        return {
            "classification_status": "skipped",
            "detected_language": state.get("language_hint"),
            "confidence": "low",
            "requires_clarification": True,
            "clarification_questions": questions,
            "requires_human_review": False,
            "is_sensitive": False,
            "identity_hiding_required": False,
            "auto_resolution_allowed": False,
            "routing_decision": "clarification_needed",
            "recommended_status": "submitted",
            "execution_trace": ["handle_unclear_input"],
        }

    async def prepare_classification_data(
        self,
        _state: GrievanceGraphState,
    ) -> dict[str, object]:
        """Load authoritative category master definitions for classification and policy checks."""
        categories, lookup_failed = await load_category_catalog(self._reference_repo)
        warnings: list[str] = []
        if lookup_failed:
            warnings.append(
                "Authoritative category directory is temporarily unavailable; officer review will be required."
            )
        return {
            "categories_catalog": categories,
            "category_lookup_failed": lookup_failed,
            "warnings": warnings,
            "execution_trace": ["prepare_classification_data"],
        }

    async def retrieve_precedents(self, state: GrievanceGraphState) -> dict[str, object]:
        """Retrieve optional advisory RAG precedents without blocking on retriever errors."""
        if isinstance(self._retriever, NoOpPrecedentRetriever):
            return {
                "rag_enabled": False,
                "rag_status": "skipped",
                "retrieved_precedents": [],
                "execution_trace": ["retrieve_precedents"],
            }

        query_text = state.get("normalized_text") or state["raw_text"]
        language_hint = state.get("language_hint")
        categories = state.get("categories_catalog", [])
        sensitive_cat_ids = {
            str(cat["category_id"])
            for cat in categories
            if "category_id" in cat and (cat.get("sensitive") or cat.get("identity_hiding"))
        }

        with observe_safe_step(
            name="rag_retrieve_precedents",
            as_type="retriever",
            metadata={"rag_enabled": True, "language_hint": language_hint},
        ) as lf_client:
            try:
                raw_items = (
                    await self._retriever.retrieve(
                        query_text=query_text,
                        language=language_hint,
                        top_k=5,
                    )
                ) or []
                raw_precedents = [
                    item
                    if isinstance(item, RetrievedPrecedent)
                    else RetrievedPrecedent.model_validate(item)
                    for item in raw_items
                ]
                safe_precedents = sanitize_precedents(
                    raw_precedents,
                    sensitive_category_ids=sensitive_cat_ids,
                )
                warnings: list[str] = []
                if len(safe_precedents) < len(raw_precedents):
                    warnings.append(
                        "Sensitive or identity-protected historical records were excluded from advisory context."
                    )
                update_safe_observation(
                    lf_client,
                    metadata={"rag_status": "ok", "precedent_count": len(safe_precedents)},
                )
                return {
                    "rag_enabled": True,
                    "rag_status": "ok",
                    "rag_error": None,
                    "retrieved_precedents": safe_precedents,
                    "warnings": warnings,
                    "execution_trace": ["retrieve_precedents"],
                }
            except Exception as exc:
                logger.warning("RAG precedent retrieval failed: %s", type(exc).__name__)
                update_safe_observation(
                    lf_client,
                    metadata={"rag_status": "error", "error_type": type(exc).__name__},
                    level="WARNING",
                )
                return {
                    "rag_enabled": True,
                    "rag_status": "error",
                    "rag_error": "Precedent retrieval temporarily unavailable.",
                    "retrieved_precedents": [],
                    "warnings": ["Historical precedent lookup was unavailable; continuing without RAG."],
                    "execution_trace": ["retrieve_precedents"],
                }

    async def classify_grievance(self, state: GrievanceGraphState) -> dict[str, object]:
        """Classify grievance into GeminiExtractedPayload, preserving typed errors safely."""
        query_text = state.get("normalized_text") or state["raw_text"]
        categories = state.get("categories_catalog", [])
        precedents: list[RetrievedPrecedent] = state.get("retrieved_precedents", [])
        language_hint = state.get("language_hint")

        with observe_safe_step(
            name="gemini_classify_grievance",
            as_type="generation",
            metadata={
                "language_hint": language_hint,
                "precedent_count": len(precedents),
            },
        ) as lf_client:
            try:
                ai_payload = await self._classifier.classify(
                    complaint_text=query_text,
                    language_hint=language_hint,
                    categories=categories,
                    precedents=precedents,
                )
                update_safe_observation(
                    lf_client,
                    metadata={
                        "classification_status": "succeeded",
                        "detected_language": ai_payload.detected_language,
                        "category_id": ai_payload.suggested_category_id,
                        "department_id": ai_payload.suggested_department_id,
                        "confidence": ai_payload.confidence,
                    },
                )
                return {
                    "classification_status": "succeeded",
                    "classification_error": None,
                    "classification_error_type": None,
                    "classification_exception": None,
                    "ai_payload": ai_payload,
                    "detected_language": ai_payload.detected_language,
                    "confidence": ai_payload.confidence,
                    "missing_information": list(ai_payload.missing_information),
                    "execution_trace": ["classify_grievance"],
                }
            except GeminiClientError as exc:
                safe_msg = _safe_citizen_error_message(exc)
                logger.warning("Gemini classification failed (%s).", type(exc).__name__)
                update_safe_observation(
                    lf_client,
                    metadata={
                        "classification_status": "failed",
                        "error_type": type(exc).__name__,
                    },
                    level="ERROR",
                )
                return {
                    "classification_status": "failed",
                    "classification_error": safe_msg,
                    "classification_error_type": type(exc).__name__,
                    "classification_exception": exc,
                    "ai_payload": None,
                    "detected_language": language_hint,
                    "confidence": "low",
                    "missing_information": [],
                    "warnings": [safe_msg],
                    "execution_trace": ["classify_grievance"],
                }

    async def identify_department(self, state: GrievanceGraphState) -> dict[str, object]:
        """Ground category and department strictly against MongoDB reference masters."""
        ai_payload = state.get("ai_payload")
        if ai_payload is None:
            return {"execution_trace": ["identify_department"]}

        resolution = await resolve_authoritative_routing(
            ai_output=ai_payload,
            categories=state.get("categories_catalog", []),
            reference_repository=self._reference_repo,
            category_lookup_failed=bool(state.get("category_lookup_failed", False)),
        )

        missing_info = list(state.get("missing_information", []))
        confidence = state.get("confidence", ai_payload.confidence)
        if resolution.matched_category_doc is None:
            confidence = "low"
            if "category" not in missing_info:
                missing_info.append("category")

        return {
            "matched_category_doc": resolution.matched_category_doc,
            "matched_department_doc": resolution.matched_department_doc,
            "category_id": resolution.category_id,
            "category_name": resolution.category_name,
            "subcategory": resolution.subcategory,
            "department_id": resolution.department_id,
            "assigned_department": resolution.assigned_department,
            "sla_days": resolution.sla_days,
            "default_priority": resolution.default_priority,
            "location_required_for_routing": resolution.location_required_for_routing,
            "missing_information": missing_info,
            "confidence": confidence,
            "execution_trace": ["identify_department"],
        }

    async def evaluate_policy_and_sensitivity(
        self,
        state: GrievanceGraphState,
    ) -> dict[str, object]:
        """Run deterministic policy engine and separate clarification from human review."""
        ai_payload = state.get("ai_payload")
        if ai_payload is None:
            return {"execution_trace": ["evaluate_policy_and_sensitivity"]}

        matched_category_doc = state.get("matched_category_doc")
        raw_text = state["raw_text"]

        # Uncertain sensitivity if text exhibits safety cues while matched category is not marked sensitive,
        # if category is unknown while safety cues are present, or if category master lacks an explicit flag.
        category_marked_sensitive = bool(
            matched_category_doc.get("sensitive", False) if matched_category_doc else False
        )
        sensitivity_missing_in_doc = (
            matched_category_doc is not None and matched_category_doc.get("sensitive") is None
        )
        text_has_safety_cues = has_sensitivity_indicators(raw_text)
        uncertain_sensitivity = sensitivity_missing_in_doc or (
            not category_marked_sensitive and text_has_safety_cues
        )

        location_required = bool(state.get("location_required_for_routing", False))
        policy_result = self._policy_guard.evaluate(
            ai_output=ai_payload,
            matched_category_doc=matched_category_doc,
            category_lookup_failed=bool(state.get("category_lookup_failed", False)),
            uncertain_sensitivity=uncertain_sensitivity,
            location_required_for_routing=location_required,
        )

        routing_decision, recommended_status, requires_review, auto_res, requires_clarification = (
            self._policy_guard.decide_routing(policy_result)
        )
        protected_case = (
            policy_result.is_sensitive
            or policy_result.identity_hiding_required
            or uncertain_sensitivity
        )
        clarification_questions = self._policy_guard.build_clarification_questions(
            ai_output=ai_payload,
            requires_clarification=requires_clarification,
            protected_case=protected_case,
            location_required_for_routing=location_required,
        )

        return {
            "policy_evaluation": policy_result,
            "uncertain_sensitivity": uncertain_sensitivity,
            "is_sensitive": policy_result.is_sensitive,
            "identity_hiding_required": policy_result.identity_hiding_required,
            "requires_human_review": requires_review,
            "requires_clarification": requires_clarification,
            "clarification_questions": clarification_questions,
            "auto_resolution_allowed": False if protected_case else auto_res,
            "routing_decision": routing_decision,
            "recommended_status": recommended_status,
            "execution_trace": ["evaluate_policy_and_sensitivity"],
        }

    async def flag_human_review(self, state: GrievanceGraphState) -> dict[str, object]:
        """Route sensitive, uncertain, or policy-flagged cases to mandatory human review."""
        policy_result = state["policy_evaluation"]
        assert policy_result is not None
        routing_decision, recommended_status, _, _, _ = self._policy_guard.decide_routing(
            policy_result
        )
        protected_case = (
            policy_result.is_sensitive
            or policy_result.identity_hiding_required
            or bool(state.get("uncertain_sensitivity", False))
        )
        return {
            "requires_human_review": True,
            "requires_clarification": False,
            "clarification_questions": [] if protected_case else list(state.get("clarification_questions", [])),
            "auto_resolution_allowed": False,
            "routing_decision": routing_decision,
            "recommended_status": recommended_status,
            "execution_trace": ["flag_human_review"],
        }

    async def request_clarification(self, state: GrievanceGraphState) -> dict[str, object]:
        """Request citizen clarification for ordinary missing-info or resolvable ambiguity."""
        questions = list(state.get("clarification_questions", []))
        if not questions:
            questions = [
                "Could you share a little more detail about your civic complaint before submission?"
            ]
        return {
            "requires_human_review": False,
            "requires_clarification": True,
            "clarification_questions": questions,
            "auto_resolution_allowed": False,
            "routing_decision": "clarification_needed",
            "recommended_status": "submitted",
            "execution_trace": ["request_clarification"],
        }

    async def prepare_standard_routing(
        self,
        state: GrievanceGraphState,
    ) -> dict[str, object]:
        """Prepare standard department routing when deterministic policy permits it."""
        policy_result = state["policy_evaluation"]
        assert policy_result is not None
        routing_decision, recommended_status, requires_review, auto_res, _ = (
            self._policy_guard.decide_routing(policy_result)
        )
        return {
            "requires_human_review": requires_review,
            "requires_clarification": False,
            "clarification_questions": [],
            "auto_resolution_allowed": auto_res,
            "routing_decision": routing_decision,
            "recommended_status": recommended_status,
            "execution_trace": ["prepare_standard_routing"],
        }

    async def handle_classification_fallback(
        self,
        state: GrievanceGraphState,
    ) -> dict[str, object]:
        """Construct safe human-review fallback when Gemini classification fails."""
        safe_msg = (
            state.get("classification_error")
            or "Automated classification could not be completed. An officer will review your grievance."
        )
        policy_result = PolicyEvaluationResult(
            policy_status="requires_review",
            requires_human_review=True,
            requires_clarification=False,
            is_sensitive=False,
            identity_hiding_required=False,
            auto_resolution_allowed=False,
            policy_reasons=[safe_msg],
            applied_rules=["RULE_9_HUMAN_OVERSIGHT"],
            review_priority="high",
            category_id=None,
        )
        return {
            "policy_evaluation": policy_result,
            "is_sensitive": False,
            "identity_hiding_required": False,
            "requires_human_review": True,
            "requires_clarification": False,
            "clarification_questions": [],
            "auto_resolution_allowed": False,
            "routing_decision": "fallback_human_review",
            "recommended_status": "in_review",
            "confidence": "low",
            "execution_trace": ["handle_classification_fallback"],
        }

    async def build_workflow_result(self, state: GrievanceGraphState) -> dict[str, object]:
        """Assemble the final structured GrievanceWorkflowResult without DB writes."""
        raw_text = state["raw_text"]
        relevance_status = state.get("relevance_status", "relevant")
        classification_status = state.get("classification_status", "pending")
        ai_payload = state.get("ai_payload")
        classified_ok = classification_status == "succeeded" and ai_payload is not None
        workflow_succeeded = classification_status != "failed"
        policy_result = state.get("policy_evaluation")

        if classified_ok and ai_payload is not None:
            clean_title = ai_payload.suggested_title.strip() or raw_text[:80]
            clean_desc = ai_payload.issue_description.strip() or raw_text
            extracted_fields = ExtractedGrievanceFields(
                title=clean_title[:240],
                description=clean_desc[:5000],
                category_id=state.get("category_id"),
                category=state.get("category_name"),
                subcategory=state.get("subcategory"),
                department_id=state.get("department_id"),
                assigned_department=state.get("assigned_department"),
                location=ExtractedLocation(
                    district=ai_payload.district.strip() if ai_payload.district else None,
                    taluka=ai_payload.taluka.strip() if ai_payload.taluka else None,
                    village_or_city=(
                        ai_payload.village_or_city.strip()
                        if ai_payload.village_or_city
                        else None
                    ),
                ),
            )
            summary = ai_payload.complaint_summary.strip()
            relevant_entities = list(ai_payload.relevant_entities)
            explanation = ai_payload.explanation.strip()
        elif relevance_status in {"irrelevant", "unclear"}:
            extracted_fields = ExtractedGrievanceFields(
                title="",
                description="",
                category_id=None,
                category=None,
                subcategory=None,
                department_id=None,
                assigned_department=None,
                location=ExtractedLocation(),
            )
            summary = ""
            relevant_entities = []
            explanation = state.get("relevance_reason") or ""
        else:
            extracted_fields = ExtractedGrievanceFields(
                title=raw_text.strip()[:80],
                description=raw_text.strip()[:5000],
                category_id=None,
                category=None,
                subcategory=None,
                department_id=None,
                assigned_department=None,
                location=ExtractedLocation(),
            )
            summary = ""
            relevant_entities = []
            explanation = (
                state.get("classification_error")
                or "Automated classification could not be completed. An officer will review your grievance."
            )

        trace = [*state.get("execution_trace", []), "build_workflow_result"]
        protected_case = bool(
            state.get("is_sensitive", False)
            or state.get("identity_hiding_required", False)
            or state.get("uncertain_sensitivity", False)
        )
        advisory_precedents = to_advisory_precedent_summaries(
            list(state.get("retrieved_precedents", []))
        )

        result = GrievanceWorkflowResult(
            success=workflow_succeeded,
            grievance_id=state.get("grievance_id"),
            original_text=raw_text,
            relevance_status=relevance_status,
            detected_language=state.get("detected_language"),
            summary=summary,
            extracted_fields=extracted_fields,
            relevant_entities=relevant_entities,
            missing_information=list(state.get("missing_information", [])),
            requires_clarification=(
                False if protected_case else bool(state.get("requires_clarification", False))
            ),
            clarification_questions=(
                [] if protected_case else list(state.get("clarification_questions", []))
            ),
            confidence=state.get("confidence", "low"),
            explanation=explanation,
            requires_human_review=(
                True if protected_case else bool(state.get("requires_human_review", True))
            ),
            is_sensitive_category=bool(state.get("is_sensitive", False)),
            identity_hiding_required=bool(state.get("identity_hiding_required", False)),
            auto_resolution_allowed=(
                False if protected_case else bool(state.get("auto_resolution_allowed", False))
            ),
            sla_days=state.get("sla_days"),
            routing_decision=state.get("routing_decision", "fallback_human_review"),
            recommended_status=state.get("recommended_status", "in_review"),
            policy_evaluation=policy_result,
            rag_enabled=bool(state.get("rag_enabled", False)),
            rag_status=state.get("rag_status", "skipped"),
            retrieved_precedents=advisory_precedents,
            error=state.get("classification_error") if not workflow_succeeded else None,
            error_type=state.get("classification_error_type") if not workflow_succeeded else None,
            execution_trace=trace,
            warnings=list(state.get("warnings", [])),
        )
        return {
            "workflow_result": result,
            "execution_trace": ["build_workflow_result"],
        }
