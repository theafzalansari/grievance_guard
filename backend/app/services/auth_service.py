"""Authentication, session rotation, and admin user-provisioning service."""

from __future__ import annotations

import secrets
from datetime import datetime, timedelta, timezone
from typing import Any

from app.core.config import Settings
from app.core.security import (
    create_access_token,
    generate_csrf_token,
    generate_refresh_token,
    hash_password,
    hash_token,
    login_rate_limiter,
    resolve_auth_secret,
    verify_password,
)
from app.database.auth_repository import AuthRepository, DuplicateUserEmailError
from app.database.reference_repository import ReferenceRepository
from app.schemas.auth import (
    AdminCreateUserRequest,
    AdminUpdateUserRequest,
    AdminUserListResponse,
    LoginRequest,
    RegisterRequest,
    UpdateProfileRequest,
    UserPublicResponse,
    normalize_email,
)
from app.services.audit_service import AuditService


class AuthenticationError(ValueError):
    """Raised on invalid credentials, inactive accounts, or invalid tokens."""


class RateLimitExceededError(ValueError):
    """Raised when login rate limit is exceeded."""


class InvalidDepartmentReferenceError(ValueError):
    """Raised when a department_user is assigned an unknown department_id."""


class UserNotFoundError(LookupError):
    """Raised when a target user_id does not exist."""


def to_user_public(doc: dict[str, Any]) -> UserPublicResponse:
    return UserPublicResponse(
        user_id=doc["user_id"],
        full_name=doc["full_name"],
        email=doc["email"],
        phone=doc.get("phone"),
        role=doc["role"],
        department_id=doc.get("department_id"),
        department_name=doc.get("department_name"),
        is_active=bool(doc.get("is_active", True)),
        created_at=doc["created_at"],
        updated_at=doc["updated_at"],
    )


class AuthService:
    """Coordinates Argon2id authentication, refresh rotation, and RBAC provisioning."""

    def __init__(
        self,
        *,
        auth_repository: AuthRepository,
        reference_repository: ReferenceRepository,
        settings: Settings,
        audit_service: AuditService | None = None,
    ) -> None:
        self._repo = auth_repository
        self._ref_repo = reference_repository
        self._settings = settings
        self._audit = audit_service

    def _secret(self) -> str:
        return resolve_auth_secret(self._settings.auth_secret_key)

    async def _issue_session_tokens(
        self,
        *,
        user_doc: dict[str, Any],
    ) -> tuple[str, str, str, UserPublicResponse]:
        now = datetime.now(timezone.utc)
        session_id = f"SES-{secrets.token_hex(12).upper()}"
        refresh_token = generate_refresh_token()
        csrf_token = generate_csrf_token()
        expires_at = now + timedelta(seconds=self._settings.auth_refresh_token_ttl_seconds)

        await self._repo.create_session(
            {
                "session_id": session_id,
                "user_id": user_doc["user_id"],
                "refresh_token_hash": hash_token(refresh_token),
                "expires_at": expires_at,
                "created_at": now,
                "last_rotated_at": now,
                "revoked_at": None,
            }
        )

        access_token = create_access_token(
            user_id=user_doc["user_id"],
            role=user_doc["role"],
            department_id=user_doc.get("department_id"),
            session_id=session_id,
            secret=self._secret(),
            ttl_seconds=self._settings.auth_access_token_ttl_seconds,
        )
        return access_token, refresh_token, csrf_token, to_user_public(user_doc)

    async def register_citizen(
        self,
        payload: RegisterRequest,
    ) -> tuple[str, str, str, UserPublicResponse]:
        now = datetime.now(timezone.utc)
        user_id = f"USR-{secrets.token_hex(6).upper()}"
        doc = {
            "user_id": user_id,
            "full_name": payload.full_name,
            "email": payload.email,
            "email_normalized": normalize_email(payload.email),
            "password_hash": hash_password(payload.password),
            "phone": payload.phone,
            "role": "citizen",
            "department_id": None,
            "department_name": None,
            "is_active": True,
            "created_at": now,
            "updated_at": now,
        }
        created = await self._repo.create_user(doc)
        if self._audit is not None:
            await self._audit.record_event(
                event_type="USER_REGISTERED",
                actor_type="citizen",
                actor_id=user_id,
                entity_type="user",
                entity_id=user_id,
                metadata={"role": "citizen"},
            )
        return await self._issue_session_tokens(user_doc=created)

    async def login(
        self,
        payload: LoginRequest,
        *,
        client_ip: str = "unknown",
    ) -> tuple[str, str, str, UserPublicResponse]:
        email_norm = normalize_email(payload.email)
        rate_key = f"{client_ip}:{email_norm}"

        if not login_rate_limiter.check_allowed(
            rate_key,
            max_attempts=self._settings.auth_login_rate_limit_max_attempts,
            window_seconds=self._settings.auth_login_rate_limit_window_seconds,
        ):
            raise RateLimitExceededError(
                "Too many failed login attempts. Please wait a few minutes and try again."
            )

        user_doc = await self._repo.get_user_by_email(email_norm)
        if user_doc is None or not verify_password(payload.password, user_doc.get("password_hash", "")):
            login_rate_limiter.record_failure(
                rate_key,
                window_seconds=self._settings.auth_login_rate_limit_window_seconds,
            )
            raise AuthenticationError("Invalid email or password.")

        if not user_doc.get("is_active", True):
            raise AuthenticationError("Invalid email or password.")

        login_rate_limiter.clear(rate_key)
        return await self._issue_session_tokens(user_doc=user_doc)

    async def refresh_session(
        self,
        raw_refresh_token: str | None,
    ) -> tuple[str, str, str, UserPublicResponse]:
        if not raw_refresh_token:
            raise AuthenticationError("Refresh session is missing or invalid.")

        token_hash = hash_token(raw_refresh_token)
        session = await self._repo.get_session_by_refresh_hash(token_hash)
        if session is None:
            raise AuthenticationError("Refresh session is missing or invalid.")

        if session.get("revoked_at") is not None:
            # Potential token reuse; revoke all sessions for safety
            await self._repo.revoke_all_user_sessions(session["user_id"])
            raise AuthenticationError("Session has been revoked.")

        expires_at = session.get("expires_at")
        if isinstance(expires_at, datetime):
            exp_utc = (
                expires_at.replace(tzinfo=timezone.utc)
                if expires_at.tzinfo is None
                else expires_at.astimezone(timezone.utc)
            )
            if exp_utc <= datetime.now(timezone.utc):
                await self._repo.revoke_session(session["session_id"])
                raise AuthenticationError("Session has expired.")

        user_doc = await self._repo.get_user_by_id(session["user_id"])
        if user_doc is None or not user_doc.get("is_active", True):
            await self._repo.revoke_session(session["session_id"])
            raise AuthenticationError("Account is inactive or unavailable.")

        new_refresh = generate_refresh_token()
        new_csrf = generate_csrf_token()
        new_expires = datetime.now(timezone.utc) + timedelta(
            seconds=self._settings.auth_refresh_token_ttl_seconds
        )
        await self._repo.rotate_session(
            session_id=session["session_id"],
            new_refresh_token_hash=hash_token(new_refresh),
            new_expires_at=new_expires,
        )

        access_token = create_access_token(
            user_id=user_doc["user_id"],
            role=user_doc["role"],
            department_id=user_doc.get("department_id"),
            session_id=session["session_id"],
            secret=self._secret(),
            ttl_seconds=self._settings.auth_access_token_ttl_seconds,
        )
        return access_token, new_refresh, new_csrf, to_user_public(user_doc)

    async def logout(self, raw_refresh_token: str | None) -> None:
        if not raw_refresh_token:
            return
        session = await self._repo.get_session_by_refresh_hash(hash_token(raw_refresh_token))
        if session is not None:
            await self._repo.revoke_session(session["session_id"])

    async def update_own_profile(
        self,
        *,
        user_id: str,
        payload: UpdateProfileRequest,
    ) -> UserPublicResponse:
        updates: dict[str, Any] = {}
        if payload.full_name is not None:
            updates["full_name"] = payload.full_name
        if payload.phone is not None:
            updates["phone"] = payload.phone.strip() or None

        if not updates:
            existing = await self._repo.get_user_by_id(user_id)
            if existing is None:
                raise UserNotFoundError("User not found.")
            return to_user_public(existing)

        updated = await self._repo.update_user(user_id, updates)
        if updated is None:
            raise UserNotFoundError("User not found.")
        return to_user_public(updated)

    async def admin_create_user(
        self,
        payload: AdminCreateUserRequest,
        *,
        admin_user_id: str,
    ) -> UserPublicResponse:
        dept_id: str | None = payload.department_id
        dept_name: str | None = None

        if payload.role == "department_user":
            if not dept_id:
                raise InvalidDepartmentReferenceError(
                    "department_id is required when creating a department_user account."
                )
            dept_doc = await self._ref_repo.get_department_by_id(dept_id)
            if dept_doc is None:
                raise InvalidDepartmentReferenceError(
                    f"Department '{dept_id}' does not exist in department_directory."
                )
            dept_name = dept_doc.get("department_name")
        else:
            dept_id = None

        now = datetime.now(timezone.utc)
        user_id = f"USR-{secrets.token_hex(6).upper()}"
        doc = {
            "user_id": user_id,
            "full_name": payload.full_name,
            "email": payload.email,
            "email_normalized": normalize_email(payload.email),
            "password_hash": hash_password(payload.password),
            "phone": payload.phone,
            "role": payload.role,
            "department_id": dept_id,
            "department_name": dept_name,
            "is_active": payload.is_active,
            "created_at": now,
            "updated_at": now,
        }
        created = await self._repo.create_user(doc)
        if self._audit is not None:
            await self._audit.record_event(
                event_type="ADMIN_USER_PROVISIONED",
                actor_type="officer",
                actor_id=admin_user_id,
                entity_type="user",
                entity_id=user_id,
                metadata={"role": payload.role, "department_id": dept_id},
            )
        return to_user_public(created)

    async def admin_update_user(
        self,
        *,
        target_user_id: str,
        payload: AdminUpdateUserRequest,
        admin_user_id: str,
    ) -> UserPublicResponse:
        existing = await self._repo.get_user_by_id(target_user_id)
        if existing is None:
            raise UserNotFoundError(f"User '{target_user_id}' not found.")

        updates: dict[str, Any] = {}
        new_role = payload.role or existing["role"]
        if payload.full_name is not None:
            updates["full_name"] = payload.full_name.strip()
        if payload.role is not None:
            updates["role"] = payload.role

        if new_role == "department_user":
            dept_id = payload.department_id if payload.department_id is not None else existing.get("department_id")
            if not dept_id:
                raise InvalidDepartmentReferenceError(
                    "department_id is required for department_user accounts."
                )
            dept_doc = await self._ref_repo.get_department_by_id(dept_id)
            if dept_doc is None:
                raise InvalidDepartmentReferenceError(
                    f"Department '{dept_id}' does not exist in department_directory."
                )
            updates["department_id"] = dept_id
            updates["department_name"] = dept_doc.get("department_name")
        elif payload.role is not None:
            updates["department_id"] = None
            updates["department_name"] = None

        if payload.is_active is not None:
            updates["is_active"] = payload.is_active
            if payload.is_active is False:
                await self._repo.revoke_all_user_sessions(target_user_id)

        updated = await self._repo.update_user(target_user_id, updates)
        if updated is None:
            raise UserNotFoundError(f"User '{target_user_id}' not found.")

        if self._audit is not None:
            await self._audit.record_event(
                event_type="ADMIN_USER_UPDATED",
                actor_type="officer",
                actor_id=admin_user_id,
                entity_type="user",
                entity_id=target_user_id,
                metadata={
                    "role": updated["role"],
                    "department_id": updated.get("department_id"),
                    "is_active": updated.get("is_active"),
                },
            )
        return to_user_public(updated)

    async def admin_list_users(
        self,
        *,
        role: str | None = None,
        department_id: str | None = None,
        is_active: bool | None = None,
        page: int = 1,
        page_size: int = 20,
    ) -> AdminUserListResponse:
        items, total, total_pages = await self._repo.list_users(
            role=role,
            department_id=department_id,
            is_active=is_active,
            page=page,
            page_size=page_size,
        )
        return AdminUserListResponse(
            items=[to_user_public(d) for d in items],
            total=total,
            page=page,
            page_size=page_size,
            total_pages=total_pages,
        )

    async def bootstrap_initial_admin(
        self,
        *,
        email: str,
        password: str,
        full_name: str = "System Administrator",
    ) -> UserPublicResponse | None:
        """Create initial admin if no admin exists yet; never overwrites existing admins."""
        existing_admin_count = await self._repo.count_users({"role": "admin"})
        if existing_admin_count > 0:
            return None
        email_norm = normalize_email(email)
        now = datetime.now(timezone.utc)
        user_id = f"USR-{secrets.token_hex(6).upper()}"
        doc = {
            "user_id": user_id,
            "full_name": full_name.strip() or "System Administrator",
            "email": email_norm,
            "email_normalized": email_norm,
            "password_hash": hash_password(password),
            "phone": None,
            "role": "admin",
            "department_id": None,
            "department_name": None,
            "is_active": True,
            "created_at": now,
            "updated_at": now,
        }
        try:
            created = await self._repo.create_user(doc)
        except DuplicateUserEmailError:
            return None
        return to_user_public(created)
