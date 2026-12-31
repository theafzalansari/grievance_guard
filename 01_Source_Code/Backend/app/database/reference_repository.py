"""Read-only MongoDB repository for Phase 1 reference collections."""

import asyncio
from typing import Any

from pymongo import ASCENDING


class ReferenceRepository:
    """Read-only data access for grievance_categories and department_directory."""

    def __init__(self, database: Any) -> None:
        self._categories = database["grievance_categories"]
        self._departments = database["department_directory"]
        self._history = database["grievance_history"]

    async def get_reference_counts(self) -> dict[str, int]:
        """Return actual document counts for Phase 1 reference collections."""
        categories, departments, history = await asyncio.gather(
            self._categories.count_documents({}),
            self._departments.count_documents({}),
            self._history.count_documents({}),
        )
        return {"categories": int(categories), "department_directory": int(departments),
                "grievance_history": int(history)}

    async def get_category_by_id(self, category_id: str) -> dict[str, Any] | None:
        """Fetch a category master record by category_id."""
        return await self._categories.find_one({"category_id": category_id})

    async def get_department_by_id(self, department_id: str) -> dict[str, Any] | None:
        """Fetch a department directory record by department_id."""
        return await self._departments.find_one({"department_id": department_id})

    async def sla_categories(self):
        return await self._categories.find({}, {"_id": 0, "category_id": 1, "sla_days": 1}).to_list(length=None)

    async def list_categories(
        self,
        *,
        category: str | None = None,
        department_id: str | None = None,
        page: int = 1,
        page_size: int = 50,
    ) -> tuple[list[dict[str, Any]], int]:
        """Return paginated category master records."""
        query: dict[str, Any] = {}
        if category:
            query["category"] = category
        if department_id:
            query["responsible_department_id"] = department_id

        skip = (page - 1) * page_size
        cursor = (
            self._categories.find(query)
            .sort("category_id", ASCENDING)
            .skip(skip)
            .limit(page_size)
        )
        items, total = await asyncio.gather(cursor.to_list(length=page_size), self._categories.count_documents(query))
        return items, int(total)

    async def list_departments(
        self,
        *,
        page: int = 1,
        page_size: int = 50,
    ) -> tuple[list[dict[str, Any]], int]:
        """Return paginated department directory records."""
        query: dict[str, Any] = {}
        skip = (page - 1) * page_size
        cursor = (
            self._departments.find(query)
            .sort("department_id", ASCENDING)
            .skip(skip)
            .limit(page_size)
        )
        items, total = await asyncio.gather(cursor.to_list(length=page_size), self._departments.count_documents(query))
        return items, int(total)
