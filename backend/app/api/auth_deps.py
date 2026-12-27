"""FastAPI authentication, CSRF, and RBAC dependencies."""

from __future__ import annotations

from typing import Any, Callable

import jwt
from fastapi import Depends, HTTPException, Request, status
from pymongo.asynchronous.database import AsyncDatabase

from app.core.config import Settings, get_settings
from app.core.security import constant_time_equals, decode_access_token, resolve_auth_secret
from app.database.auth_repository import AuthRepository
from app.database.client import get_database
from app.schemas.auth import UserPublicResponse, UserRole
from app.services.auth_service import to_user_public

ACCESS_COOKIE_NAME = "gg_access_token"
REFRESH_COOKIE_NAME = "gg_refresh_token"
CSRF_COOKIE_NAME = "gg_csrf_token"
CSRF_HEADER_NAME = "x-csrf-token"


def _verify_csrf_if_cookie_auth(request: Request) -> None:
    """Enforce double-submit CSRF check on cookie-authenticated state-changing requests."""
    if request.method in {"GET", "HEAD", "OPTIONS"}:
        return
    has_auth_cookie = bool(
        request.cookies.get(ACCESS_COOKIE_NAME) or request.cookies.get(REFRESH_COOKIE_NAME)
    )
    if not has_auth_cookie:
        return
    cookie_csrf = request.cookies.get(CSRF_COOKIE_NAME)
    header_csrf = request.headers.get(CSRF_HEADER_NAME)
    if not constant_time_equals(cookie_csrf, header_csrf):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="CSRF validation failed.",
        )


async def get_optional_current_user(
    request: Request,
    database: AsyncDatabase[dict[str, Any]] = Depends(get_database),
    settings: Settings = Depends(get_settings),
) -> UserPublicResponse | None:
    """Return the authenticated active user from HttpOnly access cookie, or None."""
    token = request.cookies.get(ACCESS_COOKIE_NAME)
    if not token:
        return None

    _verify_csrf_if_cookie_auth(request)

    try:
        payload = decode_access_token(
            token,
            secret=resolve_auth_secret(settings.auth_secret_key),
        )
    except jwt.InvalidTokenError as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication token is invalid or expired.",
        ) from exc

    user_id = payload.get("sub")
    if not isinstance(user_id, str):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid authentication subject.",
        )

    repo = AuthRepository(database)
    user_doc = await repo.get_user_by_id(user_id)
    if user_doc is None or not user_doc.get("is_active", True):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Account is inactive or unavailable.",
        )

    return to_user_public(user_doc)


async def get_current_user(
    user: UserPublicResponse | None = Depends(get_optional_current_user),
) -> UserPublicResponse:
    """Require an authenticated active user (401 if unauthenticated)."""
    if user is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required.",
        )
    return user


def require_roles(*allowed_roles: UserRole) -> Callable[..., UserPublicResponse]:
    """Dependency factory enforcing server-verified user roles."""
    allowed = frozenset(allowed_roles)

    async def _dependency(
        user: UserPublicResponse = Depends(get_current_user),
    ) -> UserPublicResponse:
        if user.role not in allowed:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="You do not have permission to access this resource.",
            )
        return user

    return _dependency


require_officer_or_admin = require_roles("officer", "admin")
require_admin = require_roles("admin")

STAFF_GRIEVANCE_ACCESS_ROLES = frozenset({"admin", "officer"})


def user_can_access_full_grievance(
    user: UserPublicResponse,
    *,
    department_id: str | None,
    submitted_by_user_id: str | None,
) -> bool:
    """Return True when the user may view the full (non-redacted) grievance record.

    - admin/officer: full operational access.
    - department_user: full access only within their own department.
    - citizen: full access only to grievances they submitted.
    """
    if user.role in STAFF_GRIEVANCE_ACCESS_ROLES:
        return True
    if user.role == "department_user":
        return bool(user.department_id) and department_id == user.department_id
    if user.role == "citizen":
        return bool(submitted_by_user_id) and submitted_by_user_id == user.user_id
    return False


async def require_department_access(
    user: UserPublicResponse = Depends(get_current_user),
) -> UserPublicResponse:
    """Require department_user (with valid department_id) or admin."""
    if user.role == "admin":
        return user
    if user.role != "department_user" or not user.department_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Department account membership is required.",
        )
    return user


async def require_officer_route_access(
    user: UserPublicResponse | None = Depends(get_optional_current_user),
    settings: Settings = Depends(get_settings),
) -> UserPublicResponse | None:
    """Protect officer-level routes when auth enforcement is enabled or user is signed in."""
    if user is None:
        if settings.auth_required_for_officer_routes:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Authentication required.",
            )
        return None

    if user.role not in {"officer", "admin"}:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Officer or administrator privileges are required.",
        )
    return user
