"""AI-assisted multilingual intake orchestration with deterministic policy evaluation."""

import logging
from typing import Any

from app.ai.gemini_client import GeminiClient
from app.ai.intake_prompts import build_intake_prompt
from app.ai.intake_schemas import (
    ExtractedGrievanceFields,
    ExtractedLocation,
    IntakeAnalyzeRequest,
    IntakeAnalyzeResponse,
)
from app.database.reference_repository import ReferenceRepository
from app.policies.engine import DeterministicPolicyEngine

logger = logging.getLogger(__name__)


class AIIntakeService:
    """Coordinates Gemini extraction, category grounding, and deterministic policy evaluation."""

    def __init__(
        self,
        *,
        gemini_client: GeminiClient,
        reference_repository: ReferenceRepository,
        policy_engine: DeterministicPolicyEngine | None = None,
    ) -> None:
        self._gemini = gemini_client
        self._reference_repo = reference_repository
        self._policy_engine = policy_engine or DeterministicPolicyEngine()

    async def analyze_complaint(self, payload: IntakeAnalyzeRequest) -> IntakeAnalyzeResponse:
        """Analyze citizen text with Gemini and evaluate deterministic policy rules."""
        category_lookup_failed = False
        categories: list[dict[str, Any]] = []
        try:
            categories, _ = await self._reference_repo.list_categories(page=1, page_size=100)
            if not categories:
                category_lookup_failed = True
        except Exception as exc:
            logger.warning("Failed to retrieve grievance_categories: %s", type(exc).__name__)
            category_lookup_failed = True

        category_by_id: dict[str, dict[str, Any]] = {
            cat["category_id"]: cat for cat in categories
        }

        prompt = build_intake_prompt(
            complaint_text=payload.text,
            language_hint=payload.language,
            categories=categories,
        )
        ai_output = await self._gemini.generate_structured_intake(prompt)

        matched_category = (
            category_by_id.get(ai_output.suggested_category_id)
            if (not category_lookup_failed and ai_output.suggested_category_id)
            else None
        )

        # Evaluate deterministic policy rules independently of Gemini
        policy_result = self._policy_engine.evaluate(
            ai_output,
            matched_category,
            category_lookup_failed=category_lookup_failed,
        )

        missing_info = list(ai_output.missing_information)
        confidence = ai_output.confidence

        if matched_category is not None and not category_lookup_failed:
            resolved_cat_id: str | None = matched_category["category_id"]
            resolved_cat_name: str | None = matched_category["category"]
            resolved_subcat: str | None = matched_category["subcategory"]
            resolved_dept_id: str | None = matched_category["responsible_department_id"]
            resolved_dept_name: str | None = matched_category["responsible_department"]

            try:
                dept_doc = await self._reference_repo.get_department_by_id(resolved_dept_id)
                if dept_doc is not None:
                    resolved_dept_name = dept_doc["department_name"]
            except Exception as exc:
                logger.warning("Department lookup fallback used: %s", type(exc).__name__)
        else:
            resolved_cat_id = None
            resolved_cat_name = None
            resolved_subcat = None
            resolved_dept_id = None
            resolved_dept_name = None
            confidence = "low"
            if "category" not in missing_info:
                missing_info.append("category")

        clean_title = ai_output.suggested_title.strip() or payload.text[:80]
        clean_desc = ai_output.issue_description.strip() or payload.text

        return IntakeAnalyzeResponse(
            success=True,
            original_text=payload.text,
            detected_language=ai_output.detected_language,
            summary=ai_output.complaint_summary.strip(),
            extracted_fields=ExtractedGrievanceFields(
                title=clean_title[:240],
                description=clean_desc[:5000],
                category_id=resolved_cat_id,
                category=resolved_cat_name,
                subcategory=resolved_subcat,
                department_id=resolved_dept_id,
                assigned_department=resolved_dept_name,
                location=ExtractedLocation(
                    district=ai_output.district.strip() if ai_output.district else None,
                    taluka=ai_output.taluka.strip() if ai_output.taluka else None,
                    village_or_city=(
                        ai_output.village_or_city.strip()
                        if ai_output.village_or_city
                        else None
                    ),
                ),
            ),
            relevant_entities=ai_output.relevant_entities,
            missing_information=missing_info,
            clarification_questions=ai_output.clarification_questions,
            confidence=confidence,
            explanation=ai_output.explanation.strip(),
            requires_human_review=policy_result.requires_human_review,
            is_sensitive_category=policy_result.is_sensitive,
            identity_hiding_required=policy_result.identity_hiding_required,
            policy_evaluation=policy_result,
        )
