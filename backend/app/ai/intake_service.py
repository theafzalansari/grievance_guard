"""AI-assisted multilingual intake orchestration grounded in MongoDB category master."""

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


class AIIntakeService:
    """Coordinates Gemini extraction and authoritative category/department grounding."""

    def __init__(
        self,
        *,
        gemini_client: GeminiClient,
        reference_repository: ReferenceRepository,
    ) -> None:
        self._gemini = gemini_client
        self._reference_repo = reference_repository

    async def analyze_complaint(self, payload: IntakeAnalyzeRequest) -> IntakeAnalyzeResponse:
        """Analyze citizen text with Gemini without persisting any grievance record."""
        categories, _ = await self._reference_repo.list_categories(page=1, page_size=100)
        if not categories:
            raise RuntimeError("Grievance category master is empty.")

        category_by_id: dict[str, dict[str, Any]] = {
            cat["category_id"]: cat for cat in categories
        }

        prompt = build_intake_prompt(
            complaint_text=payload.text,
            language_hint=payload.language,
            categories=categories,
        )
        ai_output = await self._gemini.generate_structured_intake(prompt)

        # Ground category and department strictly against MongoDB category master
        matched_category = (
            category_by_id.get(ai_output.suggested_category_id)
            if ai_output.suggested_category_id
            else None
        )

        missing_info = list(ai_output.missing_information)
        confidence = ai_output.confidence

        if matched_category is not None:
            resolved_cat_id: str | None = matched_category["category_id"]
            resolved_cat_name: str | None = matched_category["category"]
            resolved_subcat: str | None = matched_category["subcategory"]
            resolved_dept_id: str | None = matched_category["responsible_department_id"]
            resolved_dept_name: str | None = matched_category["responsible_department"]
            is_sensitive = bool(matched_category.get("sensitive", False))
            identity_hiding = bool(matched_category.get("identity_hiding", False))
            auto_resolution_allowed = bool(
                matched_category.get("auto_resolution_allowed", False)
            )

            # Verify department exists in department_directory if available
            dept_doc = await self._reference_repo.get_department_by_id(resolved_dept_id)
            if dept_doc is not None:
                resolved_dept_name = dept_doc["department_name"]
        else:
            resolved_cat_id = None
            resolved_cat_name = None
            resolved_subcat = None
            resolved_dept_id = None
            resolved_dept_name = None
            is_sensitive = False
            identity_hiding = False
            auto_resolution_allowed = False
            confidence = "low"
            if "category" not in missing_info:
                missing_info.append("category")

        requires_human_review = (
            is_sensitive
            or identity_hiding
            or not auto_resolution_allowed
            or confidence == "low"
            or resolved_cat_id is None
        )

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
            requires_human_review=requires_human_review,
            is_sensitive_category=is_sensitive,
            identity_hiding_required=identity_hiding,
        )
