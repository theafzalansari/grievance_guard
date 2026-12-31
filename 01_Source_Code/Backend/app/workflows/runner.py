"""High-level async runner for the GrievanceGuard LangGraph workflow."""

from __future__ import annotations

from app.agents.contracts import PrecedentRetrieverProtocol
from app.agents.observability import extract_current_trace_id, observe_safe_step, update_safe_observation
from app.ai.gemini_client import GeminiClient
from app.database.reference_repository import ReferenceRepository
from app.models.grievance import GrievanceLanguage
from app.policies.engine import DeterministicPolicyEngine
from app.workflows.grievance_graph import build_grievance_workflow
from app.workflows.state import GrievanceGraphState, GrievanceWorkflowResult, IntakeChannel


class GrievanceWorkflowRunner:
    """Executes the compiled GrievanceGuard LangGraph workflow with typed outputs."""

    def __init__(
        self,
        *,
        gemini_client: GeminiClient,
        reference_repository: ReferenceRepository,
        policy_engine: DeterministicPolicyEngine | None = None,
        precedent_retriever: PrecedentRetrieverProtocol | None = None,
    ) -> None:
        self.model_name = getattr(gemini_client, "model_name", None)
        self._graph = build_grievance_workflow(
            gemini_client=gemini_client,
            reference_repository=reference_repository,
            policy_engine=policy_engine,
            precedent_retriever=precedent_retriever,
        )

    async def run(
        self,
        *,
        text: str,
        language: GrievanceLanguage | None = None,
        grievance_id: str | None = None,
        channel: IntakeChannel = "api",
        fallback_on_classification_error: bool = False,
    ) -> GrievanceWorkflowResult:
        """Run the triage workflow and return a structured GrievanceWorkflowResult.

        By default (`fallback_on_classification_error=False`), typed `GeminiClientError`
        failures are re-raised so callers never mistake an LLM outage for success.
        When `fallback_on_classification_error=True`, returns the safe fallback result
        with `success=False`, `requires_human_review=True`, and sanitized messaging.
        """
        initial_state: GrievanceGraphState = {
            "grievance_id": grievance_id,
            "raw_text": text,
            "language_hint": language,
            "channel": channel,
            "execution_trace": [],
            "warnings": [],
        }

        with observe_safe_step(
            name="grievance_intake_workflow",
            as_type="chain",
            metadata={
                "channel": channel,
                "language_hint": language,
                "fallback_mode": fallback_on_classification_error,
            },
        ) as lf_client:
            final_state: GrievanceGraphState = await self._graph.ainvoke(initial_state)

            exc = final_state.get("classification_exception")
            if exc is not None and not fallback_on_classification_error:
                update_safe_observation(
                    lf_client,
                    metadata={
                        "success": False,
                        "relevance_status": final_state.get("relevance_status"),
                        "rag_enabled": final_state.get("rag_enabled"),
                        "rag_status": final_state.get("rag_status"),
                        "classification_status": final_state.get("classification_status"),
                        "error_type": type(exc).__name__,
                    },
                    level="ERROR",
                )
                raise exc

            result = final_state.get("workflow_result")
            if result is None:
                raise RuntimeError("Workflow completed without producing a workflow_result.")
            result_trace_id = extract_current_trace_id(lf_client)
            if result_trace_id:
                object.__setattr__(result, "trace_id", result_trace_id)

            update_safe_observation(
                lf_client,
                metadata={
                    "success": result.success,
                    "relevance_status": result.relevance_status,
                    "detected_language": result.detected_language,
                    "rag_enabled": result.rag_enabled,
                    "rag_status": result.rag_status,
                    "precedent_count": len(result.retrieved_precedents),
                    "category_id": result.extracted_fields.category_id,
                    "department_id": result.extracted_fields.department_id,
                    "confidence": result.confidence,
                    "requires_human_review": result.requires_human_review,
                    "requires_clarification": result.requires_clarification,
                    "is_sensitive_category": result.is_sensitive_category,
                    "identity_hiding_required": result.identity_hiding_required,
                    "auto_resolution_allowed": result.auto_resolution_allowed,
                    "routing_decision": result.routing_decision,
                    "recommended_status": result.recommended_status,
                    "policy_status": (
                        result.policy_evaluation.policy_status
                        if result.policy_evaluation is not None
                        else None
                    ),
                    "applied_rules": (
                        result.policy_evaluation.applied_rules
                        if result.policy_evaluation is not None
                        else []
                    ),
                    "error_type": result.error_type,
                    "execution_trace": result.execution_trace,
                },
                level="WARNING" if not result.success else "DEFAULT",
            )
            return result
