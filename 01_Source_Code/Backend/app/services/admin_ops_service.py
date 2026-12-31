"""Administrator Operational Control Centre aggregation & assignment service."""

from __future__ import annotations

from app.services.identity import operational_title

from datetime import datetime, timedelta, timezone
from typing import Any

from app.core.config import Settings
from app.database.action_repository import ActionRepository
from app.database.audit_repository import AuditRepository
from app.database.grievance_repository import GrievanceRepository
from app.database.reference_repository import ReferenceRepository
from app.database.sla_repository import SlaRepository
from app.schemas.admin_ops import (
    AdminAssignGrievanceRequest,
    AdminDepartmentDetailResponse,
    AdminOfficerDetailResponse,
    AdminOverviewKpis,
    AdminOverviewResponse,
    DepartmentPerformanceItem,
    OfficerPerformanceItem,
    OperationalActivityItem,
    PriorityAttentionItem,
)
from app.schemas.auth import UserPublicResponse
from app.services.action_dispatcher import ActionDispatcher
from app.services.audit_service import AuditService
from app.services.grievance_service import (
    GrievanceNotFoundError,
    InvalidReferenceError,
    _to_grievance_response,
)
from app.services.sla_service import SlaService
from app.services.webhook_service import WebhookService


class ReassignmentReasonRequiredError(ValueError):
    """Raised when reassigning a grievance without providing a reason."""


class InvalidStaffAssignmentError(ValueError):
    """Raised when assigning to an inactive or cross-department staff member."""


class OfficerAssignmentScopeError(PermissionError):
    """Raised when an officer attempts an unauthorized cross-department assignment."""


def _as_utc(val: Any) -> datetime | None:
    if not isinstance(val, datetime):
        return None
    return val.replace(tzinfo=timezone.utc) if val.tzinfo is None else val.astimezone(timezone.utc)


def _avg_resolution_hours(docs: list[dict[str, Any]]) -> float | None:
    durations: list[float] = []
    for d in docs:
        if d.get("status") not in {"resolved", "closed"}:
            continue
        start = _as_utc(d.get("submission_date")) or _as_utc(d.get("created_at"))
        end = _as_utc(d.get("citizen_confirmed_at")) or _as_utc(d.get("updated_at"))
        if start and end and end >= start:
            durations.append((end - start).total_seconds() / 3600.0)
    if not durations:
        return None
    return round(sum(durations) / len(durations), 1)


class AdminOpsService:
    """Provides real database-backed operational metrics and validated assignments."""

    def __init__(self, *, database: Any, settings: Settings) -> None:
        self._db = database
        self._settings = settings
        self._grievance_repo = GrievanceRepository(database)
        self._ref_repo = ReferenceRepository(database)
        self._audit_repo = AuditRepository(database)
        self._action_repo = ActionRepository(database)
        self._sla_service = SlaService(
            grievance_repository=self._grievance_repo,
            reference_repository=self._ref_repo,
            sla_repository=SlaRepository(database),
            database=database,
        )

    async def _load_all_grievances(self) -> list[dict[str, Any]]:
        docs, _ = await self._grievance_repo.list_grievances(page=1, page_size=500)
        return docs

    async def _load_staff_users(self) -> list[dict[str, Any]]:
        cursor = self._db["users"].find(
            {"role": {"$in": ["officer", "department_user"]}},
            {"password_hash": 0},
        )
        return await cursor.to_list(length=500)

    async def _load_last_activity_map(self) -> dict[str, datetime]:
        events, _ = await self._audit_repo.list_events(page=1, page_size=500)
        last_map: dict[str, datetime] = {}
        for ev in events:
            aid = ev.get("actor_id")
            ts = _as_utc(ev.get("timestamp"))
            if isinstance(aid, str) and ts is not None:
                if aid not in last_map or ts > last_map[aid]:
                    last_map[aid] = ts
        return last_map

    async def _build_department_metrics(
        self,
        grievances: list[dict[str, Any]],
        staff_users: list[dict[str, Any]],
        sla_by_gid: dict[str, str],
    ) -> list[DepartmentPerformanceItem]:
        depts, _ = await self._ref_repo.list_departments(page=1, page_size=200)
        dept_map: dict[str, str] = {
            str(d["department_id"]): str(d["department_name"]) for d in depts if "department_id" in d
        }
        results: list[DepartmentPerformanceItem] = []
        for dept_id, dept_name in dept_map.items():
            dept_docs = [g for g in grievances if g.get("department_id") == dept_id]
            staff_count = sum(1 for u in staff_users if u.get("department_id") == dept_id)
            total = len(dept_docs)
            resolved = sum(1 for g in dept_docs if g.get("status") in {"resolved", "closed"})
            pending = total - resolved
            overdue = sum(1 for g in dept_docs if sla_by_gid.get(g["grievance_id"]) == "BREACHED")
            escalated = sum(1 for g in dept_docs if g.get("status") == "escalated")
            rate = round((resolved / total) * 100.0, 1) if total > 0 else 0.0
            results.append(
                DepartmentPerformanceItem(
                    department_id=dept_id,
                    department_name=dept_name,
                    staff_count=staff_count,
                    total_assigned=total,
                    pending=pending,
                    resolved=resolved,
                    overdue=overdue,
                    escalated=escalated,
                    resolution_rate=rate,
                    avg_resolution_hours=_avg_resolution_hours(dept_docs),
                )
            )
        return results

    def _build_officer_metrics(
        self,
        grievances: list[dict[str, Any]],
        staff_users: list[dict[str, Any]],
        sla_by_gid: dict[str, str],
        last_activity_map: dict[str, datetime],
    ) -> list[OfficerPerformanceItem]:
        items: list[OfficerPerformanceItem] = []
        for u in staff_users:
            uid = str(u["user_id"])
            assigned = [g for g in grievances if g.get("assigned_staff_user_id") == uid]
            total = len(assigned)
            resolved = sum(1 for g in assigned if g.get("status") in {"resolved", "closed"})
            pending = total - resolved
            overdue = sum(1 for g in assigned if sla_by_gid.get(g["grievance_id"]) == "BREACHED")
            escalated = sum(1 for g in assigned if g.get("status") == "escalated")
            items.append(
                OfficerPerformanceItem(
                    user_id=uid,
                    full_name=str(u.get("full_name", "")),
                    email=str(u.get("email", "")),
                    role=str(u.get("role", "officer")),
                    department_id=u.get("department_id"),
                    department_name=u.get("department_name"),
                    is_active=bool(u.get("is_active", True)),
                    assigned_grievances=total,
                    pending=pending,
                    resolved=resolved,
                    overdue=overdue,
                    escalated=escalated,
                    avg_resolution_hours=_avg_resolution_hours(assigned),
                    last_activity_at=last_activity_map.get(uid),
                )
            )
        return items

    async def get_overview(self) -> AdminOverviewResponse:
        grievances = await self._load_all_grievances()
        staff_users = await self._load_staff_users()
        last_activity_map = await self._load_last_activity_map()
        sla_map = await self._sla_service._load_sla_days_map()
        now = datetime.now(timezone.utc)

        sla_by_gid: dict[str, str] = {}
        for g in grievances:
            detail = self._sla_service.evaluate_grievance_sla(g, sla_days_map=sla_map, now=now)
            sla_by_gid[g["grievance_id"]] = detail.sla_status

        kpis = AdminOverviewKpis(
            total_grievances=len(grievances),
            submitted=sum(1 for g in grievances if g.get("status") in {"submitted", "triaged"}),
            in_progress=sum(1 for g in grievances if g.get("status") in {"in_review", "reopened"}),
            pending_citizen_confirmation=sum(
                1 for g in grievances if g.get("status") == "pending_citizen_confirmation"
            ),
            resolved=sum(1 for g in grievances if g.get("status") in {"resolved", "closed"}),
            escalated=sum(1 for g in grievances if g.get("status") == "escalated"),
            overdue_breached=sum(1 for s in sla_by_gid.values() if s == "BREACHED"),
        )

        departments = await self._build_department_metrics(grievances, staff_users, sla_by_gid)
        officers = self._build_officer_metrics(grievances, staff_users, sla_by_gid, last_activity_map)

        # Priority attention buckets
        attention: list[PriorityAttentionItem] = []
        long_pending_cutoff = now - timedelta(days=5)
        for g in grievances:
            if g.get("status") in {"resolved", "closed"}:
                continue
            gid = g["grievance_id"]
            sla_st = sla_by_gid.get(gid)
            created_dt = _as_utc(g.get("created_at")) or now
            bucket: str | None = None
            if sla_st == "BREACHED":
                bucket = "breached"
            elif g.get("dispute_reason") or (g.get("reopened_count", 0) or 0) > 0:
                bucket = "disputed"
            elif g.get("status") == "escalated":
                bucket = "escalated"
            elif sla_st == "AT_RISK":
                bucket = "high_risk"
            elif not g.get("department_id") or not g.get("assigned_staff_user_id"):
                bucket = "unassigned"
            elif created_dt < long_pending_cutoff:
                bucket = "long_pending"

            if bucket:
                attention.append(
                    PriorityAttentionItem(
                        grievance_id=gid,
                        title=operational_title(g),
                        bucket=bucket,
                        status=str(g.get("status", "submitted")),
                        priority_score=g.get("priority_score"),
                        priority_band=g.get("priority_band"),
                        assigned_department=g.get("assigned_department"),
                        sla_status=sla_st,
                        created_at=created_dt,
                    )
                )

        events, _ = await self._audit_repo.list_events(page=1, page_size=25)
        recent_activity = [
            OperationalActivityItem(
                event_id=e["event_id"],
                event_type=e["event_type"],
                actor_type=e["actor_type"],
                actor_id=e.get("actor_id"),
                actor_role=e.get("actor_role"),
                grievance_id=e.get("grievance_id") or e.get("entity_id"),
                reasoning_summary=e.get("reasoning_summary"),
                timestamp=e["timestamp"],
            )
            for e in events
        ]

        return AdminOverviewResponse(
            kpis=kpis,
            departments=departments,
            officers=officers,
            priority_attention=attention[:20],
            recent_activity=recent_activity[:15],
        )

    async def get_department_detail(self, department_id: str) -> AdminDepartmentDetailResponse:
        dept = await self._ref_repo.get_department_by_id(department_id)
        if dept is None:
            raise InvalidReferenceError(f"Department '{department_id}' not found.")

        grievances = await self._load_all_grievances()
        staff_users = await self._load_staff_users()
        last_activity_map = await self._load_last_activity_map()
        sla_map = await self._sla_service._load_sla_days_map()
        now = datetime.now(timezone.utc)
        sla_by_gid = {
            g["grievance_id"]: self._sla_service.evaluate_grievance_sla(g, sla_days_map=sla_map, now=now).sla_status
            for g in grievances
        }

        dept_summaries = await self._build_department_metrics(grievances, staff_users, sla_by_gid)
        summary = next(d for d in dept_summaries if d.department_id == department_id)
        dept_staff = [u for u in staff_users if u.get("department_id") == department_id]
        officers = self._build_officer_metrics(grievances, dept_staff, sla_by_gid, last_activity_map)
        dept_grievances = [
            _to_grievance_response(g).model_dump(mode="json")
            for g in grievances
            if g.get("department_id") == department_id
        ]
        dept_gids = {g["grievance_id"] for g in grievances if g.get("department_id") == department_id}
        events, _ = await self._audit_repo.list_events(page=1, page_size=100)
        recent = [
            OperationalActivityItem(
                event_id=e["event_id"],
                event_type=e["event_type"],
                actor_type=e["actor_type"],
                actor_id=e.get("actor_id"),
                actor_role=e.get("actor_role"),
                grievance_id=e.get("grievance_id") or e.get("entity_id"),
                reasoning_summary=e.get("reasoning_summary"),
                timestamp=e["timestamp"],
            )
            for e in events
            if (e.get("grievance_id") or e.get("entity_id")) in dept_gids
        ]

        return AdminDepartmentDetailResponse(
            summary=summary,
            officers=officers,
            grievances=dept_grievances,
            recent_activity=recent[:25],
        )

    async def get_officer_detail(self, user_id: str) -> AdminOfficerDetailResponse:
        user_doc = await self._db["users"].find_one({"user_id": user_id}, {"password_hash": 0})
        if user_doc is None:
            raise GrievanceNotFoundError(f"Staff user '{user_id}' not found.")

        grievances = await self._load_all_grievances()
        last_activity_map = await self._load_last_activity_map()
        sla_map = await self._sla_service._load_sla_days_map()
        now = datetime.now(timezone.utc)
        sla_by_gid = {
            g["grievance_id"]: self._sla_service.evaluate_grievance_sla(g, sla_days_map=sla_map, now=now).sla_status
            for g in grievances
        }
        officer_item = self._build_officer_metrics(grievances, [user_doc], sla_by_gid, last_activity_map)[0]
        assigned_grievances = [
            _to_grievance_response(g).model_dump(mode="json")
            for g in grievances
            if g.get("assigned_staff_user_id") == user_id
        ]
        assigned_gids = {g["grievance_id"] for g in grievances if g.get("assigned_staff_user_id") == user_id}
        events, _ = await self._audit_repo.list_events(page=1, page_size=100)
        recent = [
            OperationalActivityItem(
                event_id=e["event_id"],
                event_type=e["event_type"],
                actor_type=e["actor_type"],
                actor_id=e.get("actor_id"),
                actor_role=e.get("actor_role"),
                grievance_id=e.get("grievance_id") or e.get("entity_id"),
                reasoning_summary=e.get("reasoning_summary"),
                timestamp=e["timestamp"],
            )
            for e in events
            if e.get("actor_id") == user_id or (e.get("grievance_id") or e.get("entity_id")) in assigned_gids
        ]

        return AdminOfficerDetailResponse(
            officer=officer_item,
            grievances=assigned_grievances,
            recent_activity=recent[:30],
        )

    async def list_assignable_staff(
        self,
        *,
        actor_user: UserPublicResponse,
        department_id: str | None = None,
    ) -> list[dict[str, Any]]:
        """Return active staff eligible for assignment within the actor's authorized scope."""
        if actor_user.role not in {"admin", "officer"}:
            raise OfficerAssignmentScopeError("Only officers and administrators can view assignable staff.")
        target_dept = department_id
        if actor_user.role == "officer" and actor_user.department_id:
            if department_id and department_id != actor_user.department_id:
                raise OfficerAssignmentScopeError("Cannot inspect staff from another department.")
            target_dept = actor_user.department_id

        staff_users = await self._load_staff_users()
        eligible: list[dict[str, Any]] = []
        for u in staff_users:
            if not u.get("is_active", True):
                continue
            if target_dept and u.get("role") == "department_user" and u.get("department_id") != target_dept:
                continue
            if target_dept and u.get("role") == "officer" and u.get("department_id") and u.get("department_id") != target_dept:
                continue
            eligible.append(
                {
                    "user_id": u["user_id"],
                    "full_name": u["full_name"],
                    "email": u["email"],
                    "role": u["role"],
                    "department_id": u.get("department_id"),
                    "department_name": u.get("department_name"),
                }
            )
        return eligible

    async def assign_or_reassign_grievance(
        self,
        grievance_id: str,
        payload: AdminAssignGrievanceRequest,
        *,
        admin_user: UserPublicResponse,
    ) -> dict[str, Any]:
        if admin_user.role not in {"admin", "officer"}:
            raise OfficerAssignmentScopeError("Only officers and administrators can assign grievances.")

        existing = await self._grievance_repo.get_by_grievance_id(grievance_id)
        if existing is None:
            raise GrievanceNotFoundError(f"Grievance '{grievance_id}' not found.")

        prev_dept = existing.get("department_id")
        prev_staff = existing.get("assigned_staff_user_id")

        # Officer authorization rules: scoped to own/current department; cross-department transfer is Admin-only
        if admin_user.role == "officer":
            if admin_user.department_id:
                if prev_dept and prev_dept != admin_user.department_id:
                    raise OfficerAssignmentScopeError("Officers cannot access or reassign another department's grievance.")
                if payload.department_id != admin_user.department_id:
                    raise OfficerAssignmentScopeError("Officers can only assign within their authorized department.")
            elif prev_dept and payload.department_id != prev_dept:
                raise OfficerAssignmentScopeError("Cross-department transfers require Administrator authorization.")

        # No-op check: avoid duplicate history & audit records when nothing changed
        if prev_dept == payload.department_id and prev_staff == payload.assigned_staff_user_id:
            return _to_grievance_response(existing).model_dump(mode="json")

        dept_doc = await self._ref_repo.get_department_by_id(payload.department_id)
        if dept_doc is None:
            raise InvalidReferenceError(f"Department '{payload.department_id}' not found.")

        staff_doc: dict[str, Any] | None = None
        if payload.assigned_staff_user_id:
            staff_doc = await self._db["users"].find_one({"user_id": payload.assigned_staff_user_id})
            if staff_doc is None:
                raise InvalidStaffAssignmentError(
                    f"Staff user '{payload.assigned_staff_user_id}' not found."
                )
            if not staff_doc.get("is_active", True):
                raise InvalidStaffAssignmentError("Cannot assign grievance to an inactive staff account.")
            staff_role = staff_doc.get("role")
            if staff_role not in {"officer", "department_user"}:
                raise InvalidStaffAssignmentError("Target user must be an officer or department_user.")
            if staff_role == "department_user" and staff_doc.get("department_id") != payload.department_id:
                raise InvalidStaffAssignmentError(
                    "Department user does not belong to the target department."
                )
            if staff_role == "officer" and staff_doc.get("department_id") and staff_doc.get("department_id") != payload.department_id:
                raise InvalidStaffAssignmentError(
                    "Department-scoped officer does not belong to the target department."
                )

        is_reassignment = bool(
            (prev_dept and prev_dept != payload.department_id)
            or (prev_staff and prev_staff != payload.assigned_staff_user_id)
        )
        if admin_user.role == "admin" and is_reassignment and not payload.reason:
            raise ReassignmentReasonRequiredError(
                "A reassignment reason is mandatory when changing department or assigned officer."
            )

        now = datetime.now(timezone.utc)
        dept_name = str(dept_doc["department_name"])
        default_reason = (
            f"{'Officer' if admin_user.role == 'officer' else 'Administrator'} "
            f"{'reassignment' if is_reassignment else 'assignment'}"
        )
        history = list(existing.get("assignment_history") or [])
        history.append(
            {
                "previous_department_id": prev_dept,
                "previous_department_name": existing.get("assigned_department"),
                "new_department_id": payload.department_id,
                "new_department_name": dept_name,
                "previous_staff_user_id": prev_staff,
                "new_staff_user_id": payload.assigned_staff_user_id,
                "new_staff_name": staff_doc.get("full_name") if staff_doc else None,
                "reason": payload.reason or default_reason,
                "assigned_by_user_id": admin_user.user_id,
                "assigned_by_name": admin_user.full_name,
                "assigned_by_role": admin_user.role,
                "is_reassignment": is_reassignment,
                "timestamp": now.isoformat(),
            }
        )

        updated = await self._grievance_repo.update_fields(
            grievance_id,
            {
                "department_id": payload.department_id,
                "assigned_department": dept_name,
                "assigned_staff_user_id": payload.assigned_staff_user_id,
                "assignment_history": history,
                "updated_at": now,
            },
        )
        if updated is None:
            raise GrievanceNotFoundError(f"Grievance '{grievance_id}' not found.")

        event_type = "GRIEVANCE_REASSIGNED" if is_reassignment else "GRIEVANCE_ASSIGNED"
        audit_service = AuditService(self._audit_repo)
        await audit_service.record_event(
            event_type=event_type,
            actor_type="officer",
            actor_id=admin_user.user_id,
            actor_role=admin_user.role,
            entity_type="grievance",
            entity_id=grievance_id,
            previous_state=f"{prev_dept or 'unassigned'}/{prev_staff or 'unassigned'}",
            new_state=f"{payload.department_id}/{payload.assigned_staff_user_id or 'unassigned'}",
            reasoning_summary=payload.reason or default_reason,
            metadata={
                "department_id": payload.department_id,
                "assigned_staff_user_id": payload.assigned_staff_user_id,
                "is_reassignment": is_reassignment,
            },
        )

        dispatcher = ActionDispatcher(
            action_repository=self._action_repo,
            audit_service=audit_service,
            webhook_service=WebhookService(action_repository=self._action_repo, settings=self._settings),
        )
        await dispatcher.dispatch(
            event_type="OFFICER_ASSIGNED" if payload.assigned_staff_user_id else "DEPARTMENT_ASSIGNED",
            grievance_id=grievance_id,
            actor_type="officer",
            actor_id=admin_user.user_id,
            correlation_id=f"ASG-{len(history)}",
            reasoning_summary=payload.reason or default_reason,
            payload={
                "department_id": payload.department_id,
                "assigned_department": dept_name,
                "assigned_staff_user_id": payload.assigned_staff_user_id,
                "is_reassignment": is_reassignment,
            },
        )

        if staff_doc is not None:
            try:
                from app.services.notification_service import NotificationService

                await NotificationService(database=self._db, settings=self._settings).notify_staff_assigned(
                    updated,
                    staff_user=staff_doc,
                    is_reassignment=is_reassignment,
                    assigned_by_name=admin_user.full_name,
                )
            except Exception:
                pass

        return _to_grievance_response(updated).model_dump(mode="json")
