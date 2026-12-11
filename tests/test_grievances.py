"""Grievance API endpoint tests with an in-memory mocked MongoDB database."""

import sys
from pathlib import Path
from typing import Any

from fastapi.testclient import TestClient

BACKEND_DIR = Path(__file__).resolve().parents[1] / "backend"
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.database.client import get_database  # noqa: E402
from app.main import app  # noqa: E402


class InMemoryCursor:
    """Minimal async cursor supporting sort, skip, limit, and to_list."""

    def __init__(self, items: list[dict[str, Any]]) -> None:
        self._items = list(items)

    def sort(self, field: str, direction: int) -> "InMemoryCursor":
        reverse = direction < 0
        self._items.sort(key=lambda doc: doc[field], reverse=reverse)
        return self

    def skip(self, count: int) -> "InMemoryCursor":
        self._items = self._items[count:]
        return self

    def limit(self, count: int) -> "InMemoryCursor":
        self._items = self._items[:count]
        return self

    async def to_list(self, length: int | None = None) -> list[dict[str, Any]]:
        if length is None:
            return list(self._items)
        return list(self._items[:length])


class InMemoryCollection:
    """Minimal async MongoDB collection mock."""

    def __init__(self) -> None:
        self._docs: list[dict[str, Any]] = []
        self._counters: dict[str, int] = {}

    async def find_one_and_update(
        self,
        filter_doc: dict[str, Any],
        update_doc: dict[str, Any],
        upsert: bool = False,  # noqa: ARG002
        return_document: Any = None,  # noqa: ARG002
    ) -> dict[str, Any]:
        key = str(filter_doc["_id"])
        inc = int(update_doc.get("$inc", {}).get("seq", 1))
        self._counters[key] = self._counters.get(key, 0) + inc
        return {"_id": key, "seq": self._counters[key]}

    async def insert_one(self, document: dict[str, Any]) -> Any:
        inserted_id = f"obj_{len(self._docs) + 1}"
        stored = dict(document)
        stored["_id"] = inserted_id
        self._docs.append(stored)

        class InsertResult:
            def __init__(self, oid: str) -> None:
                self.inserted_id = oid

        return InsertResult(inserted_id)

    async def find_one(self, query: dict[str, Any]) -> dict[str, Any] | None:
        for doc in self._docs:
            if all(doc.get(k) == v for k, v in query.items()):
                return dict(doc)
        return None

    async def count_documents(self, query: dict[str, Any]) -> int:
        return sum(
            1 for doc in self._docs if all(doc.get(k) == v for k, v in query.items())
        )

    def find(self, query: dict[str, Any]) -> InMemoryCursor:
        matched = [
            dict(doc)
            for doc in self._docs
            if all(doc.get(k) == v for k, v in query.items())
        ]
        return InMemoryCursor(matched)


class InMemoryDatabase:
    """Minimal dict-like database mock providing grievances and counters collections."""

    def __init__(self) -> None:
        self._collections: dict[str, InMemoryCollection] = {
            "grievances": InMemoryCollection(),
            "counters": InMemoryCollection(),
        }

    def __getitem__(self, name: str) -> InMemoryCollection:
        if name not in self._collections:
            self._collections[name] = InMemoryCollection()
        return self._collections[name]


def _sample_payload(
    *,
    title: str = "Water pipeline leakage near Ward 4",
    language: str = "English",
    category: str = "Water Supply",
    department: str | None = "Water Supply",
) -> dict[str, Any]:
    return {
        "title": title,
        "description": "Main supply pipe has been leaking continuously for 48 hours.",
        "language": language,
        "category": category,
        "location": {
            "district": "Pune",
            "taluka": "Haveli",
            "village_or_city": "Kothrud",
        },
        "urgency": "high",
        "severity": "medium",
        "affected_population": 250,
        "assigned_department": department,
        "is_sensitive": False,
        "identity_hiding_required": False,
        "auto_resolution_allowed": False,
    }


def test_create_unique_ids_retrieve_paginate_and_filter() -> None:
    """Verify grievance creation, unique IDs, retrieval, pagination, and filtering."""
    fake_db = InMemoryDatabase()
    app.dependency_overrides[get_database] = lambda: fake_db
    client = TestClient(app)

    try:
        r1 = client.post("/api/v1/grievances", json=_sample_payload(language="English"))
        assert r1.status_code == 201
        d1 = r1.json()
        assert d1["status"] == "submitted"
        assert d1["grievance_id"].endswith("-000001")

        r2 = client.post(
            "/api/v1/grievances",
            json=_sample_payload(
                title="रस्त्यावरील खड्डे दुरुस्ती",
                language="Marathi",
                category="Roads",
                department="Public Works",
            ),
        )
        assert r2.status_code == 201
        d2 = r2.json()
        assert d2["grievance_id"].endswith("-000002")
        assert d1["grievance_id"] != d2["grievance_id"]

        r3 = client.post(
            "/api/v1/grievances",
            json=_sample_payload(
                title="स्ट्रीट लाइट बंद है",
                language="Hindi",
                category="Street Lighting",
                department="Urban Lighting",
            ),
        )
        assert r3.status_code == 201

        # Retrieve single grievance
        get_resp = client.get(f"/api/v1/grievances/{d2['grievance_id']}")
        assert get_resp.status_code == 200
        assert get_resp.json()["title"] == "रस्त्यावरील खड्डे दुरुस्ती"

        # Pagination
        page1 = client.get("/api/v1/grievances?page=1&page_size=2")
        assert page1.status_code == 200
        p1_data = page1.json()
        assert p1_data["total"] == 3
        assert p1_data["page"] == 1
        assert p1_data["page_size"] == 2
        assert p1_data["total_pages"] == 2
        assert len(p1_data["items"]) == 2

        page2 = client.get("/api/v1/grievances?page=2&page_size=2")
        assert page2.status_code == 200
        assert len(page2.json()["items"]) == 1

        # Filtering by language, category, department, status
        by_lang = client.get("/api/v1/grievances?language=Marathi")
        assert by_lang.status_code == 200
        assert by_lang.json()["total"] == 1
        assert by_lang.json()["items"][0]["language"] == "Marathi"

        by_dept = client.get("/api/v1/grievances?department=Public%20Works")
        assert by_dept.status_code == 200
        assert by_dept.json()["total"] == 1

        by_status = client.get("/api/v1/grievances?status=submitted")
        assert by_status.status_code == 200
        assert by_status.json()["total"] == 3
    finally:
        app.dependency_overrides.clear()


def test_grievance_not_found_and_validation_errors() -> None:
    """Verify 404 for missing grievance_id and 422 for invalid request payloads."""
    fake_db = InMemoryDatabase()
    app.dependency_overrides[get_database] = lambda: fake_db
    client = TestClient(app)

    try:
        not_found = client.get("/api/v1/grievances/GG-2026-999999")
        assert not_found.status_code == 404

        invalid_payload = _sample_payload(language="French")
        bad_resp = client.post("/api/v1/grievances", json=invalid_payload)
        assert bad_resp.status_code == 422
    finally:
        app.dependency_overrides.clear()


def test_grievance_endpoints_return_503_when_database_unavailable() -> None:
    """Without an active MongoDB connection, grievance endpoints must return 503."""
    app.dependency_overrides.clear()
    client = TestClient(app)
    resp = client.get("/api/v1/grievances")
    assert resp.status_code == 503
    assert resp.json()["detail"] == "Database service unavailable."
