"""Shared pytest configuration for GrievanceGuard test suite."""

from __future__ import annotations

import sys
from pathlib import Path

import pytest

BACKEND_DIR = Path(__file__).resolve().parents[1] / "backend"
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.core.config import get_settings  # noqa: E402
from app.database.client import db_manager  # noqa: E402


def pytest_configure(config: pytest.Config) -> None:
    config.addinivalue_line(
        "markers",
        "enforce_auth: enforce authentication on officer routes for Phase 10 security tests",
    )


@pytest.fixture(autouse=True)
def _legacy_open_officer_routes_unless_marked(request: pytest.FixtureRequest, monkeypatch: pytest.MonkeyPatch):
    """Allow pre-Phase-10 tests to exercise officer endpoints without cookies unless marked enforce_auth."""
    if request.node.get_closest_marker("enforce_auth"):
        monkeypatch.setenv("AUTH_REQUIRED_FOR_OFFICER_ROUTES", "true")
    else:
        monkeypatch.setenv("AUTH_REQUIRED_FOR_OFFICER_ROUTES", "false")
    get_settings.cache_clear()
    yield
    get_settings.cache_clear()
    db_manager._client = None
    db_manager._database = None
    db_manager._uri = None
    db_manager._connected = False
    db_manager._last_error = None
