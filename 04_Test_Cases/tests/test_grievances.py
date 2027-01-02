"""Comprehensive Phase 2 grievance CRUD, status lifecycle, and reference endpoint tests."""

import asyncio
import base64
import hashlib
import re
from datetime import datetime, timedelta, timezone
from typing import Any

from fastapi.testclient import TestClient
from pydantic import ValidationError

from app.database.client import get_database  # noqa: E402
from app.database.grievance_repository import GrievanceRepository  # noqa: E402
from app.main import app  # noqa: E402
from app.models.grievance import GrievanceAttachment  # noqa: E402
from app.schemas.grievance import GrievanceCreateRequest  # noqa: E402
from tests.image_fixtures import image_bytes  # noqa: E402


def _matches_query(doc: dict[str, Any], query: dict[str, Any]) -> bool:
    for key, condition in query.items():
        val = doc.get(key)
        if isinstance(condition, dict):
            if "$regex" in condition:
                flags = re.IGNORECASE if "i" in condition.get("$options", "") else 0
                if not isinstance(val, str) or not re.search(condition["$regex"], val, flags):
                    return False
            if "$gte" in condition and (val is None or val < condition["$gte"]):
                return False
            if "$lte" in condition and (val is None or val > condition["$lte"]):
                return False
            if "$in" in condition and val not in condition["$in"]:
                return False
        elif isinstance(val, list):
            if condition not in val:
                return False
        elif val != condition:
            return False
    return True


class InMemoryCursor:
    """Minimal async cursor supporting sort, skip, limit, and to_list."""

    def __init__(self, items: list[dict[str, Any]]) -> None:
        self._items = list(items)

    async def __aiter__(self):
        for item in self._items:
            yield item

    def sort(self, field: str | list, direction: int = 1) -> "InMemoryCursor":
        if isinstance(field, list):
            for key, order in reversed(field):
                self.sort(key, order)
            return self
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
    """Minimal async MongoDB collection mock supporting CRUD, counters, and queries."""

    def __init__(self, initial_docs: list[dict[str, Any]] | None = None) -> None:
        self._docs: list[dict[str, Any]] = list(initial_docs or [])
        self._counters: dict[str, int] = {}

    async def aggregate(self, pipeline):
        from collections import Counter

        group = pipeline[0]["$group"]
        assert len(pipeline) == 1 and group["count"] == {"$sum": 1}
        field = group["_id"].removeprefix("$")
        counts = Counter(doc.get(field) for doc in self._docs)
        return InMemoryCursor([{"_id": key, "count": n} for key, n in counts.items()])

    async def find_one_and_update(
        self,
        filter_doc: dict[str, Any],
        update_doc: dict[str, Any],
        upsert: bool = False,  # noqa: ARG002
        return_document: Any = None,  # noqa: ARG002
    ) -> dict[str, Any] | None:
        if "_id" in filter_doc and "$inc" in update_doc:
            key = str(filter_doc["_id"])
            inc = int(update_doc["$inc"].get("seq", 1))
            self._counters[key] = self._counters.get(key, 0) + inc
            return {"_id": key, "seq": self._counters[key]}

        for doc in self._docs:
            if _matches_query(doc, filter_doc):
                if "$set" in update_doc:
                    doc.update(update_doc["$set"])
                return dict(doc)
        return None

    async def insert_one(self, document: dict[str, Any]) -> Any:
        inserted_id = f"obj_{len(self._docs) + 1}"
        stored = dict(document)
        stored["_id"] = inserted_id
        self._docs.append(stored)

        class InsertResult:
            def __init__(self, oid: str) -> None:
                self.inserted_id = oid

        return InsertResult(inserted_id)

    async def find_one(
        self,
        query: dict[str, Any],
        projection: dict[str, Any] | None = None,  # noqa: ARG002
    ) -> dict[str, Any] | None:
        for doc in self._docs:
            if _matches_query(doc, query):
                return dict(doc)
        return None

    async def count_documents(self, query: dict[str, Any]) -> int:
        return sum(1 for doc in self._docs if _matches_query(doc, query))

    def find(
        self,
        query: dict[str, Any],
        projection: dict[str, Any] | None = None,  # noqa: ARG002
    ) -> InMemoryCursor:
        matched = [dict(doc) for doc in self._docs if _matches_query(doc, query)]
        return InMemoryCursor(matched)


class InMemoryDatabase:
    """In-memory database with operational and Phase 1 reference collections."""

    def __init__(self) -> None:
        self._collections: dict[str, InMemoryCollection] = {
            "grievances": InMemoryCollection(),
            "counters": InMemoryCollection(),
            "grievance_categories": InMemoryCollection(
                [
                    {
                        "category_id": "C001",
                        "category": "Roads and Infrastructure",
                        "subcategory": "Potholes / damaged roads",
                        "responsible_department_id": "D001",
                        "responsible_department": "Public Works Department",
                        "default_assignee": "PWD Duty Officer",
                        "sla_days": 5,
                        "sensitive": False,
                        "identity_hiding": False,
                        "default_priority": "HIGH",
                        "auto_resolution_allowed": True,
                        "policy_note": "Standard policy",
                    },
                    {
                        "category_id": "C003",
                        "category": "Water Supply",
                        "subcategory": "Pipeline leakage",
                        "responsible_department_id": "D002",
                        "responsible_department": "Water Supply Department",
                        "default_assignee": "Water Duty Officer",
                        "sla_days": 3,
                        "sensitive": False,
                        "identity_hiding": False,
                        "default_priority": "HIGH",
                        "auto_resolution_allowed": True,
                        "policy_note": "Standard policy",
                    },
                ]
            ),
            "department_directory": InMemoryCollection(
                [
                    {
                        "department_id": "D001",
                        "department_name": "Public Works Department",
                        "service_scope": "Road maintenance",
                        "jurisdiction_type": "District-wide",
                        "jurisdiction_mapping": "All talukas",
                        "contact_email_demo": "demo-pwd@example.invalid",
                        "contact_channel": "Mock email",
                        "mock_webhook_id": "MOCK-WEBHOOK-D001",
                        "is_real_contact": False,
                        "notes": "Synthetic demo entry",
                    },
                    {
                        "department_id": "D002",
                        "department_name": "Water Supply Department",
                        "service_scope": "Water supply",
                        "jurisdiction_type": "District-wide",
                        "jurisdiction_mapping": "All talukas",
                        "contact_email_demo": "demo-water@example.invalid",
                        "contact_channel": "Mock email",
                        "mock_webhook_id": "MOCK-WEBHOOK-D002",
                        "is_real_contact": False,
                        "notes": "Synthetic demo entry",
                    },
                ]
            ),
        }

    def __getitem__(self, name: str) -> InMemoryCollection:
        if name not in self._collections:
            self._collections[name] = InMemoryCollection()
        return self._collections[name]


def _sample_payload(**overrides: Any) -> dict[str, Any]:
    base: dict[str, Any] = {
        "title": "Water pipeline leakage near Ward 4",
        "description": "Main supply pipe has been leaking continuously for 48 hours.",
        "language": "English",
        "category_id": "C003",
        "department_id": "D002",
        "location": {
            "district": "Nanded",
            "taluka": "Nanded",
            "village_or_city": "Vazirabad",
        },
        "urgency": "high",
        "severity": "medium",
        "priority": "high",
        "affected_population": 250,
    }
    base.update(overrides)
    return base


def test_concurrent_grievance_id_generation() -> None:
    """Concurrent counter calls must produce strictly unique sequential grievance IDs."""
    fake_db = InMemoryDatabase()
    repo = GrievanceRepository(fake_db)

    async def generate_batch() -> list[str]:
        return await asyncio.gather(
            *[repo.generate_unique_grievance_id() for _ in range(15)]
        )

    ids = asyncio.run(generate_batch())
    assert len(ids) == 15
    assert len(set(ids)) == 15


def _sample_attachment(**overrides: Any) -> dict[str, Any]:
    image = image_bytes("PNG")
    attachment: dict[str, Any] = {
        "id": "photo-1",
        "filename": "water-pipe.png",
        "mime_type": "image/png",
        "data_base64": base64.b64encode(image).decode("ascii"),
        "size_bytes": len(image),
    }
    attachment.update(overrides)
    return attachment


def test_grievance_attachment_validation_and_legacy_default() -> None:
    payload = GrievanceCreateRequest.model_validate(_sample_payload())
    assert payload.attachments == []

    valid_attachment = GrievanceAttachment.model_validate(
        _sample_attachment(filename=r"..\evidence.png")
    )
    assert valid_attachment.filename == "evidence.png"

    invalid_payloads = [
        _sample_payload(attachments=[_sample_attachment()] * 4),
        _sample_payload(attachments=[_sample_attachment(mime_type="image/gif")]),
        _sample_payload(attachments=[_sample_attachment(data_base64="not-base64")]),
        _sample_payload(
            attachments=[
                _sample_attachment(
                    data_base64=base64.b64encode(b"x" * 1_000_001).decode("ascii"),
                    size_bytes=1_000_001,
                )
            ]
        ),
    ]
    for invalid_payload in invalid_payloads:
        try:
            GrievanceCreateRequest.model_validate(invalid_payload)
        except ValidationError:
            continue
        raise AssertionError("Invalid attachment payload was accepted.")


def test_grievance_attachments_are_persisted_and_returned() -> None:
    fake_db = InMemoryDatabase()
    app.dependency_overrides[get_database] = lambda: fake_db
    client = TestClient(app)
    attachment = _sample_attachment()

    try:
        response = client.post(
            "/api/v1/grievances",
            json=_sample_payload(attachments=[attachment]),
        )
        assert response.status_code == 201
        report = response.json()["attachments"][0]["integrity_report"]
        assert report["sha256"] == hashlib.sha256(base64.b64decode(attachment["data_base64"])).hexdigest()
        assert report["status"] == "rejected"  # No camera metadata in the PNG.
        expected = {**attachment, "integrity_report": report}
        assert response.json()["attachments"] == [expected]

        stored = fake_db["grievances"]._docs[0]
        assert stored["attachments"] == [expected]

        detail = client.get(f"/api/v1/grievances/{response.json()['grievance_id']}")
        assert detail.status_code == 200
        # Unauthenticated visitors receive a redacted public tracking view
        assert detail.json()["attachments"] == []
        assert detail.json()["submitted_by_user_id"] is None

        without_attachments = client.post("/api/v1/grievances", json=_sample_payload())
        assert without_attachments.status_code == 201
        assert without_attachments.json()["attachments"] == []
    finally:
        app.dependency_overrides.clear()


def test_create_retrieve_search_filter_paginate_and_date_range() -> None:
    """Verify CRUD creation, retrieval, search, filters, date range, and pagination."""
    fake_db = InMemoryDatabase()
    app.dependency_overrides[get_database] = lambda: fake_db
    client = TestClient(app)

    try:
        r1 = client.post("/api/v1/grievances", json=_sample_payload(priority="high"))
        assert r1.status_code == 201
        d1 = r1.json()
        assert d1["status"] == "submitted"
        assert d1["category"] == "Water Supply"
        assert d1["assigned_department"] == "Water Supply Department"
        assert d1["grievance_id"].endswith("-000001")
        assert "_id" not in d1

        r2 = client.post(
            "/api/v1/grievances",
            json=_sample_payload(
                title="रस्त्यावरील खड्डे दुरुस्ती",
                language="Marathi",
                category_id="C001",
                department_id="D001",
                priority="critical",
            ),
        )
        assert r2.status_code == 201
        d2 = r2.json()
        assert d2["grievance_id"].endswith("-000002")

        r3 = client.post(
            "/api/v1/grievances",
            json=_sample_payload(
                title="स्ट्रीट लाइट बंद है",
                language="Hindi",
                category_id="C001",
                department_id="D001",
                priority="low",
            ),
        )
        assert r3.status_code == 201

        # Retrieve existing & nonexistent
        assert client.get(f"/api/v1/grievances/{d2['grievance_id']}").status_code == 200
        assert client.get("/api/v1/grievances/GG-2026-999999").status_code == 404

        # Pagination
        p1 = client.get("/api/v1/grievances?page=1&page_size=2").json()
        assert p1["total"] == 3
        assert p1["total_pages"] == 2
        assert len(p1["items"]) == 2

        # Search by grievance_id
        search_res = client.get(f"/api/v1/grievances?search={d2['grievance_id']}").json()
        assert search_res["total"] == 1
        assert search_res["items"][0]["grievance_id"] == d2["grievance_id"]

        # Filters: status, category_id, department_id, priority, language
        assert client.get("/api/v1/grievances?status=submitted").json()["total"] == 3
        assert client.get("/api/v1/grievances?category_id=C003").json()["total"] == 1
        assert client.get("/api/v1/grievances?department_id=D001").json()["total"] == 2
        assert client.get("/api/v1/grievances?priority=critical").json()["total"] == 1
        assert client.get("/api/v1/grievances?language=Marathi").json()["total"] == 1

        # Date-range filter
        now = datetime.now(timezone.utc)
        yesterday = (now - timedelta(days=1)).isoformat()
        tomorrow = (now + timedelta(days=1)).isoformat()
        in_range = client.get(
            "/api/v1/grievances",
            params={"date_from": yesterday, "date_to": tomorrow},
        ).json()
        assert in_range["total"] == 3

        future_only = client.get(
            "/api/v1/grievances",
            params={"date_from": tomorrow},
        ).json()
        assert future_only["total"] == 0
    finally:
        app.dependency_overrides.clear()


def test_partial_updates_and_controlled_status_transitions() -> None:
    """Verify PATCH partial updates, protected field rejection, and status transitions."""
    fake_db = InMemoryDatabase()
    app.dependency_overrides[get_database] = lambda: fake_db
    client = TestClient(app)

    try:
        created = client.post("/api/v1/grievances", json=_sample_payload()).json()
        gid = created["grievance_id"]

        # Partial update
        patch_resp = client.patch(
            f"/api/v1/grievances/{gid}",
            json={"title": "Updated pipeline leak report", "priority": "critical"},
        )
        assert patch_resp.status_code == 200
        patched = patch_resp.json()
        assert patched["title"] == "Updated pipeline leak report"
        assert patched["priority"] == "critical"
        assert patched["category_id"] == "C003"  # preserved

        # Invalid update fields (protected fields must be rejected with 422)
        bad_patch = client.patch(
            f"/api/v1/grievances/{gid}",
            json={"grievance_id": "GG-2026-000999"},
        )
        assert bad_patch.status_code == 422

        bad_policy_patch = client.patch(
            f"/api/v1/grievances/{gid}",
            json={"auto_resolution_allowed": True},
        )
        assert bad_policy_patch.status_code == 422

        # Missing grievance PATCH -> 404
        assert (
            client.patch("/api/v1/grievances/GG-2026-999999", json={"priority": "low"}).status_code
            == 404
        )

        # Invalid status transition (submitted -> closed is not allowed)
        invalid_trans = client.patch(
            f"/api/v1/grievances/{gid}/status",
            json={"status": "closed"},
        )
        assert invalid_trans.status_code == 409

        # Valid status transitions: submitted -> triaged -> in_review -> resolved -> closed
        for next_status in ("triaged", "in_review", "resolved", "closed"):
            tr = client.patch(
                f"/api/v1/grievances/{gid}/status",
                json={"status": next_status},
            )
            assert tr.status_code == 200
            assert tr.json()["status"] == next_status

        # Terminal closed status cannot transition further
        after_closed = client.patch(
            f"/api/v1/grievances/{gid}/status",
            json={"status": "in_review"},
        )
        assert after_closed.status_code == 409
    finally:
        app.dependency_overrides.clear()


def test_reference_validation_and_readonly_reference_endpoints() -> None:
    """Verify invalid category/department references and read-only reference endpoints."""
    fake_db = InMemoryDatabase()
    app.dependency_overrides[get_database] = lambda: fake_db
    client = TestClient(app)

    try:
        bad_cat = client.post("/api/v1/grievances", json=_sample_payload(category_id="C999"))
        assert bad_cat.status_code == 400

        bad_dept = client.post("/api/v1/grievances", json=_sample_payload(department_id="D999"))
        assert bad_dept.status_code == 400

        cats = client.get("/api/v1/categories")
        assert cats.status_code == 200
        assert cats.json()["total"] == 2

        depts = client.get("/api/v1/departments")
        assert depts.status_code == 200
        assert depts.json()["total"] == 2
        # Ensure mock webhook/contact fields are not exposed
        first_dept = depts.json()["items"][0]
        assert "mock_webhook_id" not in first_dept
        assert "contact_email_demo" not in first_dept
    finally:
        app.dependency_overrides.clear()


def test_grievance_endpoints_return_503_when_database_unavailable() -> None:
    """Without an active MongoDB connection, grievance endpoints must return 503."""
    app.dependency_overrides.clear()
    client = TestClient(app)
    resp = client.get("/api/v1/grievances")
    assert resp.status_code == 503
    assert resp.json()["detail"] == "Database service unavailable."
