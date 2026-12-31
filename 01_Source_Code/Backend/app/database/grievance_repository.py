"""MongoDB repository for grievance persistence, querying, and updates."""

import asyncio
import re
from collections import Counter
from datetime import datetime, timezone
from typing import Any

from pymongo import DESCENDING, ReturnDocument
from pymongo.errors import DuplicateKeyError

from app.schemas.auth import UserPublicResponse


class ReviewRequiredError(ValueError):
    """A protected transition lacks an authorized human actor."""


class DuplicateGrievanceIdError(RuntimeError):
    """Raised when a grievance_id uniqueness conflict occurs."""


class GrievanceRepository:
    """Data-access layer for the operational grievances collection."""

    def __init__(self, database: Any) -> None:
        self._database = database
        self._collection = database["grievances"]
        self._counters = database["counters"]

    async def generate_unique_grievance_id(self) -> str:
        """Atomically generate a unique human-readable ID like GG-2026-000001."""
        year = datetime.now(timezone.utc).year
        counter_id = f"grievance_{year}"
        counter_doc = await self._counters.find_one_and_update(
            {"_id": counter_id},
            {"$inc": {"seq": 1}},
            upsert=True,
            return_document=ReturnDocument.AFTER,
        )
        if not counter_doc or "seq" not in counter_doc:
            raise RuntimeError("Failed to generate unique grievance ID from counter.")
        seq = int(counter_doc["seq"])
        return f"GG-{year}-{seq:06d}"

    async def create(self, document: dict[str, Any]) -> dict[str, Any]:
        """Insert a grievance document and return the persisted payload."""
        try:
            result = await self._collection.insert_one(document)
        except DuplicateKeyError as exc:
            raise DuplicateGrievanceIdError(
                f"Grievance ID '{document.get('grievance_id')}' already exists."
            ) from exc

        created = await self._collection.find_one({"_id": result.inserted_id})
        return created if created is not None else document

    async def get_submission(self, key: str) -> dict[str, Any] | None:
        return await self._collection.find_one({"_id": key})

    async def get_by_grievance_id(self, grievance_id: str) -> dict[str, Any] | None:
        """Fetch a single grievance by its human-readable grievance_id."""
        return await self._collection.find_one({"grievance_id": grievance_id})

    async def get_by_grievance_id_for_sla(self, grievance_id: str) -> dict[str, Any] | None:
        """Fetch only fields needed for SLA evaluation, omitting heavy blobs and vectors."""
        return await self._collection.find_one(
            {"grievance_id": grievance_id},
            {
                "attachments": 0,
                "resolution_attachments": 0,
                "resolution_history": 0,
                "embedding": 0,
            },
        )

    async def get_by_grievance_id_for_citizen_detail(self, grievance_id: str) -> dict[str, Any] | None:
        """Fetch citizen detail fields while excluding duplicate history attachments and vectors."""
        return await self._collection.find_one(
            {"grievance_id": grievance_id},
            {
                "embedding": 0,
                "resolution_history.attachments": 0,
            },
        )

    async def _guard_status(
        self, grievance_id: str, updates: dict[str, Any], actor: UserPublicResponse | None
    ) -> dict[str, Any]:
        if updates.get("status") not in {"resolved", "closed", "pending_citizen_confirmation"}:
            return {}
        doc = await self.get_by_grievance_id(grievance_id)
        if doc is None:
            raise ReviewRequiredError("Missing grievance.")
        if doc.get("workflow"):
            from app.case_workflow.engine import Workflow
            if not Workflow.model_validate(doc["workflow"]).required_complete():
                raise ReviewRequiredError("Complete all required department tasks first.")
        policy_guard = {}
        if doc.get("live_policy_decision"):
            from app.live_policy.store import PolicyStore
            from app.live_policy.gates import enforce_resolution, PolicyError
            policy = await PolicyStore(self._database).active()
            if policy.version != doc["live_policy_decision"]["policy_version"]:
                raise ReviewRequiredError("Policy changed. Refresh the case.")
            policy_guard = {"live_policy_decision": doc["live_policy_decision"], "updated_at": doc["updated_at"]}
            try:
                enforce_resolution(policy, {**doc, **updates, "status": "in_review"},
                    automatic=False, original_checks_passed=bool(actor and actor.is_active),
                    human_review_completed=bool(actor and actor.is_active and
                        (actor.role in {"admin","officer"} or
                         (actor.role == "citizen" and doc.get("resolution_proposed_by_user_id")))))
            except PolicyError as exc:
                raise ReviewRequiredError(str(exc)) from exc
        if actor and actor.is_active:
            department = doc.get("department_id")
            if actor.role == "admin" or (
                actor.role == "officer" and not actor.department_id
            ) or (
                actor.role in {"department_user", "officer"}
                and department and department == actor.department_id
            ):
                return {**policy_guard, "department_id": department} if actor.department_id and actor.role != "admin" else policy_guard
            if (actor.role == "citizen" and actor.user_id == doc.get("submitted_by_user_id")
                    and doc.get("status") == "pending_citizen_confirmation"
                    and updates["status"] == "closed"
                    and updates.get("citizen_confirmation_status") == "confirmed"):
                return {**policy_guard, "submitted_by_user_id": actor.user_id}
            raise ReviewRequiredError("Actor outside grievance scope.")
        category = await self._database["grievance_categories"].find_one(
            {"category_id": doc.get("category_id")}
        )
        if (actor is not None or not category or category.get("sensitive") is not False
                or category.get("identity_hiding") is not False
                or category.get("auto_resolution_allowed") is not True
                or doc.get("is_sensitive") is not False
                or doc.get("identity_hiding_required") is not False
                or doc.get("requires_human_review") is not False
                or doc.get("auto_resolution_allowed") is not True):
            raise ReviewRequiredError("Authorized human review required.")
        # Compare the policy snapshot again in the atomic write.
        return {key: doc[key] for key in (
            "category_id", "is_sensitive", "identity_hiding_required",
            "requires_human_review", "auto_resolution_allowed",
        )}

    async def update_policy_fields(self, existing, updates):
        return await self._collection.find_one_and_update(
            {key: existing.get(key) for key in ("grievance_id", "status", "updated_at", "live_policy_decision")},
            {"$set": updates}, return_document=ReturnDocument.AFTER,
        )

    async def update_fields(
        self,
        grievance_id: str,
        updates: dict[str, Any],
        actor: UserPublicResponse | None = None,
    ) -> dict[str, Any] | None:
        """Apply partial field updates and return the updated document, or None if missing."""
        guard = await self._guard_status(grievance_id, updates, actor)
        if updates.get("status") in {"closed", "resolved", "pending_citizen_confirmation"}:
            guard["workflow_pending"] = {"$ne": True}
        return await self._collection.find_one_and_update(
            {**guard, "grievance_id": grievance_id},
            {"$set": updates},
            return_document=ReturnDocument.AFTER,
        )

    async def update_fields_conditional(
        self,
        grievance_id: str,
        *,
        expected_statuses: tuple[str, ...],
        updates: dict[str, Any],
        actor: UserPublicResponse | None = None,
    ) -> dict[str, Any] | None:
        """Atomically update a grievance only if its current status matches expected_statuses."""
        guard = await self._guard_status(grievance_id, updates, actor)
        if updates.get("status") in {"closed", "resolved", "pending_citizen_confirmation"}:
            guard["workflow_pending"] = {"$ne": True}
        return await self._collection.find_one_and_update(
            {**guard, "grievance_id": grievance_id, "status": {"$in": list(expected_statuses)}},
            {"$set": updates},
            return_document=ReturnDocument.AFTER,
        )

    async def category_allows_matching(self, category_id: str) -> bool:
        master = await self._database["grievance_categories"].find_one({"category_id": category_id})
        return bool(master and master.get("sensitive") is False
                    and master.get("identity_hiding") is False)

    async def nearby_candidates(self, category_id, department_id, cutoff, now, location):
        query = {
            "category_id": category_id, "department_id": department_id,
            "submission_date": {"$gte": cutoff, "$lte": now},
            "status": {"$in": ["submitted", "triaged", "in_review", "escalated",
                               "reopened", "pending_citizen_confirmation"]},
            "is_sensitive": False, "identity_hiding_required": False,
            "privacy_uncertain": {"$ne": True},
            "identity_protected": {"$ne": True}, "file_independently": {"$ne": True},
        }
        for key in ("district", "taluka"):
            # Match punctuation/space variants before the bounded top-N sort.
            parts = re.split(r"[\s.,_/-]+", location[key].strip(" .,/_-"))
            pattern = r"[\s.,_/-]*" + r"[\s.,_/-]+".join(map(re.escape, parts)) + r"[\s.,_/-]*"
            query[f"location.{key}"] = {"$regex": f"^{pattern}$", "$options": "i"}
        projection = dict.fromkeys((
            "grievance_id", "title", "description", "location", "subcategory", "department_id", "category_id", "status",
            "submission_date", "embedding", "embedding_model", "broad_location_locality",
            "live_policy_decision.sensitive", "live_policy_decision.identity_hiding",
            "followed_cluster_id", "identity_protection_enabled_at", "untrusted_action_denied",
        ), 1)
        cursor = self._collection.find(query, projection).sort("submission_date", DESCENDING)
        return await cursor.limit(64).to_list(length=64)

    async def matching_candidates(
        self, anchor: dict[str, Any], start: datetime | None, end: datetime | None,
    ) -> list[dict[str, Any]]:
        """Fetch a bounded, indexed window without counting or loading evidence."""
        query: dict[str, Any] = {"is_sensitive": False, "identity_hiding_required": False}
        if anchor.get("category_id"):
            query["category_id"] = anchor["category_id"]
        elif anchor.get("category"):
            query["category"] = anchor["category"]
        else:
            return []
        if start and end:
            query["submission_date"] = {"$gte": start, "$lte": end}
        taluka = (anchor.get("location") or {}).get("taluka")
        if taluka:
            query["broad_location_taluka"] = {"$regex": f"^{re.escape(taluka.strip())}$", "$options": "i"}
        projection = {field: 1 for field in (
            "grievance_id", "title", "description", "location", "category_id", "category",
            "submission_date", "created_at", "status", "is_sensitive", "identity_hiding_required",
            "identity_protected", "file_independently", "privacy_uncertain", "department_id", "subcategory",
        )}
        cursor = self._collection.find(query, projection).sort("submission_date", DESCENDING)
        return await cursor.limit(100).to_list(length=100)

    async def list_grievances(
        self,
        *,
        search: str | None = None,
        exact_id: str | None = None,
        status: str | None = None,
        category_id: str | None = None,
        category: str | None = None,
        department_id: str | None = None,
        department: str | None = None,
        priority: str | None = None,
        language: str | None = None,
        taluka: str | None = None,
        sla_risk: str | None = None,
        sort_by: str | None = None,
        date_from: datetime | None = None,
        date_to: datetime | None = None,
        submitted_by_user_id: str | None = None,
        page: int = 1,
        page_size: int = 20,
        citizen_summary: bool = False,
        department_summary: bool = False,
        matching_only: bool = False,
    ) -> tuple[list[dict[str, Any]], int]:
        """Return paginated grievances matching MongoDB query filters and total count."""
        query: dict[str, Any] = {}
        if submitted_by_user_id:
            query["submitted_by_user_id"] = submitted_by_user_id
        if exact_id:
            query["grievance_id"] = exact_id
        if search:
            query["grievance_id"] = {"$regex": re.escape(search.strip()), "$options": "i"}
        if status:
            query["status"] = status
        if category_id:
            query["category_id"] = category_id
        if category:
            query["category"] = category
        if department_id:
            query["department_id"] = department_id
        if department:
            query["assigned_department"] = department
        if priority:
            query["priority"] = priority
        if language:
            query["language"] = language
        if taluka:
            query["broad_location_taluka"] = {
                "$regex": f"^{re.escape(taluka.strip())}$",
                "$options": "i",
            }
        if sla_risk:
            query["sla_prediction.risk_classification"] = sla_risk
        if date_from is not None or date_to is not None:
            date_filter: dict[str, Any] = {}
            if date_from is not None:
                date_filter["$gte"] = date_from
            if date_to is not None:
                date_filter["$lte"] = date_to
            query["submission_date"] = date_filter

        skip = (page - 1) * page_size
        if matching_only:
            fields = dict.fromkeys(("grievance_id", "category_id", "category", "subcategory",
                                    "title", "description", "location", "department_id", "status",
                                    "is_sensitive", "identity_hiding_required", "identity_protected",
                                    "file_independently", "privacy_uncertain", "submission_date", "created_at"), 1)
            rows = self._collection.find(query, fields).sort("created_at", DESCENDING)
            items, total = await asyncio.gather(
                rows.skip(skip).limit(page_size).to_list(length=page_size),
                self._collection.count_documents(query))
            return items, total
        if citizen_summary:
            if not submitted_by_user_id:
                raise ValueError("Citizen summaries require an owner")
            projection = dict.fromkeys((
                "grievance_id", "title", "category", "assigned_department", "status",
                "identity_protected", "identity_hiding_required", "is_sensitive",
            ), 1)
            cursor = self._collection.find(query, {"_id": 0, **projection})
            cursor = cursor.sort([("created_at", DESCENDING), ("_id", DESCENDING)])
            rows, count = await asyncio.gather(
                cursor.skip(skip).limit(page_size).to_list(length=page_size),
                self._collection.count_documents(query),
            )
            return rows, count

        if department_summary:
            if not department_id:
                raise ValueError("Department summaries require a department")
            cursor = self._collection.find(query, {"_id": 0, "grievance_id": 1, "status": 1, "category": 1})
            cursor = cursor.sort("created_at", DESCENDING).skip(skip).limit(page_size)
            rows, count = await asyncio.gather(
                cursor.to_list(length=page_size), self._collection.count_documents(query)
            )
            return rows, count

        total = await self._collection.count_documents(query)
        sort_spec: list[tuple[str, int]] | str = (
            [("priority_score", DESCENDING), ("created_at", DESCENDING)]
            if sort_by == "priority_score"
            else "created_at"
        )
        list_projection = {
            "attachments": 0,
            "resolution_attachments": 0,
            "resolution_history.resolution_attachments": 0,
        }
        cursor = (
            self._collection.find(query, list_projection).sort(sort_spec, DESCENDING)
            if isinstance(sort_spec, str)
            else self._collection.find(query, list_projection).sort(sort_spec)
        )
        cursor = cursor.skip(skip).limit(page_size)
        items = await cursor.to_list(length=page_size)
        return items, int(total)

    async def citizen_overview(self, owner: str) -> tuple[Counter[str], list[dict[str, Any]]]:
        """Count all owned cases without fetching evidence or resolution histories."""
        query = {"submitted_by_user_id": owner}
        fields = ("grievance_id", "title", "category", "assigned_department", "status", "updated_at")
        projection = dict.fromkeys((*fields, "identity_protected", "identity_hiding_required", "is_sensitive"), 1)

        async def counts():
            totals = Counter()
            async for record in self._collection.find(query, {"_id": 0, "status": 1}):
                totals[record["status"]] += 1
            return totals

        cursor = self._collection.find(query, {"_id": 0, **projection}).sort("updated_at", DESCENDING).limit(5)
        totals, rows = await asyncio.gather(counts(), cursor.to_list(length=5))
        return totals, rows

    async def get_status_counts(self) -> dict[str, int]:
        """Count operational grievances grouped by lifecycle bucket in a single projected query."""
        pending_statuses = {
            "submitted",
            "triaged",
            "in_review",
            "escalated",
            "pending_citizen_confirmation",
            "reopened",
        }
        resolved_statuses = {"resolved", "closed"}

        cursor = self._collection.find({}, {"_id": 0, "status": 1}).limit(5000)
        docs = await cursor.to_list(length=5000)
        total = len(docs)
        pending_review = sum(1 for d in docs if d.get("status") in pending_statuses)
        resolved = sum(1 for d in docs if d.get("status") in resolved_statuses)

        return {
            "total_grievances": int(total),
            "pending_review": int(pending_review),
            "resolved": int(resolved),
        }

    async def list_recent(self, limit: int = 5) -> list[dict[str, Any]]:
        """Return the most recent operational grievances sorted by created_at desc."""
        projection = dict.fromkeys((
            "attachments", "complaint_evidence", "resolution_attachments", "resolution_evidence",
            "resolution_history", "progress_notes", "assignment_history", "resolution_image_check",
        ), 0)
        cursor = self._collection.find({}, projection).sort("created_at", DESCENDING).limit(limit)
        return await cursor.to_list(length=limit)

    async def list_open_for_sla_check(self, limit: int = 500) -> list[dict[str, Any]]:
        """Return open grievances (projected) for basic category-SLA elapsed calculation."""
        pending_statuses = [
            "submitted",
            "triaged",
            "in_review",
            "escalated",
            "pending_citizen_confirmation",
            "reopened",
        ]
        cursor = self._collection.find(
            {"status": {"$in": pending_statuses}},
            {"_id": 0, "category_id": 1, "submission_date": 1, "created_at": 1, "status": 1},
        ).limit(limit)
        return await cursor.to_list(length=limit)

    async def get_department_grievance_counts(self) -> dict[str, int]:
        """Return count of operational grievances per department_id."""
        counts: dict[str, int] = {}
        cursor = self._collection.find({}, {"_id": 0, "department_id": 1}).limit(5000)
        docs = await cursor.to_list(length=5000)
        for doc in docs:
            dept_id = doc.get("department_id")
            if isinstance(dept_id, str) and dept_id:
                counts[dept_id] = counts.get(dept_id, 0) + 1
        return counts

    async def get_dashboard_metrics(
        self,
    ) -> tuple[dict[str, int], dict[str, int], list[dict[str, Any]]]:
        """Compute status counts, department counts, and open SLA check docs in one projected scan."""
        pending_statuses = {
            "submitted",
            "triaged",
            "in_review",
            "escalated",
            "pending_citizen_confirmation",
            "reopened",
        }
        resolved_statuses = {"resolved", "closed"}
        cursor = self._collection.find(
            {},
            {
                "_id": 0,
                "status": 1,
                "department_id": 1,
                "category_id": 1,
                "submission_date": 1,
                "created_at": 1,
            },
        ).limit(5000)
        docs = await cursor.to_list(length=5000)
        total = len(docs)
        pending_review = 0
        resolved = 0
        dept_counts: dict[str, int] = {}
        open_docs: list[dict[str, Any]] = []
        for doc in docs:
            st = doc.get("status")
            if st in pending_statuses:
                pending_review += 1
                if len(open_docs) < 500:
                    open_docs.append(doc)
            elif st in resolved_statuses:
                resolved += 1
            dept_id = doc.get("department_id")
            if isinstance(dept_id, str) and dept_id:
                dept_counts[dept_id] = dept_counts.get(dept_id, 0) + 1

        return (
            {
                "total_grievances": total,
                "pending_review": pending_review,
                "resolved": resolved,
            },
            dept_counts,
            open_docs,
        )
