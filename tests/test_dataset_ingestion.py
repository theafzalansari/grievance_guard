"""Automated tests for Phase 1 CSV loading, validation, and idempotent MongoDB ingestion."""

import asyncio
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import pytest

BACKEND_DIR = Path(__file__).resolve().parents[1] / "backend"
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.services.dataset_ingestion import run_startup_dataset_ingestion  # noqa: E402
from app.services.dataset_loader import (  # noqa: E402
    CATEGORY_MASTER_COLUMNS,
    DEPARTMENT_DIRECTORY_COLUMNS,
    GRIEVANCE_HISTORY_COLUMNS,
    DatasetLoadError,
    load_csv_dataset,
)
from app.services.dataset_validator import DatasetValidationError, validate_datasets  # noqa: E402

REPO_DATASETS_DIR = Path(__file__).resolve().parents[1] / "datasets"


class FakeBulkWriteResult:
    """Mimics PyMongo BulkWriteResult counts."""

    def __init__(self, upserted_count: int, modified_count: int) -> None:
        self.upserted_count = upserted_count
        self.modified_count = modified_count


class FakeUpsertCollection:
    """In-memory async MongoDB collection supporting idempotent UpdateOne bulk_write."""

    def __init__(self, initial_docs: dict[str, dict[str, Any]] | None = None) -> None:
        self.docs: dict[str, dict[str, Any]] = initial_docs or {}

    async def bulk_write(self, operations: list[Any], ordered: bool = False) -> FakeBulkWriteResult:  # noqa: ARG002
        upserted = 0
        modified = 0
        for op in operations:
            filter_dict = op._filter
            update_dict = op._doc
            key_field = next(iter(filter_dict))
            key_val = str(filter_dict[key_field])
            payload = dict(update_dict["$set"])

            if key_val not in self.docs:
                self.docs[key_val] = payload
                upserted += 1
            elif self.docs[key_val] != payload:
                self.docs[key_val] = payload
                modified += 1
        return FakeBulkWriteResult(upserted_count=upserted, modified_count=modified)


class FailingUpsertCollection(FakeUpsertCollection):
    """Collection that simulates a MongoDB write failure."""

    async def bulk_write(self, operations: list[Any], ordered: bool = False) -> FakeBulkWriteResult:  # noqa: ARG002
        raise RuntimeError("Simulated MongoDB bulk_write failure")


class FakeDatasetDatabase:
    """In-memory database holding both operational and dataset collections."""

    def __init__(self, fail_on_collection: str | None = None) -> None:
        self.collections: dict[str, FakeUpsertCollection] = {
            "grievances": FakeUpsertCollection({"GG-2026-000001": {"grievance_id": "GG-2026-000001"}}),
            "departments": FakeUpsertCollection({"D_OP": {"code": "D_OP"}}),
            "counters": FakeUpsertCollection({"grievance_2026": {"_id": "grievance_2026", "seq": 1}}),
            "grievance_categories": FakeUpsertCollection(),
            "department_directory": FakeUpsertCollection(),
            "grievance_history": FakeUpsertCollection(),
        }
        if fail_on_collection:
            self.collections[fail_on_collection] = FailingUpsertCollection()

    def __getitem__(self, name: str) -> FakeUpsertCollection:
        if name not in self.collections:
            self.collections[name] = FakeUpsertCollection()
        return self.collections[name]


def _write_valid_sample_csvs(target_dir: Path) -> None:
    target_dir.mkdir(parents=True, exist_ok=True)
    (target_dir / "department_directory.csv").write_text(
        "department_id,department_name,service_scope,jurisdiction_type,jurisdiction_mapping,"
        "contact_email_demo,contact_channel,mock_webhook_id,is_real_contact,notes\n"
        "D001,Public Works Department,Road maintenance,District-wide,All talukas,"
        "demo-pwd@example.invalid,Mock email,MOCK-WEBHOOK-D001,False,Synthetic note\n",
        encoding="utf-8",
    )
    (target_dir / "grievance_category_master.csv").write_text(
        "category_id,category,subcategory,responsible_department_id,responsible_department,"
        "default_assignee,sla_days,sensitive,identity_hiding,default_priority,"
        "auto_resolution_allowed,policy_note\n"
        "C001,Roads,Potholes,D001,Public Works Department,Duty Officer,5,False,False,HIGH,True,Policy note\n",
        encoding="utf-8",
    )
    (target_dir / "mock_grievance_history.csv").write_text(
        "grievance_id,complaint_text,category_id,category,subcategory,department_id,"
        "broad_location_taluka,broad_location_locality,submission_date,resolution_date,"
        "status,resolution_text,citizen_feedback,priority,sla_days,sensitive,"
        "identity_hiding,resolution_actor,ai_auto_closed,data_origin\n"
        "GRV-00001,Pothole on main road,C001,Roads,Potholes,D001,Nanded,Main Road,"
        "2025-07-17,,In Progress,,Not yet provided,MEDIUM,5,False,False,NOT_RESOLVED,False,SYNTHETIC_DEMO\n",
        encoding="utf-8",
    )


def test_real_repository_csv_loading_and_validation() -> None:
    """All three real repository CSV files should load and pass full validation."""
    categories = load_csv_dataset(
        REPO_DATASETS_DIR / "grievance_category_master.csv",
        CATEGORY_MASTER_COLUMNS,
    )
    departments = load_csv_dataset(
        REPO_DATASETS_DIR / "department_directory.csv",
        DEPARTMENT_DIRECTORY_COLUMNS,
    )
    history = load_csv_dataset(
        REPO_DATASETS_DIR / "mock_grievance_history.csv",
        GRIEVANCE_HISTORY_COLUMNS,
    )

    assert categories.expected_records == 30
    assert departments.expected_records == 20
    assert history.expected_records == 800

    validated = validate_datasets(
        categories_raw=categories,
        departments_raw=departments,
        history_raw=history,
    )
    assert len(validated.categories) == 30
    assert len(validated.departments) == 20
    assert len(validated.history) == 800
    assert isinstance(validated.categories[0]["sla_days"], int)
    assert isinstance(validated.categories[0]["sensitive"], bool)
    assert isinstance(validated.history[0]["submission_date"], datetime)
    assert validated.history[0]["submission_date"].tzinfo == timezone.utc


def test_missing_csv_file_raises_load_error(tmp_path: Path) -> None:
    """Missing CSV file should raise DatasetLoadError."""
    with pytest.raises(DatasetLoadError, match="not found"):
        load_csv_dataset(tmp_path / "missing.csv", CATEGORY_MASTER_COLUMNS)


def test_missing_required_columns_raises_load_error(tmp_path: Path) -> None:
    """CSV missing required columns should raise DatasetLoadError."""
    bad_csv = tmp_path / "department_directory.csv"
    bad_csv.write_text("department_id,department_name\nD001,PWD\n", encoding="utf-8")
    with pytest.raises(DatasetLoadError, match="missing required columns"):
        load_csv_dataset(bad_csv, DEPARTMENT_DIRECTORY_COLUMNS)


def test_duplicate_primary_id_raises_validation_error(tmp_path: Path) -> None:
    """Duplicate department_id should raise DatasetValidationError."""
    _write_valid_sample_csvs(tmp_path)
    (tmp_path / "department_directory.csv").write_text(
        "department_id,department_name,service_scope,jurisdiction_type,jurisdiction_mapping,"
        "contact_email_demo,contact_channel,mock_webhook_id,is_real_contact,notes\n"
        "D001,PWD,Roads,District-wide,All,a@example.invalid,Email,W1,False,N1\n"
        "D001,PWD2,Roads,District-wide,All,b@example.invalid,Email,W2,False,N2\n",
        encoding="utf-8",
    )
    with pytest.raises(DatasetValidationError, match="duplicate primary key department_id"):
        validate_datasets(
            categories_raw=load_csv_dataset(
                tmp_path / "grievance_category_master.csv", CATEGORY_MASTER_COLUMNS
            ),
            departments_raw=load_csv_dataset(
                tmp_path / "department_directory.csv", DEPARTMENT_DIRECTORY_COLUMNS
            ),
            history_raw=load_csv_dataset(
                tmp_path / "mock_grievance_history.csv", GRIEVANCE_HISTORY_COLUMNS
            ),
        )


def test_invalid_foreign_key_raises_validation_error(tmp_path: Path) -> None:
    """Invalid category_id in history should raise DatasetValidationError."""
    _write_valid_sample_csvs(tmp_path)
    (tmp_path / "mock_grievance_history.csv").write_text(
        "grievance_id,complaint_text,category_id,category,subcategory,department_id,"
        "broad_location_taluka,broad_location_locality,submission_date,resolution_date,"
        "status,resolution_text,citizen_feedback,priority,sla_days,sensitive,"
        "identity_hiding,resolution_actor,ai_auto_closed,data_origin\n"
        "GRV-00001,Pothole,C999,Roads,Potholes,D001,Nanded,Main,"
        "2025-07-17,,In Progress,,None,MEDIUM,5,False,False,NOT_RESOLVED,False,SYNTHETIC_DEMO\n",
        encoding="utf-8",
    )
    with pytest.raises(DatasetValidationError, match="category_id 'C999' not found"):
        validate_datasets(
            categories_raw=load_csv_dataset(
                tmp_path / "grievance_category_master.csv", CATEGORY_MASTER_COLUMNS
            ),
            departments_raw=load_csv_dataset(
                tmp_path / "department_directory.csv", DEPARTMENT_DIRECTORY_COLUMNS
            ),
            history_raw=load_csv_dataset(
                tmp_path / "mock_grievance_history.csv", GRIEVANCE_HISTORY_COLUMNS
            ),
        )


def test_invalid_date_and_boolean_conversion(tmp_path: Path) -> None:
    """Invalid date and invalid boolean values should raise DatasetValidationError."""
    _write_valid_sample_csvs(tmp_path)
    (tmp_path / "mock_grievance_history.csv").write_text(
        "grievance_id,complaint_text,category_id,category,subcategory,department_id,"
        "broad_location_taluka,broad_location_locality,submission_date,resolution_date,"
        "status,resolution_text,citizen_feedback,priority,sla_days,sensitive,"
        "identity_hiding,resolution_actor,ai_auto_closed,data_origin\n"
        "GRV-00001,Pothole,C001,Roads,Potholes,D001,Nanded,Main,"
        "17-07-2025,,In Progress,,None,MEDIUM,5,False,False,NOT_RESOLVED,False,SYNTHETIC_DEMO\n",
        encoding="utf-8",
    )
    with pytest.raises(DatasetValidationError, match="invalid ISO date"):
        validate_datasets(
            categories_raw=load_csv_dataset(
                tmp_path / "grievance_category_master.csv", CATEGORY_MASTER_COLUMNS
            ),
            departments_raw=load_csv_dataset(
                tmp_path / "department_directory.csv", DEPARTMENT_DIRECTORY_COLUMNS
            ),
            history_raw=load_csv_dataset(
                tmp_path / "mock_grievance_history.csv", GRIEVANCE_HISTORY_COLUMNS
            ),
        )

    _write_valid_sample_csvs(tmp_path)
    (tmp_path / "department_directory.csv").write_text(
        "department_id,department_name,service_scope,jurisdiction_type,jurisdiction_mapping,"
        "contact_email_demo,contact_channel,mock_webhook_id,is_real_contact,notes\n"
        "D001,PWD,Roads,District-wide,All,a@example.invalid,Email,W1,MAYBE,N1\n",
        encoding="utf-8",
    )
    with pytest.raises(DatasetValidationError, match="invalid boolean value"):
        validate_datasets(
            categories_raw=load_csv_dataset(
                tmp_path / "grievance_category_master.csv", CATEGORY_MASTER_COLUMNS
            ),
            departments_raw=load_csv_dataset(
                tmp_path / "department_directory.csv", DEPARTMENT_DIRECTORY_COLUMNS
            ),
            history_raw=load_csv_dataset(
                tmp_path / "mock_grievance_history.csv", GRIEVANCE_HISTORY_COLUMNS
            ),
        )


def test_successful_idempotent_ingestion_and_operational_isolation() -> None:
    """Ingestion should insert 30/20/800, be idempotent on rerun, and leave operational collections intact."""
    fake_db = FakeDatasetDatabase()

    # Initial startup ingestion
    first_run = asyncio.run(
        run_startup_dataset_ingestion(
            database=fake_db,
            datasets_dir=REPO_DATASETS_DIR,
            enabled=True,
        )
    )
    assert first_run.success is True
    assert len(first_run.reports) == 3

    cat_report, dept_report, hist_report = first_run.reports
    assert (cat_report.inserted_records, cat_report.updated_records) == (30, 0)
    assert (dept_report.inserted_records, dept_report.updated_records) == (20, 0)
    assert (hist_report.inserted_records, hist_report.updated_records) == (800, 0)

    # Repeated startup ingestion (idempotent)
    second_run = asyncio.run(
        run_startup_dataset_ingestion(
            database=fake_db,
            datasets_dir=REPO_DATASETS_DIR,
            enabled=True,
        )
    )
    assert second_run.success is True
    for report in second_run.reports:
        assert report.inserted_records == 0
        assert report.updated_records == 0
        assert report.unchanged is True

    # Operational collections remain untouched
    assert list(fake_db["grievances"].docs.keys()) == ["GG-2026-000001"]
    assert list(fake_db["departments"].docs.keys()) == ["D_OP"]
    assert fake_db["counters"].docs["grievance_2026"]["seq"] == 1


def test_ingestion_skips_when_mongodb_unavailable() -> None:
    """When database is None, ingestion must not report success."""
    summary = asyncio.run(
        run_startup_dataset_ingestion(
            database=None,
            datasets_dir=REPO_DATASETS_DIR,
            enabled=True,
        )
    )
    assert summary.success is False
    assert summary.error == "MongoDB connection is unavailable."


def test_validation_failure_prevents_database_writes(tmp_path: Path) -> None:
    """If validation fails on any file, zero writes occur across all collections."""
    _write_valid_sample_csvs(tmp_path)
    (tmp_path / "mock_grievance_history.csv").write_text(
        "grievance_id,complaint_text\nGRV-00001,Missing cols\n",
        encoding="utf-8",
    )
    fake_db = FakeDatasetDatabase()
    summary = asyncio.run(
        run_startup_dataset_ingestion(
            database=fake_db,
            datasets_dir=tmp_path,
            enabled=True,
        )
    )
    assert summary.success is False
    assert summary.error is not None
    assert len(fake_db["grievance_categories"].docs) == 0
    assert len(fake_db["department_directory"].docs) == 0
    assert len(fake_db["grievance_history"].docs) == 0


def test_import_failure_reporting() -> None:
    """If bulk_write fails, IngestionSummary reports failure and failed_records count."""
    fake_db = FakeDatasetDatabase(fail_on_collection="grievance_history")
    summary = asyncio.run(
        run_startup_dataset_ingestion(
            database=fake_db,
            datasets_dir=REPO_DATASETS_DIR,
            enabled=True,
        )
    )
    assert summary.success is False
    assert summary.error is not None
    assert "mock_grievance_history.csv" in summary.error
    assert summary.reports[-1].failed_records == 800
