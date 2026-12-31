"""MongoDB repository for incident_clusters collection."""

import re
from datetime import datetime, timedelta, timezone
from typing import Any

from pymongo import DESCENDING, ReturnDocument, timeout


class ClusterRepository:
    """Data-access layer for incident_clusters and cluster ID counters."""

    def __init__(self, database: Any) -> None:
        self.database = database
        self._collection = database["incident_clusters"]
        self._counters = database["counters"]

    async def generate_unique_cluster_id(self) -> str:
        """Atomically generate a unique cluster ID like CLU-2026-000001."""
        year = datetime.now(timezone.utc).year
        counter_id = f"cluster_{year}"
        counter_doc = await self._counters.find_one_and_update(
            {"_id": counter_id},
            {"$inc": {"seq": 1}},
            upsert=True,
            return_document=ReturnDocument.AFTER,
        )
        seq = int(counter_doc["seq"])
        return f"CLU-{year}-{seq:06d}"

    async def create(self, document: dict[str, Any]) -> dict[str, Any]:
        """Insert a new incident cluster document."""
        await self._collection.insert_one(document)
        return document

    async def get_by_cluster_id(self, cluster_id: str) -> dict[str, Any] | None:
        """Retrieve a single cluster by cluster_id."""
        return await self._collection.find_one({"cluster_id": cluster_id})

    async def find_active_cluster_for_grievance(
        self,
        grievance_id: str,
    ) -> dict[str, Any] | None:
        """Return an active/monitoring cluster already containing grievance_id, if any."""
        for active_status in ("active", "monitoring"):
            doc = await self._collection.find_one(
                {"status": active_status, "grievance_ids": grievance_id}
            )
            if doc is not None:
                return doc
        return None

    async def update_cluster(
        self,
        cluster_id: str,
        updates: dict[str, Any],
        expected_status: str | None = None,
    ) -> dict[str, Any] | None:
        """Update permitted cluster fields and return the updated document."""
        fields = dict(updates)
        members = fields.pop("grievance_ids", None)
        change = {"$set": fields}
        if members:
            change["$addToSet"] = {"grievance_ids": {"$each": members}}
        return await self._collection.find_one_and_update(
            {"cluster_id": cluster_id, **({"status": expected_status} if expected_status else {})},
            change,
            return_document=ReturnDocument.AFTER,
        )

    async def list_clusters(
        self,
        *,
        status: str | None = None,
        category_id: str | None = None,
        district: str | None = None,
        search: str | None = None,
        page: int = 1,
        page_size: int = 20,
    ) -> tuple[list[dict[str, Any]], int]:
        """Return paginated incident clusters matching optional filters."""
        query: dict[str, Any] = {}
        if status:
            query["status"] = status
        if category_id:
            query["category_id"] = category_id
        if district:
            query["location.district"] = district
        if search:
            escaped = re.escape(search.strip())
            query["cluster_id"] = {"$regex": escaped, "$options": "i"}

        total = await self._collection.count_documents(query)
        skip = (page - 1) * page_size
        cursor = (
            self._collection.find(query)
            .sort("updated_at", DESCENDING)
            .skip(skip)
            .limit(page_size)
        )
        items = await cursor.to_list(length=page_size)
        return items, int(total)
    async def nearby_memberships(self, ids):
        if not ids:
            return {}
        rows = await self._collection.aggregate([
            {"$match": {"grievance_ids": {"$in": ids}}},
            {"$project": {"cluster_id": 1, "category_id": 1, "status": 1, "location": 1,
                          "created_at": 1, "count": {"$size": "$grievance_ids"},
                          "members": {"$setIntersection": ["$grievance_ids", ids]}}},
            {"$limit": 129},
        ])
        result = {}
        seen = 0
        async for row in rows:
            seen += 1
            if seen > 128:
                raise ValueError("Ambiguous membership window")
            for gid in row["members"]:
                result[gid] = row if gid not in result else {"status": "ambiguous"}
        return result

    async def follow(self, member, grievance, cluster, decision, score, category):
        """Serialize concurrent first follows on the source report, then commit both links."""
        from app.live_policy.store import PolicyStore
        db = self.database
        reports = db["grievances"]
        anchor, gid = member["grievance_id"], grievance["grievance_id"]
        now = datetime.now(timezone.utc)
        new_id = None if cluster else await self.generate_unique_cluster_id()

        async def attach(session):
            if (await PolicyStore(db).active(session)).version != decision.policy_version:
                raise ValueError("Policy changed")
            for report in (member, grievance):
                guard = {key: report[key] for key in (
                    "grievance_id", "location", "title", "description", "submission_date",
                    "status", "category_id", "department_id")}
                guard.update(is_sensitive=False, identity_hiding_required=False,
                             identity_protected={"$ne": True})
                if report is grievance:
                    guard["submitted_by_user_id"] = grievance["submitted_by_user_id"]
                    guard["follow_cluster_status"] = "failed"
                guard["privacy_uncertain"] = {"$ne": True}
                guard["untrusted_action_denied"] = {"$ne": True}
                if report is member:
                    guard["file_independently"] = {"$ne": True}
                locked = await reports.update_one(guard, {"$inc": {"incident_revision": 1}}, session=session)
                if not locked.matched_count:
                    raise ValueError("Report changed")

            current = await self._collection.find_one(
                {"grievance_ids": anchor}, {"cluster_id": 1, "category_id": 1, "status": 1}, session=session)
            if cluster and (not current or current["cluster_id"] != cluster["cluster_id"]):
                raise ValueError("Incident changed")
            if current:
                if current["status"] not in ("active", "monitoring") or current["category_id"] != grievance["category_id"]:
                    raise ValueError("Incident no longer active")
                current = await self._collection.find_one_and_update(
                    {"cluster_id": current["cluster_id"]},
                    {"$addToSet": {"grievance_ids": gid}, "$set": {"updated_at": now}},
                    session=session, return_document=ReturnDocument.AFTER)
            else:
                loc = grievance["location"]
                current = dict(cluster_id=new_id, category_id=grievance["category_id"],
                               category=category, title=category, summary=category,
                               location={k: loc[k] for k in ("district", "taluka")},
                               grievance_ids=[anchor, gid], average_similarity=score,
                               status="active", created_at=now, updated_at=now)
                await self._collection.insert_one(current, session=session)
            await reports.update_one({"grievance_id": gid}, {"$set": {
                "followed_cluster_id": current["cluster_id"], "follow_cluster_status": "linked",
                "file_independently": False}}, session=session)
            return current

        with timeout(5):
            async with db.client.start_session() as session:
                return await session.with_transaction(attach)

    async def add_grievance_atomically(
        self,
        *,
        cluster_id: str,
        grievance_id: str,
        updated_at: datetime,
    ) -> dict[str, Any] | None:
        """Atomically attach a grievance_id to an active/monitoring cluster without duplicates."""
        return await self._collection.find_one_and_update(
            {
                "cluster_id": cluster_id,
                "status": {"$in": ["active", "monitoring"]},
            },
            {
                "$addToSet": {"grievance_ids": grievance_id},
                "$set": {"updated_at": updated_at},
            },
            return_document=ReturnDocument.AFTER,
        )
