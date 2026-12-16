"""MongoDB repository for idempotent SLA escalation tracking."""

from typing import Any

from pymongo import DESCENDING
from pymongo.errors import DuplicateKeyError


class SlaRepository:
    """Data-access layer for sla_escalations collection."""

    def __init__(self, database: Any) -> None:
        self._collection = database["sla_escalations"]

    async def record_escalation_if_absent(
        self,
        document: dict[str, Any],
    ) -> tuple[dict[str, Any], bool]:
        """Insert escalation event only if (grievance_id, escalation_level) does not exist."""
        grievance_id = document["grievance_id"]
        level = document["escalation_level"]

        existing = await self._collection.find_one(
            {"grievance_id": grievance_id, "escalation_level": level}
        )
        if existing is not None:
            return existing, False

        try:
            await self._collection.insert_one(document)
            return document, True
        except DuplicateKeyError:
            existing_after = await self._collection.find_one(
                {"grievance_id": grievance_id, "escalation_level": level}
            )
            return (existing_after or document), False

    async def list_escalations(
        self,
        *,
        sla_status: str | None = None,
        department_id: str | None = None,
        grievance_id: str | None = None,
        page: int = 1,
        page_size: int = 20,
    ) -> tuple[list[dict[str, Any]], int]:
        """Return paginated escalation events."""
        query: dict[str, Any] = {}
        if sla_status:
            query["sla_status"] = sla_status
        if department_id:
            query["department_id"] = department_id
        if grievance_id:
            query["grievance_id"] = grievance_id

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
