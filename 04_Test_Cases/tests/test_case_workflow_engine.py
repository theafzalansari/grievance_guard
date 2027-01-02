from datetime import datetime, timezone
import pytest
from app.case_workflow.engine import Task, Workflow

now = datetime(2026, 12, 29, tzinfo=timezone.utc)


def plan():
    return Workflow(grievance_id="G1", tasks={
        "pipe": Task(owner="A", deadline=now),
        "light": Task(owner="B", deadline=now),
        "road": Task(owner="C", deadline=now, depends_on=["pipe"]),
    })


def test_parallel_and_gate():
    preview = plan()
    preview.tasks["road"].depends_on.append("light")
    assert preview.impact("pipe") == {"unlocks": [], "still_waiting": ["road"]}
    assert preview.advance("light", "B", complete=True).impact("pipe")["unlocks"] == ["road"]
    assert preview.status("road") == "blocked"
    w = plan()
    assert w.status("road") == "blocked"
    with pytest.raises(ValueError):
        w.advance("road", "C", complete=True)
    w = w.advance("light", "B", complete=True).advance("pipe", "A", complete=True)
    assert w.status("road") == "open" and not w.required_complete()
    assert w.advance("road", "C", complete=True).required_complete()


def test_loop_freezes():
    w = plan().transfer("pipe", "A", "B", "S", now).transfer("pipe", "B", "A", "S", now)
    assert w.tasks["pipe"].owner == "S" and w.status("pipe") == "review"
    assert len(w.tasks["pipe"].transfers) == 2
    with pytest.raises(ValueError):
        w.transfer("pipe", "S", "A", "S", now)


def test_real_progress_resets_loop():
    w = plan().transfer("pipe", "A", "B", "S", now).advance("pipe", "B")
    assert w.transfer("pipe", "B", "A", "S", now).status("pipe") == "open"


@pytest.mark.parametrize("dep", ["unknown", "road"])
def test_invalid_graph(dep):
    data = plan().model_dump()
    data["tasks"]["pipe"]["depends_on"] = [dep]
    with pytest.raises(ValueError):
        Workflow.model_validate(data)

def test_persistence():
    import asyncio
    asyncio.run(workflow_persistence_review_and_closure())


async def workflow_persistence_review_and_closure():
    from types import SimpleNamespace
    from unittest.mock import AsyncMock
    from fastapi import HTTPException
    from app.case_workflow.api import change, Change
    from app.database.grievance_repository import GrievanceRepository, ReviewRequiredError

    doc = dict(grievance_id="G", status="in_review", department_id="D002")
    async def update(query, patch):
        assert all(doc.get(k) == v for k, v in query.items())
        doc.update(patch["$set"])
        doc.setdefault("events", []).append(patch["$push"]["workflow_events"])
        return SimpleNamespace(matched_count=1)

    db = {"grievances": SimpleNamespace(find_one=AsyncMock(return_value=doc), update_one=update),
          "department_directory": SimpleNamespace(find_one=AsyncMock(return_value=True)), "counters": {}}
    admin = SimpleNamespace(role="admin", department_id=None, user_id="U", is_active=True)
    async def send(rev, action, **kw):
        return await change("G", Change(revision=rev, action=action, key="pipe", **kw), admin, db)

    await send(0, "create", tasks=[dict(name="pipe", owner="D002", deadline=now)])
    repo = GrievanceRepository(db)
    for status in ("closed", "resolved", "pending_citizen_confirmation"):
        with pytest.raises(ReviewRequiredError, match=r"pipe \(D002\)"):
            await repo._guard_status("G", {"status": status}, admin)
    await send(1, "transfer", target="D001")
    with pytest.raises(HTTPException) as stale:
        await send(1, "complete")
    assert stale.value.status_code == 409
    await send(2, "transfer", target="D002")
    assert doc["workflow_review"] and doc["events"][-1]["kind"] == "senior_review_required"
    await send(3, "resume")
    await send(4, "complete")
    assert not doc["workflow_review"] and not doc["workflow_pending"]
    assert await repo._guard_status("G", {"status": "resolved"}, admin) == {}
