"""Conditional routing edges for the GrievanceGuard LangGraph workflow."""

from __future__ import annotations

from typing import Literal

from app.workflows.state import GrievanceGraphState


def route_after_relevance(
    state: GrievanceGraphState,
) -> Literal[
    "prepare_classification_data",
    "handle_irrelevant_input",
    "handle_unclear_input",
]:
    """Route based on pre-classification relevance assessment."""
    status = state.get("relevance_status", "relevant")
    if status == "irrelevant":
        return "handle_irrelevant_input"
    if status == "unclear":
        return "handle_unclear_input"
    return "prepare_classification_data"


def route_after_classification(
    state: GrievanceGraphState,
) -> Literal["identify_department", "handle_classification_fallback"]:
    """Branch to authoritative routing on success or safe fallback on LLM failure."""
    if state.get("classification_status") == "succeeded" and state.get("ai_payload") is not None:
        return "identify_department"
    return "handle_classification_fallback"


def route_after_policy_check(
    state: GrievanceGraphState,
) -> Literal[
    "flag_human_review",
    "request_clarification",
    "prepare_standard_routing",
]:
    """Route to human review, citizen clarification, or standard routing independently."""
    policy_result = state.get("policy_evaluation")
    if policy_result is None:
        return "flag_human_review"

    if (
        policy_result.is_sensitive
        or policy_result.identity_hiding_required
        or bool(state.get("uncertain_sensitivity", False))
        or bool(state.get("requires_human_review", False))
        or policy_result.requires_human_review
        or policy_result.policy_status != "permitted_for_routing"
    ):
        return "flag_human_review"

    if bool(state.get("requires_clarification", False)) or policy_result.requires_clarification:
        return "request_clarification"

    return "prepare_standard_routing"
