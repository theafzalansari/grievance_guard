"""Offline Extension 06 acceptance tests, including original validated V1 history."""

from datetime import datetime, timezone
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import AsyncMock

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.api.auth_deps import get_optional_current_user
from app.database.client import get_database
from app.recurrence.router import router
from app.services.dataset_loader import (
    CATEGORY_MASTER_COLUMNS, DEPARTMENT_DIRECTORY_COLUMNS, GRIEVANCE_HISTORY_COLUMNS,
    load_csv_dataset,
)
from app.services.dataset_validator import validate_datasets

pytestmark = pytest.mark.enforce_auth
URL = "/api/v1/recurrence/hotspots"
PARAMS = dict(taluka="Hadgaon", from_date="2024-01-01", through_date="2025-12-31")


def matches(row, query):
    for key, expected in query.items():
        val = row
        for part in key.split("."):
            val = val.get(part, {})
        if isinstance(expected, dict):
            if "$in" in expected:
                if val not in expected["$in"]:
                    return False
            elif not expected["$gte"] <= val < expected["$lt"]:
                return False
        elif val != expected:
            return False
    return True


class Cursor:
    def __init__(self, rows):
        self.rows = rows

    def sort(self, keys, direction=None):
        for key, sign in reversed([(keys, direction)] if direction else keys):
            self.rows.sort(key=lambda r: r[key], reverse=sign < 0)
        return self

    def limit(self, size):
        self.rows = self.rows[:size]
        return self

    async def to_list(self, length):
        assert length <= 501
        return self.rows[:length]


class Collection:
    def __init__(self, rows):
        self.rows = rows

    def find(self, query, projection):
        assert not {"complaint_text", "citizen_id", "description", "resolution_text"} & projection.keys()
        fields = {key.split(".")[0] for key, value in projection.items() if value}
        return Cursor([{k: v for k, v in row.items() if k in fields}
                       for row in self.rows if matches(row, query)])

    async def aggregate(self, pipeline, maxTimeMS):
        ids = set(pipeline[0]["$match"]["grievance_ids"]["$in"])
        assert set(pipeline[2]["$project"]["members"]["$setIntersection"][1]["$literal"]) == ids
        assert maxTimeMS == 3000
        return Cursor([dict(cluster_id=r["cluster_id"], members=list(ids.intersection(r["grievance_ids"])))
                       for r in self.rows if ids.intersection(r["grievance_ids"])]).limit(pipeline[1]["$limit"])


def dt(day):
    return datetime.fromisoformat("2025-" + day).replace(tzinfo=timezone.utc)


def report(i, day="01-01", repair=None, **kw):
    row = dict(grievance_id=f"GG-2025-{i:06}", submission_date=dt(day), category_id="C003",
               broad_location_taluka="Hadgaon", broad_location_locality="North",
               location={"district": "Nanded"}, department_id="D002", status="submitted",
               is_sensitive=False, identity_hiding_required=False, citizen_id="PRIVATE")
    if repair:
        row.update(status="closed", citizen_confirmed_at=dt(repair), citizen_confirmation_status="confirmed")
    return {**row, **kw}


def database(*rows, history=(), clusters=(), categories=None):
    if categories is None:
        categories = [dict(category_id=c, subcategory=n, sensitive=False, identity_hiding=False)
                      for c, n in [("C003", "Pipeline leakage"), ("C001", "Road damage")]]
    return dict(live_policy=SimpleNamespace(find_one=AsyncMock(return_value=None)),
                grievances=Collection(rows), grievance_history=Collection(history),
                incident_clusters=Collection(clusters), grievance_categories=Collection(categories))


def get(db, role="officer", department=None, **params):
    app = FastAPI()
    app.include_router(router, prefix="/api/v1")
    user = SimpleNamespace(role=role, department_id=department) if role else None
    app.dependency_overrides[get_optional_current_user] = lambda: user
    app.dependency_overrides[get_database] = lambda: db
    with TestClient(app) as client:
        return client.get(URL, params={**PARAMS, **params})


def findings(db, **kwargs):
    result = get(db, **kwargs)
    assert result.status_code == 200, result.text
    assert "no-store" in result.headers["cache-control"]
    assert "PRIVATE" not in result.text
    return result.json()["findings"]


def test_five_reports_one_leak():
    rows = [report(i) for i in range(5)]
    f, = findings(database(*reversed(rows)))
    assert f["classification"] == "single_incident"
    assert f["report_count"] == 5 and f["distinct_incident_count"] == 1
    assert [r["grievance_id"] for r in f["episodes"][0]["reports"]] == [r["grievance_id"] for r in rows]
    assert f["hypothesis"] is None


def demo():
    return database(report(1, "01-01", "01-04"), report(2, "04-01", "04-06"), report(3, "09-01"),
                    report(4, "09-09", category_id="C001", department_id="D001"))


def test_three_repairs_pattern_and_nearby_road():
    f, road = findings(demo())
    assert f["classification"] == "recurring" and f["distinct_incident_count"] == 3
    assert [e["follows_repair"] for e in f["episodes"]] == [None, "2025-01-04", "2025-04-06"]
    assert f["related_road_reports"][0]["grievance_id"] == "GG-2025-000004"
    assert road["category_id"] == "C001" and "possible" in f["hypothesis"]
    assert "drainage" in f["recommendation"]
    assert "correlation" in str(f["uncertainty"])
    db = demo()
    db["grievances"].rows[-1]["submission_date"] = dt("12-01")
    assert not findings(db)[0]["related_road_reports"]


def test_locations_and_missing_geography():
    fs = findings(database(report(1, repair="01-02"), report(2, "02-01", broad_location_locality="West"),
                           report(3, "03-01", broad_location_taluka="Other"),
                           report(4, "04-01", location={"district": "Other"})))
    assert len(fs) == 2 and all(f["report_count"] == 1 for f in fs)
    missing = dict(broad_location_locality=None, broad_location_taluka="Unmapped")
    result = get(database(report(1, repair="02-01", **missing), report(2, "04-01", **missing)),
                 taluka="Unmapped").json()
    assert result["centroid_latitude"] is None
    assert len(result["findings"]) == 2
    assert all(f["classification"] == "uncertain" for f in result["findings"])


def test_incident_membership_overrides_elapsed_time():
    cluster = dict(cluster_id="CLU-1", grievance_ids=["GG-2025-000001", "GG-2025-000002", "PRIVATE"])
    db = database(report(1, repair="01-02"), report(2, "06-01"),
                  report(3, "09-01", followed_cluster_id="CLU-1"), clusters=[cluster])
    f, = findings(db)
    assert f["report_count"] == 3 and f["distinct_incident_count"] == 1
    assert f["episodes"][0]["incident_id"] == "CLU-1"
    db["grievances"].rows[0]["incident_id"] = "OTHER"
    assert findings(db)[0]["classification"] == "uncertain"


@pytest.mark.parametrize("change", [
    {"status": "in_review"}, {"citizen_confirmation_status": "disputed"},
    {"citizen_confirmed_at": None}, {"citizen_confirmed_at": dt("06-01")},
])
def test_gap_without_reliable_repair(change):
    f, = findings(database(report(1, repair="01-02", **change), report(2, "06-01")))
    assert f["classification"] == "uncertain"
    assert f["distinct_incident_count"] == 1 and len(f["episodes"]) == 2
    assert f["hypothesis"] is None


def test_policy_and_record_privacy_fail_closed():
    db = database(report(1, is_sensitive=True), report(2, identity_hiding_required=True),
                  report(3, is_sensitive=None), report(4, category_id="UNKNOWN"),
                  report(5, category_id="C001"), report(6, sensitive=True))
    db["grievance_categories"].rows[1]["identity_hiding"] = True
    assert findings(db, role="admin") == []
    db["grievance_categories"].rows[1].update(identity_hiding=False, sensitive=True)
    assert findings(db) == []


def test_auth_and_cross_department_isolation():
    assert get({}, role=None).status_code == 401
    assert get({}, role="citizen").status_code == 403
    assert get({}, role="department_user").status_code == 403
    for role in ("department_user", "officer"):
        f, = findings(demo(), role=role, department="D002")
        assert not f["related_road_reports"] and "000004" not in str(f)
    assert findings(demo(), department="D999") == []


def test_empty_range_and_limit():
    assert findings(database()) == []
    assert get({}, from_date="2020-01-01").status_code == 422
    assert get({}, through_date="2023-12-31").status_code == 422
    result = get(database(*(report(i) for i in range(501)))).json()
    assert result["truncated"] and result["findings"][0]["report_count"] == 500


def test_original_800_rows_through_dataset_validator():
    path = Path(__file__).resolve().parents[2] / "01_Source_Code/Database"
    data = validate_datasets(
        categories_raw=load_csv_dataset(path / "grievance_category_master.csv", CATEGORY_MASTER_COLUMNS),
        departments_raw=load_csv_dataset(path / "department_directory.csv", DEPARTMENT_DIRECTORY_COLUMNS),
        history_raw=load_csv_dataset(path / "mock_grievance_history.csv", GRIEVANCE_HISTORY_COLUMNS),
    )
    assert len(data.history) == 800
    db = database(history=data.history, categories=data.categories)
    results = findings(db)
    assert results
    assert findings(db, district="Pune") == []
    for f in results:
        for episode in f["episodes"]:
            for r in episode["reports"]:
                row = next(x for x in data.history if x["grievance_id"] == r["grievance_id"])
                assert row["broad_location_taluka"] == "Hadgaon"
                assert not row["sensitive"] and not row["identity_hiding"]
                if row["ai_auto_closed"]:
                    assert r["repair_basis"] == "unverified"

    biloli = findings(db, taluka="Biloli")
    leak, = [f for f in biloli if f["category_id"] == "C003" and f["locality"] == "Kuntur"]
    assert leak["classification"] == "uncertain"
    assert leak["distinct_incident_count"] == 1
    assert {r["grievance_id"] for e in leak["episodes"] for r in e["reports"]} == {
        "GRV-00359", "GRV-00602", "GRV-00145",
    }
    assert leak["episodes"][1]["reports"][0]["resolution_date"] == "2025-09-05"
    assert all(e["repair_date"] is None for e in leak["episodes"])


def test_late_follower_does_not_establish_a_repair():
    f, = findings(database(report(1, repair="01-02", incident_id="A"),
                           report(2, "03-01", incident_id="A"), report(3, "05-01")))
    assert f["classification"] == "uncertain"
    assert f["episodes"][0]["repair_date"] is None


def test_same_day_distinct_incident_ids_and_missing_locality():
    f, = findings(database(report(1, incident_id="A"), report(2, incident_id="B")))
    assert f["distinct_incident_count"] == 2 and f["classification"] == "uncertain"
    f, = findings(database(report(1, incident_id="A", broad_location_locality=None),
                           report(2, "04-01", incident_id="A", broad_location_locality=None)))
    assert f["distinct_incident_count"] == 1 and f["report_count"] == 2


def test_time_cutoff_and_untrusted_locality():
    db = database(report(1, repair="01-02", broad_location_locality="PRIVATE"),
                  report(2, "01-03", broad_location_locality=" private "))
    f, = findings(db, through_date="2025-01-01")
    assert f["report_count"] == 1 and f["episodes"][0]["reports"][0]["resolution_date"] is None
    f, = findings(db)
    assert f["classification"] == "recurring" and f["locality"] is None


def test_history_access_and_live_scope():
    entry = dict(grievance_id="GRV-00001", category_id="C003", department_id="D002",
                 broad_location_taluka="Hadgaon", broad_location_locality="North",
                 submission_date=dt("03-01"), sensitive=False, identity_hiding=False)
    db = database(report(1, repair="01-02"), history=[entry])
    assert findings(db)[0]["classification"] == "recurring"
    assert findings(db, department="D001") == []
    for key in ("identity_hiding", "sensitive"):
        f, = findings(database(report(1), history=[{**entry, key: True}]))
        assert f["report_count"] == 1


def test_example_matches_api():
    import json

    sample = Path(__file__).resolve().parents[2] / "01_Source_Code/Backend/app/recurrence/example.json"
    assert get(demo()).json() == json.loads(sample.read_text(encoding="utf-8"))


def test_overflow_fails_closed_and_master_missing_flags():
    db = database(report(1))
    del db["grievance_categories"].rows[0]["sensitive"]
    assert findings(db) == []
    groups = [dict(cluster_id=str(n), grievance_ids=["GG-2025-000001"]) for n in range(501)]
    assert get(database(report(1), clusters=groups)).status_code == 503
