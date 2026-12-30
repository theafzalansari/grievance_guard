"""Focused tests for Feature 7: Already Reported Nearby detection, linking, and privacy."""

from __future__ import annotations

import asyncio
import json
import re
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path
from types import SimpleNamespace
from typing import Any
from unittest.mock import AsyncMock, MagicMock, patch

import pytest
from fastapi.testclient import TestClient

BACKEND_DIR = Path(__file__).resolve().parents[1] / "backend"
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.ai.gemini_client import GeminiClient  # noqa: E402
from app.api.ai_intake import get_intake_workflow_runner  # noqa: E402
from app.api.grievances import get_grievance_service  # noqa: E402
from app.core.config import Settings, get_settings  # noqa: E402
from app.database.audit_repository import AuditRepository  # noqa: E402
from app.database.auth_repository import AuthRepository  # noqa: E402
from app.database.client import get_database  # noqa: E402
from app.database.cluster_repository import ClusterRepository  # noqa: E402
from app.database.grievance_repository import GrievanceRepository  # noqa: E402
from app.database.reference_repository import ReferenceRepository  # noqa: E402
from app.main import app  # noqa: E402
from app.schemas.cluster import ClusterUpdateRequest  # noqa: E402
from app.schemas.grievance import GrievanceCreateRequest  # noqa: E402
from app.services.audit_service import AuditService  # noqa: E402
from app.services.auth_service import AuthService  # noqa: E402
from app.services.cluster_service import ClusterService  # noqa: E402
from app.services.emailjs_service import EmailJSService  # noqa: E402
from app.services.grievance_service import GrievanceService  # noqa: E402
from app.services.notification_service import NotificationService  # noqa: E402
from app.workflows.runner import GrievanceWorkflowRunner  # noqa: E402
from test_ai_intake import RichInMemoryDatabase  # noqa: E402
from test_grievances import InMemoryCollection, _matches_query  # noqa: E402


def _resolve_dotted_value(doc: dict[str, Any], path: str) -> tuple[bool, Any]:
    """Resolve a dotted MongoDB field path against nested dicts."""
    cur: Any = doc
    for part in path.split("."):
        if isinstance(cur, dict) and part in cur:
            cur = cur[part]
        else:
            return False, None
    return True, cur


def _has_dotted_key(query: Any) -> bool:
    if not isinstance(query, dict):
        return False
    for key, val in query.items():
        if "." in key:
            return True
        if key in ("$or", "$and") and isinstance(val, list):
            if any(_has_dotted_key(item) for item in val):
                return True
    return False


def _matches_dotted_query(doc: dict[str, Any], query: dict[str, Any]) -> bool:
    """Evaluate MongoDB filter queries including dotted paths and case-insensitive regex."""
    if not query:
        return True
    for key, expected in query.items():
        if key == "$or":
            if not any(_matches_dotted_query(doc, sub) for sub in expected):
                return False
            continue
        if key == "$and":
            if not all(_matches_dotted_query(doc, sub) for sub in expected):
                return False
            continue
        if "." in key:
            found, actual = _resolve_dotted_value(doc, key)
        else:
            found, actual = (key in doc), doc.get(key)

        if isinstance(expected, dict) and "$regex" in expected:
            flags = re.IGNORECASE if "i" in str(expected.get("$options", "")).lower() else 0
            if not found or actual is None or not re.search(expected["$regex"], str(actual), flags):
                return False
            continue

        if isinstance(expected, dict) and "$ne" in expected and actual == expected["$ne"]:
            return False
        probe_doc = {"__k__": actual} if found else {}
        if not _matches_query(probe_doc, {"__k__": expected}):
            return False
    return True


class Feature7InMemoryCollection(InMemoryCollection):
    """Extends InMemoryCollection with dotted-path queries, $regex, and atomic $addToSet."""

    async def aggregate(self, pipeline):
        ids = pipeline[0]["$match"]["grievance_ids"]["$in"]
        async def cursor():
            for row in self._docs:
                members = set(row["grievance_ids"]).intersection(ids)
                if members:
                    yield dict(row, members=members, count=len(row["grievance_ids"]))
        return cursor()

    async def update_one(self, query, changes, session=None):
        result = await self.find_one_and_update(query, changes)
        return SimpleNamespace(matched_count=int(result is not None))

    async def insert_one(self, document, session=None):
        return await super().insert_one(document)

    def _rewrite_filter(self, filter_doc: dict[str, Any] | None) -> dict[str, Any] | None:
        if not filter_doc:
            return filter_doc
        matched_ids: list[Any] = []
        for idx, d in enumerate(self._docs):
            if "_id" not in d:
                d["_id"] = f"mem-{idx}-{id(d)}"
            if _matches_dotted_query(d, filter_doc):
                matched_ids.append(d["_id"])
        return {"_id": {"$in": matched_ids}}

    def find(self, filter_doc: dict[str, Any] | None = None, *args: Any, **kwargs: Any) -> Any:
        if args:
            self.last_projection = args[0]
        return super().find(self._rewrite_filter(filter_doc), *args, **kwargs)

    async def find_one(
        self, filter_doc: dict[str, Any] | None = None, *args: Any, **kwargs: Any
    ) -> dict[str, Any] | None:
        kwargs.pop("session", None)
        return await super().find_one(self._rewrite_filter(filter_doc), *args, **kwargs)

    async def count_documents(
        self, filter_doc: dict[str, Any] | None = None, *args: Any, **kwargs: Any
    ) -> int:
        return await super().count_documents(self._rewrite_filter(filter_doc) or {}, *args, **kwargs)

    async def find_one_and_update(
        self,
        filter_doc: dict[str, Any],
        update_doc: dict[str, Any],
        upsert: bool = False,
        return_document: Any = None,
        session=None,
    ) -> dict[str, Any] | None:
        if "_id" in filter_doc and "$inc" in update_doc:
            return await super().find_one_and_update(
                filter_doc, update_doc, upsert=upsert, return_document=return_document
            )

        for doc in self._docs:
            if _matches_dotted_query(doc, filter_doc):
                if "$addToSet" in update_doc:
                    for field, value in update_doc["$addToSet"].items():
                        current = list(doc.get(field) or [])
                        if value not in current:
                            current.append(value)
                        doc[field] = current
                if "$set" in update_doc:
                    doc.update(update_doc["$set"])
                return dict(doc)
        return None


class Feature7Database(RichInMemoryDatabase):
    """In-memory database supporting Feature 7 cluster, audit, auth, and notification collections."""

    def __init__(self) -> None:
        super().__init__()
        from contextlib import asynccontextmanager
        lock = asyncio.Lock()

        @asynccontextmanager
        async def start_session():
            async def transact(callback):
                async with lock:
                    return await callback(None)
            yield SimpleNamespace(with_transaction=transact)

        self.client = SimpleNamespace(start_session=start_session)
        self._collections["grievances"] = Feature7InMemoryCollection()
        self._collections["counters"] = Feature7InMemoryCollection()
        self._collections["incident_clusters"] = Feature7InMemoryCollection()
        self._collections["audit_logs"] = Feature7InMemoryCollection()
        self._collections["users"] = Feature7InMemoryCollection()
        self._collections["auth_sessions"] = Feature7InMemoryCollection()
        self._collections["notifications"] = Feature7InMemoryCollection()


class FakeEmbeddingService:
    """Deterministic fake embedding service counting calls without live API requests."""

    def __init__(
        self,
        vectors_by_substring: dict[str, list[float]] | None = None,
        *,
        default_vector: list[float] | None = None,
        fail: bool = False,
    ) -> None:
        self.vectors_by_substring = vectors_by_substring or {}
        self.default_vector = default_vector if default_vector is not None else [1.0, 0.0, 0.0]
        self.fail = fail
        self.calls: list[str] = []

    async def embed_query(self, text: str) -> list[float]:
        self.calls.append(text)
        if self.fail:
            raise RuntimeError("Simulated Gemini embedding failure")
        lowered = text.lower()
        for substr, vec in self.vectors_by_substring.items():
            if substr.lower() in lowered:
                return list(vec)
        return list(self.default_vector)


def _seed_grievance(
    db: Feature7Database,
    grievance_id: str,
    *,
    title: str = "Water pipe burst near Market Square",
    description: str = "Clean water flowing on road since morning.",
    category_id: str = "C003",
    category: str = "Water Supply",
    district: str = "Nanded",
    taluka: str = "Nanded",
    status: str = "in_review",
    is_sensitive: Any = False,
    identity_hiding_required: Any = False,
    days_ago: int = 2,
    embedding: list[float] | None = None,
) -> dict[str, Any]:
    now = datetime.now(timezone.utc) - timedelta(days=days_ago)
    doc: dict[str, Any] = {
        "_id": grievance_id,
        "grievance_id": grievance_id,
        "title": title,
        "description": description,
        "complaint_text": description,
        "language": "English",
        "category_id": category_id,
        "category": category,
        "subcategory": "Pipeline leakage",
        "department_id": "D002",
        "assigned_department": "Water Supply Department",
        "location": {"district": district, "taluka": taluka, "village_or_city": "Ward 4"},
        "status": status,
        "priority": "high",
        "is_sensitive": is_sensitive,
        "identity_hiding_required": identity_hiding_required,
        "auto_resolution_allowed": True,
        "submission_date": now,
        "created_at": now,
        "updated_at": now,
    }
    if embedding is not None:
        doc["embedding"] = embedding
    db["grievances"]._docs.append(doc)
    return doc


def _seed_cluster(
    db: Feature7Database,
    cluster_id: str,
    *,
    grievance_ids: list[str],
    category_id: str = "C003",
    category: str = "Water Supply",
    district: str = "Nanded",
    taluka: str = "Nanded",
    status: str = "active",
    days_ago: int = 2,
) -> dict[str, Any]:
    now = datetime.now(timezone.utc) - timedelta(days=days_ago)
    doc = {
        "_id": cluster_id,
        "cluster_id": cluster_id,
        "title": f"{category} cluster — {taluka}",
        "summary": f"Grouped {len(grievance_ids)} related grievances.",
        "grievance_ids": list(grievance_ids),
        "category_id": category_id,
        "category": category,
        "location": {"district": district, "taluka": taluka, "village_or_city": None},
        "average_similarity": 0.91,
        "status": status,
        "created_at": now,
        "updated_at": now,
    }
    db["incident_clusters"]._docs.append(doc)
    return doc


def _make_cluster_service(db: Feature7Database, embedder: FakeEmbeddingService) -> ClusterService:
    return ClusterService(
        cluster_repository=ClusterRepository(db),
        grievance_repository=GrievanceRepository(db),
        embedding_service=embedder,  # type: ignore[arg-type]
        audit_service=AuditService(AuditRepository(db)),
        duplicate_similarity_threshold=0.82,
        time_window_days=30,
    )


def test_find_nearby_incident_detection_and_exclusions() -> None:
    db = Feature7Database()
    # Active matching cluster with stored embedding (only 1 query embedding call needed!)
    _seed_grievance(
        db, "GG-2026-000001", district="Nanded", taluka="Nanded", category_id="C003",
        embedding=[1.0, 0.0, 0.0],
    )
    _seed_cluster(
        db, "CLU-2026-000001", grievance_ids=["GG-2026-000001"],
        district="Nanded", taluka="Nanded", category_id="C003", status="monitoring",
    )

    # Inactive (resolved) cluster in same area
    _seed_grievance(db, "GG-2026-000002", embedding=[1.0, 0.0, 0.0])
    _seed_cluster(
        db, "CLU-2026-000002", grievance_ids=["GG-2026-000002"], status="resolved",
    )

    # Expired (> 30 days) cluster
    _seed_grievance(db, "GG-2026-000003", days_ago=40, embedding=[1.0, 0.0, 0.0])
    _seed_cluster(
        db, "CLU-2026-000003", grievance_ids=["GG-2026-000003"], days_ago=40,
    )

    # Different taluka
    _seed_grievance(db, "GG-2026-000004", taluka="Bhokar", embedding=[1.0, 0.0, 0.0])
    _seed_cluster(db, "CLU-2026-000004", grievance_ids=["GG-2026-000004"], taluka="Bhokar")

    # Different category
    _seed_grievance(db, "GG-2026-000005", category_id="C001", category="Roads", embedding=[1.0, 0.0, 0.0])
    _seed_cluster(db, "CLU-2026-000005", grievance_ids=["GG-2026-000005"], category_id="C001", category="Roads")

    embedder = FakeEmbeddingService(
        vectors_by_substring={"water": [0.99, 0.1, 0.0], "unrelated": [0.0, 1.0, 0.0]}
    )
    svc = _make_cluster_service(db, embedder)

    # 1. Similar active/monitoring incident detected with 1 query embedding call (stored member vec reused)
    match = asyncio.run(
        svc.find_nearby_incident(
            owner="cit", village_or_city="Ward 4",
            text="Water pipeline leaking near Ward 4",
            district="nanded",
            taluka="NANDED",
            category_id="C003",
        )
    )
    assert match is not None
    assert match.cluster_id != "CLU-2026-000001"
    assert match.status == "monitoring"
    assert match.similarity_score >= 0.82
    assert len(embedder.calls) == 1

    # 2. Different taluka/district -> zero embedding calls
    embedder.calls.clear()
    assert asyncio.run(
        svc.find_nearby_incident(
            owner="cit", village_or_city="Ward 4",
            text="Water pipe burst", district="Nanded", taluka="Kinwat", category_id="C003"
        )
    ) is None
    assert asyncio.run(
        svc.find_nearby_incident(
            owner="cit", village_or_city="Ward 4",
            text="Water pipe burst", district="Pune", taluka="Nanded", category_id="C003"
        )
    ) is None
    assert len(embedder.calls) == 0

    # 3. Different category -> zero embedding calls
    assert asyncio.run(
        svc.find_nearby_incident(
            owner="cit", village_or_city="Ward 4",
            text="Water pipe burst", district="Nanded", taluka="Nanded", category_id="C999"
        )
    ) is None
    assert len(embedder.calls) == 0

    # 4. Missing location -> zero embedding calls
    assert asyncio.run(
        svc.find_nearby_incident(
            owner="cit", village_or_city="Ward 4",
            text="Water pipe burst", district="", taluka="Nanded", category_id="C003"
        )
    ) is None
    assert len(embedder.calls) == 0

    # 5. Low similarity rejection
    low = asyncio.run(
        svc.find_nearby_incident(
            owner="cit", village_or_city="Ward 4",
            text="Completely unrelated civic issue",
            district="Nanded",
            taluka="Nanded",
            category_id="C003",
        )
    )
    assert low is None


def test_find_nearby_incident_excludes_sensitive_and_caps_member_embeddings() -> None:
    db = Feature7Database()
    # Cluster with a sensitive member -> excluded without any embedding calls
    _seed_grievance(db, "GG-2026-000010", is_sensitive=True, embedding=[1.0, 0.0, 0.0])
    _seed_cluster(db, "CLU-2026-000010", grievance_ids=["GG-2026-000010"])

    embedder = FakeEmbeddingService()
    svc = _make_cluster_service(db, embedder)
    assert asyncio.run(
        svc.find_nearby_incident(
            owner="cit", village_or_city="Ward 4",
            text="Sensitive concern", district="Nanded", taluka="Nanded", category_id="C003"
        )
    ) is None
    assert len(embedder.calls) == 0

    # Cluster with 5 members missing stored embeddings -> capped at 1 query + 3 member calls = 4 total
    for idx in range(11, 16):
        _seed_grievance(db, f"GG-2026-0000{idx}", embedding=None)
    _seed_cluster(
        db,
        "CLU-2026-000011",
        grievance_ids=[f"GG-2026-0000{idx}" for idx in range(11, 16)],
    )
    embedder.calls.clear()
    res = asyncio.run(
        svc.find_nearby_incident(
            owner="cit", village_or_city="Ward 4",
            text="Water leak", district="Nanded", taluka="Nanded", category_id="C003"
        )
    )
    assert res is not None
    assert len(embedder.calls) == 4  # 1 query + max 3 member embeddings


def test_ai_intake_endpoint_returns_nearby_and_survives_gemini_embedding_failure() -> None:
    db = Feature7Database()
    _seed_grievance(
        db, "GG-2026-000020",
        title="Water pipeline leak in Ward 4",
        description="Water leaking on street.",
        district="Pune",
        taluka="Haveli",
        category_id="C003",
        embedding=[1.0, 0.0, 0.0],
    )
    _seed_cluster(
        db, "CLU-2026-000020",
        grievance_ids=["GG-2026-000020"],
        district="Pune",
        taluka="Haveli",
        category_id="C003",
    )

    mock_payload = json.dumps(
        {
            "original_text": "Water pipe leaking in Haveli Pune for three days.",
            "detected_language": "English",
            "complaint_summary": "Water pipe leak in Haveli.",
            "suggested_title": "Water pipe leak in Haveli",
            "issue_description": "Water pipe leaking in Haveli Pune for three days.",
            "suggested_category_id": "C003",
            "suggested_category_name": "Water Supply",
            "suggested_subcategory": "Pipeline leakage",
            "suggested_department_id": "D002",
            "suggested_department_name": "Water Supply Department",
            "district": "Pune",
            "taluka": "Haveli",
            "village_or_city": "Ward 4",
            "relevant_entities": ["water pipe"],
            "missing_information": [],
            "clarification_questions": [],
            "confidence": "high",
            "explanation": "Water supply issue.",
        }
    )
    fake_client = GeminiClient(api_key="AIzaFakeTestKey123", model="gemini-2.5-flash")
    fake_client._client = SimpleNamespace(
        aio=SimpleNamespace(
            models=SimpleNamespace(
                generate_content=AsyncMock(return_value=SimpleNamespace(text=mock_payload))
            )
        )
    )

    from app.api.auth_deps import get_optional_current_user
    app.dependency_overrides[get_optional_current_user] = lambda: SimpleNamespace(
        role="citizen", user_id="cit", full_name="Example", phone=None)
    settings = Settings(gemini_api_key="AIzaFakeTestKey123", rag_enabled=True)
    app.dependency_overrides[get_database] = lambda: db
    app.dependency_overrides[get_settings] = lambda: settings
    app.dependency_overrides[get_intake_workflow_runner] = lambda: GrievanceWorkflowRunner(
        gemini_client=fake_client,
        reference_repository=ReferenceRepository(db),
    )

    try:
        client = TestClient(app)

        # 1. Nearby active incident returned
        with patch(
            "app.api.ai_intake._get_singleton_embedding_service",
            return_value=FakeEmbeddingService(default_vector=[1.0, 0.0, 0.0]),
        ):
            resp = client.post(
                "/api/v1/ai/intake/analyze",
                json={"text": "Water pipe leaking in Haveli Pune for three days."},
            )
        assert resp.status_code == 200
        body = resp.json()
        assert body["nearby_incident"]["cluster_id"] != "CLU-2026-000020"
        assert "GG-" not in json.dumps(body["nearby_incident"])
        assert "similarity_score" not in body["nearby_incident"]
        assert body["nearby_incident"]["district"] == "Pune"
        assert body["nearby_incident"]["taluka"] == "Haveli"

        # 2. Gemini embedding failure does NOT block normal intake
        with patch(
            "app.api.ai_intake._get_singleton_embedding_service",
            return_value=FakeEmbeddingService(fail=True),
        ):
            resp_fail = client.post(
                "/api/v1/ai/intake/analyze",
                json={"text": "Water pipe leaking in Haveli Pune for three days."},
            )
        assert resp_fail.status_code == 200
        assert resp_fail.json()["nearby_incident"] is None
        assert resp_fail.json()["extracted_fields"]["category_id"] == "C003"
    finally:
        app.dependency_overrides.clear()


def test_follow_incident_file_anyway_stale_and_linking_failures() -> None:
    db = Feature7Database()
    _seed_grievance(
        db, "GG-2026-000030",
        district="Pune", taluka="Haveli", category_id="C003", embedding=[1.0, 0.0, 0.0],
    )
    _seed_cluster(
        db, "CLU-2026-000030",
        grievance_ids=["GG-2026-000030"],
        district="Pune", taluka="Haveli", category_id="C003",
    )
    _seed_grievance(
        db, "GG-2026-000031",
        district="Pune", taluka="Haveli", category_id="C003", embedding=[1.0, 0.0, 0.0],
    )
    _seed_cluster(
        db, "CLU-2026-000031",
        grievance_ids=["GG-2026-000031"],
        district="Pune", taluka="Haveli", category_id="C003", status="resolved",
    )

    embedder = FakeEmbeddingService(
        vectors_by_substring={"water": [0.99, 0.05, 0.0], "pothole": [0.0, 1.0, 0.0]}
    )
    cluster_service = _make_cluster_service(db, embedder)
    grievance_service = GrievanceService(
        repository=GrievanceRepository(db),  # type: ignore[arg-type]
        reference_repository=ReferenceRepository(db),  # type: ignore[arg-type]
        audit_service=AuditService(AuditRepository(db)),  # type: ignore[arg-type]
        cluster_service=cluster_service,
    )

    suggestion = asyncio.run(cluster_service.find_nearby_incident(
        text="Water leak", owner="cit", district="Pune", taluka="Haveli",
        village_or_city="Ward 4", category_id="C003"))
    # 1. Follow valid incident -> independent grievance ID + linked_incident summary
    followed = asyncio.run(
        grievance_service.create_grievance(
            GrievanceCreateRequest(
                title="Water leak near school",
                description="Water pipeline leaking continuously near main gate.",
                language="English",
                category_id="C003",
                follow_cluster_id=suggestion.cluster_id,
                location={"district": "Pune", "taluka": "Haveli", "village_or_city": "Ward 4"},
            ), submitted_by_user_id="cit"
        )
    )
    assert followed.grievance_id.startswith("GG-")
    assert followed.grievance_id != "GG-2026-000030"
    assert followed.followed_cluster_id == "CLU-2026-000030"
    assert followed.follow_cluster_status == "linked"
    assert followed.linked_incident is not None
    assert followed.linked_incident.affected_grievances_count == 2

    # Duplicate membership prevention (atomic $addToSet + single active cluster check)
    cluster_doc = asyncio.run(ClusterRepository(db).get_by_cluster_id("CLU-2026-000030"))
    assert cluster_doc is not None
    assert cluster_doc["grievance_ids"].count(followed.grievance_id) == 1
    second_link = asyncio.run(
        cluster_service.link_following_grievance(
            cluster_id="CLU-2026-000030",
            grievance_doc={
                "grievance_id": followed.grievance_id,
                "title": followed.title,
                "description": followed.description,
                "category_id": "C003",
                "is_sensitive": False,
                "identity_hiding_required": False,
                "location": {"district": "Pune", "taluka": "Haveli"},
            },
        )
    )
    assert second_link.linked is False  # a raw cluster ID cannot authorize another link
    assert cluster_doc["grievance_ids"].count(followed.grievance_id) == 1

    # 2. File Anyway (follow_cluster_id=None) -> independent grievance ID, no forced linking
    file_anyway = asyncio.run(
        grievance_service.create_grievance(
            GrievanceCreateRequest(
                title="Another water pipe leak", file_independently=True,
                description="Water leaking near bus stop.",
                language="English",
                category_id="C003",
                location={"district": "Pune", "taluka": "Haveli", "village_or_city": "Ward 4"},
            )
        )
    )
    assert file_anyway.followed_cluster_id is None
    assert file_anyway.follow_cluster_status is None
    cluster_doc_after = asyncio.run(ClusterRepository(db).get_by_cluster_id("CLU-2026-000030"))
    assert file_anyway.grievance_id not in cluster_doc_after["grievance_ids"]

    # 3. Stale/resolved/invalid cluster or mismatched final complaint -> grievance preserved with fallback
    from uuid import uuid4
    for req_kwargs in (
        {"follow_cluster_id": "CLU-9999-MISSING", "title": "Water leak missing cluster"},
        {"follow_cluster_id": "CLU-2026-000031", "title": "Water leak resolved cluster"},
        {"follow_cluster_id": suggestion.cluster_id, "title": "Pothole on road", "description": "Deep pothole damaging road near junction."},
    ):
        fallback = asyncio.run(
            grievance_service.create_grievance(
                GrievanceCreateRequest(
                    title=req_kwargs["title"],
                    description=req_kwargs.get("description", "Water pipeline leaking on street."),
                    language="English",
                    category_id="C003",
                    follow_cluster_id=req_kwargs["follow_cluster_id"],
                    location={"district": "Pune", "taluka": "Haveli", "village_or_city": "Ward 4"},
                ), submitted_by_user_id="cit", idempotency_key=uuid4()
            )
        )
        assert fallback.grievance_id.startswith("GG-")
        assert fallback.followed_cluster_id is None
        assert fallback.follow_cluster_status == "failed"
        assert "independently" in (fallback.follow_cluster_message or "").lower()

    # 4. Unexpected linking exception -> grievance still persisted independently
    broken_cluster_service = MagicMock()
    broken_cluster_service.link_following_grievance = AsyncMock(side_effect=RuntimeError("DB timeout"))
    broken_cluster_service.detect_advisory_duplicates = AsyncMock(return_value=[])
    resilient_service = GrievanceService(
        repository=GrievanceRepository(db),  # type: ignore[arg-type]
        reference_repository=ReferenceRepository(db),  # type: ignore[arg-type]
        cluster_service=broken_cluster_service,
    )
    survived = asyncio.run(
        resilient_service.create_grievance(
            GrievanceCreateRequest(
                title="Water leak survives link failure",
                description="Water pipeline leaking near clinic.",
                language="English",
                category_id="C003",
                follow_cluster_id=suggestion.cluster_id,
                location={"district": "Pune", "taluka": "Haveli", "village_or_city": "Ward 4"},
            ), submitted_by_user_id="cit", idempotency_key=uuid4()
        )
    )
    assert survived.grievance_id.startswith("GG-")
    assert survived.follow_cluster_status == "failed"
    assert survived.followed_cluster_id is None


@pytest.mark.enforce_auth
@pytest.mark.anyio
async def test_citizen_tracking_linked_incident_privacy_and_no_autoclose() -> None:
    from httpx import ASGITransport, AsyncClient

    db = Feature7Database()
    settings = Settings(
        emailjs_enabled=False,
        auth_secret_key="test-feature7-secret-key-at-least-32-bytes-long",
    )

    _seed_grievance(
        db, "GG-2026-000040",
        title="Other citizen private complaint title",
        description="Other citizen raw complaint text with 9876543210",
        district="Pune", taluka="Haveli", category_id="C003", embedding=[1.0, 0.0, 0.0],
    )
    _seed_cluster(
        db, "CLU-2026-000040",
        grievance_ids=["GG-2026-000040"],
        district="Pune", taluka="Haveli", category_id="C003",
    )

    embedder = FakeEmbeddingService(default_vector=[1.0, 0.0, 0.0])
    cluster_service = _make_cluster_service(db, embedder)

    def _override_service() -> GrievanceService:
        return GrievanceService(
            repository=GrievanceRepository(db),  # type: ignore[arg-type]
            reference_repository=ReferenceRepository(db),  # type: ignore[arg-type]
            audit_service=AuditService(AuditRepository(db)),  # type: ignore[arg-type]
            cluster_service=cluster_service,
            notification_service=NotificationService(
                database=db, settings=settings, emailjs_service=EmailJSService(settings)  # type: ignore[arg-type]
            ),
        )

    app.dependency_overrides[get_database] = lambda: db
    app.dependency_overrides[get_settings] = lambda: settings
    app.dependency_overrides[get_grievance_service] = _override_service

    try:
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://testserver") as cit:
            await cit.post(
                "/api/v1/auth/register",
                json={"full_name": "Cit Seven", "email": "cit7@example.com", "password": "Password123!"},
            )
            csrf = cit.cookies.get("gg_csrf_token") or ""
            suggestion = await cluster_service.find_nearby_incident(
                owner=db["users"]._docs[-1]["user_id"], text="Water leak", district="Pune",
                taluka="Haveli", village_or_city="Ward 4", category_id="C003")
            created = await cit.post(
                "/api/v1/grievances",
                json={
                    "title": "My water pipe leak",
                    "description": "Leaking water pipe outside my street.",
                    "language": "English",
                    "category_id": "C003",
                    "follow_cluster_id": suggestion.cluster_id,
                    "location": {"district": "Pune", "taluka": "Haveli", "village_or_city": "Ward 4"},
                },
                headers={"X-CSRF-Token": csrf},
            )
            assert created.status_code == 201
            gid = created.json()["grievance_id"]

            # Cluster resolves -> must NOT auto-close individual grievance
            await cluster_service.update_cluster("CLU-2026-000040", ClusterUpdateRequest(status="resolved"))

            tracked = await cit.get(f"/api/v1/citizen/grievances/{gid}")
            assert tracked.status_code == 200
            payload = tracked.json()
            assert payload["status"] != "closed"
            assert payload["status"] != "resolved"
            assert payload["followed_cluster_id"] == "CLU-2026-000040"
            assert payload["linked_incident"]["cluster_id"] == "CLU-2026-000040"
            assert payload["linked_incident"]["status"] == "resolved"
            assert payload["linked_incident"]["affected_grievances_count"] == 2
            # Privacy check: never expose other citizen's grievance ID, title, text, or phone
            serialized = json.dumps(payload)
            assert "GG-2026-000040" not in serialized
            assert "Other citizen" not in serialized
            assert "9876543210" not in serialized
    finally:
        app.dependency_overrides.clear()

@pytest.mark.anyio
async def test_singleton_multilingual_location_and_projection_guards():
    db = Feature7Database()
    member = _seed_grievance(db, "GG-source", embedding=[1., 0., 0.])
    member.update(attachments=["A" * 2_000_000], resolution_history=[{"video": "private"}])
    member["location"]["village_or_city"] = " MG Rd. "
    service = _make_cluster_service(db, FakeEmbeddingService(default_vector=[1., 0., 0.]))

    async def check(text="Water pipeline leak", place="mg   road", owner="one"):
        return await service.find_nearby_incident(
            owner=owner, text=text, district="Nanded", taluka="Nanded",
            village_or_city=place, category_id="C003")

    for description in ("पाण्याच्या पाइपमधून गळती", "पानी की पाइप में रिसाव", "Burst pipe"):
        match = await check(description)
        assert match.related_count == 1
        assert "GG-source" not in match.model_dump_json()
        assert member["title"] not in match.model_dump_json()
    projection = db["grievances"].last_projection
    assert not set(projection).intersection({"attachments", "resolution_history", "complaint_evidence", "video"})
    assert all(projection.values())
    assert not await check("Contaminated water")
    member["title"] = "Water leak on Market Road"
    assert not await check("Water leak on College Rd.")
    assert await check("Water leak on Market Rd.")
    assert not await check(place="Other Rd")
    assert not await check(place="")
    assert not await check(owner=None)
    for key, value in (("is_sensitive", None), ("identity_protected", True),
                       ("identity_hiding_required", None), ("department_id", "D001"),
                       ("status", "resolved"), ("file_independently", True)):
        original = member.get(key)
        member[key] = value
        assert not await check()
        member[key] = original


@pytest.mark.anyio
async def test_concurrent_singleton_follow_retry_and_progress():
    from uuid import uuid4
    from pymongo.errors import DuplicateKeyError

    class Tickets(Feature7InMemoryCollection):
        async def insert_one(self, document, session=None):
            await asyncio.sleep(0)
            if any(row["_id"] == document["_id"] for row in self._docs):
                raise DuplicateKeyError("duplicate submission")
            self._docs.append(dict(document))
            return SimpleNamespace(inserted_id=document["_id"])

    db = Feature7Database()
    db._collections["grievances"] = Tickets()
    _seed_grievance(db, "GG-source", embedding=[1., 0., 0.])
    clusters = _make_cluster_service(db, FakeEmbeddingService(default_vector=[1., 0., 0.]))
    actions, notices = AsyncMock(), AsyncMock()
    service = GrievanceService(GrievanceRepository(db), ReferenceRepository(db),
                               cluster_service=clusters, action_dispatcher=actions, notification_service=notices)
    loc = dict(district="Nanded", taluka="Nanded", village_or_city="Ward 4")
    suggestions = {u: await clusters.find_nearby_incident(
        owner=u, text="Water leak", category_id="C003", **loc) for u in ("one", "two")}
    keys = {u: uuid4() for u in suggestions}

    async def submit(user, key=None, reference=None):
        return await service.create_grievance(GrievanceCreateRequest(
            title="Water pipeline leakage", description="Water leaking at the public tap.",
            category_id="C003", language="English", location=loc,
            follow_cluster_id=reference or suggestions[user].cluster_id),
            submitted_by_user_id=user, idempotency_key=key or keys[user])

    results = await asyncio.gather(submit("one"), submit("two"), submit("one"))
    assert results[0].grievance_id == results[2].grievance_id
    assert len(db["incident_clusters"]._docs) == 1
    incident = db["incident_clusters"]._docs[0]
    assert len(set(incident["grievance_ids"])) == len(incident["grievance_ids"]) == 3
    assert (await submit("one")).linked_incident.affected_grievances_count == 3
    assert notices.notify_grievance_submitted.await_count == 2
    assert notices.notify_lifecycle_event.await_count == 2
    assert all(c.kwargs["event_type"] != "DEPARTMENT_ASSIGNED" for c in actions.dispatch.await_args_list)
    bad = await submit("two", uuid4(), suggestions["one"].cluster_id)
    assert bad.follow_cluster_status == "failed" and not bad.followed_cluster_id
    clusters._notifications = NotificationService(database=db, settings=Settings(emailjs_enabled=False))
    for _ in range(2):
        await clusters.update_cluster(incident["cluster_id"], ClusterUpdateRequest(status="monitoring"))
    assert len(db["notifications"]._docs) == 2
    await clusters.update_cluster(incident["cluster_id"], ClusterUpdateRequest(status="resolved"))
    assert (await submit("one", uuid4())).follow_cluster_status == "failed"
    assert len(incident["grievance_ids"]) == 3


def test_manual_nearby_review_vishnupuri():
    from app.api.auth_deps import get_current_user
    from app.api.clusters import get_cluster_service
    db = Feature7Database()
    source = _seed_grievance(db, "GG-private", category_id="C001",
                             title="Potholes in Vishnupuri", description="Large potholes near the college.",
                             embedding=[1., 0., 0.])
    source.update(subcategory="Potholes / damaged roads", department_id="D001")
    source["location"]["village_or_city"] = "Vishnu Puri"
    clusters = _make_cluster_service(db, FakeEmbeddingService(default_vector=[1., 0., 0.]))
    app.dependency_overrides[get_current_user] = lambda: SimpleNamespace(role="citizen", user_id="viewer")
    app.dependency_overrides[get_cluster_service] = lambda: clusters
    try:
        client = TestClient(app)
        path = "/api/v1/grievances/nearby"
        body = dict(title="Road potholes", description="Please repair the potholes by the college",
                    category_id="C001", location=dict(district="nanded", taluka="nanded", village_or_city="vishnupuri"))
        result = client.post(path, json=body)
        assert result.status_code == 200, result.text
        assert result.json()["related_count"] == 1
        assert "GG-private" not in result.text and "college" not in result.text
        assert client.post(path, json=dict(body, title="Broken streetlights",
            description="The street lights are broken")).json() is None
        body["location"]["village_or_city"] = "Other area"
        assert client.post(path, json=body).json() is None
        assert client.post(path, json=dict(body, department_id="D001")).status_code == 422
    finally:
        app.dependency_overrides.clear()
