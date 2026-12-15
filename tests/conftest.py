"""Shared pytest configuration keeping unit tests isolated from external Langfuse exports."""

from __future__ import annotations

import sys
from pathlib import Path
from typing import Iterator

import pytest

BACKEND_DIR = Path(__file__).resolve().parents[1] / "backend"
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.agents import observability  # noqa: E402
from app.core.config import get_settings  # noqa: E402


@pytest.fixture(autouse=True)
def _disable_live_langfuse_in_tests(monkeypatch: pytest.MonkeyPatch) -> Iterator[None]:
    """Prevent offline unit tests from exporting spans to cloud.langfuse.com."""
    monkeypatch.setenv("LANGFUSE_ENABLED", "false")
    get_settings.cache_clear()
    observability._create_langfuse_client.cache_clear()
    yield
    observability._create_langfuse_client.cache_clear()
    get_settings.cache_clear()
