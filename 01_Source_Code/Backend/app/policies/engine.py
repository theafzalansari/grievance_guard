"""Deterministic, LLM-independent policy evaluation engine."""

from __future__ import annotations

from typing import TYPE_CHECKING, Any

from app.policies.schemas import PolicyEvaluationResult, PolicyStatus, ReviewPriority
from app.services.priority_service import PriorityScoringService

if TYPE_CHECKING:
    from app.ai.intake_schemas import GeminiExtractedPayload


_LOCATION_FIELDS: frozenset[str] = frozenset(
    {
        "district",
        "taluka",
        "village",
        "village_or_city",
        "location",
    }
)

_SENSITIVE_EXCLUDED_MISSING_FIELDS: frozenset[str] = _LOCATION_FIELDS | frozenset(
    {
        "address",
        "identity",
        "name",
        "phone",
        "contact",
    }
)


class DeterministicPolicyEngine:
    """Evaluates AI-extracted grievance data against authoritative category master rules."""

    def evaluate(
        self,
        ai_output: GeminiExtractedPayload,
        category_doc: dict[str, Any] | None,
        *,
        category_lookup_failed: bool = False,
        uncertain_sensitivity: bool = False,
        location_required_for_routing: bool | None = None,
        clarify_on_resolvable_low_confidence: bool = False,
    ) -> PolicyEvaluationResult:
        """Apply deterministic governance rules without relying on an LLM."""
        applied_rules: list[str] = []
        policy_reasons: list[str] = []

        # RULE 8 — Policy availability: fail safely if reference data could not be retrieved
        if category_lookup_failed:
            applied_rules.extend(["RULE_8_POLICY_UNAVAILABLE", "RULE_9_HUMAN_OVERSIGHT"])
            policy_reasons.append(
                "Category policy information is currently unavailable, so this grievance must be reviewed by an officer."
            )
            return PolicyEvaluationResult(
                policy_status="blocked_missing_policy",
                requires_human_review=True,
                requires_clarification=False,
                is_sensitive=False,
                identity_hiding_required=False,
                auto_resolution_allowed=False,
                policy_reasons=policy_reasons,
                applied_rules=applied_rules,
                review_priority="high",
                category_id=None,
            )

        # RULE 5 — Unknown or missing category ID must trigger human review
        if not ai_output.suggested_category_id or category_doc is None:
            applied_rules.extend(["RULE_5_UNKNOWN_CATEGORY", "RULE_9_HUMAN_OVERSIGHT"])
            policy_reasons.append(
                "A verified grievance category could not be confirmed automatically; human officer review is required."
            )
            if ai_output.missing_information:
                applied_rules.append("RULE_6_MISSING_INFORMATION")
                policy_reasons.append(
                    "Additional details are missing and should be confirmed before routing."
                )
            return PolicyEvaluationResult(
                policy_status="requires_review",
                requires_human_review=True,
                requires_clarification=False,
                is_sensitive=False,
                identity_hiding_required=False,
                auto_resolution_allowed=False,
                policy_reasons=policy_reasons,
                applied_rules=applied_rules,
                review_priority="elevated",
                category_id=None,
            )

        # Authoritative flags from grievance_categories (single source of truth)
        cat_id = str(category_doc["category_id"])
        raw_sensitive = category_doc.get("sensitive")
        sensitivity_missing_in_master = raw_sensitive is None
        is_sensitive = bool(raw_sensitive) if raw_sensitive is not None else False
        identity_hiding_required = bool(category_doc.get("identity_hiding", False))
        auto_resolution_allowed = bool(category_doc.get("auto_resolution_allowed", False))
        default_priority = str(category_doc.get("default_priority", "MEDIUM")).upper()

        effective_uncertain_sensitivity = (
            uncertain_sensitivity or sensitivity_missing_in_master
        )
        requires_human_review = False
        requires_clarification = False

        # RULE 7 — Conflicting information: genuine category/department mismatch triggers human review
        ai_cat_name = (ai_output.suggested_category_name or "").strip()
        ai_dept_id = (ai_output.suggested_department_id or "").strip()
        ai_dept_name = (ai_output.suggested_department_name or "").strip()
        master_cat_name = str(category_doc.get("category", "")).strip()
        master_dept_id = str(category_doc.get("responsible_department_id", "")).strip()
        master_dept_name = str(category_doc.get("responsible_department", "")).strip()

        has_metadata_conflict = (
            (bool(ai_cat_name) and ai_cat_name.lower() != master_cat_name.lower())
            or (bool(ai_dept_id) and ai_dept_id != master_dept_id)
            or (
                bool(ai_dept_name)
                and bool(master_dept_name)
                and ai_dept_name.lower() != master_dept_name.lower()
            )
        )
        if has_metadata_conflict:
            requires_human_review = True
            auto_resolution_allowed = False
            applied_rules.append("RULE_7_CONFLICTING_METADATA")
            policy_reasons.append(
                "Conflicting category or department metadata was detected and aligned with the official directory; officer review is required."
            )

        # RULE 1 — Sensitive grievance: human review mandatory, auto-resolution prohibited
        if is_sensitive:
            requires_human_review = True
            auto_resolution_allowed = False
            applied_rules.append("RULE_1_SENSITIVE_GRIEVANCE")
            policy_reasons.append(
                "This grievance involves a sensitive category and must be reviewed by an authorized officer."
            )

        # Uncertain sensitivity: fail safely with mandatory human review
        if effective_uncertain_sensitivity and not is_sensitive:
            requires_human_review = True
            auto_resolution_allowed = False
            applied_rules.append("RULE_10_UNCERTAIN_SENSITIVITY")
            policy_reasons.append(
                "Potential sensitivity could not be ruled out automatically; human officer review is mandatory."
            )

        # RULE 2 — Identity protection
        if identity_hiding_required:
            requires_human_review = True
            auto_resolution_allowed = False
            applied_rules.append("RULE_2_IDENTITY_PROTECTION")
            policy_reasons.append(
                "Identity protection applies to this category; personal details are restricted from public records."
            )

        # RULE 3 — Automatic resolution prohibited
        if not auto_resolution_allowed:
            requires_human_review = True
            applied_rules.append("RULE_3_AUTO_RESOLUTION_PROHIBITED")
            policy_reasons.append(
                "Automated closure is not permitted for this category; officer verification is required."
            )

        # RULE 6 — Missing important information (supports clarification for ordinary complaints,
        # never triggers human review on its own, and never forces location/identity on sensitive cases)
        protected_case = (
            is_sensitive or identity_hiding_required or effective_uncertain_sensitivity
        )
        if protected_case:
            relevant_missing: list[str] = []
            has_missing_required_location = False
        elif location_required_for_routing is False:
            relevant_missing = [
                item
                for item in ai_output.missing_information
                if item.strip().lower() not in _LOCATION_FIELDS
            ]
            has_missing_required_location = False
        else:
            relevant_missing = list(ai_output.missing_information)
            has_missing_required_location = bool(location_required_for_routing) and (
                not ai_output.district
                and not ai_output.taluka
                and not ai_output.village_or_city
            )

        # RULE 4 — Low confidence AI extraction
        has_resolvable_ambiguity = bool(relevant_missing or ai_output.clarification_questions)
        if ai_output.confidence == "low":
            applied_rules.append("RULE_4_LOW_CONFIDENCE")
            if (
                clarify_on_resolvable_low_confidence
                and has_resolvable_ambiguity
                and not protected_case
                and not requires_human_review
                and auto_resolution_allowed
            ):
                requires_clarification = True
                policy_reasons.append(
                    "Additional details from the citizen are needed to confirm classification before routing."
                )
            else:
                requires_human_review = True
                policy_reasons.append(
                    "The automated classification has low confidence and requires human confirmation."
                )

        if (relevant_missing or has_missing_required_location) and not protected_case:
            requires_clarification = True
            applied_rules.append("RULE_6_MISSING_INFORMATION")
            policy_reasons.append(
                "Some details were not stated and should be clarified before routing."
            )

        # RULE 9 — Human oversight baseline
        if requires_human_review:
            applied_rules.append("RULE_9_HUMAN_OVERSIGHT")

        # Determine review priority
        review_priority: ReviewPriority
        if is_sensitive or effective_uncertain_sensitivity or default_priority == "CRITICAL":
            review_priority = "critical"
        elif default_priority == "HIGH" or not auto_resolution_allowed:
            review_priority = "high"
        elif requires_human_review:
            review_priority = "elevated"
        else:
            review_priority = "standard"

        policy_status: PolicyStatus = (
            "requires_review" if requires_human_review else "permitted_for_routing"
        )

        if not policy_reasons:
            policy_reasons.append(
                "Standard routing criteria met; citizen confirmation is still required before submission."
            )

        priority_eval = PriorityScoringService().evaluate(
            severity=getattr(ai_output, "severity", None),
            urgency=getattr(ai_output, "urgency", None),
            affected_population=getattr(ai_output, "affected_population", None),
        )
        applied_rules.append("RULE_10_HOLISTIC_PRIORITY")

        return PolicyEvaluationResult(
            policy_status=policy_status,
            requires_human_review=requires_human_review,
            requires_clarification=requires_clarification,
            is_sensitive=is_sensitive,
            identity_hiding_required=identity_hiding_required,
            auto_resolution_allowed=auto_resolution_allowed,
            policy_reasons=policy_reasons,
            applied_rules=applied_rules,
            review_priority=review_priority,
            category_id=cat_id,
            priority_score=priority_eval.priority_score,
            priority_band=priority_eval.priority_band,
            priority_explanation=priority_eval.model_dump(mode="json"),
        )
