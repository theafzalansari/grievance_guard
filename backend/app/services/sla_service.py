"""Deterministic SLA intelligence and idempotent escalation service."""

import math
import uuid
from datetime import datetime, timedelta, timezone
from typing import Any

from app.database.grievance_repository import GrievanceRepository
from app.database.reference_repository import ReferenceRepository
from app.database.sla_repository import SlaRepository
from app.schemas.sla import (
    SlaEscalationListResponse,
    SlaEscalationResponse,
    SlaGrievanceDetail,
    SlaGrievanceListResponse,
    SlaStatus,
    SlaSummaryResponse,
)
from app.services.audit_service import AuditService
from app.services.grievance_service import GrievanceNotFoundError
from app.services.notification_service import NotificationService


def _as_utc(value: Any) -> datetime | None:
    if not isinstance(value, datetime):
        return None
    if value.tzinfo is None:
        return value.replace(tzinfo=timezone.utc)
    return value.astimezone(timezone.utc)


def _to_escalation_response(doc: dict[str, Any]) -> SlaEscalationResponse:
    return SlaEscalationResponse(
        escalation_id=doc["escalation_id"],
        grievance_id=doc["grievance_id"],
        escalation_level=doc["escalation_level"],
        sla_status=doc["sla_status"],
        category_id=doc.get("category_id"),
        department_id=doc.get("department_id"),
        assigned_department=doc.get("assigned_department"),
        due_date=doc.get("due_date"),
        overdue_hours=float(doc.get("overdue_hours", 0.0)),
        created_at=doc["created_at"],
    )


class SlaService:
    """Evaluates grievance SLA deadlines against grievance_categories.sla_days."""

    def __init__(
        self,
        *,
        grievance_repository: GrievanceRepository,
        reference_repository: ReferenceRepository,
        sla_repository: SlaRepository,
        audit_service: AuditService | None = None,
        notification_service: NotificationService | None = None,
        at_risk_ratio: float = 0.75,
        at_risk_hours_threshold: float = 24.0,
    ) -> None:
        self._grievance_repo = grievance_repository
        self._reference_repo = reference_repository
        self._sla_repo = sla_repository
        self._audit = audit_service
        self._notifications = notification_service
        self._at_risk_ratio = at_risk_ratio
        self._at_risk_hours = at_risk_hours_threshold

    async def _load_sla_days_map(self) -> dict[str, int]:
        categories, _ = await self._reference_repo.list_categories(page=1, page_size=100)
        sla_map: dict[str, int] = {}
        for cat in categories:
            cat_id = cat.get("category_id")
            raw_days = cat.get("sla_days")
            if isinstance(cat_id, str) and isinstance(raw_days, int) and raw_days >= 1:
                sla_map[cat_id] = raw_days
        return sla_map

    def evaluate_grievance_sla(
        self,
        doc: dict[str, Any],
        *,
        sla_days_map: dict[str, int],
        now: datetime | None = None,
    ) -> SlaGrievanceDetail:
        """Deterministically calculate SLA metrics for a grievance document."""
        current_time = now or datetime.now(timezone.utc)
        grievance_status = str(doc.get("status", "submitted"))
        category_id = doc.get("category_id")
        sla_days = sla_days_map.get(category_id) if isinstance(category_id, str) else None
        submitted_at = _as_utc(doc.get("submission_date")) or _as_utc(doc.get("created_at"))

        if grievance_status in {"resolved", "closed"}:
            due_date = (
                submitted_at + timedelta(days=sla_days)
                if (submitted_at is not None and sla_days is not None)
                else None
            )
            elapsed_hours = (
                round(max(0.0, (current_time - submitted_at).total_seconds() / 3600.0), 2)
                if submitted_at is not None
                else 0.0
            )
            return SlaGrievanceDetail(
                grievance_id=doc["grievance_id"],
                title=doc["title"],
                category_id=category_id,
                category=doc["category"],
                department_id=doc.get("department_id"),
                assigned_department=doc.get("assigned_department"),
                priority=str(doc.get("priority", "medium")),
                grievance_status=grievance_status,
                sla_days=sla_days,
                submission_timestamp=submitted_at,
                due_date=due_date,
                elapsed_hours=elapsed_hours,
                remaining_hours=0.0,
                overdue_hours=0.0,
                sla_status="RESOLVED",
                policy_available=sla_days is not None,
            )

        if submitted_at is None or sla_days is None:
            return SlaGrievanceDetail(
                grievance_id=doc["grievance_id"],
                title=doc["title"],
                category_id=category_id,
                category=doc["category"],
                department_id=doc.get("department_id"),
                assigned_department=doc.get("assigned_department"),
                priority=str(doc.get("priority", "medium")),
                grievance_status=grievance_status,
                sla_days=sla_days,
                submission_timestamp=submitted_at,
                due_date=None,
                elapsed_hours=0.0,
                remaining_hours=0.0,
                overdue_hours=0.0,
                sla_status="ON_TRACK",
                policy_available=False,
            )

        due_date = submitted_at + timedelta(days=sla_days)
        total_hours = float(sla_days * 24)
        elapsed_hours = max(0.0, (current_time - submitted_at).total_seconds() / 3600.0)
        delta_hours = (due_date - current_time).total_seconds() / 3600.0

        if delta_hours <= 0.0:
            sla_status: SlaStatus = "BREACHED"
            remaining_hours = 0.0
            overdue_hours = round(abs(delta_hours), 2)
        elif (
            delta_hours <= self._at_risk_hours
            or elapsed_hours >= total_hours * self._at_risk_ratio
        ):
            sla_status = "AT_RISK"
            remaining_hours = round(delta_hours, 2)
            overdue_hours = 0.0
        else:
            sla_status = "ON_TRACK"
            remaining_hours = round(delta_hours, 2)
            overdue_hours = 0.0

        return SlaGrievanceDetail(
            grievance_id=doc["grievance_id"],
            title=doc["title"],
            category_id=category_id,
            category=doc["category"],
            department_id=doc.get("department_id"),
            assigned_department=doc.get("assigned_department"),
            priority=str(doc.get("priority", "medium")),
            grievance_status=grievance_status,
            sla_days=sla_days,
            submission_timestamp=submitted_at,
            due_date=due_date,
            elapsed_hours=round(elapsed_hours, 2),
            remaining_hours=remaining_hours,
            overdue_hours=overdue_hours,
            sla_status=sla_status,
            policy_available=True,
        )

    async def _maybe_record_escalation(self, detail: SlaGrievanceDetail) -> None:
        if detail.sla_status not in {"AT_RISK", "BREACHED"}:
            return

        now = datetime.now(timezone.utc)
        escalation_doc = {
            "escalation_id": f"ESC-{now.year}-{uuid.uuid4().hex[:10].upper()}",
            "grievance_id": detail.grievance_id,
            "escalation_level": detail.sla_status,
            "sla_status": detail.sla_status,
            "category_id": detail.category_id,
            "department_id": detail.department_id,
            "assigned_department": detail.assigned_department,
            "due_date": detail.due_date,
            "overdue_hours": detail.overdue_hours,
            "created_at": now,
        }
        persisted, created = await self._sla_repo.record_escalation_if_absent(escalation_doc)
        if created and self._audit is not None:
            await self._audit.record_event(
                event_type="SLA_ESCALATION_TRIGGERED",
                actor_type="system",
                entity_type="grievance",
                entity_id=detail.grievance_id,
                metadata={
                    "escalation_id": persisted["escalation_id"],
                    "escalation_level": detail.sla_status,
                    "department_id": detail.department_id,
                    "overdue_hours": detail.overdue_hours,
                },
            )
        if created and self._notifications is not None:
            try:
                await self._notifications.notify_sla_risk(
                    grievance_id=detail.grievance_id,
                    sla_status=detail.sla_status,
                    department_id=detail.department_id,
                    assigned_department=detail.assigned_department,
                    overdue_hours=detail.overdue_hours,
                )
            except Exception:
                pass

    async def trigger_dispute_escalation(
        self,
        grievance_doc: dict[str, Any],
        *,
        reason: str = "citizen_disputed_resolution",
    ) -> tuple[dict[str, Any], bool]:
        """Record an idempotent escalation event when a citizen disputes a resolution."""
        sla_map = await self._load_sla_days_map()
        detail = self.evaluate_grievance_sla(grievance_doc, sla_days_map=sla_map)
        now = datetime.now(timezone.utc)
        escalation_doc = {
            "escalation_id": f"ESC-{now.year}-{uuid.uuid4().hex[:10].upper()}",
            "grievance_id": detail.grievance_id,
            "escalation_level": "CITIZEN_DISPUTED",
            "sla_status": detail.sla_status,
            "category_id": detail.category_id,
            "department_id": detail.department_id,
            "assigned_department": detail.assigned_department,
            "due_date": detail.due_date,
            "overdue_hours": detail.overdue_hours,
            "reason": reason,
            "created_at": now,
        }
        persisted, created = await self._sla_repo.record_escalation_if_absent(escalation_doc)
        if created and self._audit is not None:
            await self._audit.record_event(
                event_type="SLA_ESCALATION_TRIGGERED",
                actor_type="system",
                entity_type="grievance",
                entity_id=detail.grievance_id,
                metadata={
                    "escalation_id": persisted["escalation_id"],
                    "escalation_level": "CITIZEN_DISPUTED",
                    "reason": reason,
                    "department_id": detail.department_id,
                },
            )
        return persisted, created

    async def _evaluate_all(
        self,
        *,
        department_id: str | None = None,
        priority: str | None = None,
        sync_escalations: bool = True,
    ) -> list[SlaGrievanceDetail]:
        sla_map = await self._load_sla_days_map()
        docs, _ = await self._grievance_repo.list_grievances(
            department_id=department_id,
            priority=priority,
            page=1,
            page_size=500,
        )
        now = datetime.now(timezone.utc)
        results: list[SlaGrievanceDetail] = []
        for doc in docs:
            detail = self.evaluate_grievance_sla(doc, sla_days_map=sla_map, now=now)
            if sync_escalations:
                await self._maybe_record_escalation(detail)
            results.append(detail)
        return results

    async def get_summary(self) -> SlaSummaryResponse:
        """Compute aggregate SLA compliance and status counts."""
        details = await self._evaluate_all(sync_escalations=True)
        total = len(details)
        on_track = sum(1 for d in details if d.sla_status == "ON_TRACK")
        at_risk = sum(1 for d in details if d.sla_status == "AT_RISK")
        breached = sum(1 for d in details if d.sla_status == "BREACHED")
        resolved = sum(1 for d in details if d.sla_status == "RESOLVED")
        total_active = on_track + at_risk + breached
        compliant = on_track + resolved
        compliance_pct = round((compliant / total) * 100.0, 1) if total > 0 else 100.0

        return SlaSummaryResponse(
            total_grievances=total,
            total_active=total_active,
            on_track=on_track,
            at_risk=at_risk,
            breached=breached,
            resolved=resolved,
            compliance_percentage=compliance_pct,
        )

    async def list_sla_grievances(
        self,
        *,
        sla_status: SlaStatus | None = None,
        department_id: str | None = None,
        priority: str | None = None,
        page: int = 1,
        page_size: int = 20,
    ) -> SlaGrievanceListResponse:
        """Return paginated SLA-evaluated grievances with optional filters."""
        details = await self._evaluate_all(
            department_id=department_id,
            priority=priority,
            sync_escalations=True,
        )
        if sla_status:
            details = [d for d in details if d.sla_status == sla_status]

        total = len(details)
        total_pages = math.ceil(total / page_size) if total > 0 else 0
        start = (page - 1) * page_size
        paged_items = details[start : start + page_size]

        return SlaGrievanceListResponse(
            items=paged_items,
            total=total,
            page=page,
            page_size=page_size,
            total_pages=total_pages,
        )

    async def get_grievance_sla(self, grievance_id: str) -> SlaGrievanceDetail:
        """Evaluate SLA for a single grievance by grievance_id."""
        doc = await self._grievance_repo.get_by_grievance_id(grievance_id)
        if doc is None:
            raise GrievanceNotFoundError(f"Grievance '{grievance_id}' not found.")
        sla_map = await self._load_sla_days_map()
        detail = self.evaluate_grievance_sla(doc, sla_days_map=sla_map)
        await self._maybe_record_escalation(detail)
        return detail

    async def list_escalations(
        self,
        *,
        sla_status: SlaStatus | None = None,
        department_id: str | None = None,
        grievance_id: str | None = None,
        page: int = 1,
        page_size: int = 20,
    ) -> SlaEscalationListResponse:
        """Return paginated SLA escalation history."""
        docs, total = await self._sla_repo.list_escalations(
            sla_status=sla_status,
            department_id=department_id,
            grievance_id=grievance_id,
            page=page,
            page_size=page_size,
        )
        total_pages = math.ceil(total / page_size) if total > 0 else 0
        return SlaEscalationListResponse(
            items=[_to_escalation_response(doc) for doc in docs],
            total=total,
            page=page,
            page_size=page_size,
            total_pages=total_pages,
        )
