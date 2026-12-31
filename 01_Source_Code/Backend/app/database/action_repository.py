"""MongoDB repository for unified action_logs and webhook_deliveries collections."""

from __future__ import annotations

from datetime import datetime
from typing import Any

from pymongo import ASCENDING, DESCENDING


class ActionRepository:
    """Data-access layer for action_logs and webhook_deliveries."""

    def __init__(self, database: Any) -> None:
        self._actions = database["action_logs"]
        self._webhooks = database["webhook_deliveries"]

    async def ensure_indexes(self) -> None:
        """Create indexes on real PyMongo collections (safe no-op on in-memory test fakes)."""
        for col, specs in (
            (
                self._actions,
                [
                    ([("action_id", ASCENDING)], {"unique": True}),
                    ([("grievance_id", ASCENDING), ("timestamp", DESCENDING)], {}),
                    ([("correlation_id", ASCENDING)], {}),
                    ([("event_type", ASCENDING), ("timestamp", DESCENDING)], {}),
                    ([("execution_status", ASCENDING), ("timestamp", DESCENDING)], {}),
                ],
            ),
            (
                self._webhooks,
                [
                    ([("delivery_id", ASCENDING)], {"unique": True}),
                    ([("grievance_id", ASCENDING), ("timestamp", DESCENDING)], {}),
                    ([("delivery_status", ASCENDING), ("timestamp", DESCENDING)], {}),
                ],
            ),
        ):
            if hasattr(col, "create_index"):
                for keys, opts in specs:
                    await col.create_index(keys, **opts)

    async def insert_action_if_absent(
        self,
        document: dict[str, Any],
    ) -> tuple[dict[str, Any], bool]:
        """Insert an action record idempotently when correlation_id is provided."""
        correlation_id = document.get("correlation_id")
        if correlation_id:
            existing = await self._actions.find_one(
                {
                    "grievance_id": document["grievance_id"],
                    "event_type": document["event_type"],
                    "correlation_id": correlation_id,
                }
            )
            if existing is not None:
                return existing, False

        await self._actions.insert_one(document)
        return document, True

    async def list_actions(
        self,
        *,
        grievance_id: str | None = None,
        event_type: str | None = None,
        actor_type: str | None = None,
        execution_status: str | None = None,
        date_from: datetime | None = None,
        date_to: datetime | None = None,
        page: int = 1,
        page_size: int = 20,
    ) -> tuple[list[dict[str, Any]], int]:
        """Return paginated action logs."""
        query: dict[str, Any] = {}
        if grievance_id:
            query["grievance_id"] = grievance_id
        if event_type:
            query["event_type"] = event_type
        if actor_type:
            query["actor_type"] = actor_type
        if execution_status:
            query["execution_status"] = execution_status
        if date_from is not None or date_to is not None:
            df: dict[str, Any] = {}
            if date_from is not None:
                df["$gte"] = date_from
            if date_to is not None:
                df["$lte"] = date_to
            query["timestamp"] = df

        total = await self._actions.count_documents(query)
        skip = (page - 1) * page_size
        cursor = (
            self._actions.find(query)
            .sort("timestamp", DESCENDING)
            .skip(skip)
            .limit(page_size)
        )
        items = await cursor.to_list(length=page_size)
        return items, int(total)

    async def insert_webhook_delivery(self, document: dict[str, Any]) -> dict[str, Any]:
        """Persist a webhook delivery record."""
        await self._webhooks.insert_one(document)
        return document

    async def list_webhook_deliveries(
        self,
        *,
        grievance_id: str | None = None,
        event_type: str | None = None,
        delivery_status: str | None = None,
        page: int = 1,
        page_size: int = 20,
    ) -> tuple[list[dict[str, Any]], int]:
        """Return paginated webhook delivery records."""
        query: dict[str, Any] = {}
        if grievance_id:
            query["grievance_id"] = grievance_id
        if event_type:
            query["event_type"] = event_type
        if delivery_status:
            query["delivery_status"] = delivery_status

        total = await self._webhooks.count_documents(query)
        skip = (page - 1) * page_size
        cursor = (
            self._webhooks.find(query)
            .sort("timestamp", DESCENDING)
            .skip(skip)
            .limit(page_size)
        )
        items = await cursor.to_list(length=page_size)
        return items, int(total)
