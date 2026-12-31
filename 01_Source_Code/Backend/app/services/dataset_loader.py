"""CSV dataset loading with explicit file, header, and parse validation."""

import csv
from dataclasses import dataclass
from pathlib import Path


class DatasetLoadError(RuntimeError):
    """Raised when a dataset CSV file is missing, unreadable, or malformed."""


@dataclass(frozen=True)
class LoadedDataset:
    """Raw CSV rows loaded from disk before semantic validation."""

    filename: str
    rows: list[dict[str, str]]

    @property
    def expected_records(self) -> int:
        return len(self.rows)


CATEGORY_MASTER_COLUMNS: tuple[str, ...] = (
    "category_id",
    "category",
    "subcategory",
    "responsible_department_id",
    "responsible_department",
    "default_assignee",
    "sla_days",
    "sensitive",
    "identity_hiding",
    "default_priority",
    "auto_resolution_allowed",
    "policy_note",
)

DEPARTMENT_DIRECTORY_COLUMNS: tuple[str, ...] = (
    "department_id",
    "department_name",
    "service_scope",
    "jurisdiction_type",
    "jurisdiction_mapping",
    "contact_email_demo",
    "contact_channel",
    "mock_webhook_id",
    "is_real_contact",
    "notes",
)

GRIEVANCE_HISTORY_COLUMNS: tuple[str, ...] = (
    "grievance_id",
    "complaint_text",
    "category_id",
    "category",
    "subcategory",
    "department_id",
    "broad_location_taluka",
    "broad_location_locality",
    "submission_date",
    "resolution_date",
    "status",
    "resolution_text",
    "citizen_feedback",
    "priority",
    "sla_days",
    "sensitive",
    "identity_hiding",
    "resolution_actor",
    "ai_auto_closed",
    "data_origin",
)


def load_csv_dataset(path: Path, required_columns: tuple[str, ...]) -> LoadedDataset:
    """Load and structurally verify a CSV dataset file."""
    filename = path.name
    if not path.exists() or not path.is_file():
        raise DatasetLoadError(f"Dataset file '{filename}' not found at '{path}'.")

    try:
        with path.open("r", encoding="utf-8-sig", newline="") as handle:
            reader = csv.DictReader(handle)
            if not reader.fieldnames:
                raise DatasetLoadError(f"Dataset '{filename}' has no CSV header row.")

            fieldnames = [name.strip() for name in reader.fieldnames]
            missing_columns = [col for col in required_columns if col not in fieldnames]
            if missing_columns:
                raise DatasetLoadError(
                    f"Dataset '{filename}' is missing required columns: {', '.join(missing_columns)}."
                )

            rows: list[dict[str, str]] = []
            for row_num, raw_row in enumerate(reader, start=2):
                if None in raw_row:
                    raise DatasetLoadError(
                        f"Dataset '{filename}' row {row_num} has extra unmapped columns."
                    )
                cleaned_row: dict[str, str] = {}
                for col in fieldnames:
                    val = raw_row.get(col)
                    if val is None:
                        raise DatasetLoadError(
                            f"Dataset '{filename}' row {row_num} is missing column '{col}'."
                        )
                    cleaned_row[col] = val.strip()
                rows.append(cleaned_row)
    except DatasetLoadError:
        raise
    except (OSError, UnicodeDecodeError, csv.Error) as exc:
        raise DatasetLoadError(f"Failed to parse dataset '{filename}': {exc}") from exc

    if not rows:
        raise DatasetLoadError(f"Dataset '{filename}' contains no data rows.")

    return LoadedDataset(filename=filename, rows=rows)
