"""Append-only MongoDB repository for audit_logs."""

from datetime import datetime
from typing import Any

from pymongo import DESCENDING


class AuditRepository:
    """Append-only data-access layer for audit events (no update/delete operations)."""

    def __init__(self, database: Any) -> None:
        self._collection = database["audit_logs"]

    async def insert_event(self, document: dict[str, Any]) -> dict[str, Any]:
        """Append a single audit event document."""
        await self._collection.insert_one(document)
        return document

    async def get_by_event_id(self, event_id: str) -> dict[str, Any] | None:
        """Retrieve a single audit event by event_id."""
        return await self._collection.find_one({"event_id": event_id})

    async def list_events(
        self,
        *,
        event_type: str | None = None,
        actor_type: str | None = None,
        entity_type: str | None = None,
        entity_id: str | None = None,
        date_from: datetime | None = None,
        date_to: datetime | None = None,
        page: int = 1,
        page_size: int = 20,
    ) -> tuple[list[dict[str, Any]], int]:
        """Return paginated audit events matching optional filters."""
        query: dict[str, Any] = {}
        if event_type:
            query["event_type"] = event_type
        if actor_type:
            query["actor_type"] = actor_type
        if entity_type:
            query["entity_type"] = entity_type
        if entity_id:
            query["entity_id"] = entity_id
        if date_from is not None or date_to is not None:
            ts_filter: dict[str, Any] = {}
            if date_from is not None:
                ts_filter["$gte"] = date_from
            if date_to is not None:
                ts_filter["$lte"] = date_to
            query["timestamp"] = ts_filter

        total = await self._collection.count_documents(query)
        skip = (page - 1) * page_size
        cursor = (
            self._collection.find(query)
            .sort("timestamp", DESCENDING)
            .skip(skip)
            .limit(page_size)
        )
        items = await cursor.to_list(length=page_size)
        # Keep immutable attribution in storage. Remove citizen linkage before
        # activity, workload and actor filters can use it as a lookup key.
        from app.services.audit_service import sanitize_audit_metadata
        result = []
        for event in items:
            item = {k: v for k, v in event.items() if k != "_id"}
            if item.get("actor_type") == "citizen" or item.get("actor_role") == "citizen":
                item["actor_id"] = None
            for key in ("metadata", "action_metadata"):
                if key in item:
                    item[key] = sanitize_audit_metadata(item[key])
            result.append(item)
        return result, int(total)

    async def get_summary_stats(self) -> dict[str, Any]:
        """Compute aggregate counts by event_type and actor_type."""
        total = await self._collection.count_documents({})
        cursor = self._collection.find({}).sort("timestamp", DESCENDING).limit(1000)
        docs = await cursor.to_list(length=1000)

        by_event_type: dict[str, int] = {}
        by_actor_type: dict[str, int] = {}
        latest_at: datetime | None = None

        for doc in docs:
            et = str(doc.get("event_type", "unknown"))
            at = str(doc.get("actor_type", "system"))
            by_event_type[et] = by_event_type.get(et, 0) + 1
            by_actor_type[at] = by_actor_type.get(at, 0) + 1
            if latest_at is None and isinstance(doc.get("timestamp"), datetime):
                latest_at = doc["timestamp"]

        return {
            "total_events": int(total),
            "by_event_type": by_event_type,
            "by_actor_type": by_actor_type,
            "latest_event_at": latest_at,
        }
