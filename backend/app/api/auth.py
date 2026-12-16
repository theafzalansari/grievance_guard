"""Authentication and current-user profile REST endpoints."""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from pymongo.asynchronous.database import AsyncDatabase

from app.api.auth_deps import (
    ACCESS_COOKIE_NAME,
    CSRF_COOKIE_NAME,
    REFRESH_COOKIE_NAME,
    _verify_csrf_if_cookie_auth,
    get_current_user,
)
from app.core.config import Settings, get_settings
from app.database.audit_repository import AuditRepository
from app.database.auth_repository import AuthRepository, DuplicateUserEmailError
from app.database.client import get_database
from app.database.reference_repository import ReferenceRepository
from app.schemas.auth import (
    AuthResponse,
    LoginRequest,
    RegisterRequest,
    UpdateProfileRequest,
    UserPublicResponse,
)
from app.services.audit_service import AuditService
from app.services.auth_service import (
    AuthenticationError,
    AuthService,
    RateLimitExceededError,
    UserNotFoundError,
)

router = APIRouter(prefix="/auth", tags=["auth"])


def get_auth_service(
    database: AsyncDatabase[dict[str, Any]] = Depends(get_database),
    settings: Settings = Depends(get_settings),
) -> AuthService:
    return AuthService(
        auth_repository=AuthRepository(database),
        reference_repository=ReferenceRepository(database),
        settings=settings,
        audit_service=AuditService(AuditRepository(database)),
    )


def _set_auth_cookies(
    response: Response,
    *,
    access_token: str,
    refresh_token: str,
    csrf_token: str,
    settings: Settings,
) -> None:
    response.set_cookie(
        key=ACCESS_COOKIE_NAME,
        value=access_token,
        httponly=True,
        secure=settings.auth_cookie_secure,
        samesite=settings.auth_cookie_samesite,
        max_age=settings.auth_access_token_ttl_seconds,
        path="/",
    )
    response.set_cookie(
        key=REFRESH_COOKIE_NAME,
        value=refresh_token,
        httponly=True,
        secure=settings.auth_cookie_secure,
        samesite=settings.auth_cookie_samesite,
        max_age=settings.auth_refresh_token_ttl_seconds,
        path="/api/v1/auth",
    )
    response.set_cookie(
        key=CSRF_COOKIE_NAME,
        value=csrf_token,
        httponly=False,
        secure=settings.auth_cookie_secure,
        samesite=settings.auth_cookie_samesite,
        max_age=settings.auth_refresh_token_ttl_seconds,
        path="/",
    )


def _clear_auth_cookies(response: Response, settings: Settings) -> None:
    response.delete_cookie(key=ACCESS_COOKIE_NAME, path="/", samesite=settings.auth_cookie_samesite)
    response.delete_cookie(
        key=REFRESH_COOKIE_NAME, path="/api/v1/auth", samesite=settings.auth_cookie_samesite
    )
    response.delete_cookie(key=CSRF_COOKIE_NAME, path="/", samesite=settings.auth_cookie_samesite)


@router.post(
    "/register",
    response_model=AuthResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Register a new citizen account",
)
async def register_citizen(
    payload: RegisterRequest,
    response: Response,
    service: AuthService = Depends(get_auth_service),
    settings: Settings = Depends(get_settings),
) -> AuthResponse:
    """Create a citizen account (role is always 'citizen') and issue HttpOnly session cookies."""
    try:
        access_token, refresh_token, csrf_token, user = await service.register_citizen(payload)
    except DuplicateUserEmailError as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=str(exc),
        ) from exc

    _set_auth_cookies(
        response,
        access_token=access_token,
        refresh_token=refresh_token,
        csrf_token=csrf_token,
        settings=settings,
    )
    return AuthResponse(user=user)


@router.post(
    "/login",
    response_model=AuthResponse,
    summary="Authenticate with email and password",
)
async def login(
    payload: LoginRequest,
    request: Request,
    response: Response,
    service: AuthService = Depends(get_auth_service),
    settings: Settings = Depends(get_settings),
) -> AuthResponse:
    """Verify credentials via Argon2id, enforce rate limiting, and set HttpOnly cookies."""
    client_ip = request.client.host if request.client else "unknown"
    try:
        access_token, refresh_token, csrf_token, user = await service.login(
            payload, client_ip=client_ip
        )
    except RateLimitExceededError as exc:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=str(exc),
        ) from exc
    except AuthenticationError as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail=str(exc),
        ) from exc

    _set_auth_cookies(
        response,
        access_token=access_token,
        refresh_token=refresh_token,
        csrf_token=csrf_token,
        settings=settings,
    )
    return AuthResponse(user=user)


@router.post(
    "/refresh",
    response_model=AuthResponse,
    summary="Rotate refresh token and issue a fresh access token",
)
async def refresh_token(
    request: Request,
    response: Response,
    service: AuthService = Depends(get_auth_service),
    settings: Settings = Depends(get_settings),
) -> AuthResponse:
    _verify_csrf_if_cookie_auth(request)
    raw_refresh = request.cookies.get(REFRESH_COOKIE_NAME)
    try:
        access_token, new_refresh, new_csrf, user = await service.refresh_session(raw_refresh)
    except AuthenticationError as exc:
        _clear_auth_cookies(response, settings)
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail=str(exc),
        ) from exc

    _set_auth_cookies(
        response,
        access_token=access_token,
        refresh_token=new_refresh,
        csrf_token=new_csrf,
        settings=settings,
    )
    return AuthResponse(user=user)


@router.post(
    "/logout",
    status_code=status.HTTP_200_OK,
    summary="Revoke current refresh session and clear auth cookies",
)
async def logout(
    request: Request,
    response: Response,
    service: AuthService = Depends(get_auth_service),
    settings: Settings = Depends(get_settings),
) -> dict[str, bool]:
    _verify_csrf_if_cookie_auth(request)
    raw_refresh = request.cookies.get(REFRESH_COOKIE_NAME)
    await service.logout(raw_refresh)
    _clear_auth_cookies(response, settings)
    return {"logged_out": True}


@router.get(
    "/me",
    response_model=UserPublicResponse,
    summary="Return the currently authenticated user profile",
)
async def get_me(
    current_user: UserPublicResponse = Depends(get_current_user),
) -> UserPublicResponse:
    return current_user


@router.patch(
    "/me",
    response_model=UserPublicResponse,
    summary="Update permitted self-service profile fields",
)
async def update_me(
    payload: UpdateProfileRequest,
    current_user: UserPublicResponse = Depends(get_current_user),
    service: AuthService = Depends(get_auth_service),
) -> UserPublicResponse:
    try:
        return await service.update_own_profile(
            user_id=current_user.user_id,
            payload=payload,
        )
    except UserNotFoundError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=str(exc),
        ) from exc
