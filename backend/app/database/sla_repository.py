"""MongoDB repository for idempotent SLA escalation tracking."""

from typing import Any

from pymongo import DESCENDING
from pymongo.errors import DuplicateKeyError


class SlaRepository:
    """Data-access layer for sla_escalations and sla_alerts collections."""

    def __init__(self, database: Any) -> None:
        self._collection = database["sla_escalations"]
        self._alerts = database["sla_alerts"]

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

    async def upsert_active_alert(
        self,
        document: dict[str, Any],
    ) -> tuple[dict[str, Any], bool, bool]:
        """Idempotently create or update an active predictive SLA alert.

        Returns `(alert_doc, created, updated)`.
        """
        grievance_id = document["grievance_id"]
        alert_tier = document["alert_tier"]
        risk_classification = document["risk_classification"]

        existing = await self._alerts.find_one(
            {"grievance_id": grievance_id, "active": True}
        )
        if existing is not None:
            if (
                existing.get("alert_tier") == alert_tier
                and existing.get("risk_classification") == risk_classification
            ):
                return existing, False, False

            if hasattr(self._alerts, "update_one"):
                await self._alerts.update_one(
                    {"alert_id": existing["alert_id"]},
                    {
                        "$set": {
                            "alert_tier": alert_tier,
                            "risk_classification": risk_classification,
                            "explanation": document["explanation"],
                            "department_id": document.get("department_id"),
                            "assigned_department": document.get("assigned_department"),
                            "updated_at": document["updated_at"],
                        }
                    },
                )
            else:
                await self._alerts.find_one_and_update(
                    {"alert_id": existing["alert_id"]},
                    {
                        "$set": {
                            "alert_tier": alert_tier,
                            "risk_classification": risk_classification,
                            "explanation": document["explanation"],
                            "department_id": document.get("department_id"),
                            "assigned_department": document.get("assigned_department"),
                            "updated_at": document["updated_at"],
                        }
                    },
                )
            refreshed = await self._alerts.find_one({"alert_id": existing["alert_id"]})
            return (refreshed or document), False, True

        await self._alerts.insert_one(document)
        return document, True, False

    async def clear_alerts_for_grievance(
        self,
        grievance_id: str,
        *,
        cleared_at: Any,
    ) -> int:
        """Deactivate any active predictive alerts for a grievance."""
        if hasattr(self._alerts, "update_many"):
            result = await self._alerts.update_many(
                {"grievance_id": grievance_id, "active": True},
                {"$set": {"active": False, "updated_at": cleared_at}},
            )
            return int(getattr(result, "modified_count", 0))

        cursor = self._alerts.find({"grievance_id": grievance_id, "active": True})
        docs = await cursor.to_list(length=500)
        cleared = 0
        for doc in docs:
            if hasattr(self._alerts, "update_one"):
                await self._alerts.update_one(
                    {"alert_id": doc["alert_id"]},
                    {"$set": {"active": False, "updated_at": cleared_at}},
                )
            else:
                await self._alerts.find_one_and_update(
                    {"alert_id": doc["alert_id"]},
                    {"$set": {"active": False, "updated_at": cleared_at}},
                )
            cleared += 1
        return cleared

    async def list_alerts(
        self,
        *,
        active_only: bool = True,
        department_id: str | None = None,
        grievance_id: str | None = None,
        page: int = 1,
        page_size: int = 20,
    ) -> tuple[list[dict[str, Any]], int]:
        """Return paginated proactive SLA alerts."""
        query: dict[str, Any] = {}
        if active_only:
            query["active"] = True
        if department_id:
            query["department_id"] = department_id
        if grievance_id:
            query["grievance_id"] = grievance_id

        total = await self._alerts.count_documents(query)
        skip = (page - 1) * page_size
        cursor = (
            self._alerts.find(query)
            .sort("updated_at", DESCENDING)
            .skip(skip)
            .limit(page_size)
        )
        items = await cursor.to_list(length=page_size)
        return items, int(total)
