"""Shared slowapi rate limiter wired into the FastAPI application."""

from __future__ import annotations

import sys

from slowapi import Limiter
from slowapi.util import get_remote_address

from app.core.config import get_settings


def rate_limit_enabled_by_default() -> bool:
    """Return whether request rate limiting should be active by default.

    Rate limiting is always disabled while running under pytest so the existing
    suite does not flake with HTTP 429 responses. Dedicated tests can re-enable
    it by setting ``limiter.enabled = True`` for the duration of the test.
    """
    if "pytest" in sys.modules:
        return False
    return get_settings().rate_limit_enabled


limiter = Limiter(
    key_func=get_remote_address,
    enabled=rate_limit_enabled_by_default(),
    headers_enabled=False,
)
