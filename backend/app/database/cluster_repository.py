"""MongoDB repository for incident_clusters collection."""

import re
from datetime import datetime, timezone
from typing import Any

from pymongo import DESCENDING, ReturnDocument


class ClusterRepository:
    """Data-access layer for incident_clusters and cluster ID counters."""

    def __init__(self, database: Any) -> None:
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
    ) -> dict[str, Any] | None:
        """Update permitted cluster fields and return the updated document."""
        return await self._collection.find_one_and_update(
            {"cluster_id": cluster_id},
            {"$set": updates},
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
