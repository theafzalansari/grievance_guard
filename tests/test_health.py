"""Health and readiness endpoint tests for GrievanceGuard API."""

import sys
from pathlib import Path

from fastapi.testclient import TestClient

BACKEND_DIR = Path(__file__).resolve().parents[1] / "backend"
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.main import app  # noqa: E402

client = TestClient(app)


def test_root_health_check() -> None:
    """GET /health should return 200 OK with service metadata and database status."""
    response = client.get("/health")
    assert response.status_code == 200
    payload = response.json()
    assert payload["status"] == "ok"
    assert payload["service"] == "GrievanceGuard API"
    assert "version" in payload
    assert "environment" in payload
    assert "timestamp" in payload
    assert "database" in payload
    assert payload["database"]["connected"] is False
    assert payload["database"]["status"] == "disconnected"


def test_v1_health_check() -> None:
    """GET /api/v1/health should return 200 OK with service metadata and database status."""
    response = client.get("/api/v1/health")
    assert response.status_code == 200
    payload = response.json()
    assert payload["status"] == "ok"
    assert payload["service"] == "GrievanceGuard API"
    assert payload["database"]["status"] == "disconnected"


def test_readiness_check_returns_503_when_db_disconnected() -> None:
    """GET /api/v1/health/ready should return 503 when MongoDB is not connected."""
    response = client.get("/api/v1/health/ready")
    assert response.status_code == 503
