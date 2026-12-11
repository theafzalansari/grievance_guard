"""Strict validation and type normalization for Phase 1 synthetic datasets."""

from dataclasses import dataclass
from datetime import date, datetime, timezone
from typing import Any

from app.services.dataset_loader import LoadedDataset


class DatasetValidationError(ValueError):
    """Raised when any dataset fails schema, key, type, or policy validation."""

    def __init__(self, dataset_name: str, message: str) -> None:
        self.dataset_name = dataset_name
        super().__init__(f"[{dataset_name}] {message}")


@dataclass(frozen=True)
class ValidatedDatasets:
    """Normalized documents ready for idempotent MongoDB bulk upserts."""

    categories: list[dict[str, Any]]
    departments: list[dict[str, Any]]
    history: list[dict[str, Any]]


def _require_non_empty(dataset_name: str, row_num: int, field: str, value: str) -> str:
    if not value:
        raise DatasetValidationError(
            dataset_name, f"Row {row_num}: required field '{field}' is empty."
        )
    return value


def _parse_bool(dataset_name: str, row_num: int, field: str, value: str) -> bool:
    normalized = value.strip().lower()
    if normalized in {"true", "1", "yes"}:
        return True
    if normalized in {"false", "0", "no"}:
        return False
    raise DatasetValidationError(
        dataset_name, f"Row {row_num}: invalid boolean value '{value}' for '{field}'."
    )


def _parse_positive_int(dataset_name: str, row_num: int, field: str, value: str) -> int:
    try:
        parsed = int(value)
    except ValueError as exc:
        raise DatasetValidationError(
            dataset_name, f"Row {row_num}: invalid integer '{value}' for '{field}'."
        ) from exc
    if parsed < 1:
        raise DatasetValidationError(
            dataset_name, f"Row {row_num}: '{field}' must be >= 1 (got {parsed})."
        )
    return parsed


def _parse_iso_date(
    dataset_name: str,
    row_num: int,
    field: str,
    value: str,
    *,
    required: bool,
) -> datetime | None:
    if not value:
        if required:
            raise DatasetValidationError(
                dataset_name, f"Row {row_num}: required date field '{field}' is empty."
            )
        return None
    try:
        parsed = date.fromisoformat(value)
    except ValueError as exc:
        raise DatasetValidationError(
            dataset_name,
            f"Row {row_num}: invalid ISO date '{value}' for '{field}' (expected YYYY-MM-DD).",
        ) from exc
    return datetime(parsed.year, parsed.month, parsed.day, tzinfo=timezone.utc)


def _optional_str(value: str) -> str | None:
    return value if value else None


def validate_datasets(
    *,
    categories_raw: LoadedDataset,
    departments_raw: LoadedDataset,
    history_raw: LoadedDataset,
) -> ValidatedDatasets:
    """Validate all three datasets, types, primary keys, foreign keys, and policy rules."""
    # 1. Validate department_directory.csv
    departments: list[dict[str, Any]] = []
    department_ids: set[str] = set()
    for idx, row in enumerate(departments_raw.rows, start=2):
        dept_id = _require_non_empty(
            departments_raw.filename, idx, "department_id", row["department_id"]
        )
        if dept_id in department_ids:
            raise DatasetValidationError(
                departments_raw.filename,
                f"Row {idx}: duplicate primary key department_id '{dept_id}'.",
            )
        department_ids.add(dept_id)

        departments.append(
            {
                "department_id": dept_id,
                "department_name": _require_non_empty(
                    departments_raw.filename, idx, "department_name", row["department_name"]
                ),
                "service_scope": _require_non_empty(
                    departments_raw.filename, idx, "service_scope", row["service_scope"]
                ),
                "jurisdiction_type": _require_non_empty(
                    departments_raw.filename, idx, "jurisdiction_type", row["jurisdiction_type"]
                ),
                "jurisdiction_mapping": _require_non_empty(
                    departments_raw.filename,
                    idx,
                    "jurisdiction_mapping",
                    row["jurisdiction_mapping"],
                ),
                "contact_email_demo": _require_non_empty(
                    departments_raw.filename,
                    idx,
                    "contact_email_demo",
                    row["contact_email_demo"],
                ),
                "contact_channel": _require_non_empty(
                    departments_raw.filename, idx, "contact_channel", row["contact_channel"]
                ),
                "mock_webhook_id": _require_non_empty(
                    departments_raw.filename, idx, "mock_webhook_id", row["mock_webhook_id"]
                ),
                "is_real_contact": _parse_bool(
                    departments_raw.filename, idx, "is_real_contact", row["is_real_contact"]
                ),
                "notes": _optional_str(row["notes"]),
            }
        )

    # 2. Validate grievance_category_master.csv
    categories: list[dict[str, Any]] = []
    category_map: dict[str, dict[str, Any]] = {}
    for idx, row in enumerate(categories_raw.rows, start=2):
        cat_id = _require_non_empty(
            categories_raw.filename, idx, "category_id", row["category_id"]
        )
        if cat_id in category_map:
            raise DatasetValidationError(
                categories_raw.filename,
                f"Row {idx}: duplicate primary key category_id '{cat_id}'.",
            )

        resp_dept_id = _require_non_empty(
            categories_raw.filename,
            idx,
            "responsible_department_id",
            row["responsible_department_id"],
        )
        if resp_dept_id not in department_ids:
            raise DatasetValidationError(
                categories_raw.filename,
                f"Row {idx}: responsible_department_id '{resp_dept_id}' not found in department_directory.",
            )

        doc = {
            "category_id": cat_id,
            "category": _require_non_empty(
                categories_raw.filename, idx, "category", row["category"]
            ),
            "subcategory": _require_non_empty(
                categories_raw.filename, idx, "subcategory", row["subcategory"]
            ),
            "responsible_department_id": resp_dept_id,
            "responsible_department": _require_non_empty(
                categories_raw.filename,
                idx,
                "responsible_department",
                row["responsible_department"],
            ),
            "default_assignee": _require_non_empty(
                categories_raw.filename, idx, "default_assignee", row["default_assignee"]
            ),
            "sla_days": _parse_positive_int(
                categories_raw.filename, idx, "sla_days", row["sla_days"]
            ),
            "sensitive": _parse_bool(
                categories_raw.filename, idx, "sensitive", row["sensitive"]
            ),
            "identity_hiding": _parse_bool(
                categories_raw.filename, idx, "identity_hiding", row["identity_hiding"]
            ),
            "default_priority": _require_non_empty(
                categories_raw.filename, idx, "default_priority", row["default_priority"]
            ),
            "auto_resolution_allowed": _parse_bool(
                categories_raw.filename,
                idx,
                "auto_resolution_allowed",
                row["auto_resolution_allowed"],
            ),
            "policy_note": _optional_str(row["policy_note"]),
        }
        category_map[cat_id] = doc
        categories.append(doc)

    # 3. Validate mock_grievance_history.csv
    history: list[dict[str, Any]] = []
    grievance_ids: set[str] = set()
    for idx, row in enumerate(history_raw.rows, start=2):
        grv_id = _require_non_empty(
            history_raw.filename, idx, "grievance_id", row["grievance_id"]
        )
        if grv_id in grievance_ids:
            raise DatasetValidationError(
                history_raw.filename,
                f"Row {idx}: duplicate primary key grievance_id '{grv_id}'.",
            )
        grievance_ids.add(grv_id)

        cat_id = _require_non_empty(
            history_raw.filename, idx, "category_id", row["category_id"]
        )
        if cat_id not in category_map:
            raise DatasetValidationError(
                history_raw.filename,
                f"Row {idx}: category_id '{cat_id}' not found in grievance_category_master.",
            )

        dept_id = _require_non_empty(
            history_raw.filename, idx, "department_id", row["department_id"]
        )
        if dept_id not in department_ids:
            raise DatasetValidationError(
                history_raw.filename,
                f"Row {idx}: department_id '{dept_id}' not found in department_directory.",
            )

        sensitive_flag = _parse_bool(
            history_raw.filename, idx, "sensitive", row["sensitive"]
        )
        identity_hiding_flag = _parse_bool(
            history_raw.filename, idx, "identity_hiding", row["identity_hiding"]
        )

        # Policy validation: category master policy flags remain authoritative
        master_category = category_map[cat_id]
        if master_category["sensitive"] and not sensitive_flag:
            raise DatasetValidationError(
                history_raw.filename,
                f"Row {idx}: grievance '{grv_id}' cannot weaken category '{cat_id}' sensitive policy.",
            )
        if master_category["identity_hiding"] and not identity_hiding_flag:
            raise DatasetValidationError(
                history_raw.filename,
                f"Row {idx}: grievance '{grv_id}' cannot weaken category '{cat_id}' identity_hiding policy.",
            )

        history.append(
            {
                "grievance_id": grv_id,
                "complaint_text": _require_non_empty(
                    history_raw.filename, idx, "complaint_text", row["complaint_text"]
                ),
                "category_id": cat_id,
                "category": _require_non_empty(
                    history_raw.filename, idx, "category", row["category"]
                ),
                "subcategory": _require_non_empty(
                    history_raw.filename, idx, "subcategory", row["subcategory"]
                ),
                "department_id": dept_id,
                "broad_location_taluka": _require_non_empty(
                    history_raw.filename,
                    idx,
                    "broad_location_taluka",
                    row["broad_location_taluka"],
                ),
                "broad_location_locality": _require_non_empty(
                    history_raw.filename,
                    idx,
                    "broad_location_locality",
                    row["broad_location_locality"],
                ),
                "submission_date": _parse_iso_date(
                    history_raw.filename,
                    idx,
                    "submission_date",
                    row["submission_date"],
                    required=True,
                ),
                "resolution_date": _parse_iso_date(
                    history_raw.filename,
                    idx,
                    "resolution_date",
                    row["resolution_date"],
                    required=False,
                ),
                "status": _require_non_empty(
                    history_raw.filename, idx, "status", row["status"]
                ),
                "resolution_text": _optional_str(row["resolution_text"]),
                "citizen_feedback": _optional_str(row["citizen_feedback"]),
                "priority": _require_non_empty(
                    history_raw.filename, idx, "priority", row["priority"]
                ),
                "sla_days": _parse_positive_int(
                    history_raw.filename, idx, "sla_days", row["sla_days"]
                ),
                "sensitive": sensitive_flag,
                "identity_hiding": identity_hiding_flag,
                "resolution_actor": _require_non_empty(
                    history_raw.filename, idx, "resolution_actor", row["resolution_actor"]
                ),
                "ai_auto_closed": _parse_bool(
                    history_raw.filename, idx, "ai_auto_closed", row["ai_auto_closed"]
                ),
                "data_origin": _require_non_empty(
                    history_raw.filename, idx, "data_origin", row["data_origin"]
                ),
            }
        )

    return ValidatedDatasets(
        categories=categories,
        departments=departments,
        history=history,
    )
