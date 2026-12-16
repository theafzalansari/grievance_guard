"""LangGraph StateGraph builder for GrievanceGuard grievance triage."""

from __future__ import annotations

from typing import Any

from langgraph.graph import END, START, StateGraph

from app.agents.contracts import PrecedentRetrieverProtocol
from app.ai.gemini_client import GeminiClient
from app.database.reference_repository import ReferenceRepository
from app.policies.engine import DeterministicPolicyEngine
from app.workflows.edges import (
    route_after_classification,
    route_after_policy_check,
    route_after_relevance,
)
from app.workflows.nodes import GrievanceWorkflowNodes, WorkflowDependencies
from app.workflows.state import GrievanceGraphState


def build_grievance_workflow(
    *,
    gemini_client: GeminiClient,
    reference_repository: ReferenceRepository,
    policy_engine: DeterministicPolicyEngine | None = None,
    precedent_retriever: PrecedentRetrieverProtocol | None = None,
) -> Any:
    """Assemble and compile the GrievanceGuard LangGraph triage workflow."""
    nodes = GrievanceWorkflowNodes(
        WorkflowDependencies(
            gemini_client=gemini_client,
            reference_repository=reference_repository,
            policy_engine=policy_engine,
            precedent_retriever=precedent_retriever,
        )
    )

    graph = StateGraph(GrievanceGraphState)

    graph.add_node("receive_grievance", nodes.receive_grievance)
    graph.add_node("validate_relevance", nodes.validate_relevance)
    graph.add_node("handle_irrelevant_input", nodes.handle_irrelevant_input)
    graph.add_node("handle_unclear_input", nodes.handle_unclear_input)
    graph.add_node("prepare_classification_data", nodes.prepare_classification_data)
    graph.add_node("retrieve_precedents", nodes.retrieve_precedents)
    graph.add_node("classify_grievance", nodes.classify_grievance)
    graph.add_node("identify_department", nodes.identify_department)
    graph.add_node(
        "evaluate_policy_and_sensitivity",
        nodes.evaluate_policy_and_sensitivity,
    )
    graph.add_node("flag_human_review", nodes.flag_human_review)
    graph.add_node("request_clarification", nodes.request_clarification)
    graph.add_node("prepare_standard_routing", nodes.prepare_standard_routing)
    graph.add_node("handle_classification_fallback", nodes.handle_classification_fallback)
    graph.add_node("build_workflow_result", nodes.build_workflow_result)

    graph.add_edge(START, "receive_grievance")
    graph.add_edge("receive_grievance", "validate_relevance")

    graph.add_conditional_edges(
        "validate_relevance",
        route_after_relevance,
        {
            "prepare_classification_data": "prepare_classification_data",
            "handle_irrelevant_input": "handle_irrelevant_input",
            "handle_unclear_input": "handle_unclear_input",
        },
    )

    graph.add_edge("prepare_classification_data", "retrieve_precedents")
    graph.add_edge("retrieve_precedents", "classify_grievance")

    graph.add_conditional_edges(
        "classify_grievance",
        route_after_classification,
        {
            "identify_department": "identify_department",
            "handle_classification_fallback": "handle_classification_fallback",
        },
    )

    graph.add_edge("identify_department", "evaluate_policy_and_sensitivity")

    graph.add_conditional_edges(
        "evaluate_policy_and_sensitivity",
        route_after_policy_check,
        {
            "flag_human_review": "flag_human_review",
            "request_clarification": "request_clarification",
            "prepare_standard_routing": "prepare_standard_routing",
        },
    )

    graph.add_edge("handle_irrelevant_input", "build_workflow_result")
    graph.add_edge("handle_unclear_input", "build_workflow_result")
    graph.add_edge("flag_human_review", "build_workflow_result")
    graph.add_edge("request_clarification", "build_workflow_result")
    graph.add_edge("prepare_standard_routing", "build_workflow_result")
    graph.add_edge("handle_classification_fallback", "build_workflow_result")
    graph.add_edge("build_workflow_result", END)

    return graph.compile()
