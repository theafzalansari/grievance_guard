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
from app.core.rate_limit import limiter
from app.database.audit_repository import AuditRepository
from app.database.auth_repository import AuthRepository, DuplicateUserEmailError
from app.database.client import get_database
from app.database.reference_repository import ReferenceRepository
from app.schemas.auth import (
    AuthResponse,
    ForgotPasswordRequest,
    ForgotPasswordResponse,
    LoginRequest,
    RegisterInitiateResponse,
    RegisterRequest,
    RegisterResendOtpRequest,
    RegisterResendOtpResponse,
    RegisterVerifyOtpRequest,
    ResetPasswordRequest,
    ResetPasswordResponse,
    UpdateProfileRequest,
    UserPublicResponse,
)
from app.services.audit_service import AuditService
from app.services.auth_service import (
    AuthenticationError,
    AuthService,
    PasswordResetTokenError,
    PortalAccessError,
    RateLimitExceededError,
    RegistrationOtpError,
    UserNotFoundError,
)
from app.services.emailjs_service import EmailJSService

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


def get_emailjs_service(
    settings: Settings = Depends(get_settings),
) -> EmailJSService:
    return EmailJSService(settings)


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
@limiter.limit("10/minute")
async def register_citizen(
    request: Request,
    payload: RegisterRequest,
    response: Response,
    service: AuthService = Depends(get_auth_service),
    settings: Settings = Depends(get_settings),
) -> AuthResponse:
    """Create a citizen account (role is always 'citizen') and issue HttpOnly session cookies."""
    if settings.app_env == "production":
        raise HTTPException(status_code=403, detail="Use the registration OTP flow.")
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
    "/register/initiate",
    response_model=RegisterInitiateResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Initiate citizen registration and generate MongoDB-stored OTP",
)
@limiter.limit("10/minute")
async def initiate_citizen_registration(
    request: Request,
    payload: RegisterRequest,
    service: AuthService = Depends(get_auth_service),
    email_service: EmailJSService = Depends(get_emailjs_service),
) -> RegisterInitiateResponse:
    try:
        return await service.initiate_citizen_registration(payload, email_service=email_service)
    except DuplicateUserEmailError as exc:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc)) from exc
    except RegistrationOtpError as exc:
        raise HTTPException(status_code=exc.status_code, detail=str(exc)) from exc


@router.post(
    "/register/verify",
    response_model=AuthResponse,
    summary="Verify 6-digit registration OTP and activate citizen account",
)
@limiter.limit("10/minute")
async def verify_citizen_registration_otp(
    request: Request,
    payload: RegisterVerifyOtpRequest,
    response: Response,
    service: AuthService = Depends(get_auth_service),
    settings: Settings = Depends(get_settings),
) -> AuthResponse:
    try:
        access_token, refresh_token, csrf_token, user = await service.verify_registration_otp(payload)
    except RegistrationOtpError as exc:
        raise HTTPException(status_code=exc.status_code, detail=str(exc)) from exc

    _set_auth_cookies(
        response,
        access_token=access_token,
        refresh_token=refresh_token,
        csrf_token=csrf_token,
        settings=settings,
    )
    return AuthResponse(user=user)


@router.post(
    "/register/resend",
    response_model=RegisterResendOtpResponse,
    summary="Resend citizen registration OTP with cooldown and limit enforcement",
)
@limiter.limit("10/minute")
async def resend_citizen_registration_otp(
    request: Request,
    payload: RegisterResendOtpRequest,
    service: AuthService = Depends(get_auth_service),
    email_service: EmailJSService = Depends(get_emailjs_service),
) -> RegisterResendOtpResponse:
    try:
        return await service.resend_registration_otp(payload, email_service=email_service)
    except RegistrationOtpError as exc:
        raise HTTPException(status_code=exc.status_code, detail=str(exc)) from exc


@router.post(
    "/login",
    response_model=AuthResponse,
    summary="Authenticate with email and password",
)
@limiter.limit("10/minute")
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
    except PortalAccessError as exc:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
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
    "/register/initiate",
    response_model=RegisterInitiateResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Initiate citizen registration and generate MongoDB-stored OTP",
)
@limiter.limit("10/minute")
async def initiate_citizen_registration(
    request: Request,
    payload: RegisterRequest,
    service: AuthService = Depends(get_auth_service),
    email_service: EmailJSService = Depends(get_emailjs_service),
) -> RegisterInitiateResponse:
    try:
        return await service.initiate_citizen_registration(payload, email_service=email_service)
    except DuplicateUserEmailError as exc:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc)) from exc
    except RegistrationOtpError as exc:
        raise HTTPException(status_code=exc.status_code, detail=str(exc)) from exc


@router.post(
    "/register/verify",
    response_model=AuthResponse,
    summary="Verify 6-digit registration OTP and activate citizen account",
)
@limiter.limit("10/minute")
async def verify_citizen_registration_otp(
    request: Request,
    payload: RegisterVerifyOtpRequest,
    response: Response,
    service: AuthService = Depends(get_auth_service),
    settings: Settings = Depends(get_settings),
) -> AuthResponse:
    try:
        access_token, refresh_token, csrf_token, user = await service.verify_registration_otp(payload)
    except RegistrationOtpError as exc:
        raise HTTPException(status_code=exc.status_code, detail=str(exc)) from exc

    _set_auth_cookies(
        response,
        access_token=access_token,
        refresh_token=refresh_token,
        csrf_token=csrf_token,
        settings=settings,
    )
    return AuthResponse(user=user)


@router.post(
    "/register/resend",
    response_model=RegisterResendOtpResponse,
    summary="Resend citizen registration OTP with cooldown and limit enforcement",
)
@limiter.limit("10/minute")
async def resend_citizen_registration_otp(
    request: Request,
    payload: RegisterResendOtpRequest,
    service: AuthService = Depends(get_auth_service),
    email_service: EmailJSService = Depends(get_emailjs_service),
) -> RegisterResendOtpResponse:
    try:
        return await service.resend_registration_otp(payload, email_service=email_service)
    except RegistrationOtpError as exc:
        raise HTTPException(status_code=exc.status_code, detail=str(exc)) from exc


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


@router.post(
    "/forgot-password",
    response_model=ForgotPasswordResponse,
    status_code=status.HTTP_200_OK,
    summary="Request a password reset email",
)
@limiter.limit("10/minute")
async def forgot_password(
    payload: ForgotPasswordRequest,
    request: Request,
    service: AuthService = Depends(get_auth_service),
    email_service: EmailJSService = Depends(get_emailjs_service),
) -> ForgotPasswordResponse:
    """Send a password-reset email for active accounts without revealing email existence."""
    client_ip = request.client.host if request.client else "unknown"
    try:
        await service.request_password_reset(
            email=payload.email,
            client_ip=client_ip,
            email_service=email_service,
        )
    except RateLimitExceededError as exc:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=str(exc),
        ) from exc

    return ForgotPasswordResponse(
        message="If an active account with that email exists, a password reset link has been sent."
    )


@router.post(
    "/reset-password",
    response_model=ResetPasswordResponse,
    status_code=status.HTTP_200_OK,
    summary="Reset password using a single-use recovery token",
)
@limiter.limit("10/minute")
async def reset_password(
    request: Request,
    payload: ResetPasswordRequest,
    service: AuthService = Depends(get_auth_service),
) -> ResetPasswordResponse:
    """Validate and consume a reset token, update Argon2id password, and revoke sessions."""
    try:
        await service.reset_password(payload)
    except PasswordResetTokenError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(exc),
        ) from exc

    return ResetPasswordResponse(
        message="Your password has been reset. Please sign in with your new password."
    )
