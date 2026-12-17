"""MongoDB repository for users and refresh sessions."""

from __future__ import annotations

import math
from datetime import datetime, timezone
from typing import Any

from pymongo import DESCENDING, ReturnDocument
from pymongo.asynchronous.database import AsyncDatabase
from pymongo.errors import DuplicateKeyError


class DuplicateUserEmailError(ValueError):
    """Raised when attempting to register an email that already exists."""


class AuthRepository:
    """Data-access layer for 'users', 'auth_sessions', and 'password_reset_tokens'."""

    def __init__(self, database: AsyncDatabase[dict[str, Any]]) -> None:
        self._users = database["users"]
        self._sessions = database["auth_sessions"]
        self._reset_tokens = database["password_reset_tokens"]

    async def create_user(self, doc: dict[str, Any]) -> dict[str, Any]:
        try:
            await self._users.insert_one(doc)
        except DuplicateKeyError as exc:
            raise DuplicateUserEmailError("An account with this email already exists.") from exc
        return doc

    async def get_user_by_email(self, email_normalized: str) -> dict[str, Any] | None:
        return await self._users.find_one({"email_normalized": email_normalized}, {"_id": 0})

    async def get_user_by_id(self, user_id: str) -> dict[str, Any] | None:
        return await self._users.find_one({"user_id": user_id}, {"_id": 0})

    async def update_user(self, user_id: str, updates: dict[str, Any]) -> dict[str, Any] | None:
        updates["updated_at"] = datetime.now(timezone.utc)
        await self._users.update_one({"user_id": user_id}, {"$set": updates})
        return await self.get_user_by_id(user_id)

    async def list_users(
        self,
        *,
        role: str | None = None,
        department_id: str | None = None,
        is_active: bool | None = None,
        page: int = 1,
        page_size: int = 20,
    ) -> tuple[list[dict[str, Any]], int, int]:
        query: dict[str, Any] = {}
        if role:
            query["role"] = role
        if department_id:
            query["department_id"] = department_id
        if is_active is not None:
            query["is_active"] = is_active

        total = await self._users.count_documents(query)
        total_pages = math.ceil(total / page_size) if total > 0 else 0
        skip = (page - 1) * page_size
        cursor = (
            self._users.find(query, {"_id": 0, "password_hash": 0})
            .sort("created_at", DESCENDING)
            .skip(skip)
            .limit(page_size)
        )
        items = await cursor.to_list(length=page_size)
        return items, total, total_pages

    async def count_users(self, query: dict[str, Any] | None = None) -> int:
        return await self._users.count_documents(query or {})

    # --- Sessions ---

    async def create_session(self, doc: dict[str, Any]) -> dict[str, Any]:
        await self._sessions.insert_one(doc)
        return doc

    async def get_session_by_refresh_hash(self, refresh_token_hash: str) -> dict[str, Any] | None:
        return await self._sessions.find_one({"refresh_token_hash": refresh_token_hash}, {"_id": 0})

    async def get_session_by_id(self, session_id: str) -> dict[str, Any] | None:
        return await self._sessions.find_one({"session_id": session_id}, {"_id": 0})

    async def rotate_session(
        self,
        *,
        session_id: str,
        new_refresh_token_hash: str,
        new_expires_at: datetime,
    ) -> None:
        now = datetime.now(timezone.utc)
        await self._sessions.update_one(
            {"session_id": session_id},
            {
                "$set": {
                    "refresh_token_hash": new_refresh_token_hash,
                    "expires_at": new_expires_at,
                    "last_rotated_at": now,
                }
            },
        )

    async def revoke_session(self, session_id: str) -> None:
        await self._sessions.update_one(
            {"session_id": session_id},
            {"$set": {"revoked_at": datetime.now(timezone.utc)}},
        )

    async def revoke_all_user_sessions(self, user_id: str) -> None:
        await self._sessions.update_many(
            {"user_id": user_id, "revoked_at": None},
            {"$set": {"revoked_at": datetime.now(timezone.utc)}},
        )

    # --- Password Reset Tokens ---

    async def create_password_reset_token(self, doc: dict[str, Any]) -> dict[str, Any]:
        await self._reset_tokens.insert_one(doc)
        return doc

    async def invalidate_user_reset_tokens(self, user_id: str) -> None:
        now = datetime.now(timezone.utc)
        await self._reset_tokens.update_many(
            {"user_id": user_id, "used_at": None, "invalidated_at": None},
            {"$set": {"invalidated_at": now}},
        )

    async def invalidate_reset_token_by_id(self, token_id: str) -> None:
        now = datetime.now(timezone.utc)
        await self._reset_tokens.update_one(
            {"token_id": token_id, "used_at": None, "invalidated_at": None},
            {"$set": {"invalidated_at": now}},
        )

    async def consume_password_reset_token_atomically(
        self,
        *,
        token_hash: str,
        now: datetime,
    ) -> dict[str, Any] | None:
        """Atomically mark a single valid, unexpired reset token as used."""
        return await self._reset_tokens.find_one_and_update(
            {
                "token_hash": token_hash,
                "used_at": None,
                "invalidated_at": None,
                "expires_at": {"$gt": now},
            },
            {"$set": {"used_at": now}},
            return_document=ReturnDocument.AFTER,
        )
