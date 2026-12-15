"""Unit tests for RAG precedent ingestion into grievance_precedent_vectors."""

import asyncio
import copy
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import pytest

BACKEND_DIR = Path(__file__).resolve().parents[1] / "backend"
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.ai.gemini_client import (  # noqa: E402
    GeminiAuthError,
    GeminiNotConfiguredError,
    GeminiQuotaError,
    GeminiTimeoutError,
)
from app.database.client import DatabaseUnavailableError, db_manager  # noqa: E402
from app.rag.embeddings import EMBEDDING_DIMENSIONS, EMBEDDING_MODEL, EmbeddingError  # noqa: E402
from app.rag.ingestion import (  # noqa: E402
    GRIEVANCE_HISTORY_COLLECTION,
    PRECEDENT_VECTORS_COLLECTION,
    PrecedentVectorIngestionService,
    is_eligible_precedent_record,
    sanitize_complaint_text,
)


class FakeBulkWriteResult:
    """Mimics PyMongo BulkWriteResult counts."""

    def __init__(self, upserted_count: int, modified_count: int) -> None:
        self.upserted_count = upserted_count
        self.modified_count = modified_count


class FakeCursor:
    """In-memory async cursor supporting limit and to_list."""

    def __init__(self, docs: list[dict[str, Any]]) -> None:
        self._docs = docs
        self._limit: int | None = None

    def limit(self, count: int) -> "FakeCursor":
        self._limit = count
        return self

    async def to_list(self, length: int | None = None) -> list[dict[str, Any]]:
        effective_limit = self._limit if self._limit is not None else length
        if effective_limit is not None:
            return [copy.deepcopy(doc) for doc in self._docs[:effective_limit]]
        return [copy.deepcopy(doc) for doc in self._docs]


def _matches_filter(doc: dict[str, Any], query: dict[str, Any]) -> bool:
    for key, condition in query.items():
        value = doc.get(key)
        if isinstance(condition, dict):
            if "$ne" in condition and value == condition["$ne"]:
                return False
            if "$in" in condition and value not in condition["$in"]:
                return False
        elif value != condition:
            return False
    return True


def _apply_projection(doc: dict[str, Any], projection: dict[str, int] | None) -> dict[str, Any]:
    if not projection:
        return copy.deepcopy(doc)
    projected: dict[str, Any] = {}
    for key, include in projection.items():
        if include and key in doc:
            projected[key] = copy.deepcopy(doc[key])
    return projected


class FakeCollection:
    """In-memory async MongoDB collection for RAG ingestion tests."""

    def __init__(self, initial_docs: list[dict[str, Any]] | None = None) -> None:
        self.docs_by_id: dict[str, dict[str, Any]] = {}
        for doc in initial_docs or []:
            self.docs_by_id[str(doc["grievance_id"])] = copy.deepcopy(doc)
        self.indexes: list[tuple[list[tuple[str, int]], bool]] = []
        self.write_calls = 0
        self.fail_on_bulk_write = False

    def find(
        self,
        query: dict[str, Any] | None = None,
        projection: dict[str, int] | None = None,
    ) -> FakeCursor:
        query = query or {}
        matched = [
            _apply_projection(doc, projection)
            for doc in self.docs_by_id.values()
            if _matches_filter(doc, query)
        ]
        return FakeCursor(matched)

    async def create_index(self, keys: list[tuple[str, int]], unique: bool = False) -> str:
        self.indexes.append((keys, unique))
        return "_".join(field for field, _ in keys)

    async def bulk_write(
        self,
        operations: list[Any],
        ordered: bool = False,  # noqa: ARG002
    ) -> FakeBulkWriteResult:
        self.write_calls += 1
        if self.fail_on_bulk_write:
            raise RuntimeError("Simulated MongoDB write failure")

        upserted = 0
        modified = 0
        for op in operations:
            grievance_id = str(op._filter["grievance_id"])
            payload = copy.deepcopy(op._doc["$set"])
            if grievance_id not in self.docs_by_id:
                self.docs_by_id[grievance_id] = payload
                upserted += 1
            elif self.docs_by_id[grievance_id] != payload:
                self.docs_by_id[grievance_id] = payload
                modified += 1
        return FakeBulkWriteResult(upserted_count=upserted, modified_count=modified)


class FakeDatabase:
    """In-memory database separating grievance_history and grievance_precedent_vectors."""

    def __init__(self, history_docs: list[dict[str, Any]] | None = None) -> None:
        self.collections: dict[str, FakeCollection] = {
            GRIEVANCE_HISTORY_COLLECTION: FakeCollection(history_docs),
            PRECEDENT_VECTORS_COLLECTION: FakeCollection(),
        }

    def __getitem__(self, name: str) -> FakeCollection:
        if name not in self.collections:
            self.collections[name] = FakeCollection()
        return self.collections[name]


class FakeEmbeddingService:
    """Deterministic fake GeminiEmbeddingService with controllable failure modes."""

    def __init__(self) -> None:
        self.calls: list[str] = []
        self.side_effects: dict[str, list[Any]] = {}
        self.global_error: Exception | None = None

    async def embed_document(self, text: str) -> list[float]:
        self.calls.append(text)
        if self.global_error is not None:
            raise self.global_error

        for match_key, outcomes in self.side_effects.items():
            if match_key in text and outcomes:
                outcome = outcomes.pop(0)
                if isinstance(outcome, Exception):
                    raise outcome
                return outcome

        return [0.01] * EMBEDDING_DIMENSIONS


def _sample_history_record(
    grievance_id: str,
    *,
    complaint_text: str = "Water pipe leaking near Bhokar main road for 3 days.",
    sensitive: Any = False,
    identity_hiding: Any = False,
    resolution_text: str | None = "Pipeline repair team dispatched.",
) -> dict[str, Any]:
    return {
        "grievance_id": grievance_id,
        "complaint_text": complaint_text,
        "category_id": "C003",
        "category": "Water Supply",
        "subcategory": "Pipeline leakage",
        "department_id": "D002",
        "broad_location_taluka": "Bhokar",
        "broad_location_locality": "Bhokar Town",
        "submission_date": datetime(2025, 4, 16, tzinfo=timezone.utc),
        "resolution_date": datetime(2025, 4, 20, tzinfo=timezone.utc),
        "status": "Resolved",
        "resolution_text": resolution_text,
        "citizen_feedback": "Satisfied",
        "priority": "HIGH",
        "sla_days": 3,
        "sensitive": sensitive,
        "identity_hiding": identity_hiding,
        "resolution_actor": "HUMAN_OFFICER",
        "ai_auto_closed": False,
        "data_origin": "SYNTHETIC_DEMO",
    }


def test_sanitize_complaint_text_redacts_pii_and_preserves_multilingual_text() -> None:
    raw = (
        "माझ्या भागात पाणी पुरवठा बंद आहे. Contact +91 98765 43210 or "
        "citizen.user@example.com. Aadhaar 1234 5678 9012, PAN ABCDE1234F, "
        "token AIzaSyDummySecretKeyValue1234567890, https://example.org/info "
        "for GRV-00001.\x00\n"
    )
    sanitized = sanitize_complaint_text(raw)

    assert "माझ्या भागात पाणी पुरवठा बंद आहे." in sanitized
    assert "GRV-00001" in sanitized
    assert "98765" not in sanitized
    assert "citizen.user@example.com" not in sanitized
    assert "1234 5678 9012" not in sanitized
    assert "ABCDE1234F" not in sanitized
    assert "AIzaSy" not in sanitized
    assert "https://example.org" not in sanitized
    assert "[REDACTED_PHONE]" in sanitized
    assert "[REDACTED_EMAIL]" in sanitized
    assert "[REDACTED_ID]" in sanitized
    assert "[REDACTED_CREDENTIAL]" in sanitized
    assert "[REDACTED_URL]" in sanitized
    assert "\x00" not in sanitized


def test_is_eligible_precedent_record_excludes_sensitive_and_identity_hidden() -> None:
    assert is_eligible_precedent_record(_sample_history_record("GRV-001")) is True
    assert is_eligible_precedent_record(_sample_history_record("GRV-002", sensitive=True)) is False
    assert (
        is_eligible_precedent_record(_sample_history_record("GRV-003", identity_hiding=True))
        is False
    )
    assert (
        is_eligible_precedent_record(_sample_history_record("GRV-004", sensitive="true")) is False
    )
    assert (
        is_eligible_precedent_record(_sample_history_record("GRV-005", identity_hiding="1"))
        is False
    )
    assert (
        is_eligible_precedent_record(_sample_history_record("GRV-006", complaint_text="   "))
        is False
    )
    # Unexpected field types and non-approved origins fail closed
    for bad_flag in ("YES", "restricted", None, 1, ["false"], {"flag": False}):
        assert (
            is_eligible_precedent_record(_sample_history_record("GRV-007", sensitive=bad_flag))
            is False
        )
        assert (
            is_eligible_precedent_record(
                _sample_history_record("GRV-008", identity_hiding=bad_flag)
            )
            is False
        )
    missing_flag_doc = _sample_history_record("GRV-009")
    del missing_flag_doc["sensitive"]
    assert is_eligible_precedent_record(missing_flag_doc) is False

    non_synthetic = _sample_history_record("GRV-010")
    non_synthetic["data_origin"] = "USER_SUBMITTED"
    assert is_eligible_precedent_record(non_synthetic) is False
    non_synthetic["data_origin"] = None
    assert is_eligible_precedent_record(non_synthetic) is False


def test_ingest_precedents_excludes_sensitive_sanitizes_and_keeps_history_untouched() -> None:
    history_docs = [
        _sample_history_record(
            "GRV-001",
            complaint_text="Broken drain near Kinwat, call 9876543210 or mail test@demo.in",
        ),
        _sample_history_record("GRV-002", sensitive=True, identity_hiding=False),
        _sample_history_record("GRV-003", sensitive=False, identity_hiding=True),
        _sample_history_record("GRV-004", sensitive="true", identity_hiding="false"),
    ]
    history_snapshot = copy.deepcopy(history_docs)
    fake_db = FakeDatabase(history_docs)
    fake_embedder = FakeEmbeddingService()

    service = PrecedentVectorIngestionService(
        database=fake_db,
        embedding_service=fake_embedder,  # type: ignore[arg-type]
    )
    report = asyncio.run(service.ingest_precedents())

    assert report.eligible_records == 1
    assert report.excluded_records == 1  # GRV-004 caught by Python-side flag check
    assert report.embedded_records == 1
    assert report.inserted_records == 1
    assert report.updated_records == 0
    assert report.failed_records == 0
    assert report.aborted is False

    # Only GRV-001 was sent to Gemini, and PII was sanitized before sending
    assert len(fake_embedder.calls) == 1
    assert "9876543210" not in fake_embedder.calls[0]
    assert "test@demo.in" not in fake_embedder.calls[0]
    assert "[REDACTED_PHONE]" in fake_embedder.calls[0]
    assert "[REDACTED_EMAIL]" in fake_embedder.calls[0]

    # Stored in separate collection with unique index and sanitized text
    vectors_col = fake_db[PRECEDENT_VECTORS_COLLECTION]
    assert list(vectors_col.docs_by_id.keys()) == ["GRV-001"]
    stored = vectors_col.docs_by_id["GRV-001"]
    assert stored["embedding_model"] == EMBEDDING_MODEL
    assert stored["embedding_dimensions"] == EMBEDDING_DIMENSIONS
    assert len(stored["embedding"]) == EMBEDDING_DIMENSIONS
    assert stored["sensitive"] is False
    assert stored["identity_hiding"] is False
    assert "9876543210" not in stored["complaint_text"]
    assert ([("grievance_id", 1)], True) in vectors_col.indexes

    # Original grievance_history records were never modified
    assert list(fake_db[GRIEVANCE_HISTORY_COLLECTION].docs_by_id.values()) == history_snapshot
    assert fake_db[GRIEVANCE_HISTORY_COLLECTION].write_calls == 0


def test_ingest_precedents_is_idempotent_and_updates_without_duplicates() -> None:
    history_docs = [_sample_history_record("GRV-010")]
    fake_db = FakeDatabase(history_docs)
    fake_embedder = FakeEmbeddingService()
    service = PrecedentVectorIngestionService(
        database=fake_db,
        embedding_service=fake_embedder,  # type: ignore[arg-type]
    )

    first_report = asyncio.run(service.ingest_precedents())
    assert first_report.inserted_records == 1
    assert len(fake_embedder.calls) == 1

    # Second run skips unchanged records without calling Gemini or MongoDB bulk_write
    second_report = asyncio.run(service.ingest_precedents())
    assert second_report.skipped_existing == 1
    assert second_report.embedded_records == 0
    assert second_report.inserted_records == 0
    assert second_report.updated_records == 0
    assert len(fake_embedder.calls) == 1
    assert fake_db[PRECEDENT_VECTORS_COLLECTION].write_calls == 1

    # Modify source text and run again: upserts in place with zero duplicates
    fake_db[GRIEVANCE_HISTORY_COLLECTION].docs_by_id["GRV-010"]["complaint_text"] = (
        "Updated complaint: streetlight outage near Bhokar."
    )
    third_report = asyncio.run(service.ingest_precedents())
    assert third_report.skipped_existing == 0
    assert third_report.embedded_records == 1
    assert third_report.inserted_records == 0
    assert third_report.updated_records == 1
    assert len(fake_db[PRECEDENT_VECTORS_COLLECTION].docs_by_id) == 1


def test_ingest_precedents_retries_transient_rate_limits_and_handles_failures() -> None:
    class _Fake429Error(Exception):
        code = 429

    wrapped_429 = EmbeddingError("Unable to generate grievance embedding.")
    wrapped_429.__cause__ = _Fake429Error("rate limit")

    history_docs = [
        _sample_history_record("GRV-101", complaint_text="Retryable water issue"),
        _sample_history_record("GRV-102", complaint_text="Always failing road issue"),
    ]
    fake_db = FakeDatabase(history_docs)
    fake_embedder = FakeEmbeddingService()
    fake_embedder.side_effects = {
        "Retryable water issue": [
            GeminiQuotaError("429 quota"),
            wrapped_429,
            [0.25] * EMBEDDING_DIMENSIONS,
        ],
        "Always failing road issue": [
            GeminiTimeoutError("timeout 1"),
            GeminiTimeoutError("timeout 2"),
            GeminiTimeoutError("timeout 3"),
        ],
    }

    service = PrecedentVectorIngestionService(
        database=fake_db,
        embedding_service=fake_embedder,  # type: ignore[arg-type]
        max_retries=2,
        base_backoff_seconds=0.001,
        max_backoff_seconds=0.002,
    )
    report = asyncio.run(service.ingest_precedents())

    assert report.embedded_records == 1
    assert report.inserted_records == 1
    assert report.failed_records == 1
    assert report.aborted is False
    assert report.errors == ["GRV-102: GeminiTimeoutError"]
    assert list(fake_db[PRECEDENT_VECTORS_COLLECTION].docs_by_id.keys()) == ["GRV-101"]


def test_ingest_precedents_aborts_cleanly_on_fatal_auth_or_config_error() -> None:
    history_docs = [_sample_history_record("GRV-201")]
    fake_db = FakeDatabase(history_docs)
    fake_embedder = FakeEmbeddingService()
    fake_embedder.global_error = GeminiNotConfiguredError("Gemini API key is not configured.")

    service = PrecedentVectorIngestionService(
        database=fake_db,
        embedding_service=fake_embedder,  # type: ignore[arg-type]
        max_retries=3,
        base_backoff_seconds=0.001,
    )
    report = asyncio.run(service.ingest_precedents())

    assert report.aborted is True
    assert report.abort_reason == "Embedding aborted due to GeminiNotConfiguredError."
    assert report.failed_records == 1
    assert len(fake_embedder.calls) == 1  # No pointless retries on missing config
    assert len(fake_db[PRECEDENT_VECTORS_COLLECTION].docs_by_id) == 0

    fake_embedder.global_error = GeminiAuthError("Invalid key AIzaSecretDoNotLeak")
    report_auth = asyncio.run(service.ingest_precedents())
    assert report_auth.aborted is True
    assert report_auth.abort_reason == "Embedding aborted due to GeminiAuthError."
    assert "AIza" not in (report_auth.abort_reason or "")
    assert all("AIza" not in err for err in report_auth.errors)


def test_ingest_precedents_aborts_immediately_on_wrapped_invalid_api_key_error() -> None:
    class _FakeInvalidKeyAPIError(Exception):
        code = 400
        status = "INVALID_ARGUMENT"
        message = "API key not valid. Please pass a valid API key."
        details = {"error": {"details": [{"reason": "API_KEY_INVALID"}]}}

    wrapped_400_invalid_key = EmbeddingError("Unable to generate grievance embedding.")
    wrapped_400_invalid_key.__cause__ = _FakeInvalidKeyAPIError("400 API_KEY_INVALID")

    class _Fake403APIError(Exception):
        code = 403
        status = "PERMISSION_DENIED"
        message = "Permission denied for key."

    wrapped_403 = EmbeddingError("Unable to generate grievance embedding.")
    wrapped_403.__cause__ = _Fake403APIError("403 PERMISSION_DENIED")

    history_docs = [_sample_history_record("GRV-202"), _sample_history_record("GRV-203")]
    for wrapped_err in (wrapped_400_invalid_key, wrapped_403):
        fake_db = FakeDatabase(history_docs)
        fake_embedder = FakeEmbeddingService()
        fake_embedder.global_error = wrapped_err

        service = PrecedentVectorIngestionService(
            database=fake_db,
            embedding_service=fake_embedder,  # type: ignore[arg-type]
            max_concurrency=1,
            batch_size=1,
            max_retries=3,
            base_backoff_seconds=0.001,
        )
        report = asyncio.run(service.ingest_precedents())

        assert report.aborted is True
        assert report.failed_records == 1
        # Immediate abort: 1 attempt on first record (0 retries) and stopped before 2nd batch
        assert len(fake_embedder.calls) == 1
        assert len(fake_db[PRECEDENT_VECTORS_COLLECTION].docs_by_id) == 0


def test_ingest_precedents_dry_run_and_bulk_write_failure() -> None:
    history_docs = [_sample_history_record("GRV-301"), _sample_history_record("GRV-302", sensitive=True)]
    fake_db = FakeDatabase(history_docs)
    fake_embedder = FakeEmbeddingService()
    service = PrecedentVectorIngestionService(
        database=fake_db,
        embedding_service=fake_embedder,  # type: ignore[arg-type]
    )

    dry_report = asyncio.run(service.ingest_precedents(dry_run=True))
    assert dry_report.scanned_records == 1
    assert dry_report.eligible_records == 1
    assert dry_report.embedded_records == 0
    assert len(fake_embedder.calls) == 0
    assert len(fake_db[PRECEDENT_VECTORS_COLLECTION].docs_by_id) == 0

    fake_db[PRECEDENT_VECTORS_COLLECTION].fail_on_bulk_write = True
    fail_report = asyncio.run(service.ingest_precedents())
    assert fail_report.failed_records == 1
    assert fail_report.errors == ["batch_write_failed: RuntimeError"]


def test_ingestion_service_reuses_db_manager_when_database_omitted(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    fake_db = FakeDatabase([_sample_history_record("GRV-401")])
    fake_embedder = FakeEmbeddingService()

    service = PrecedentVectorIngestionService(
        embedding_service=fake_embedder,  # type: ignore[arg-type]
    )

    # Disconnected db_manager raises DatabaseUnavailableError cleanly
    monkeypatch.setattr(db_manager, "_connected", False)
    monkeypatch.setattr(db_manager, "_database", None)
    with pytest.raises(DatabaseUnavailableError):
        asyncio.run(service.ingest_precedents())

    # Connected db_manager is reused automatically
    monkeypatch.setattr(db_manager, "_connected", True)
    monkeypatch.setattr(db_manager, "_database", fake_db)
    report = asyncio.run(service.ingest_precedents())
    assert report.inserted_records == 1
    assert "GRV-401" in fake_db[PRECEDENT_VECTORS_COLLECTION].docs_by_id


def test_ingest_precedents_pauses_safely_on_quota_exhaustion_and_resumes() -> None:
    history_docs = [
        _sample_history_record("GRV-501", complaint_text="First issue succeeds"),
        _sample_history_record("GRV-502", complaint_text="Second issue hits quota"),
        _sample_history_record("GRV-503", complaint_text="Third issue in next batch"),
    ]
    fake_db = FakeDatabase(history_docs)
    fake_embedder = FakeEmbeddingService()
    fake_embedder.side_effects = {
        "Second issue hits quota": [
            GeminiQuotaError("quota exhausted"),
            GeminiQuotaError("quota exhausted"),
        ]
    }
    service = PrecedentVectorIngestionService(
        database=fake_db,
        embedding_service=fake_embedder,  # type: ignore[arg-type]
        max_concurrency=1,
        batch_size=2,
        max_retries=1,
        base_backoff_seconds=0.001,
    )

    first_run = asyncio.run(service.ingest_precedents())
    assert first_run.aborted is True
    assert "quota" in (first_run.abort_reason or "").lower()
    assert first_run.inserted_records == 1
    assert first_run.failed_records == 1
    assert list(fake_db[PRECEDENT_VECTORS_COLLECTION].docs_by_id.keys()) == ["GRV-501"]

    # Quota recovers: re-running skips GRV-501 and embeds GRV-502 + GRV-503
    resumed_run = asyncio.run(service.ingest_precedents())
    assert resumed_run.aborted is False
    assert resumed_run.skipped_existing == 1
    assert resumed_run.inserted_records == 2
    assert resumed_run.failed_records == 0
    assert sorted(fake_db[PRECEDENT_VECTORS_COLLECTION].docs_by_id.keys()) == [
        "GRV-501",
        "GRV-502",
        "GRV-503",
    ]
