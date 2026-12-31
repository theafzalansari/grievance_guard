"""Business logic service for real-time officer dashboard summary metrics."""

import asyncio
from datetime import datetime, timedelta, timezone

from app.database.grievance_repository import GrievanceRepository
from app.database.reference_repository import ReferenceRepository
from app.schemas.dashboard import DashboardSummaryResponse, ReferenceCounts
from app.services.grievance_service import _to_grievance_response


class DashboardService:
    """Aggregates real operational and reference counts from MongoDB."""

    def __init__(
        self,
        *,
        grievance_repository: GrievanceRepository,
        reference_repository: ReferenceRepository,
    ) -> None:
        self._grievance_repo = grievance_repository
        self._reference_repo = reference_repository

    async def get_summary(self) -> DashboardSummaryResponse:
        """Compute live dashboard KPIs, department counts, and recent grievances."""
        if hasattr(self._grievance_repo, "get_dashboard_metrics"):
            (
                (status_counts, dept_counts, open_docs),
                recent_docs,
                ref_counts,
                (categories, _),
            ) = await asyncio.gather(
                self._grievance_repo.get_dashboard_metrics(),
                self._grievance_repo.list_recent(limit=5),
                self._reference_repo.get_reference_counts(),
                self._reference_repo.list_categories(page=1, page_size=100),
            )
        else:
            (
                status_counts,
                recent_docs,
                dept_counts,
                ref_counts,
                (categories, _),
                open_docs,
            ) = await asyncio.gather(
                self._grievance_repo.get_status_counts(),
                self._grievance_repo.list_recent(limit=5),
                self._grievance_repo.get_department_grievance_counts(),
                self._reference_repo.get_reference_counts(),
                self._reference_repo.list_categories(page=1, page_size=100),
                self._grievance_repo.list_open_for_sla_check(),
            )

        # Basic category-SLA elapsed check (not Phase 8 predictive SLA intelligence)
        sla_days_by_cat = {
            cat["category_id"]: int(cat["sla_days"])
            for cat in categories
            if "category_id" in cat and "sla_days" in cat
        }

        now = datetime.now(timezone.utc)
        sla_at_risk = 0
        for doc in open_docs:
            cat_id = doc.get("category_id")
            sla_days = sla_days_by_cat.get(cat_id) if isinstance(cat_id, str) else None
            sub_date = doc.get("submission_date") or doc.get("created_at")
            if sla_days and isinstance(sub_date, datetime):
                sub_utc = (
                    sub_date.replace(tzinfo=timezone.utc)
                    if sub_date.tzinfo is None
                    else sub_date.astimezone(timezone.utc)
                )
                if now - sub_utc >= timedelta(days=sla_days):
                    sla_at_risk += 1

        return DashboardSummaryResponse(
            total_grievances=status_counts["total_grievances"],
            pending_review=status_counts["pending_review"],
            sla_at_risk=sla_at_risk,
            resolved=status_counts["resolved"],
            department_grievance_counts=dept_counts,
            recent_grievances=[_to_grievance_response(doc) for doc in recent_docs],
            reference_counts=ReferenceCounts(**ref_counts),
        )
