"""MongoDB repository for the 'notifications' collection."""

from __future__ import annotations

import math
from datetime import datetime, timezone
from typing import Any

from pymongo import DESCENDING, ReturnDocument
from pymongo.asynchronous.database import AsyncDatabase
from pymongo.errors import DuplicateKeyError


class NotificationRepository:
    """Data-access layer for role-scoped in-app notifications and email delivery outbox state."""

    def __init__(self, database: AsyncDatabase[dict[str, Any]]) -> None:
        self._col = database["notifications"]

    async def insert_if_absent(self, doc: dict[str, Any]) -> tuple[dict[str, Any], bool]:
        """Insert a notification idempotently using idempotency_key.

        Returns `(document, created_flag)`.
        """
        key = doc.get("idempotency_key")
        if key:
            existing = await self._col.find_one({"idempotency_key": key}, {"_id": 0})
            if existing is not None:
                return existing, False
        try:
            await self._col.insert_one(doc)
            return doc, True
        except DuplicateKeyError:
            if key:
                existing = await self._col.find_one({"idempotency_key": key}, {"_id": 0})
                if existing is not None:
                    return existing, False
            raise

    async def get_by_id(self, notification_id: str) -> dict[str, Any] | None:
        return await self._col.find_one({"notification_id": notification_id}, {"_id": 0})

    async def list_for_user(
        self,
        *,
        recipient_user_id: str,
        unread_only: bool = False,
        page: int = 1,
        page_size: int = 20,
    ) -> tuple[list[dict[str, Any]], int, int]:
        query: dict[str, Any] = {"recipient_user_id": recipient_user_id}
        if unread_only:
            query["is_read"] = False

        total = await self._col.count_documents(query)
        total_pages = math.ceil(total / page_size) if total > 0 else 0
        skip = (page - 1) * page_size
        cursor = (
            self._col.find(query, {"_id": 0})
            .sort("created_at", DESCENDING)
            .skip(skip)
            .limit(page_size)
        )
        items = await cursor.to_list(length=page_size)
        return items, total, total_pages

    async def count_unread(self, recipient_user_id: str) -> int:
        return await self._col.count_documents(
            {"recipient_user_id": recipient_user_id, "is_read": False}
        )

    async def mark_read(
        self, *, notification_id: str, recipient_user_id: str
    ) -> dict[str, Any] | None:
        now = datetime.now(timezone.utc)
        return await self._col.find_one_and_update(
            {"notification_id": notification_id, "recipient_user_id": recipient_user_id},
            {"$set": {"is_read": True, "read_at": now}},
            return_document=ReturnDocument.AFTER,
        )

    async def mark_all_read(self, *, recipient_user_id: str) -> int:
        now = datetime.now(timezone.utc)
        # Compatible with both PyMongo AsyncCollection and InMemoryCollection
        unread_items, _, _ = await self.list_for_user(
            recipient_user_id=recipient_user_id, unread_only=True, page=1, page_size=200
        )
        updated = 0
        for item in unread_items:
            res = await self._col.find_one_and_update(
                {"notification_id": item["notification_id"], "recipient_user_id": recipient_user_id},
                {"$set": {"is_read": True, "read_at": now}},
                return_document=ReturnDocument.AFTER,
            )
            if res is not None:
                updated += 1
        return updated

    async def update_email_delivery(
        self, notification_id: str, updates: dict[str, Any]
    ) -> dict[str, Any] | None:
        return await self._col.find_one_and_update(
            {"notification_id": notification_id},
            {"$set": updates},
            return_document=ReturnDocument.AFTER,
        )

    async def list_all_admin(
        self,
        *,
        event_type: str | None = None,
        email_delivery_status: str | None = None,
        page: int = 1,
        page_size: int = 20,
    ) -> tuple[list[dict[str, Any]], int, int]:
        query: dict[str, Any] = {}
        if event_type:
            query["event_type"] = event_type
        if email_delivery_status:
            query["email_delivery_status"] = email_delivery_status

        total = await self._col.count_documents(query)
        total_pages = math.ceil(total / page_size) if total > 0 else 0
        skip = (page - 1) * page_size
        cursor = (
            self._col.find(query, {"_id": 0})
            .sort("created_at", DESCENDING)
            .skip(skip)
            .limit(page_size)
        )
        items = await cursor.to_list(length=page_size)
        return items, total, total_pages
