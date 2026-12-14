"""High-level async runner for the GrievanceGuard LangGraph workflow."""

from __future__ import annotations

from app.agents.contracts import PrecedentRetrieverProtocol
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
        final_state: GrievanceGraphState = await self._graph.ainvoke(initial_state)

        exc = final_state.get("classification_exception")
        if exc is not None and not fallback_on_classification_error:
            raise exc

        result = final_state.get("workflow_result")
        if result is None:
            raise RuntimeError("Workflow completed without producing a workflow_result.")
        return result
