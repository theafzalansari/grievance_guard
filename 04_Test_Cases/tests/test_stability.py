"""Regression checks for staff dispatch and automated incident matching."""
import asyncio
from unittest.mock import AsyncMock

import pytest
from starlette.routing import Match

from app.api.grievances import router, list_assignable_staff
from app.services.cluster_service import ClusterService


def test_staff_route_precedes_grievance_lookup():
    scope = dict(type="http", method="GET", path="/grievances/assignable-staff")
    first = next(route for route in router.routes if route.matches(scope)[0] == Match.FULL)
    assert first.endpoint is list_assignable_staff


def ticket(gid, **flags):
    return dict(grievance_id=gid, category="Water", title="Broken water pipe",
                location={"district": "Nanded"},
                **({"is_sensitive": False, "identity_hiding_required": False} | flags))


@pytest.mark.parametrize("flag", ["is_sensitive", "identity_hiding_required"])
def test_protected_tickets_excluded_from_both_sides_of_matching(flag):
    repo, clusters = AsyncMock(), AsyncMock()
    public = ticket("public")
    private = ticket("private", **{flag: True})
    repo.list_grievances.return_value = ([public, private], 2)
    clusters.find_active_cluster_for_grievance.return_value = None
    service = ClusterService(cluster_repository=clusters, grievance_repository=repo)
    for target in (public, private):
        assert asyncio.run(service.detect_advisory_duplicates(target)) == []
        result = asyncio.run(service.detect_and_cluster(grievance_id=target["grievance_id"]))
        assert not result.clusters
    assert asyncio.run(service.detect_and_cluster()).evaluated_grievances == 1


def test_detection_reaches_second_page():
    repo, clusters = AsyncMock(), AsyncMock()
    repo.list_grievances.side_effect = [
        ([ticket(str(i), status="closed") for i in range(200)], 201),
        ([ticket("last")], 201),
    ]
    clusters.find_active_cluster_for_grievance.return_value = None
    service = ClusterService(cluster_repository=clusters, grievance_repository=repo)
    result = asyncio.run(service.detect_and_cluster())
    assert result.evaluated_grievances == 201
    clusters.find_active_cluster_for_grievance.assert_awaited_once_with("last")
