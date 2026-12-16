"""Cryptographic primitives, JWT helpers, and login rate limiting for Phase 10 auth."""

from __future__ import annotations

import hashlib
import hmac
import secrets
import time
from collections import defaultdict, deque
from datetime import datetime, timedelta, timezone
from threading import Lock
from typing import Any

import jwt
from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError, VerifyMismatchError

_PASSWORD_HASHER = PasswordHasher(
    time_cost=2,
    memory_cost=65536,
    parallelism=2,
    hash_len=32,
    salt_len=16,
)

# Ephemeral per-process fallback secret used ONLY when AUTH_SECRET_KEY is not configured.
_EPHEMERAL_DEV_SECRET = secrets.token_urlsafe(48)


def resolve_auth_secret(configured_secret: str | None) -> str:
    """Return configured AUTH_SECRET_KEY or an ephemeral CSPRNG secret for local dev."""
    cleaned = (configured_secret or "").strip()
    return cleaned if cleaned else _EPHEMERAL_DEV_SECRET


def hash_password(plain_password: str) -> str:
    """Hash a plaintext password using Argon2id."""
    return _PASSWORD_HASHER.hash(plain_password)


def verify_password(plain_password: str, password_hash: str) -> bool:
    """Verify a plaintext password against an Argon2id hash."""
    if not plain_password or not password_hash:
        return False
    try:
        return _PASSWORD_HASHER.verify(password_hash, plain_password)
    except (VerifyMismatchError, VerificationError, InvalidHashError):
        return False


def generate_refresh_token() -> str:
    """Generate a cryptographically random opaque refresh token."""
    return secrets.token_urlsafe(48)


def generate_csrf_token() -> str:
    """Generate a cryptographically random CSRF token."""
    return secrets.token_urlsafe(32)


def hash_token(raw_token: str) -> str:
    """Return a deterministic SHA-256 hex digest for storing opaque tokens."""
    return hashlib.sha256(raw_token.encode("utf-8")).hexdigest()


def constant_time_equals(a: str | None, b: str | None) -> bool:
    """Compare two strings in constant time."""
    if not a or not b:
        return False
    return hmac.compare_digest(a.encode("utf-8"), b.encode("utf-8"))


def create_access_token(
    *,
    user_id: str,
    role: str,
    department_id: str | None,
    session_id: str,
    secret: str,
    ttl_seconds: int,
) -> str:
    """Create a short-lived HS256 JWT access token."""
    now = datetime.now(timezone.utc)
    payload: dict[str, Any] = {
        "sub": user_id,
        "role": role,
        "department_id": department_id,
        "sid": session_id,
        "typ": "access",
        "iat": int(now.timestamp()),
        "exp": int((now + timedelta(seconds=ttl_seconds)).timestamp()),
        "jti": secrets.token_hex(12),
    }
    return jwt.encode(payload, secret, algorithm="HS256")


def decode_access_token(token: str, *, secret: str) -> dict[str, Any]:
    """Decode and validate an HS256 JWT access token."""
    payload = jwt.decode(
        token,
        secret,
        algorithms=["HS256"],
        options={"require": ["sub", "role", "sid", "typ", "exp", "iat"]},
    )
    if payload.get("typ") != "access":
        raise jwt.InvalidTokenError("Invalid token type.")
    return payload


class LoginRateLimiter:
    """Thread-safe in-memory sliding-window rate limiter for login attempts."""

    def __init__(self) -> None:
        self._attempts: dict[str, deque[float]] = defaultdict(deque)
        self._lock = Lock()

    def check_allowed(self, key: str, *, max_attempts: int, window_seconds: int) -> bool:
        """Return True if another login attempt is permitted within the window."""
        now = time.monotonic()
        cutoff = now - window_seconds
        with self._lock:
            bucket = self._attempts[key]
            while bucket and bucket[0] < cutoff:
                bucket.popleft()
            return len(bucket) < max_attempts

    def record_failure(self, key: str, *, window_seconds: int) -> None:
        """Record a failed login attempt."""
        now = time.monotonic()
        cutoff = now - window_seconds
        with self._lock:
            bucket = self._attempts[key]
            while bucket and bucket[0] < cutoff:
                bucket.popleft()
            bucket.append(now)

    def clear(self, key: str) -> None:
        """Clear failed attempts for a key after successful authentication."""
        with self._lock:
            self._attempts.pop(key, None)


login_rate_limiter = LoginRateLimiter()
