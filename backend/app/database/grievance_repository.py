"""MongoDB repository for grievance persistence and querying."""

from datetime import datetime, timezone
from typing import Any

from pymongo import DESCENDING, ReturnDocument


class GrievanceRepository:
    """Data-access layer for the grievances collection."""

    def __init__(self, database: Any) -> None:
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
        seq = int(counter_doc["seq"])
        return f"GG-{year}-{seq:06d}"

    async def create(self, document: dict[str, Any]) -> dict[str, Any]:
        """Insert a grievance document and return the persisted payload."""
        result = await self._collection.insert_one(document)
        created = await self._collection.find_one({"_id": result.inserted_id})
        return created if created is not None else document

    async def get_by_grievance_id(self, grievance_id: str) -> dict[str, Any] | None:
        """Fetch a single grievance by its human-readable grievance_id."""
        return await self._collection.find_one({"grievance_id": grievance_id})

    async def list_grievances(
        self,
        *,
        status: str | None = None,
        category: str | None = None,
        department: str | None = None,
        language: str | None = None,
        page: int = 1,
        page_size: int = 20,
    ) -> tuple[list[dict[str, Any]], int]:
        """Return paginated grievances matching optional filters and total count."""
        query: dict[str, Any] = {}
        if status:
            query["status"] = status
        if category:
            query["category"] = category
        if department:
            query["assigned_department"] = department
        if language:
            query["language"] = language

        total = await self._collection.count_documents(query)
        skip = (page - 1) * page_size
        cursor = (
            self._collection.find(query)
            .sort("created_at", DESCENDING)
            .skip(skip)
            .limit(page_size)
        )
        items = await cursor.to_list(length=page_size)
        return items, int(total)
