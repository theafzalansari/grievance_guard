"""Pydantic schemas for authentication, user profiles, and admin provisioning."""

from __future__ import annotations

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

UserRole = Literal["citizen", "officer", "department_user", "admin"]
PortalType = Literal["citizen", "staff", "admin"]


def normalize_email(email: str) -> str:
    return email.strip().lower()


class RegisterRequest(BaseModel):
    """Public citizen registration payload (role is always enforced as 'citizen')."""

    model_config = ConfigDict(extra="forbid")

    full_name: str = Field(..., min_length=2, max_length=120)
    email: str = Field(..., min_length=5, max_length=254)
    password: str = Field(..., min_length=8, max_length=128)
    phone: str | None = Field(default=None, max_length=32)

    @field_validator("full_name")
    @classmethod
    def clean_name(cls, v: str) -> str:
        cleaned = v.strip()
        if len(cleaned) < 2:
            raise ValueError("Full name must be at least 2 characters.")
        return cleaned

    @field_validator("email")
    @classmethod
    def validate_email(cls, v: str) -> str:
        cleaned = normalize_email(v)
        if "@" not in cleaned or "." not in cleaned.split("@", 1)[-1]:
            raise ValueError("Please provide a valid email address.")
        return cleaned

    @field_validator("phone")
    @classmethod
    def clean_phone(cls, v: str | None) -> str | None:
        if v is None:
            return None
        cleaned = v.strip()
        return cleaned or None


class LoginRequest(BaseModel):
    """Email and password login payload."""

    model_config = ConfigDict(extra="forbid")

    email: str = Field(..., min_length=5, max_length=254)
    password: str = Field(..., min_length=1, max_length=128)
    portal: PortalType | None = None

    @field_validator("email")
    @classmethod
    def clean_email(cls, v: str) -> str:
        return normalize_email(v)


class UserPublicResponse(BaseModel):
    """Safe user profile representation (never exposes password hashes or secrets)."""

    user_id: str
    full_name: str
    email: str
    phone: str | None = None
    role: UserRole
    department_id: str | None = None
    department_name: str | None = None
    is_active: bool
    created_at: datetime
    updated_at: datetime


class AuthResponse(BaseModel):
    """Authentication response returning the verified user profile."""

    authenticated: bool = True
    user: UserPublicResponse


class UpdateProfileRequest(BaseModel):
    """Permitted self-service profile update fields (never role or department_id)."""

    model_config = ConfigDict(extra="forbid")

    full_name: str | None = Field(default=None, min_length=2, max_length=120)
    phone: str | None = Field(default=None, max_length=32)

    @field_validator("full_name")
    @classmethod
    def clean_name(cls, v: str | None) -> str | None:
        if v is None:
            return None
        cleaned = v.strip()
        if len(cleaned) < 2:
            raise ValueError("Full name must be at least 2 characters.")
        return cleaned


class AdminCreateUserRequest(BaseModel):
    """Admin-only user provisioning payload."""

    model_config = ConfigDict(extra="forbid")

    full_name: str = Field(..., min_length=2, max_length=120)
    email: str = Field(..., min_length=5, max_length=254)
    password: str = Field(..., min_length=8, max_length=128)
    role: UserRole
    department_id: str | None = Field(default=None, max_length=32)
    phone: str | None = Field(default=None, max_length=32)
    is_active: bool = True

    @field_validator("full_name")
    @classmethod
    def clean_name(cls, v: str) -> str:
        cleaned = v.strip()
        if len(cleaned) < 2:
            raise ValueError("Full name must be at least 2 characters.")
        return cleaned

    @field_validator("email")
    @classmethod
    def validate_email(cls, v: str) -> str:
        cleaned = normalize_email(v)
        if "@" not in cleaned or "." not in cleaned.split("@", 1)[-1]:
            raise ValueError("Please provide a valid email address.")
        return cleaned

    @field_validator("department_id", "phone")
    @classmethod
    def clean_optional(cls, v: str | None) -> str | None:
        if v is None:
            return None
        cleaned = v.strip()
        return cleaned or None


class AdminUpdateUserRequest(BaseModel):
    """Admin-only account management update payload."""

    model_config = ConfigDict(extra="forbid")

    full_name: str | None = Field(default=None, min_length=2, max_length=120)
    role: UserRole | None = None
    department_id: str | None = Field(default=None, max_length=32)
    is_active: bool | None = None


class AdminUserListResponse(BaseModel):
    """Paginated admin user list response."""

    items: list[UserPublicResponse]
    total: int
    page: int
    page_size: int
    total_pages: int


class ForgotPasswordRequest(BaseModel):
    """Password recovery initiation payload."""

    model_config = ConfigDict(extra="forbid")

    email: str = Field(..., min_length=5, max_length=254)

    @field_validator("email")
    @classmethod
    def validate_email(cls, v: str) -> str:
        cleaned = normalize_email(v)
        if "@" not in cleaned or "." not in cleaned.split("@", 1)[-1]:
            raise ValueError("Please provide a valid email address.")
        return cleaned


class ForgotPasswordResponse(BaseModel):
    """Generic non-enumerating password recovery response."""

    message: str


class ResetPasswordRequest(BaseModel):
    """Password reset completion payload."""

    model_config = ConfigDict(extra="forbid")

    token: str = Field(..., min_length=16, max_length=256)
    new_password: str = Field(..., min_length=8, max_length=128)

    @field_validator("token")
    @classmethod
    def clean_token(cls, v: str) -> str:
        cleaned = v.strip()
        if len(cleaned) < 16:
            raise ValueError("Reset token is invalid.")
        return cleaned

    @field_validator("new_password")
    @classmethod
    def validate_password_strength(cls, v: str) -> str:
        if not any(ch.isalpha() for ch in v) or not any(ch.isdigit() for ch in v):
            raise ValueError("Password must be at least 8 characters and include a letter and a number.")
        return v


class ResetPasswordResponse(BaseModel):
    """Password reset confirmation response."""

    message: str


class RegisterInitiateResponse(BaseModel):
    """Response after initiating citizen registration and generating an OTP."""

    status: Literal["otp_required"] = "otp_required"
    email: str
    expires_in_seconds: int
    resend_cooldown_seconds: int
    message: str


class RegisterVerifyOtpRequest(BaseModel):
    """Payload to verify a 6-digit citizen registration OTP."""

    model_config = ConfigDict(extra="forbid")

    email: str = Field(..., min_length=5, max_length=254)
    otp: str = Field(..., min_length=6, max_length=6, pattern=r"^\d{6}$")

    @field_validator("email")
    @classmethod
    def validate_email(cls, v: str) -> str:
        cleaned = normalize_email(v)
        if "@" not in cleaned or "." not in cleaned.split("@", 1)[-1]:
            raise ValueError("Please provide a valid email address.")
        return cleaned


class RegisterResendOtpRequest(BaseModel):
    """Payload to resend a citizen registration OTP."""

    model_config = ConfigDict(extra="forbid")

    email: str = Field(..., min_length=5, max_length=254)

    @field_validator("email")
    @classmethod
    def validate_email(cls, v: str) -> str:
        cleaned = normalize_email(v)
        if "@" not in cleaned or "." not in cleaned.split("@", 1)[-1]:
            raise ValueError("Please provide a valid email address.")
        return cleaned


class RegisterResendOtpResponse(BaseModel):
    """Response after resending a registration OTP."""

    email: str
    expires_in_seconds: int
    resend_cooldown_seconds: int
    resends_remaining: int
    message: str
