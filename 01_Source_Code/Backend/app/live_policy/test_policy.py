"""Offline checks. Set POLICY_DATASET_DIR to the extracted organizer folder."""
import csv
import json
import os
from datetime import date, timedelta
from pathlib import Path
from types import SimpleNamespace
from copy import deepcopy
from datetime import datetime
from contextlib import asynccontextmanager

import pytest

from .engine import Case, evaluate
from .snapshot import FILES, MASTER, PolicyError, original_policy, parse_snapshot
from .store import PolicyStore


@pytest.fixture
def root():
    path = os.getenv("POLICY_DATASET_DIR")
    if not path:
        pytest.skip("Run 01_Source_Code/Other_Files/verify.py for the bundled policy fixtures")
    return Path(path)


def files(root, version):
    return {name: (root / version / name).read_bytes() for name in FILES}


def test_baseline():
    assert len(original_policy().categories) == 30


@pytest.mark.parametrize("version", ["V2", "V3", "V4"])
def test_organizer_cases(root, version):
    snapshot = parse_snapshot(version, files(root, version))
    with (root / version / "policy_cases.csv").open(encoding="utf-8-sig", newline="") as stream:
        count = 0
        for row in csv.DictReader(stream):
            case = Case(**row, answers=json.loads(row["answers_json"]))
            decision = evaluate(snapshot, case)
            master = snapshot.categories[case.category_id]
            rule = snapshot.local.get(case.category_id, {}).get(case.taluka, master)
            assert decision.department_id == rule.department_id
            assert decision.due_date == case.submitted_on + timedelta(days=rule.sla_days)
            assert decision.require_review == (master.require_review or rule.require_review)
            assert not (decision.require_review and decision.automatic_resolution_eligible)
            assert decision.evidence_mode == master.evidence_mode
            assert decision.escalation_hours == master.escalation_hours
            count += 1
        assert count == 8000


class MemoryCollection:
    def __init__(self, records=None):
        self.records = records or {}

    async def find_one(self, query, projection=None, session=None):
        if "grievance_id" in query:
            self.last_projection = projection
            return next((r for r in self.records.values() if r.get("grievance_id") == query["grievance_id"]), None)
        return self.records.get(query["_id"])

    async def find(self, query, projection, session):
        for record in self.records.values():
            if record["status"] not in query["status"]["$nin"]:
                yield deepcopy(record)

    async def update_one(self, query, update, session, upsert=False):
        key = query["_id"]
        if not upsert:
            assert key in self.records
        doc = self.records.setdefault(key, {"_id": key})
        if "revision" in query:
            assert doc.get("revision", 0) == query["revision"]
        doc.update(update["$set"])
        for field, value in update["$push"].items():
            doc.setdefault(field, []).append(value)
        for field, value in update.get("$inc", {}).items():
            doc[field] = doc.get(field, 0) + value
        return SimpleNamespace(matched_count=1)


class MemoryDatabase(dict):
    def __init__(self):
        case = {
            "_id": 1, "grievance_id": "open", "category_id": "C001",
            "location": {"taluka": "Nanded"}, "created_at": datetime(2026, 12, 21),
            "submission_date": datetime(2026, 12, 20), "status": "in_review",
            "answers": {"landmark": "Square", "access_blocked": False},
        }
        super().__init__(live_policy=MemoryCollection(), grievances=MemoryCollection({
            1: case, 2: {"_id": 2, "status": "closed"}, 3: {"_id": 3, "status": "resolved"},
        }))
        self.client = self

    @asynccontextmanager
    async def start_session(self):
        yield self

    async def with_transaction(self, callback):
        backup = {name: deepcopy(collection.records) for name, collection in self.items()}
        try:
            return await callback(self)
        except Exception:
            for name, records in backup.items():
                self[name].records = records
            raise


@pytest.mark.anyio
async def test_activation(root):
    database = MemoryDatabase()
    store = PolicyStore(database)
    case = database["grievances"].records[1]
    for version, days in [("V2", 4), ("V3", 2), ("V4", 3)]:
        payload = files(root, version)
        if version == "V3":
            for filename, reason in [
                ("duplicate_id", "duplicate key"), ("unknown_department", "unknown department"),
                ("unknown_field", "unknown field"), ("unsafe_closure", "unsafe closure"),
            ]:
                broken = (root / "invalid_V3" / f"{filename}.csv").read_bytes()
                with pytest.raises(PolicyError, match=rf"row [0-9]+: .*{reason}"):
                    await store.activate(version, {**payload, MASTER: broken})
                assert (await store.active()).version == "V2"
        result = await store.activate(version, payload)
        decision = result["decisions"]["open"]
        assert decision.due_date == case["submission_date"].date() + timedelta(days=days)
        assert decision.missing_fields == (["days_seen"] if version == "V4" else [])
        assert not (await store.activate(version, payload))["changed"]
    assert len(case["live_policy_history"]) == 3
    assert case["live_policy_history"][1]["decision"]["due_date"] == "2026-12-22"
    assert case["live_policy_decision"]["due_date"] == "2026-12-23"
    assert case["status"] == "in_review"
    for key in (2, 3):
        assert "live_policy_history" not in database["grievances"].records[key]
    assert len((await store.state())["history"]) == 3
    policy = await store.active()
    assert policy.questions["affected_sites"].accepts(100)
    assert not policy.questions["affected_sites"].accepts(101)
    assert not policy.questions["affected_sites"].accepts(True)
    assert not policy.questions["landmark"].accepts("  ")
    assert not policy.questions["access_blocked"].accepts(1)
    assert policy.questions["impact"].accepts("district")


def test_policy_endpoints(root):
    from fastapi import FastAPI
    from fastapi.testclient import TestClient
    from .router import router, get_database, require_admin

    database = MemoryDatabase()
    app = FastAPI()
    app.include_router(router)
    app.dependency_overrides[get_database] = lambda: database
    app.dependency_overrides[require_admin] = lambda: True
    client = TestClient(app)
    prefix = "/live-policy"
    assert len(client.get(prefix + "/categories").json()["categories"]) == 30
    uploads = [("files", (name, payload, "text/csv")) for name, payload in files(root, "V2").items()]
    before = deepcopy(database["grievances"].records)
    assert client.post(prefix + "/V2/preview", files=uploads[:2]).status_code == 422
    preview = client.post(prefix + "/V2/preview", files=uploads).json()
    assert preview["changed"] and preview["count"] == 1
    assert preview["samples"][0]["submitted"] == "2026-12-20"
    assert preview["samples"][0]["due"] == "2026-12-24"
    assert preview["missing"] == [] and "Square" not in str(preview)
    assert database["grievances"].records == before and not database["live_policy"].records
    response = client.post(prefix + "/V2/activate", files=uploads)
    assert not client.post(prefix + "/V2/preview", files=uploads).json()["changed"]
    assert response.status_code == 200
    assert response.json()["decisions"]["open"]["due_date"] == "2026-12-24"
    assert client.get(prefix + "/versions").json()["active"] == "V2"
    gate = client.get(prefix + "/cases/open/gates")
    assert gate.status_code == 200
    assert gate.json()["blockers"] == ["original_checks_required"]
    assert "Square" not in gate.text
    assert client.get(prefix + "/cases/unknown/gates").status_code == 404
    assert client.get(prefix + "/questions/C001").json()["questions"][0]["field_id"] == "landmark"
    data = {"category_id": "C001", "taluka": "Nanded", "submitted_on": "2026-12-01"}
    assert client.post(prefix + "/evaluate", json=data).json()["missing_fields"] == ["landmark"]
    assert client.post(prefix + "/V3/activate", files=uploads[:2]).status_code == 422
    assert client.get(prefix + "/versions").json()["active"] == "V2"


@pytest.mark.anyio
async def test_rollback_after_partial_refresh(root):
    from .store import PolicyConflict

    db = MemoryDatabase()
    store = PolicyStore(db)
    await store.activate("V2", files(root, "V2"))
    records = db["grievances"].records
    records[4] = {**records[1], "_id": 4, "category_id": None}
    before = deepcopy(records)
    with pytest.raises(PolicyConflict):
        await store.activate("V3", files(root, "V3"))
    assert db["grievances"].records == before
    assert (await store.active()).version == "V2"
    assert len((await store.state())["history"]) == 1


def test_gates(root):
    from .gates import enforce_resolution, resolution_gate

    policy = parse_snapshot("V4", files(root, "V4"))
    record = MemoryDatabase()["grievances"].records[1]
    record["answers"]["days_seen"] = True
    record["resolution_evidence"] = [{"evidence_type": "video"}]
    result = resolution_gate(policy, record)
    assert [q.field_id for q in result.follow_up] == ["days_seen"]
    assert set(result.blockers) == {
        "before_photo_required", "after_photo_required", "original_checks_required", "follow_up_required"
    }
    record.update(attachments=[{"id": "a"}], resolution_evidence=[{"evidence_type": "image"}])
    record["answers"]["days_seen"] = 4
    assert enforce_resolution(policy, record, automatic=True, original_checks_passed=True).can_auto_resolve
    record.update(category_id="C017", answers={"landmark": "Square", "access_blocked": False}, resolution_note="   ")
    result = resolution_gate(policy, record, original_checks_passed=True)
    assert result.policy.identity_hiding
    assert "human_review_required" in result.blockers
    assert "officer_note_required" in result.blockers
    record["resolution_note"] = "Work completed"
    checks = dict(original_checks_passed=True, human_review_completed=True)
    with pytest.raises(PolicyError, match="automatic_resolution_prohibited"):
        enforce_resolution(policy, record, automatic=True, **checks)
    assert enforce_resolution(policy, record, automatic=False, **checks).can_propose_resolution
    record["status"] = "closed"
    assert not resolution_gate(policy, record, **checks).can_propose_resolution


@pytest.mark.anyio
async def test_answer_revalidation(root):
    from .gates import resolution_gate

    db = MemoryDatabase()
    store = PolicyStore(db)
    case = db["grievances"].records[1]
    case["answers"] = {}
    await store.activate("V2", files(root, "V2"))
    assert not case["auto_resolution_allowed"]
    case["answers"] = {"landmark": "Square", "access_blocked": False}
    await store.activate("V3", files(root, "V3"))
    assert case["auto_resolution_allowed"]
    case["identity_hiding_required"] = True
    assert resolution_gate(await store.active(), case).policy.require_review


def test_policy_access_controls(root):
    from fastapi import FastAPI
    from fastapi.testclient import TestClient
    from app.api.auth_deps import get_current_user
    from .router import router, get_database

    database = MemoryDatabase()
    app = FastAPI()
    app.include_router(router, prefix="/api/v1")
    app.dependency_overrides[get_database] = lambda: database
    prefix = "/api/v1/live-policy"
    uploads = [("files", (name, payload, "text/csv")) for name, payload in files(root, "V2").items()]
    with TestClient(app) as client:
        def check_private_routes(expected):
            assert client.get(prefix + "/versions").status_code == expected
            assert client.get(prefix + "/cases/open/gates").status_code == expected
            assert client.post(prefix + "/V2/activate", files=uploads).status_code == expected

        check_private_routes(401)
        client.cookies.set("gg_access_token", "test-only")
        assert client.post(prefix + "/V2/activate", files=uploads).status_code == 403
        client.cookies.clear()
        for role in ("citizen", "department_user", "officer"):
            app.dependency_overrides[get_current_user] = lambda: SimpleNamespace(role=role)
            check_private_routes(403)
        assert not database["live_policy"].records
        app.dependency_overrides[get_current_user] = lambda: SimpleNamespace(role="admin")
        extra = [("files", ("policy_cases.csv", b"example", "text/csv"))]
        for invalid in (uploads + extra, uploads + uploads[:1], uploads[:-1]):
            assert client.post(prefix + "/V2/activate", files=invalid).status_code == 422
        assert not database["live_policy"].records
        check_private_routes(200)
        assert len(database["grievances"].records[1]["live_policy_history"]) == 1


def test_privacy_boundary(monkeypatch, caplog):
    import logging
    from fastapi import FastAPI
    from fastapi.testclient import TestClient
    from . import engine, router as routes_module
    from .snapshot import Question
    from .router import router, get_database, require_admin

    private = "PRIVATE-CANARY-5550123"
    db = MemoryDatabase()
    record = db["grievances"].records[1]
    record.update(
        citizen_name=private, phone=private, description=private,
        identity_hiding_required=True, resolution_note=private,
        complaint_evidence=[{"evidence_type": "image", "storage_path": private}],
        answers={"landmark": private, "phone": private},
    )
    policy = original_policy()
    policy.questions["landmark"] = Question(
        field_id="landmark", prompt="Nearest landmark", type="text", constraint=""
    )
    policy.categories["C001"].required_fields = ["landmark"]
    from . import store
    monkeypatch.setattr(store, "baseline", lambda: policy)
    captured = []
    decide = engine._decide

    def inspect_input(snapshot, facts):
        captured.append(facts.model_dump())
        return decide(snapshot, facts)

    monkeypatch.setattr(engine, "_decide", inspect_input)
    app = FastAPI()
    app.include_router(router)
    app.dependency_overrides[get_database] = lambda: db
    app.dependency_overrides[require_admin] = lambda: True
    with TestClient(app) as client, caplog.at_level(logging.INFO, logger=routes_module.__name__):
        response = client.get("/live-policy/cases/open/gates")
        assert response.status_code == 200
        assert response.json()["policy"]["identity_hiding"]
        assert private not in response.text
        assert "policy_gate_check" in caplog.text
        assert private not in caplog.text
        assert captured[0]["valid_fields"] == {"landmark": True}
        assert private not in str(captured)
        projection = db["grievances"].last_projection
        assert projection["complaint_evidence.evidence_type"] == 1
        assert not {"citizen_name", "phone", "description", "attachments", "complaint_evidence"} & projection.keys()
        bad = client.post("/live-policy/evaluate", json={"answers": private})
        assert bad.status_code == 422
        assert private not in bad.text


def test_standalone_activation_returns_actionable_error(root):
    from fastapi import FastAPI
    from fastapi.testclient import TestClient
    from pymongo.errors import OperationFailure
    from .router import router, get_database, require_admin

    class Standalone(MemoryDatabase):
        async def with_transaction(self, callback):
            raise OperationFailure("transaction failed", code=20)

    app = FastAPI()
    app.include_router(router)
    app.dependency_overrides[get_database] = Standalone
    app.dependency_overrides[require_admin] = lambda: True
    uploads = [("files", (name, data, "text/csv")) for name, data in files(root, "V2").items()]
    response = TestClient(app).post("/live-policy/V2/activate", files=uploads)
    assert response.status_code == 503
    assert "replica set" in response.json()["detail"]
    assert "Atlas M0" in response.json()["detail"]
