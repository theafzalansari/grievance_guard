"""Authoritative category-to-department grounding without inventing contacts."""

from __future__ import annotations

import logging
from dataclasses import dataclass
from typing import Any

from app.agents.contracts import sanitize_department_doc
from app.ai.intake_schemas import GeminiExtractedPayload
from app.database.reference_repository import ReferenceRepository

logger = logging.getLogger(__name__)


@dataclass(frozen=True)
class DepartmentRoutingResolution:
    """Authoritative category and department resolution derived from master collections."""

    matched_category_doc: dict[str, Any] | None
    matched_department_doc: dict[str, Any] | None
    category_id: str | None
    category_name: str | None
    subcategory: str | None
    department_id: str | None
    assigned_department: str | None
    sla_days: int | None
    default_priority: str | None
    location_required_for_routing: bool = False


def _compute_location_required(
    category_doc: dict[str, Any],
    department_doc: dict[str, Any] | None,
) -> bool:
    """Location is never forced on sensitive cases or District-wide departments."""
    if category_doc.get("sensitive") or category_doc.get("identity_hiding"):
        return False
    if department_doc is None:
        return False
    jurisdiction = str(department_doc.get("jurisdiction_type", "")).strip().lower()
    if not jurisdiction or jurisdiction == "district-wide":
        return False
    return True


async def resolve_authoritative_routing(
    *,
    ai_output: GeminiExtractedPayload,
    categories: list[dict[str, Any]],
    reference_repository: ReferenceRepository,
    category_lookup_failed: bool,
) -> DepartmentRoutingResolution:
    """Ground AI suggestions strictly against grievance_categories and department_directory."""
    if category_lookup_failed or not ai_output.suggested_category_id:
        return DepartmentRoutingResolution(
            matched_category_doc=None,
            matched_department_doc=None,
            category_id=None,
            category_name=None,
            subcategory=None,
            department_id=None,
            assigned_department=None,
            sla_days=None,
            default_priority=None,
            location_required_for_routing=False,
        )

    category_by_id = {
        str(cat["category_id"]): cat
        for cat in categories
        if "category_id" in cat
    }
    matched_category = category_by_id.get(ai_output.suggested_category_id)
    if matched_category is None:
        return DepartmentRoutingResolution(
            matched_category_doc=None,
            matched_department_doc=None,
            category_id=None,
            category_name=None,
            subcategory=None,
            department_id=None,
            assigned_department=None,
            sla_days=None,
            default_priority=None,
            location_required_for_routing=False,
        )

    resolved_cat_id = str(matched_category["category_id"])
    resolved_cat_name = str(matched_category["category"])
    resolved_subcat = matched_category.get("subcategory")
    resolved_dept_id = str(matched_category["responsible_department_id"])
    resolved_dept_name = str(matched_category["responsible_department"])
    sla_days = (
        int(matched_category["sla_days"])
        if matched_category.get("sla_days") is not None
        else None
    )
    default_priority = (
        str(matched_category["default_priority"])
        if matched_category.get("default_priority") is not None
        else None
    )

    safe_dept_doc: dict[str, Any] | None = None
    try:
        raw_dept_doc = await reference_repository.get_department_by_id(resolved_dept_id)
        safe_dept_doc = sanitize_department_doc(raw_dept_doc)
        if safe_dept_doc is not None and safe_dept_doc.get("department_name"):
            resolved_dept_name = str(safe_dept_doc["department_name"])
    except Exception as exc:
        logger.warning("Department lookup fallback used: %s", type(exc).__name__)

    return DepartmentRoutingResolution(
        matched_category_doc=matched_category,
        matched_department_doc=safe_dept_doc,
        category_id=resolved_cat_id,
        category_name=resolved_cat_name,
        subcategory=str(resolved_subcat) if resolved_subcat is not None else None,
        department_id=resolved_dept_id,
        assigned_department=resolved_dept_name,
        sla_days=sla_days,
        default_priority=default_priority,
        location_required_for_routing=_compute_location_required(
            matched_category, safe_dept_doc
        ),
    )
