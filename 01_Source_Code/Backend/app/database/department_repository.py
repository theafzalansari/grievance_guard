"""MongoDB repository foundation for departments."""

from typing import Any

from pymongo import ASCENDING


class DepartmentRepository:
    """Data-access layer for future department master records."""

    def __init__(self, database: Any) -> None:
        self._collection = database["departments"]

    async def create(self, document: dict[str, Any]) -> dict[str, Any]:
        """Insert a department record."""
        result = await self._collection.insert_one(document)
        created = await self._collection.find_one({"_id": result.inserted_id})
        return created if created is not None else document

    async def get_by_code(self, code: str) -> dict[str, Any] | None:
        """Fetch a department by its unique code."""
        return await self._collection.find_one({"code": code})

    async def list_all(self, *, active_only: bool = True) -> list[dict[str, Any]]:
        """List departments sorted alphabetically by name."""
        query: dict[str, Any] = {"is_active": True} if active_only else {}
        cursor = self._collection.find(query).sort("name", ASCENDING)
        return await cursor.to_list(length=200)
