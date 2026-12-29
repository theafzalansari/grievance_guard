"""Offline concurrency, lifecycle and audit regressions."""
import asyncio
from types import SimpleNamespace
from unittest.mock import AsyncMock
from uuid import uuid4

import pytest
from pymongo.errors import DuplicateKeyError
from fastapi.testclient import TestClient

from app.database.client import get_database
from app.database.grievance_repository import GrievanceRepository, ReviewRequiredError
from app.database.reference_repository import ReferenceRepository
from app.main import app
from app.schemas.auth import UserPublicResponse
from app.schemas.grievance import GrievanceCreateRequest
from app.services.grievance_service import GrievanceService, SubmissionConflict
from test_grievances import InMemoryCollection, _sample_payload
from test_phase8_sla_clusters_audit import Phase8InMemoryDatabase


class UniqueTickets(InMemoryCollection):
    """Simulate Mongo's unique _id and force both first reads to miss."""
    async def insert_one(self, document):
        await asyncio.sleep(0)
        if any(row["_id"] == document["_id"] for row in self._docs):
            raise DuplicateKeyError("duplicate _id")
        self._docs.append(dict(document))
        return SimpleNamespace(inserted_id=document["_id"])


def test_concurrent_and_sequential_retries():
    async def run():
        db = Phase8InMemoryDatabase()
        db._collections["grievances"] = UniqueTickets()
        notices = AsyncMock()
        service = GrievanceService(GrievanceRepository(db), ReferenceRepository(db),
                                   notification_service=notices)
        key = uuid4()

        async def submit(owner="a", token=key, **changes):
            return await service.create_grievance(
                GrievanceCreateRequest(**_sample_payload(**changes)),
                submitted_by_user_id=owner, idempotency_key=token,
            )

        results = await asyncio.gather(*(submit() for _ in range(8)))
        gid = results[0].grievance_id
        assert {r.grievance_id for r in results} == {gid}
        assert (await submit()).grievance_id == gid
        notices.notify_grievance_submitted.assert_awaited_once()
        with pytest.raises(SubmissionConflict):
            await submit(title="Different request for a water service")
        assert (await submit("b")).grievance_id != gid
        assert (await submit(token=uuid4())).grievance_id != gid
        assert len(db["grievances"]._docs) == 3

    asyncio.run(run())


@pytest.mark.parametrize("flag", ["sensitive", "identity_hiding"])
@pytest.mark.parametrize("status", ["resolved", "closed", "pending_citizen_confirmation"])
def test_master_blocks_automation_but_permits_authorized_staff(flag, status):
    async def run():
        db = Phase8InMemoryDatabase()
        repo = GrievanceRepository(db)
        service = GrievanceService(repo, ReferenceRepository(db))
        case = await service.create_grievance(GrievanceCreateRequest(**_sample_payload()))
        gid = case.grievance_id
        master = next(c for c in db["grievance_categories"]._docs if c["category_id"] == "C003")
        master[flag] = True
        with pytest.raises(ReviewRequiredError):
            await repo.update_fields(gid, {"status": status})
        with pytest.raises(ReviewRequiredError):
            await repo.update_fields_conditional(gid, expected_statuses=(case.status,),
                                                 updates={"status": status})
        actor = UserPublicResponse.model_construct(
            user_id="staff", role="officer", is_active=True, department_id="D002")
        with pytest.raises(ReviewRequiredError):
            await repo.update_fields(gid, {"status": status},
                                     actor=actor.model_copy(update={"department_id": "other"}))
        assert (await repo.update_fields(gid, {"status": status}, actor=actor))["status"] == status

    asyncio.run(run())


def test_submission_header_contract():
    db = Phase8InMemoryDatabase()
    db._collections["grievances"] = UniqueTickets()
    app.dependency_overrides[get_database] = lambda: db
    try:
        client = TestClient(app)
        path = "/api/v1/grievances"
        headers = {"Idempotency-Key": str(uuid4())}
        payload = _sample_payload()
        first = client.post(path, json=payload, headers=headers)
        assert first.status_code == 201
        again = client.post(path, json=payload, headers=headers)
        assert again.json()["grievance_id"] == first.json()["grievance_id"]
        assert client.post(path, json={**payload, "priority": "low"}, headers=headers).status_code == 409
        assert client.post(path, json=payload, headers={"Idempotency-Key": "bad"}).status_code == 422
    finally:
        app.dependency_overrides.pop(get_database, None)


def test_signed_intake_audit_timeline_and_failure(monkeypatch):
    from unittest.mock import MagicMock
    from app.ai.gemini_client import GeminiClient, GeminiUnavailableError
    from app.api.ai_intake import get_intake_workflow_runner
    from test_ai_intake import _mock_gemini_json, _wire_mocked_service

    db = Phase8InMemoryDatabase()
    text = "There has been no water supply in our area for four days."
    model = GeminiClient(api_key="synthetic", model="test-provider-model")
    provider = MagicMock()
    provider.aio.models.generate_content = AsyncMock(
        return_value=SimpleNamespace(text=_mock_gemini_json()))
    monkeypatch.setattr(model, "_get_client", lambda: provider)
    client = _wire_mocked_service(model, db)
    try:
        analyze = "/api/v1/ai/intake/analyze"
        result = client.post(analyze, json={"text": text})
        assert result.status_code == 200, result.text
        payload = _sample_payload(complaint_text=text, analysis_token=result.json()["analysis_token"])
        ticket = client.post("/api/v1/grievances", json=payload)
        assert ticket.status_code == 201, ticket.text
        gid = ticket.json()["grievance_id"]
        card = client.get(f"/api/v1/grievances/{gid}/explainability")
        assert card.status_code == 200, card.text
        timeline = card.json()["observability"]["audit_timeline"]
        events = {event["event_type"]: event for event in timeline}
        for key in ("AI_INTAKE_CLASSIFIED", "AI_INTAKE_ANALYZED", "POLICY_EVALUATED",
                    "DEPARTMENT_ROUTING_PERFORMED", "SLA_PREDICTED", "DUPLICATE_CHECK"):
            event = events[key]
            assert event["actor_type"] == "AI_SYSTEM"
            assert event["timestamp"] and event["correlation_id"] and event["action_result"]
            assert event["reasoning_summary"] and not event["actor_id"]
        assert events["AI_INTAKE_CLASSIFIED"]["model_name"] == "test-provider-model"
        assert events["POLICY_EVALUATED"]["model_name"] is None
        assert text not in str(timeline)
        runner = AsyncMock()
        runner.run.side_effect = GeminiUnavailableError("private provider detail")
        app.dependency_overrides[get_intake_workflow_runner] = lambda: runner
        assert client.post(analyze, json={"text": text}).status_code == 503
        failure = db["audit_logs"]._docs[-1]
        assert failure["actor_type"] == "AI_SYSTEM" and failure["action_result"] == "failed"
        assert "private provider detail" not in str(failure)
    finally:
        app.dependency_overrides.pop(get_database, None)
        app.dependency_overrides.pop(get_intake_workflow_runner, None)


def test_protected_human_resolution_and_card_redaction():
    from app.api.auth_deps import require_officer_route_access
    db = Phase8InMemoryDatabase()
    app.dependency_overrides[get_database] = lambda: db
    try:
        client = TestClient(app)
        category = next(c for c in db["grievance_categories"]._docs if c["category_id"] == "C003")
        category["identity_hiding"] = True
        created = client.post("/api/v1/grievances", json=_sample_payload(
            ai_provenance={"intake_executed": True, "ai_summary": "private identity"}))
        gid = created.json()["grievance_id"]
        path = f"/api/v1/grievances/{gid}"
        assert created.json()["identity_hiding_required"]
        assert not created.json()["auto_resolution_allowed"]
        assert client.patch(path + "/status", json={"status": "resolved"}).status_code == 403
        assert client.get(path + "/explainability").status_code == 403
        actor = UserPublicResponse.model_construct(
            user_id="private reviewer", role="officer", is_active=True, department_id="D002")
        app.dependency_overrides[require_officer_route_access] = lambda: actor
        assert client.patch(path + "/status", json={"status": "resolved"}).status_code == 200
        card = client.get(path + "/explainability")
        assert card.status_code == 200
        assert "private reviewer" not in card.text and "private identity" not in card.text
        assert all(not event["actor_id"] for event in card.json()["observability"]["audit_timeline"])
    finally:
        app.dependency_overrides.pop(get_database, None)
        app.dependency_overrides.pop(require_officer_route_access, None)


def test_bounded_candidate_window_and_fallback():
    from datetime import datetime, timezone, timedelta
    from app.database.audit_repository import AuditRepository
    from app.services.audit_service import AuditService
    from app.services.cluster_service import ClusterService
    from test_stability import ticket

    async def run():
        db = Phase8InMemoryDatabase()
        repo = GrievanceRepository(db)
        now = datetime.now(timezone.utc)
        anchor = ticket("target", category_id="C003", submission_date=now)
        db["grievances"]._docs.extend(
            dict(anchor, grievance_id=str(i), submission_date=now - timedelta(minutes=i))
            for i in range(140))
        db["grievances"]._docs.extend([
            dict(anchor, grievance_id="secret", identity_hiding_required=True),
            dict(anchor, grievance_id="other", category_id="C018"),
        ])
        selected = await repo.matching_candidates(anchor, now - timedelta(days=1), now)
        assert len(selected) == 100
        assert all(row["grievance_id"].isdigit() for row in selected)
        retriever = AsyncMock()
        retriever.retrieve.side_effect = RuntimeError("private provider error")
        cluster = ClusterService(cluster_repository=AsyncMock(), grievance_repository=repo,
                                 precedent_retriever=retriever, audit_service=AuditService(AuditRepository(db)))
        results = await cluster.detect_advisory_duplicates(anchor)
        assert len(results) == 100
        events = db["audit_logs"]._docs
        assert any(e["action_result"] == "fallback" for e in events)
        assert "private provider error" not in str(events)
    asyncio.run(run())


@pytest.mark.enforce_auth
def test_keyed_multipart_retry_and_changed_evidence():
    import json
    from test_evidence_storage import _make_user, _make_valid_jpeg, _setup_test_context

    previous = app.dependency_overrides.copy()
    try:
        db, _, storage, active, _, _ = _setup_test_context()
        db._collections["grievances"] = UniqueTickets()
        active["user"] = _make_user(user_id="CIT-TEST", role="citizen")
        client = TestClient(app)
        headers = {"Idempotency-Key": str(uuid4())}
        payload = _sample_payload(category_id="C001", department_id="D001")

        def send(content):
            return client.post("/api/v1/grievances/with-evidence", headers=headers,
                               data={"payload_json": json.dumps(payload)},
                               files={"images": ("issue.jpg", _make_valid_jpeg(content), "image/jpeg")})

        first = send(b"road-photo")
        assert first.status_code == 201, first.text
        assert send(b"road-photo").json()["grievance_id"] == first.json()["grievance_id"]
        assert send(b"another-photo").status_code == 409
        assert len(storage.objects) == 1 and len(db["grievances"]._docs) == 1
    finally:
        app.dependency_overrides.clear()
        app.dependency_overrides.update(previous)


def test_eligibility_and_sla_batch_never_complete_work():
    db = Phase8InMemoryDatabase()
    app.dependency_overrides[get_database] = lambda: db
    try:
        client = TestClient(app)
        normal = client.post("/api/v1/grievances", json=_sample_payload()).json()
        assert normal["auto_resolution_allowed"] and normal["status"] == "submitted"
        protected = client.post("/api/v1/grievances", json=_sample_payload(
            category_id="C018", department_id="D018")).json()
        assert protected["is_sensitive"] and protected["requires_human_review"]
        assert not protected["auto_resolution_allowed"]
        before = [case["status"] for case in db["grievances"]._docs]
        assert client.post("/api/v1/sla/evaluate").status_code == 200
        assert [case["status"] for case in db["grievances"]._docs] == before
    finally:
        app.dependency_overrides.pop(get_database, None)
