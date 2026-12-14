"""Typed schemas for the deterministic policy evaluation engine."""

from typing import Literal

from pydantic import BaseModel, Field

PolicyStatus = Literal[
    "permitted_for_routing",
    "requires_review",
    "blocked_missing_policy",
]

ReviewPriority = Literal["standard", "elevated", "high", "critical"]


class PolicyEvaluationResult(BaseModel):
    """Structured output of deterministic policy evaluation (LLM-independent)."""

    policy_status: PolicyStatus
    requires_human_review: bool
    requires_clarification: bool = False
    is_sensitive: bool
    identity_hiding_required: bool
    auto_resolution_allowed: bool
    policy_reasons: list[str] = Field(default_factory=list)
    applied_rules: list[str] = Field(default_factory=list)
    review_priority: ReviewPriority = "standard"
    category_id: str | None = None
