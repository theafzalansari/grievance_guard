"""Startup dataset validation, idempotent MongoDB ingestion, and reporting."""

import logging
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

from app.database.dataset_repository import DatasetRepository
from app.services.dataset_loader import (
    CATEGORY_MASTER_COLUMNS,
    DEPARTMENT_DIRECTORY_COLUMNS,
    GRIEVANCE_HISTORY_COLUMNS,
    DatasetLoadError,
    load_csv_dataset,
)
from app.services.dataset_validator import DatasetValidationError, validate_datasets

logger = logging.getLogger(__name__)


@dataclass(frozen=True)
class DatasetIngestionReport:
    """Per-dataset ingestion counts and status."""

    dataset_name: str
    collection_name: str
    expected_records: int
    validated_records: int
    inserted_records: int
    updated_records: int
    failed_records: int

    @property
    def unchanged(self) -> bool:
        return (
            self.failed_records == 0
            and self.inserted_records == 0
            and self.updated_records == 0
        )

    def format_log(self) -> str:
        lines = [
            f"Dataset: {self.dataset_name}",
            f"Collection: {self.collection_name}",
            f"Expected records: {self.expected_records}",
            f"Validated records: {self.validated_records}",
            f"Inserted records: {self.inserted_records}",
            f"Updated records: {self.updated_records}",
            f"Failed records: {self.failed_records}",
        ]
        if self.unchanged:
            lines.append("Status: Synchronized without unnecessary modifications.")
        return "\n".join(lines)


@dataclass(frozen=True)
class IngestionSummary:
    """Overall result of the startup dataset ingestion run."""

    enabled: bool
    success: bool
    reports: list[DatasetIngestionReport] = field(default_factory=list)
    error: str | None = None
    skipped_reason: str | None = None


async def run_startup_dataset_ingestion(
    *,
    database: Any | None,
    datasets_dir: Path,
    enabled: bool = True,
) -> IngestionSummary:
    """Load, validate, and idempotently ingest all three CSV datasets into MongoDB."""
    if not enabled:
        reason = "DATASET_INGESTION_ENABLED is false."
        logger.info("Dataset ingestion skipped: %s", reason)
        return IngestionSummary(enabled=False, success=True, skipped_reason=reason)

    if database is None:
        reason = "MongoDB connection is unavailable."
        logger.warning("Dataset ingestion skipped: %s", reason)
        return IngestionSummary(
            enabled=True,
            success=False,
            error=reason,
            skipped_reason=reason,
        )

    # Phase 1: Load and validate ALL datasets before performing any database writes
    try:
        categories_raw = load_csv_dataset(
            datasets_dir / "grievance_category_master.csv",
            CATEGORY_MASTER_COLUMNS,
        )
        departments_raw = load_csv_dataset(
            datasets_dir / "department_directory.csv",
            DEPARTMENT_DIRECTORY_COLUMNS,
        )
        history_raw = load_csv_dataset(
            datasets_dir / "mock_grievance_history.csv",
            GRIEVANCE_HISTORY_COLUMNS,
        )
        validated = validate_datasets(
            categories_raw=categories_raw,
            departments_raw=departments_raw,
            history_raw=history_raw,
        )
    except (DatasetLoadError, DatasetValidationError) as exc:
        logger.error("Dataset validation failed; aborting database import: %s", exc)
        return IngestionSummary(enabled=True, success=False, error=str(exc))

    # Phase 2: Idempotent bulk upserts into the three dedicated dataset collections
    repository = DatasetRepository(database)
    sync_plan = (
        (
            "grievance_category_master.csv",
            "grievance_categories",
            "category_id",
            categories_raw.expected_records,
            validated.categories,
        ),
        (
            "department_directory.csv",
            "department_directory",
            "department_id",
            departments_raw.expected_records,
            validated.departments,
        ),
        (
            "mock_grievance_history.csv",
            "grievance_history",
            "grievance_id",
            history_raw.expected_records,
            validated.history,
        ),
    )

    reports: list[DatasetIngestionReport] = []
    for dataset_name, collection_name, key_field, expected_count, docs in sync_plan:
        try:
            upsert_result = await repository.upsert_documents(
                collection_name=collection_name,
                key_field=key_field,
                documents=docs,
            )
            report = DatasetIngestionReport(
                dataset_name=dataset_name,
                collection_name=collection_name,
                expected_records=expected_count,
                validated_records=len(docs),
                inserted_records=upsert_result.inserted_records,
                updated_records=upsert_result.updated_records,
                failed_records=0,
            )
            reports.append(report)
            logger.info("\n%s", report.format_log())
        except Exception as exc:
            error_msg = f"Import failed for '{dataset_name}' -> '{collection_name}': {exc}"
            logger.error(error_msg)
            reports.append(
                DatasetIngestionReport(
                    dataset_name=dataset_name,
                    collection_name=collection_name,
                    expected_records=expected_count,
                    validated_records=len(docs),
                    inserted_records=0,
                    updated_records=0,
                    failed_records=len(docs),
                )
            )
            return IngestionSummary(
                enabled=True,
                success=False,
                reports=reports,
                error=error_msg,
            )

    return IngestionSummary(enabled=True, success=True, reports=reports)
