"""MongoDB repository for users and refresh sessions."""

from __future__ import annotations

import math
from datetime import datetime, timezone
from typing import Any

from pymongo import ASCENDING, DESCENDING, ReturnDocument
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
        self._registration_otps = database["registration_otps"]

    async def ensure_registration_otp_indexes(self) -> None:
        if hasattr(self._registration_otps, "create_index"):
            await self._registration_otps.create_index([("otp_id", ASCENDING)], unique=True)
            await self._registration_otps.create_index([("email_normalized", ASCENDING), ("created_at", DESCENDING)])
            await self._registration_otps.create_index([("expires_at", ASCENDING)], expireAfterSeconds=0)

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
        if hasattr(self._users, "update_one"):
            await self._users.update_one({"user_id": user_id}, {"$set": updates})
        else:
            await self._users.find_one_and_update({"user_id": user_id}, {"$set": updates})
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

    # --- Citizen Registration OTPs ---

    async def create_registration_otp(self, doc: dict[str, Any]) -> dict[str, Any]:
        await self._registration_otps.insert_one(doc)
        return doc

    async def invalidate_pending_registration_otps(self, email_normalized: str) -> None:
        now = datetime.now(timezone.utc)
        if hasattr(self._registration_otps, "update_many"):
            await self._registration_otps.update_many(
                {
                    "email_normalized": email_normalized,
                    "status": "pending",
                    "consumed_at": None,
                    "invalidated_at": None,
                },
                {"$set": {"status": "invalidated", "invalidated_at": now}},
            )
            return
        cursor = self._registration_otps.find({"email_normalized": email_normalized, "status": "pending"})
        docs = await cursor.to_list(length=100)
        for d in docs:
            await self._registration_otps.find_one_and_update(
                {"otp_id": d["otp_id"]},
                {"$set": {"status": "invalidated", "invalidated_at": now}},
            )

    async def get_latest_pending_registration_otp(
        self, email_normalized: str
    ) -> dict[str, Any] | None:
        cursor = (
            self._registration_otps.find(
                {
                    "email_normalized": email_normalized,
                    "status": "pending",
                    "consumed_at": None,
                    "invalidated_at": None,
                }
            )
            .sort("created_at", DESCENDING)
            .limit(1)
        )
        items = await cursor.to_list(length=1)
        return items[0] if items else None

    async def increment_registration_otp_attempts(self, otp_id: str) -> dict[str, Any] | None:
        if hasattr(self._registration_otps, "update_one"):
            return await self._registration_otps.find_one_and_update(
                {"otp_id": otp_id, "status": "pending"},
                {"$inc": {"failed_attempts": 1}},
                return_document=ReturnDocument.AFTER,
            )
        existing = await self._registration_otps.find_one({"otp_id": otp_id, "status": "pending"})
        next_attempts = int((existing or {}).get("failed_attempts", 0)) + 1
        return await self._registration_otps.find_one_and_update(
            {"otp_id": otp_id, "status": "pending"},
            {"$set": {"failed_attempts": next_attempts}},
            return_document=ReturnDocument.AFTER,
        )

    async def mark_registration_otp_locked(self, otp_id: str) -> None:
        now = datetime.now(timezone.utc)
        await self._registration_otps.find_one_and_update(
            {"otp_id": otp_id, "status": "pending"},
            {"$set": {"status": "locked", "invalidated_at": now}},
        )

    async def consume_registration_otp_atomically(
        self,
        *,
        otp_id: str,
        now: datetime,
    ) -> dict[str, Any] | None:
        return await self._registration_otps.find_one_and_update(
            {
                "otp_id": otp_id,
                "status": "pending",
                "consumed_at": None,
                "invalidated_at": None,
                "expires_at": {"$gt": now},
            },
            {"$set": {"status": "verified", "consumed_at": now}},
            return_document=ReturnDocument.AFTER,
        )
