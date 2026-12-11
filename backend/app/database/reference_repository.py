"""Read-only MongoDB repository for Phase 1 reference collections."""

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
        return {
            "categories": int(await self._categories.count_documents({})),
            "department_directory": int(await self._departments.count_documents({})),
            "grievance_history": int(await self._history.count_documents({})),
        }

    async def get_category_by_id(self, category_id: str) -> dict[str, Any] | None:
        """Fetch a category master record by category_id."""
        return await self._categories.find_one({"category_id": category_id})

    async def get_department_by_id(self, department_id: str) -> dict[str, Any] | None:
        """Fetch a department directory record by department_id."""
        return await self._departments.find_one({"department_id": department_id})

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

        total = await self._categories.count_documents(query)
        skip = (page - 1) * page_size
        cursor = (
            self._categories.find(query)
            .sort("category_id", ASCENDING)
            .skip(skip)
            .limit(page_size)
        )
        items = await cursor.to_list(length=page_size)
        return items, int(total)

    async def list_departments(
        self,
        *,
        page: int = 1,
        page_size: int = 50,
    ) -> tuple[list[dict[str, Any]], int]:
        """Return paginated department directory records."""
        query: dict[str, Any] = {}
        total = await self._departments.count_documents(query)
        skip = (page - 1) * page_size
        cursor = (
            self._departments.find(query)
            .sort("department_id", ASCENDING)
            .skip(skip)
            .limit(page_size)
        )
        items = await cursor.to_list(length=page_size)
        return items, int(total)
