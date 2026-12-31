from types import SimpleNamespace

import pytest

from app.api.citizen import get_citizen_overview
from test_grievances import InMemoryDatabase


@pytest.mark.anyio
async def test_overview_counts_all_owned_records_and_omits_evidence():
    db = InMemoryDatabase()
    for i in range(104):
        await db["grievances"].insert_one({
            "submitted_by_user_id": "owner" if i < 103 else "other",
            "grievance_id": str(i), "updated_at": i, "title": "Leak", "category": "Water",
            "status": "closed" if i < 101 else "reopened", "identity_hiding_required": True,
            "attachments": [{"data_base64": "private"}], "resolution_history": ["private"],
        })
    result = await get_citizen_overview(SimpleNamespace(user_id="owner"), db)
    assert result.total_submitted == 103 and result.resolved_count == 101
    assert result.in_progress_count == 2
    assert [r["grievance_id"] for r in result.recent_grievances] == ["102", "101", "100", "99", "98"]
    assert all(r["identity_protected"] for r in result.recent_grievances)
    assert "private" not in result.model_dump_json()
