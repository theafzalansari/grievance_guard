"""Role-gated backend tools for the AI Staff Copilot.

All tools execute exclusively through existing repositories and services.
The LLM never executes arbitrary database queries or write operations.
"""

from __future__ import annotations

from collections import Counter
from datetime import datetime, timezone
import logging
from typing import Any

from pymongo.asynchronous.database import AsyncDatabase

from app.core.config import Settings
from app.services.identity import protected, operational_title
from app.copilot.pii import sanitize_copilot_text, sanitize_grievance_for_llm
from app.copilot.schemas import CopilotReference
from app.database.audit_repository import AuditRepository
from app.database.auth_repository import AuthRepository
from app.database.grievance_repository import GrievanceRepository
from app.database.reference_repository import ReferenceRepository
from app.database.sla_repository import SlaRepository
from app.models.grievance import GrievanceLanguage
from app.rag.retriever import MongoPrecedentRetriever
from app.schemas.auth import UserPublicResponse
from app.services.gis_service import GisService
from app.services.sla_service import SlaService

logger = logging.getLogger(__name__)

OFFICER_TOOLS: frozenset[str] = frozenset(
    {
        "get_my_workload",
        "get_my_grievance_details",
        "get_grievance_history",
        "get_grievance_sla",
        "search_similar_historical_cases",
        "get_priority_explanation",
        "get_authorized_department_information",
    }
)

DEPARTMENT_TOOLS: frozenset[str] = frozenset(
    {
        "get_department_overview",
        "get_department_grievances",
        "get_department_sla_summary",
        "get_department_officer_workload",
        "get_department_hotspots",
        "get_department_category_trends",
        "search_department_historical_cases",
    }
)


class ToolAuthorizationError(PermissionError):
    """Raised when a role attempts to invoke an unauthorized Copilot tool."""


class ToolValidationError(ValueError):
    """Raised when tool arguments are invalid or missing."""


class CopilotToolkit:
    """Authorized read-only tool executor for Officer and Department Copilots."""

    def __init__(self, *, database: AsyncDatabase[dict[str, Any]], settings: Settings) -> None:
        self._db = database
        self._settings = settings
        self._grievance_repo = GrievanceRepository(database)
        self._ref_repo = ReferenceRepository(database)
        self._audit_repo = AuditRepository(database)
        self._auth_repo = AuthRepository(database)
        self._sla_service = SlaService(
            grievance_repository=self._grievance_repo,
            reference_repository=self._ref_repo,
            sla_repository=SlaRepository(database),
            database=database,
            at_risk_ratio=settings.sla_at_risk_ratio,
            at_risk_hours_threshold=settings.sla_at_risk_hours_threshold,
        )
        self._gis_service = GisService(database=database, settings=settings)

    def assert_tool_allowed(self, *, role: str, tool_name: str) -> None:
        if role in {"officer", "admin"} and tool_name in OFFICER_TOOLS:
            return
        if role == "department_user" and tool_name in DEPARTMENT_TOOLS:
            return
        raise ToolAuthorizationError(
            f"Tool '{tool_name}' is not authorized for role '{role}'."
        )

    async def execute_tool(
        self,
        *,
        user: UserPublicResponse,
        tool_name: str,
        args: dict[str, Any] | None = None,
    ) -> tuple[dict[str, Any], list[CopilotReference]]:
        """Validate role authorization and dispatch to the read-only tool handler."""
        self.assert_tool_allowed(role=user.role, tool_name=tool_name)
        params = args or {}

        if tool_name == "get_my_workload":
            return await self._get_my_workload(user)
        if tool_name == "get_my_grievance_details":
            return await self._get_my_grievance_details(user, params)
        if tool_name == "get_grievance_history":
            return await self._get_grievance_history(user, params)
        if tool_name == "get_grievance_sla":
            return await self._get_grievance_sla(user, params)
        if tool_name == "search_similar_historical_cases":
            return await self._search_similar_historical_cases(user, params)
        if tool_name == "get_priority_explanation":
            return await self._get_priority_explanation(user, params)
        if tool_name == "get_authorized_department_information":
            return await self._get_authorized_department_information(params)

        if tool_name == "get_department_overview":
            return await self._get_department_overview(user)
        if tool_name == "get_department_grievances":
            return await self._get_department_grievances(user, params)
        if tool_name == "get_department_sla_summary":
            return await self._get_department_sla_summary(user)
        if tool_name == "get_department_officer_workload":
            return await self._get_department_officer_workload(user)
        if tool_name == "get_department_hotspots":
            return await self._get_department_hotspots(user)
        if tool_name == "get_department_category_trends":
            return await self._get_department_category_trends(user)
        if tool_name == "search_department_historical_cases":
            return await self._search_department_historical_cases(user, params)

        raise ToolValidationError(f"Unknown tool '{tool_name}'.")

    # ------------------------------------------------------------------
    # Officer Tools
    # ------------------------------------------------------------------

    async def _require_officer_grievance(
        self, user: UserPublicResponse, grievance_id: str
    ) -> dict[str, Any]:
        gid = grievance_id.strip().upper()
        if not gid:
            raise ToolValidationError("grievance_id is required.")
        doc = await self._grievance_repo.get_by_grievance_id(gid)
        if doc is None:
            raise ToolValidationError(f"Grievance '{gid}' was not found.")
        if user.department_id and doc.get("department_id") != user.department_id and doc.get("assigned_staff_user_id") != user.user_id:
            # Standard officers and admins have global operational visibility.
            if user.role not in {"officer", "admin"}:
                raise ToolAuthorizationError("Not authorized to access this grievance.")
        return doc

    async def _get_my_workload(
        self, user: UserPublicResponse
    ) -> tuple[dict[str, Any], list[CopilotReference]]:
        docs, total = await self._grievance_repo.list_grievances(page=1, page_size=120)
        sla_days_map = await self._sla_service._load_sla_days_map()
        now = datetime.now(timezone.utc)

        assigned_to_me = [
            d for d in docs if d.get("assigned_staff_user_id") == user.user_id
        ]
        pool = assigned_to_me if assigned_to_me else docs
        pending = [
            d for d in pool
            if str(d.get("status", "")).lower() not in {"resolved", "closed"}
        ]

        breached_list: list[dict[str, Any]] = []
        at_risk_list: list[dict[str, Any]] = []
        urgent_cases: list[dict[str, Any]] = []

        for d in pending:
            sla = self._sla_service.evaluate_grievance_sla(d, sla_days_map=sla_days_map, now=now)
            item = {
                "grievance_id": d["grievance_id"],
                "title": sanitize_copilot_text(operational_title(d), max_chars=120),
                "status": d.get("status"),
                "priority": d.get("priority"),
                "priority_score": d.get("priority_score"),
                "sla_status": sla.sla_status,
                "remaining_hours": sla.remaining_hours,
                "department": d.get("assigned_department"),
            }
            if sla.sla_status == "BREACHED":
                breached_list.append(item)
            elif sla.sla_status == "AT_RISK":
                at_risk_list.append(item)
            if str(d.get("priority", "")).lower() in {"critical", "high"} or sla.sla_status in {"BREACHED", "AT_RISK"}:
                urgent_cases.append(item)

        urgent_cases.sort(
            key=lambda x: (
                0 if x["sla_status"] == "BREACHED" else 1 if x["sla_status"] == "AT_RISK" else 2,
                -(float(x.get("priority_score") or 0)),
            )
        )
        top_urgent = urgent_cases[:8]

        refs = [
            CopilotReference(
                type="grievance",
                id=c["grievance_id"],
                label=f"{c['grievance_id']} — {c['title']}",
                status=c["sla_status"],
                route=f"/app/grievances?grievance_id={c['grievance_id']}",
            )
            for c in top_urgent[:5]
        ]
        return (
            {
                "scope": "assigned_to_officer" if assigned_to_me else "officer_operational_queue",
                "total_visible_grievances": total,
                "assigned_to_me_count": len(assigned_to_me),
                "pending_count": len(pending),
                "breached_count": len(breached_list),
                "at_risk_count": len(at_risk_list),
                "urgent_cases": top_urgent,
            },
            refs,
        )

    async def _get_my_grievance_details(
        self, user: UserPublicResponse, params: dict[str, Any]
    ) -> tuple[dict[str, Any], list[CopilotReference]]:
        gid = str(params.get("grievance_id") or "").strip()
        if not gid:
            raise ToolValidationError("grievance_id is required.")
        doc = await self._require_officer_grievance(user, gid)
        sla = await self._sla_service.get_grievance_sla(doc["grievance_id"], doc=doc)

        missing_fields: list[str] = []
        if not doc.get("broad_location_locality") and not (doc.get("location") or {}).get("village_or_city"):
            missing_fields.append("locality")
        if doc.get("affected_population") is None:
            missing_fields.append("affected_population")
        if not doc.get("assigned_staff_user_id"):
            missing_fields.append("assigned_staff_user_id")

        sanitized = sanitize_grievance_for_llm(doc, sla_status=sla.sla_status)
        sanitized["missing_details"] = missing_fields
        sanitized["sla_due_date"] = sla.due_date.isoformat() if sla.due_date else None
        sanitized["sla_remaining_hours"] = sla.remaining_hours

        refs = [
            CopilotReference(
                type="grievance",
                id=doc["grievance_id"],
                label=f"{doc['grievance_id']} — {sanitized['title']}",
                status=doc.get("status"),
                route=f"/app/grievances?grievance_id={doc['grievance_id']}",
            )
        ]
        return sanitized, refs

    async def _get_grievance_history(
        self, user: UserPublicResponse, params: dict[str, Any]
    ) -> tuple[dict[str, Any], list[CopilotReference]]:
        gid = str(params.get("grievance_id") or "").strip()
        if not gid:
            raise ToolValidationError("grievance_id is required.")
        doc = await self._require_officer_grievance(user, gid)
        events, total = await self._audit_repo.list_events(
            grievance_id=doc["grievance_id"], page=1, page_size=15
        )
        timeline = [
            {
                "event_type": e.get("event_type"),
                "action": e.get("action"),
                "actor_type": e.get("actor_type"),
                "actor_role": e.get("actor_role"),
                "reasoning_summary": sanitize_copilot_text(e.get("reasoning_summary"), max_chars=180)
                if e.get("reasoning_summary")
                else None,
                "created_at": e["created_at"].isoformat() if e.get("created_at") else None,
            }
            for e in events
        ]
        refs = [
            CopilotReference(
                type="grievance",
                id=doc["grievance_id"],
                label=f"{doc['grievance_id']} audit timeline ({total} events)",
                status=doc.get("status"),
                route=f"/app/grievances?grievance_id={doc['grievance_id']}",
            )
        ]
        return {"grievance_id": doc["grievance_id"], "total_events": total, "timeline": timeline}, refs

    async def _get_grievance_sla(
        self, user: UserPublicResponse, params: dict[str, Any]
    ) -> tuple[dict[str, Any], list[CopilotReference]]:
        gid = str(params.get("grievance_id") or "").strip()
        if gid:
            doc = await self._require_officer_grievance(user, gid)
            detail = await self._sla_service.get_grievance_sla(doc["grievance_id"], doc=doc)
            refs = [
                CopilotReference(
                    type="sla",
                    id=doc["grievance_id"],
                    label=f"{doc['grievance_id']} SLA ({detail.sla_status})",
                    status=detail.sla_status,
                    route=f"/app/grievances?grievance_id={doc['grievance_id']}",
                )
            ]
            return {
                "grievance_id": doc["grievance_id"],
                "sla_status": detail.sla_status,
                "sla_days": detail.sla_days,
                "elapsed_hours": detail.elapsed_hours,
                "remaining_hours": detail.remaining_hours,
                "overdue_hours": detail.overdue_hours,
                "due_date": detail.due_date.isoformat() if detail.due_date else None,
                "sla_prediction": doc.get("sla_prediction"),
            }, refs

        summary = await self._sla_service.get_summary()
        breached_resp = await self._sla_service.list_sla_grievances(
            sla_status="BREACHED", page=1, page_size=6
        )
        at_risk_resp = await self._sla_service.list_sla_grievances(
            sla_status="AT_RISK", page=1, page_size=6
        )
        breached_items = [
            {
                "grievance_id": i.grievance_id,
                "title": sanitize_copilot_text(i.title, max_chars=100),
                "category": i.category,
                "overdue_hours": i.overdue_hours,
                "sla_status": i.sla_status,
            }
            for i in breached_resp.items
        ]
        at_risk_items = [
            {
                "grievance_id": i.grievance_id,
                "title": sanitize_copilot_text(i.title, max_chars=100),
                "category": i.category,
                "remaining_hours": i.remaining_hours,
                "sla_status": i.sla_status,
            }
            for i in at_risk_resp.items
        ]
        refs = [
            CopilotReference(
                type="sla",
                id=item["grievance_id"],
                label=f"{item['grievance_id']} — {item['title']}",
                status=item["sla_status"],
                route=f"/app/grievances?grievance_id={item['grievance_id']}",
            )
            for item in (breached_items[:3] + at_risk_items[:3])
        ]
        return (
            {
                "summary": summary.model_dump(mode="json"),
                "breached_cases": breached_items,
                "at_risk_cases": at_risk_items,
            },
            refs,
        )

    async def _search_similar_historical_cases(
        self, user: UserPublicResponse, params: dict[str, Any]
    ) -> tuple[dict[str, Any], list[CopilotReference]]:
        query_text = sanitize_copilot_text(str(params.get("query_text") or ""), max_chars=400)
        gid = str(params.get("grievance_id") or "").strip()
        category_id = params.get("category_id")
        language: GrievanceLanguage = params.get("language") or "English"

        if gid and not query_text:
            doc = await self._require_officer_grievance(user, gid)
            query_text = sanitize_copilot_text(
                "" if protected(doc) else f"{doc.get('title', '')} {doc.get('description', '')}", max_chars=400
            )
            category_id = category_id or doc.get("category_id")

        if not query_text:
            query_text = "civic grievance water road sanitation"

        # 1. Try existing MongoDB Atlas Vector Search RAG retriever.
        try:
            retriever = MongoPrecedentRetriever(database=self._db)
            precedents = await retriever.retrieve(
                complaint_text=query_text,
                language=language,
                top_k=4,
            )
            if precedents:
                cases = [
                    {
                        "historical_id": str(getattr(p, "historical_id", None) or f"HIST-{idx + 1}"),
                        "category": getattr(p, "category", None),
                        "subcategory": getattr(p, "subcategory", None),
                        "similarity_score": round(float(getattr(p, "similarity_score", 0.0)), 3),
                        "resolution_summary": sanitize_copilot_text(
                            getattr(p, "resolution_text", None)
                            or getattr(p, "resolution_summary", None),
                            max_chars=220,
                        ),
                    }
                    for idx, p in enumerate(precedents)
                ]
                refs = [
                    CopilotReference(
                        type="historical_case",
                        id=c["historical_id"],
                        label=f"{c['historical_id']} ({c['category']})",
                        status=f"sim {c['similarity_score']}",
                    )
                    for c in cases
                ]
                return {"retrieval_mode": "atlas_vector_rag", "cases": cases}, refs
        except Exception as exc:
            logger.info("Copilot vector RAG unavailable, using history fallback: %s", type(exc).__name__)

        # 2. Safe fallback: read-only query against grievance_history collection.
        query_filter: dict[str, Any] = {}
        if category_id:
            query_filter["category_id"] = str(category_id)
        cursor = self._db["grievance_history"].find(query_filter, {"_id": 0}).limit(4)
        hist_docs = await cursor.to_list(length=4)
        cases = [
            {
                "historical_id": str(h.get("historical_id") or h.get("grievance_id") or "HIST"),
                "category": h.get("category"),
                "subcategory": h.get("subcategory"),
                "resolution_summary": sanitize_copilot_text(
                    h.get("resolution_notes") or h.get("resolution_summary") or h.get("description"),
                    max_chars=220,
                ),
            }
            for h in hist_docs
        ]
        refs = [
            CopilotReference(
                type="historical_case",
                id=c["historical_id"],
                label=f"{c['historical_id']} ({c.get('category') or 'Historical'})",
            )
            for c in cases
        ]
        return {"retrieval_mode": "grievance_history_fallback", "cases": cases}, refs

    async def _get_priority_explanation(
        self, user: UserPublicResponse, params: dict[str, Any]
    ) -> tuple[dict[str, Any], list[CopilotReference]]:
        gid = str(params.get("grievance_id") or "").strip()
        if not gid:
            raise ToolValidationError("grievance_id is required to explain priority.")
        doc = await self._require_officer_grievance(user, gid)
        cat_doc = None
        if doc.get("category_id"):
            cat_doc = await self._ref_repo.get_category_by_id(str(doc["category_id"]))

        refs = [
            CopilotReference(
                type="grievance",
                id=doc["grievance_id"],
                label=f"{doc['grievance_id']} priority ({doc.get('priority', 'medium')})",
                status=doc.get("priority"),
                route=f"/app/grievances?grievance_id={doc['grievance_id']}",
            )
        ]
        return (
            {
                "grievance_id": doc["grievance_id"],
                "official_priority": doc.get("priority"),
                "priority_score": doc.get("priority_score"),
                "priority_band": doc.get("priority_band"),
                "priority_explanation": doc.get("priority_explanation"),
                "policy_flags": {
                    "is_sensitive": bool(doc.get("is_sensitive", False)),
                    "identity_hiding_required": bool(doc.get("identity_hiding_required", False)),
                    "auto_resolution_allowed": bool(doc.get("auto_resolution_allowed", False)),
                    "category_sla_days": cat_doc.get("sla_days") if cat_doc else None,
                },
            },
            refs,
        )

    async def _get_authorized_department_information(
        self, params: dict[str, Any]
    ) -> tuple[dict[str, Any], list[CopilotReference]]:
        dept_id = params.get("department_id")
        if dept_id:
            dept = await self._ref_repo.get_department_by_id(str(dept_id))
            if dept is None:
                return {"departments": []}, []
            return {"departments": [dept]}, [
                CopilotReference(
                    type="department",
                    id=dept["department_id"],
                    label=str(dept.get("department_name") or dept["department_id"]),
                )
            ]
        depts = await self._ref_repo.list_departments()
        return {"departments": depts[:10]}, []

    # ------------------------------------------------------------------
    # Department Tools (strictly scoped to user.department_id)
    # ------------------------------------------------------------------

    def _require_dept_id(self, user: UserPublicResponse) -> str:
        if not user.department_id:
            raise ToolAuthorizationError("No department assigned to this department account.")
        return user.department_id

    async def _get_department_overview(
        self, user: UserPublicResponse
    ) -> tuple[dict[str, Any], list[CopilotReference]]:
        dept_id = self._require_dept_id(user)
        docs, total = await self._grievance_repo.list_grievances(
            department_id=dept_id, page=1, page_size=200
        )
        dept_sla = await self._sla_service.list_sla_grievances(
            department_id=dept_id, page=1, page_size=200
        )
        sla_counts = Counter(i.sla_status for i in dept_sla.items)
        sla_summary = {
            "total": dept_sla.total,
            "on_track": sla_counts.get("ON_TRACK", 0),
            "at_risk": sla_counts.get("AT_RISK", 0),
            "breached": sla_counts.get("BREACHED", 0),
            "resolved": sla_counts.get("RESOLVED", 0),
        }

        status_counts: Counter[str] = Counter(str(d.get("status", "submitted")) for d in docs)
        resolved_count = status_counts.get("resolved", 0) + status_counts.get("closed", 0)
        pending_count = len(docs) - resolved_count
        resolution_rate = round((resolved_count / len(docs)) * 100, 1) if docs else 0.0

        return (
            {
                "department_id": dept_id,
                "department_name": user.department_name or dept_id,
                "total_grievances": total,
                "pending_count": pending_count,
                "resolved_count": resolved_count,
                "resolution_rate_percent": resolution_rate,
                "status_breakdown": dict(status_counts),
                "sla_summary": sla_summary,
            },
            [
                CopilotReference(
                    type="department",
                    id=dept_id,
                    label=f"{user.department_name or dept_id} Overview",
                    route="/department/overview",
                )
            ],
        )

    async def _get_department_grievances(
        self, user: UserPublicResponse, params: dict[str, Any]
    ) -> tuple[dict[str, Any], list[CopilotReference]]:
        dept_id = self._require_dept_id(user)
        status_filter = params.get("status")
        priority_filter = params.get("priority")
        docs, total = await self._grievance_repo.list_grievances(
            department_id=dept_id,
            status=status_filter,
            priority=priority_filter,
            page=1,
            page_size=20,
        )
        items = [sanitize_grievance_for_llm(d) for d in docs[:10]]
        refs = [
            CopilotReference(
                type="grievance",
                id=i["grievance_id"],
                label=f"{i['grievance_id']} — {i['title']}",
                status=i.get("status"),
                route=f"/department/grievances?grievance_id={i['grievance_id']}",
            )
            for i in items[:5]
        ]
        return {"department_id": dept_id, "total": total, "grievances": items}, refs

    async def _get_department_sla_summary(
        self, user: UserPublicResponse
    ) -> tuple[dict[str, Any], list[CopilotReference]]:
        dept_id = self._require_dept_id(user)
        dept_sla = await self._sla_service.list_sla_grievances(
            department_id=dept_id, page=1, page_size=200
        )
        sla_counts = Counter(i.sla_status for i in dept_sla.items)
        summary_dict = {
            "total": dept_sla.total,
            "on_track": sla_counts.get("ON_TRACK", 0),
            "at_risk": sla_counts.get("AT_RISK", 0),
            "breached": sla_counts.get("BREACHED", 0),
            "resolved": sla_counts.get("RESOLVED", 0),
        }
        breached_items = [i for i in dept_sla.items if i.sla_status == "BREACHED"][:8]
        at_risk_items = [i for i in dept_sla.items if i.sla_status == "AT_RISK"][:8]
        breached_categories = Counter(i.category for i in breached_items)

        refs = [
            CopilotReference(
                type="sla",
                id=i.grievance_id,
                label=f"{i.grievance_id} ({i.sla_status})",
                status=i.sla_status,
                route=f"/department/grievances?grievance_id={i.grievance_id}",
            )
            for i in (breached_items[:4] + at_risk_items[:3])
        ]
        return (
            {
                "department_id": dept_id,
                "sla_summary": summary_dict,
                "breached_categories": dict(breached_categories),
                "breached_grievances": [
                    {
                        "grievance_id": i.grievance_id,
                        "title": sanitize_copilot_text(i.title, max_chars=100),
                        "category": i.category,
                        "overdue_hours": i.overdue_hours,
                    }
                    for i in breached_items
                ],
                "at_risk_grievances": [
                    {
                        "grievance_id": i.grievance_id,
                        "title": sanitize_copilot_text(i.title, max_chars=100),
                        "category": i.category,
                        "remaining_hours": i.remaining_hours,
                    }
                    for i in at_risk_items
                ],
            },
            refs,
        )

    async def _get_department_officer_workload(
        self, user: UserPublicResponse
    ) -> tuple[dict[str, Any], list[CopilotReference]]:
        dept_id = self._require_dept_id(user)
        staff_docs, _, _ = await self._auth_repo.list_users(
            department_id=dept_id, page=1, page_size=50
        )
        docs, _ = await self._grievance_repo.list_grievances(
            department_id=dept_id, page=1, page_size=200
        )
        sla_days_map = await self._sla_service._load_sla_days_map()
        now = datetime.now(timezone.utc)

        workload: dict[str, dict[str, Any]] = {}
        for s in staff_docs:
            uid = s.get("user_id")
            if not uid:
                continue
            workload[uid] = {
                "staff_user_id": uid,
                "full_name": s.get("full_name", uid),
                "assigned_total": 0,
                "pending_count": 0,
                "overdue_count": 0,
            }

        unassigned_pending = 0
        for d in docs:
            uid = d.get("assigned_staff_user_id")
            is_open = str(d.get("status", "")).lower() not in {"resolved", "closed"}
            sla = self._sla_service.evaluate_grievance_sla(d, sla_days_map=sla_days_map, now=now)
            if not uid:
                if is_open:
                    unassigned_pending += 1
                continue
            entry = workload.setdefault(
                uid,
                {
                    "staff_user_id": uid,
                    "full_name": uid,
                    "assigned_total": 0,
                    "pending_count": 0,
                    "overdue_count": 0,
                },
            )
            entry["assigned_total"] += 1
            if is_open:
                entry["pending_count"] += 1
                if sla.sla_status == "BREACHED":
                    entry["overdue_count"] += 1

        staff_list = sorted(
            workload.values(), key=lambda x: (x["pending_count"], x["overdue_count"]), reverse=True
        )
        return (
            {
                "department_id": dept_id,
                "note": "Operational workload counts only; not an employee performance verdict.",
                "unassigned_pending_grievances": unassigned_pending,
                "staff_workload": staff_list,
            },
            [
                CopilotReference(
                    type="department",
                    id=dept_id,
                    label="Department Team Workload",
                    route="/department/team",
                )
            ],
        )

    async def _get_department_hotspots(
        self, user: UserPublicResponse
    ) -> tuple[dict[str, Any], list[CopilotReference]]:
        dept_id = self._require_dept_id(user)
        gis_resp = await self._gis_service.list_hotspots(user=user, department_id=dept_id)
        hotspots = [
            {
                "cluster_id": h.cluster_id,
                "taluka": h.taluka,
                "district": h.district,
                "category": h.category,
                "total_grievances": h.total_grievances,
                "open_grievances": h.open_grievances,
                "resolved_grievances": h.resolved_grievances,
                "location_precision_label": h.location_precision_label,
            }
            for h in gis_resp.hotspots
        ]
        refs = [
            CopilotReference(
                type="cluster",
                id=h["cluster_id"],
                label=f"{h['taluka']} · {h['category']} ({h['open_grievances']} open)",
                route="/department/gis",
            )
            for h in hotspots[:5]
        ]
        return (
            {
                "department_id": dept_id,
                "location_precision_note": "Taluka-level approximate centroids only; never exact citizen coordinates.",
                "summary": gis_resp.summary.model_dump(mode="json"),
                "hotspots": hotspots,
            },
            refs,
        )

    async def _get_department_category_trends(
        self, user: UserPublicResponse
    ) -> tuple[dict[str, Any], list[CopilotReference]]:
        dept_id = self._require_dept_id(user)
        docs, total = await self._grievance_repo.list_grievances(
            department_id=dept_id, page=1, page_size=200
        )
        cat_counts: Counter[str] = Counter()
        resolved_by_cat: Counter[str] = Counter()
        pending_by_cat: Counter[str] = Counter()

        for d in docs:
            cat = str(d.get("category") or "Uncategorized")
            cat_counts[cat] += 1
            if str(d.get("status", "")).lower() in {"resolved", "closed"}:
                resolved_by_cat[cat] += 1
            else:
                pending_by_cat[cat] += 1

        insufficient_data = len(docs) < 5
        breakdown = [
            {
                "category": cat,
                "total": count,
                "pending": pending_by_cat[cat],
                "resolved": resolved_by_cat[cat],
            }
            for cat, count in cat_counts.most_common(10)
        ]
        return (
            {
                "department_id": dept_id,
                "total_records_analyzed": total,
                "insufficient_data_for_long_term_trend": insufficient_data,
                "categories": breakdown,
            },
            [
                CopilotReference(
                    type="department",
                    id=dept_id,
                    label="Department Reports",
                    route="/department/reports",
                )
            ],
        )

    async def _search_department_historical_cases(
        self, user: UserPublicResponse, params: dict[str, Any]
    ) -> tuple[dict[str, Any], list[CopilotReference]]:
        dept_id = self._require_dept_id(user)
        query_text = sanitize_copilot_text(str(params.get("query_text") or ""), max_chars=400)
        if not query_text:
            query_text = f"{user.department_name or dept_id} grievance resolution"
        language: GrievanceLanguage = params.get("language") or "English"
        return await self._search_similar_historical_cases(
            user, {"query_text": query_text, "language": language}
        )
