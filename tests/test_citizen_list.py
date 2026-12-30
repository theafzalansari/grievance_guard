import asyncio
import base64
from datetime import datetime, timezone
from time import perf_counter
from types import SimpleNamespace

import pytest

from app.api.citizen import CitizenGrievanceListResponse, _to_citizen_safe_grievance, list_my_grievances
from app.database.grievance_repository import GrievanceRepository
from test_grievances import InMemoryDatabase


@pytest.mark.anyio
@pytest.mark.parametrize("n", [10, 100, 1000])
async def test_page_cost_and_ownership(n, monkeypatch):
    db = InMemoryDatabase()
    collection = db["grievances"]
    now = datetime.now(timezone.utc)
    image = dict(id="photo", filename="a.png", mime_type="image/png",
                 data_base64=base64.b64encode(b"x" * 750000).decode(), size_bytes=750000)
    for i in range(n + 1):
        await collection.insert_one(dict(
            submitted_by_user_id="owner" if i < n else "other", grievance_id=f"GG-{i:04}",
            created_at=now, updated_at=now, title="owner leak", category="Water",
            description="Leak", language="English", status="submitted" if i % 2 else "closed",
            location=dict(district="Pune", taluka="Pune", village_or_city="Pune"),
            identity_hiding_required=True, attachments=[image],
        ))
    user = SimpleNamespace(user_id="owner")
    start = perf_counter()
    rows, total = await GrievanceRepository(db).list_grievances(submitted_by_user_id="owner", page_size=10)
    old = CitizenGrievanceListResponse(items=[_to_citizen_safe_grievance(r) for r in rows],
                                       total=total, page=1, page_size=10, total_pages=n//10)
    before = len(old.model_dump_json().encode())
    elapsed = perf_counter() - start
    find = collection.find

    def projected(query, projection):
        assert query["submitted_by_user_id"] == "owner"
        assert set(projection) == {"_id", "grievance_id", "title", "status", "category",
                                   "assigned_department", "identity_protected",
                                   "identity_hiding_required", "is_sensitive"}
        return find(query, projection)

    monkeypatch.setattr(collection, "find", projected)
    start = perf_counter()
    result = await list_my_grievances(None, None, 1, 10, user, db)
    after = len(result.model_dump_json().encode())
    print(n, round(elapsed*1000, 2), before, round((perf_counter()-start)*1000, 2), after)
    assert after < 3000 and result.total == n and result.total_pages == n//10
    assert "owner" not in result.model_dump_json()
    assert all(row["identity_protected"] for row in result.items)
    count = collection.count_documents

    async def slow(query):
        await asyncio.sleep(0.05)
        return await count(query)

    monkeypatch.setattr(collection, "count_documents", slow)
    filtered = await list_my_grievances("gg-000", "closed", 2, 3, user, db)
    assert filtered.total == 5 and filtered.total_pages == 2
    assert [r["grievance_id"] for r in filtered.items] == ["GG-0002", "GG-0000"]


@pytest.mark.anyio
async def test_notifications_skip_count_and_evidence(monkeypatch):
    from app.api.citizen import get_citizen_notifications
    db = InMemoryDatabase()
    collection = db["grievances"]
    for owner in ("a", "b"):
        await collection.insert_one(dict(submitted_by_user_id=owner, grievance_id=owner, title="Leak",
                                         status="closed", updated_at=1, created_at=1, attachments=["private"]))
    monkeypatch.setattr(collection, "count_documents", lambda *_: pytest.fail("unused count"))
    result = await get_citizen_notifications(SimpleNamespace(user_id="a"), db)
    assert result["total"] == 1 and result["items"][0]["grievance_id"] == "a"
    assert "private" not in str(result)
