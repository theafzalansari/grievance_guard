"""Deterministic, LLM-independent policy evaluation engine."""

from __future__ import annotations

from typing import TYPE_CHECKING, Any

from app.policies.schemas import PolicyEvaluationResult, PolicyStatus, ReviewPriority

if TYPE_CHECKING:
    from app.ai.intake_schemas import GeminiExtractedPayload


class DeterministicPolicyEngine:
    """Evaluates AI-extracted grievance data against authoritative category master rules."""

    def evaluate(
        self,
        ai_output: GeminiExtractedPayload,
        category_doc: dict[str, Any] | None,
        *,
        category_lookup_failed: bool = False,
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
        is_sensitive = bool(category_doc.get("sensitive", False))
        identity_hiding_required = bool(category_doc.get("identity_hiding", False))
        auto_resolution_allowed = bool(category_doc.get("auto_resolution_allowed", False))
        default_priority = str(category_doc.get("default_priority", "MEDIUM")).upper()

        requires_human_review = False

        # RULE 7 — Conflicting information: category master overrides AI metadata
        ai_cat_name = (ai_output.suggested_category_name or "").strip()
        ai_dept_id = (ai_output.suggested_department_id or "").strip()
        master_cat_name = str(category_doc.get("category", "")).strip()
        master_dept_id = str(category_doc.get("responsible_department_id", "")).strip()

        if (ai_cat_name and ai_cat_name.lower() != master_cat_name.lower()) or (
            ai_dept_id and ai_dept_id != master_dept_id
        ):
            applied_rules.append("RULE_7_CONFLICTING_METADATA")
            policy_reasons.append(
                "Department and category details were aligned with the official category directory."
            )

        # RULE 1 — Sensitive grievance: human review mandatory, auto-resolution prohibited
        if is_sensitive:
            requires_human_review = True
            auto_resolution_allowed = False
            applied_rules.append("RULE_1_SENSITIVE_GRIEVANCE")
            policy_reasons.append(
                "This grievance involves a sensitive category and must be reviewed by an authorized officer."
            )

        # RULE 2 — Identity protection
        if identity_hiding_required:
            requires_human_review = True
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

        # RULE 4 — Low confidence AI extraction
        if ai_output.confidence == "low":
            requires_human_review = True
            applied_rules.append("RULE_4_LOW_CONFIDENCE")
            policy_reasons.append(
                "The automated classification has low confidence and requires human confirmation."
            )

        # RULE 6 — Missing important information
        has_missing_location = (
            not ai_output.district
            or not ai_output.taluka
            or not ai_output.village_or_city
        )
        if ai_output.missing_information or has_missing_location:
            applied_rules.append("RULE_6_MISSING_INFORMATION")
            policy_reasons.append(
                "Some location or context details were not stated and should be verified before submission."
            )

        # RULE 9 — Human oversight baseline
        if requires_human_review:
            applied_rules.append("RULE_9_HUMAN_OVERSIGHT")

        # Determine review priority
        review_priority: ReviewPriority
        if is_sensitive or default_priority == "CRITICAL":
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

        return PolicyEvaluationResult(
            policy_status=policy_status,
            requires_human_review=requires_human_review,
            is_sensitive=is_sensitive,
            identity_hiding_required=identity_hiding_required,
            auto_resolution_allowed=auto_resolution_allowed,
            policy_reasons=policy_reasons,
            applied_rules=applied_rules,
            review_priority=review_priority,
            category_id=cat_id,
        )
