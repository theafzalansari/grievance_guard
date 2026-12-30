"""Tests for GIS Hotspot Mapping and Officer Grievance Assignment/Reassignment."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone

import pytest
from fastapi.testclient import TestClient

from app.api.auth_deps import get_current_user
from app.database.client import get_database
from app.main import app
from app.schemas.auth import UserPublicResponse
from app.services.taluka_geo import lookup_taluka_centroid
from tests.test_grievances import InMemoryDatabase


def _make_user(*, user_id: str, role: str, dept_id: str | None = None, name: str = "Staff") -> UserPublicResponse:
    now = datetime.now(timezone.utc)
    return UserPublicResponse(
        user_id=user_id,
        email=f"{user_id.lower()}@example.gov.in",
        full_name=name,
        role=role,  # type: ignore[arg-type]
        department_id=dept_id,
        department_name="Water Supply Department" if dept_id == "D002" else None,
        is_active=True,
        created_at=now,
        updated_at=now,
    )


def test_taluka_centroid_lookup_and_unknown_handling() -> None:
    bhokar = lookup_taluka_centroid("  Bhokar ")
    assert bhokar is not None
    assert bhokar.taluka == "Bhokar"
    assert bhokar.district == "Nanded"

    nanded_alias = lookup_taluka_centroid("Nanded City")
    assert nanded_alias is not None
    assert nanded_alias.taluka == "Nanded"

    haveli = lookup_taluka_centroid("Haveli", district="Pune")
    assert haveli is not None
    assert haveli.taluka == "Haveli"
    assert haveli.district == "Pune"

    nashik = lookup_taluka_centroid("Nashik", district="Nashik")
    assert nashik is not None
    assert nashik.district == "Nashik"

    # District-aware guard: do not map a taluka to an unrelated district
    assert lookup_taluka_centroid("Haveli", district="Nagpur") is None

    assert lookup_taluka_centroid("Unknown Atlantis Taluka") is None
    assert lookup_taluka_centroid("") is None


@pytest.mark.anyio
async def test_gis_hotspots_aggregation_modes_filters_and_rbac() -> None:
    fake_db = InMemoryDatabase()
    now = datetime.now(timezone.utc)
    await fake_db["grievance_categories"].insert_one(
        {
            "category_id": "C001",
            "category": "Water Supply",
            "subcategory": "Leak",
            "responsible_department_id": "D002",
            "responsible_department": "Water Supply Department",
            "sla_days": 3,
            "sensitive": False,
            "identity_hiding": False,
            "auto_resolution_allowed": True,
            "default_priority": "HIGH",
        }
    )
    for gdoc in (
        {
            "grievance_id": "GG-2026-000801",
            "title": "Water leak Bhokar 1",
            "description": "Pipe leak",
            "language": "English",
            "category_id": "C001",
            "category": "Water Supply",
            "department_id": "D002",
            "assigned_department": "Water Supply Department",
            "location": {"district": "Nanded", "taluka": "Bhokar", "village_or_city": "Bhokar"},
            "broad_location_taluka": "Bhokar",
            "urgency": "high",
            "severity": "high",
            "priority": "high",
            "priority_score": 64,
            "status": "in_review",
            "submission_date": now - timedelta(days=5),  # BREACHED (sla_days=3)
            "created_at": now - timedelta(days=5),
            "updated_at": now,
        },
        {
            "grievance_id": "GG-2026-000802",
            "title": "Unknown taluka complaint",
            "description": "Road issue",
            "language": "English",
            "category_id": "C002",
            "category": "Roads",
            "department_id": "D001",
            "assigned_department": "Public Works Department",
            "location": {"district": "Other", "taluka": "Nowhereville", "village_or_city": "Nowhere"},
            "broad_location_taluka": "Nowhereville",
            "urgency": "low",
            "severity": "low",
            "priority": "low",
            "priority_score": 8,
            "status": "submitted",
            "submission_date": now,
            "created_at": now,
            "updated_at": now,
        },
    ):
        await fake_db["grievances"].insert_one(gdoc)
    for cdoc in (
        {
            "cluster_id": "CLU-2026-000001",
            "title": "Bhokar Water Cluster",
            "summary": "Water leaks in Bhokar",
            "grievance_ids": ["GG-2026-000801"],
            "category_id": "C001",
            "category": "Water Supply",
            "location": {"district": "Nanded", "taluka": "Bhokar", "village_or_city": "Bhokar"},
            "status": "active",
            "updated_at": now,
        },
        {
            "cluster_id": "CLU-2026-000002",
            "title": "Unmatched Cluster",
            "summary": "Unknown taluka",
            "grievance_ids": ["GG-2026-000802"],
            "category_id": "C002",
            "category": "Roads",
            "location": {"district": "Other", "taluka": "Nowhereville", "village_or_city": "Nowhere"},
            "status": "active",
            "updated_at": now,
        },
    ):
        await fake_db["incident_clusters"].insert_one(cdoc)

    # 1. Officer sees mapped Bhokar + unmapped Nowhereville
    app.dependency_overrides[get_database] = lambda: fake_db
    app.dependency_overrides[get_current_user] = lambda: _make_user(user_id="USR-OFF-1", role="officer")
    client = TestClient(app)

    try:
        r = client.get("/api/v1/gis/hotspots?visualization_mode=priority_weighted")
        assert r.status_code == 200, r.text
        body = r.json()
        assert body["summary"]["mapped_hotspots"] == 1
        assert body["summary"]["unmapped_hotspots"] == 1
        assert body["hotspots"][0]["taluka"] == "Bhokar"
        assert body["hotspots"][0]["is_approximate"] is True
        assert body["hotspots"][0]["marker_weight"] == 64.0
        assert body["unmapped_hotspots"][0]["cluster_id"] == "CLU-2026-000002"

        # Filter by SLA status BREACHED & category
        r_flt = client.get("/api/v1/gis/hotspots?sla_status=BREACHED&category=Water")
        assert r_flt.status_code == 200
        assert r_flt.json()["summary"]["mapped_hotspots"] == 1

        # Hotspot detail
        det = client.get("/api/v1/gis/hotspots/CLU-2026-000001")
        assert det.status_code == 200
        assert det.json()["grievances"][0]["grievance_id"] == "GG-2026-000801"

        # 2. Department user (D002) sees only D002 and is blocked from requesting D001
        app.dependency_overrides[get_current_user] = lambda: _make_user(
            user_id="USR-DEPT-2", role="department_user", dept_id="D002"
        )
        dept_ok = client.get("/api/v1/gis/hotspots")
        assert dept_ok.status_code == 200
        assert dept_ok.json()["summary"]["total_hotspots"] == 1  # Nowhereville (D001) excluded

        dept_forged = client.get("/api/v1/gis/hotspots?department_id=D001")
        assert dept_forged.status_code == 403

        # 3. Citizen blocked (403)
        app.dependency_overrides[get_current_user] = lambda: _make_user(
            user_id="USR-CIT-1", role="citizen"
        )
        cit_resp = client.get("/api/v1/gis/hotspots")
        assert cit_resp.status_code == 403
    finally:
        app.dependency_overrides.clear()


@pytest.mark.anyio
async def test_officer_assignment_reassignment_rbac_noop_and_notifications() -> None:
    fake_db = InMemoryDatabase()
    now = datetime.now(timezone.utc)
    for ddoc in (
        {"department_id": "D001", "department_name": "Public Works Department"},
        {"department_id": "D002", "department_name": "Water Supply Department"},
    ):
        await fake_db["department_directory"].insert_one(ddoc)
    for udoc in (
        {
            "user_id": "USR-STAFF-A",
            "email": "staff.a@example.gov.in",
            "full_name": "Staff A",
            "role": "department_user",
            "department_id": "D002",
            "department_name": "Water Supply Department",
            "is_active": True,
            "created_at": now,
            "updated_at": now,
        },
        {
            "user_id": "USR-STAFF-B",
            "email": "staff.b@example.gov.in",
            "full_name": "Staff B",
            "role": "department_user",
            "department_id": "D002",
            "department_name": "Water Supply Department",
            "is_active": True,
            "created_at": now,
            "updated_at": now,
        },
        {
            "user_id": "USR-INACTIVE",
            "email": "inactive@example.gov.in",
            "full_name": "Inactive Staff",
            "role": "department_user",
            "department_id": "D002",
            "department_name": "Water Supply Department",
            "is_active": False,
            "created_at": now,
            "updated_at": now,
        },
        {
            "user_id": "USR-OTHER-DEPT",
            "email": "other@example.gov.in",
            "full_name": "Other Dept Staff",
            "role": "department_user",
            "department_id": "D001",
            "department_name": "Public Works Department",
            "is_active": True,
            "created_at": now,
            "updated_at": now,
        },
    ):
        await fake_db["users"].insert_one(udoc)
    await fake_db["grievances"].insert_one(
        {
            "grievance_id": "GG-2026-000850",
            "title": "Water valve leak",
            "description": "Leaking valve",
            "language": "English",
            "category_id": "C001",
            "category": "Water Supply",
            "department_id": "D002",
            "assigned_department": "Water Supply Department",
            "location": {"district": "Nanded", "taluka": "Bhokar", "village_or_city": "Bhokar"},
            "urgency": "high",
            "severity": "high",
            "priority": "high",
            "status": "in_review",
            "is_sensitive": False,
            "identity_hiding_required": False,
            "auto_resolution_allowed": False,
            "submission_date": now,
            "created_at": now,
            "updated_at": now,
        }
    )

    app.dependency_overrides[get_database] = lambda: fake_db
    app.dependency_overrides[get_current_user] = lambda: _make_user(
        user_id="USR-OFFICER-1", role="officer", name="Lead Officer"
    )
    client = TestClient(app)

    try:
        # 1. Cross-department transfer by Officer is rejected (403)
        cross = client.post(
            "/api/v1/grievances/GG-2026-000850/assign",
            json={"department_id": "D001", "assigned_staff_user_id": "USR-OTHER-DEPT"},
        )
        assert cross.status_code == 403

        # 2. Inactive staff rejected (400)
        inact = client.post(
            "/api/v1/grievances/GG-2026-000850/assign",
            json={"department_id": "D002", "assigned_staff_user_id": "USR-INACTIVE"},
        )
        assert inact.status_code == 400

        # 3. Officer assigns Staff A within D002 -> succeeds + creates audit + in-app notification
        ok1 = client.post(
            "/api/v1/grievances/GG-2026-000850/assign",
            json={"department_id": "D002", "assigned_staff_user_id": "USR-STAFF-A", "reason": "Zone 1 coverage"},
        )
        assert ok1.status_code == 200, ok1.text
        assert ok1.json()["assigned_staff_user_id"] == "USR-STAFF-A"
        assert len(ok1.json()["assignment_history"]) == 1

        # 4. No-op assignment must NOT create duplicate history
        noop = client.post(
            "/api/v1/grievances/GG-2026-000850/assign",
            json={"department_id": "D002", "assigned_staff_user_id": "USR-STAFF-A"},
        )
        assert noop.status_code == 200
        assert len(noop.json()["assignment_history"]) == 1

        # 5. Officer reassigns to Staff B -> history has 2 entries, in-app notification created
        ok2 = client.post(
            "/api/v1/grievances/GG-2026-000850/assign",
            json={"department_id": "D002", "assigned_staff_user_id": "USR-STAFF-B", "reason": "Shift handoff"},
        )
        assert ok2.status_code == 200
        assert len(ok2.json()["assignment_history"]) == 2

        notifs = await fake_db["notifications"].find({"recipient_user_id": "USR-STAFF-B"}).to_list(length=10)
        assert len(notifs) == 1
        assert notifs[0]["event_type"] == "OFFICER_ASSIGNED"
    finally:
        app.dependency_overrides.clear()


@pytest.mark.anyio
async def test_confirmed_sites_and_fallback_by_department():
    from app.core.config import Settings
    from app.services.gis_service import GisService
    from app.services.grievance_service import GrievanceService
    from app.database.grievance_repository import GrievanceRepository
    from app.database.reference_repository import ReferenceRepository
    from app.schemas.grievance import GrievanceCreateRequest
    from tests.test_grievances import _sample_payload
    from pydantic import ValidationError

    db = InMemoryDatabase()
    service = GrievanceService(GrievanceRepository(db), ReferenceRepository(db))
    pin = {"latitude": 19.221234, "longitude": 77.667891}
    with pytest.raises(ValidationError):
        GrievanceCreateRequest(**_sample_payload(issue_pin={"latitude": 91, "longitude": 12}))

    async def create(**changes):
        request = GrievanceCreateRequest(**_sample_payload(issue_pin=pin, **changes))
        response = await service.create_grievance(request, submitted_by_user_id="owner")
        assert "issue_pin" not in response.model_dump()
        return response.grievance_id

    source = await create()
    standalone = await create()
    hidden = await create(identity_protected=True)
    assert not (await db["grievances"].find_one({"grievance_id": hidden})).get("issue_pin")
    await db["incident_clusters"].insert_one(dict(cluster_id="one", grievance_ids=[source],
        category="Water Supply", location={"taluka": "Unknown", "district": "Unknown"},
        updated_at=datetime.now(timezone.utc)))
    gis = GisService(database=db, settings=Settings())
    officer = _make_user(user_id="off", role="officer")
    data = await gis.list_hotspots(user=officer)
    assert {p.grievance_id for p in data.report_pins} == {source, standalone}
    assert data.hotspots[0].latitude == pin["latitude"]
    assert not data.hotspots[0].is_approximate
    other = _make_user(user_id="dept", role="department_user", dept_id="D999")
    assert not (await gis.list_hotspots(user=other)).report_pins
    await db["grievances"].find_one_and_update({"grievance_id": source}, {"$set": {"is_sensitive": True}})
    assert [p.grievance_id for p in (await gis.list_hotspots(user=officer)).report_pins] == [standalone]


@pytest.mark.anyio
async def test_public_place_search_local_and_cached(monkeypatch):
    import httpx
    from app.api import gis
    from app.core.config import Settings
    calls = []

    async def search(self, url, **kwargs):
        calls.append(kwargs["params"])
        return httpx.Response(200, request=httpx.Request("GET", url), json={"features": [{
            "properties": {"name": "Market Square", "city": "Pune", "countrycode": "IN"},
            "geometry": {"coordinates": [73.85, 18.51]}
        }]})

    monkeypatch.setattr(httpx.AsyncClient, "get", search)
    monkeypatch.setattr(gis, "_next_request", 0)
    monkeypatch.setattr(gis, "_search_cache", {})
    user = _make_user(user_id="user", role="citizen")
    settings = Settings(gis_search_url="https://example.invalid/api/")
    assert (await gis.find_public_area("haveli", user, settings))[0]["approximate"]
    assert not calls
    for query in ["Market Square", "market square"]:
        result = await gis.find_public_area(query, user, settings)
        assert result == [{"label": "Market Square, Pune", "latitude": 18.51, "longitude": 73.85}]
    assert len(calls) == 1
