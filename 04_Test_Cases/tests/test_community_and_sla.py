import asyncio
from datetime import datetime, timedelta, timezone
from unittest.mock import AsyncMock, Mock

import pytest
from fastapi import HTTPException
from pymongo.errors import DuplicateKeyError

from app.database.grievance_repository import GrievanceRepository
from app.database.reference_repository import ReferenceRepository
from app.database.sla_repository import SlaRepository
from app.services.community import Observation, verify
from app.services.sla_service import SlaService
from tests.test_grievances import InMemoryDatabase


def test_community_round():
    asyncio.run(check_round())


async def check_round():
    db = InMemoryDatabase()
    votes = db["community_observations"]

    async def insert(row):
        if any(r["_id"] == row["_id"] for r in votes._docs):
            raise DuplicateKeyError("duplicate")
        votes._docs.append(row)

    votes.insert_one = insert
    now = datetime.now(timezone.utc)
    for gid in ("A", "B", "C"):
        await db["grievances"].insert_one(dict(
            grievance_id=gid, submitted_by_user_id="owner-" + gid, created_at=now - timedelta(days=1),
            category_id="C001", status="pending_citizen_confirmation" if gid == "A" else "submitted",
            resolution_proposed_at=now, is_sensitive=False, identity_hiding_required=False))
    await db["incident_clusters"].insert_one(dict(cluster_id="X", category_id="C001",
                                                grievance_ids=["A", "B", "C"], status="active"))
    with pytest.raises(HTTPException) as denied:
        await verify(db, "B", "owner-C")
    assert denied.value.status_code == 404
    summary = await verify(db, "B", "owner-B")
    vote = Observation(round_id=summary["round_id"], result="persists")
    with pytest.raises(HTTPException) as denied:
        await verify(db, "A", "owner-A", vote)
    assert denied.value.status_code == 403
    result = await verify(db, "B", "owner-B", vote)
    assert result["persists"] == 1 and not result["can_vote"]
    with pytest.raises(HTTPException) as duplicate:
        await verify(db, "B", "owner-B", vote)
    assert duplicate.value.status_code == 409
    await verify(db, "C", "owner-C", Observation(round_id=summary["round_id"], result="fixed"))
    staff = await verify(db, "A")
    assert staff["fixed"] == staff["persists"] == 1 and "owner-" not in str(staff)
    proposal = db["grievances"]._docs[0]
    assert proposal["status"] == "pending_citizen_confirmation"
    proposal["resolution_proposed_at"] += timedelta(hours=1)
    assert (await verify(db, "A", "owner-A"))["fixed"] == 0
    with pytest.raises(HTTPException) as stale:
        await verify(db, "B", "owner-B", vote)
    assert stale.value.status_code == 409
    proposal["identity_protected"] = True
    assert not (await verify(db, "B", "owner-B"))["available"]


def test_sla_shared_reads_and_report():
    asyncio.run(check_sla())


async def check_sla():
    db = InMemoryDatabase()
    repo = SlaRepository(db)
    service = SlaService(grievance_repository=GrievanceRepository(db),
                         reference_repository=ReferenceRepository(db), database=db, sla_repository=repo)
    for i in range(520):
        await db["grievances"].insert_one(dict(
            grievance_id=str(i), category_id="C001", category="Road", department_id="D001",
            created_at=datetime.now(timezone.utc) - timedelta(days=10),
            status="resolved" if i < 501 else "submitted"))
    repo.evaluation_inputs = AsyncMock(wraps=repo.evaluation_inputs)
    summary, page = await asyncio.gather(service.get_summary(), service.list_sla_grievances())
    assert repo.evaluation_inputs.await_count == 1
    assert summary.total_grievances == page.total == 520
    assert summary.breached == 19
    repo._collection.find_one = Mock(side_effect=AssertionError("Repeated per-case lookup"))
    repo._collection.find = Mock(wraps=repo._collection.find)
    assert (await service.get_summary()).breached == 19
    assert repo._collection.find.call_count == 1
    report = await service.department_report("D001")
    assert report["resolved_count"] == 501 and report["pending_workload"] == 19
    assert report["category_distribution"] == {"Road": 520}
    assert (await service.department_report("D002"))["total_volume"] == 0

    jobs = []
    repo.existing_levels = AsyncMock(wraps=repo.existing_levels)
    def enqueue(*job):
        jobs.append(job)

    summary, page = await asyncio.gather(
        service.get_summary(defer=enqueue), service.list_sla_grievances(defer=enqueue)
    )
    assert summary.total_grievances == page.total == 520
    assert len(jobs) == 1
    repo.existing_levels.assert_not_awaited()
    sync, risks = jobs[0]
    await sync(risks)
    repo.existing_levels.assert_awaited_once()
