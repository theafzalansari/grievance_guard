"""Policy guard agent wrapping DeterministicPolicyEngine and enforcing safety invariants."""

from __future__ import annotations

import re
from typing import Any, Literal

from app.ai.intake_schemas import GeminiExtractedPayload
from app.policies.engine import DeterministicPolicyEngine
from app.policies.schemas import PolicyEvaluationResult

RoutingDecision = Literal[
    "sensitive_human_review",
    "mandatory_human_review",
    "clarification_needed",
    "standard_department_routing",
    "fallback_human_review",
    "rejected_irrelevant",
]
RecommendedStatus = Literal["submitted", "triaged", "in_review", "escalated"]

_PII_QUESTION_RE = re.compile(
    r"\b(phone|mobile|whatsapp|contact\s*number|email|aadhaar|pan|id\s*number|ration\s*card\s*number|"
    r"identity|home\s*address|exact\s*address|gps|coordinates|your\s*name)\b",
    re.IGNORECASE,
)

_LOCATION_QUESTION_RE = re.compile(
    r"\b(district|taluka|village|city|ward|locality|location|address|where\s+is)\b",
    re.IGNORECASE,
)

_LOCATION_FIELDS: frozenset[str] = frozenset(
    {"district", "taluka", "village", "village_or_city", "location"}
)


class PolicyGuardAgent:
    """Evaluates deterministic rules, separates clarification from review, and enforces safety."""

    def __init__(self, policy_engine: DeterministicPolicyEngine | None = None) -> None:
        self._engine = policy_engine or DeterministicPolicyEngine()

    def evaluate(
        self,
        *,
        ai_output: GeminiExtractedPayload,
        matched_category_doc: dict[str, Any] | None,
        category_lookup_failed: bool,
        uncertain_sensitivity: bool = False,
        location_required_for_routing: bool = False,
    ) -> PolicyEvaluationResult:
        """Delegate policy evaluation to DeterministicPolicyEngine with workflow context."""
        return self._engine.evaluate(
            ai_output,
            matched_category_doc,
            category_lookup_failed=category_lookup_failed,
            uncertain_sensitivity=uncertain_sensitivity,
            location_required_for_routing=location_required_for_routing,
            clarify_on_resolvable_low_confidence=True,
        )

    @staticmethod
    def decide_routing(
        policy_result: PolicyEvaluationResult,
    ) -> tuple[RoutingDecision, RecommendedStatus, bool, bool, bool]:
        """Return `(routing_decision, recommended_status, requires_human_review, auto_resolution_allowed, requires_clarification)`.

        Human review and clarification are kept independent:
        - Sensitive / uncertain sensitivity -> mandatory human review, never auto-closed, no forced clarification.
        - Unknown category / conflicting metadata / unavailable policy / unresolved low confidence -> human review.
        - Ordinary missing info or citizen-resolvable low confidence -> clarification only.
        """
        uncertain_sensitivity = "RULE_10_UNCERTAIN_SENSITIVITY" in policy_result.applied_rules

        if policy_result.is_sensitive or uncertain_sensitivity:
            status: RecommendedStatus = (
                "escalated" if policy_result.review_priority == "critical" else "in_review"
            )
            return ("sensitive_human_review", status, True, False, False)

        if (
            policy_result.requires_human_review
            or policy_result.identity_hiding_required
            or policy_result.policy_status != "permitted_for_routing"
        ):
            return ("mandatory_human_review", "in_review", True, False, False)

        if policy_result.requires_clarification:
            return ("clarification_needed", "submitted", False, False, True)

        return (
            "standard_department_routing",
            "triaged",
            False,
            bool(policy_result.auto_resolution_allowed),
            False,
        )

    @staticmethod
    def build_clarification_questions(
        *,
        ai_output: GeminiExtractedPayload,
        requires_clarification: bool,
        protected_case: bool,
        location_required_for_routing: bool = False,
    ) -> list[str]:
        """Prepare privacy-safe clarification questions; never request identity/location for sensitive cases."""
        if protected_case or not requires_clarification:
            return []

        safe_questions = [
            q.strip()
            for q in ai_output.clarification_questions
            if q.strip()
            and not _PII_QUESTION_RE.search(q)
            and (location_required_for_routing or not _LOCATION_QUESTION_RE.search(q))
        ]
        if safe_questions:
            return safe_questions

        relevant_missing = [
            item
            for item in ai_output.missing_information
            if location_required_for_routing or item.strip().lower() not in _LOCATION_FIELDS
        ]
        if relevant_missing:
            missing_preview = ", ".join(relevant_missing[:4])
            return [
                f"Could you please share additional details regarding: {missing_preview}?"
            ]

        return [
            "Could you please provide a little more detail about the issue so we can route it accurately?"
        ]
