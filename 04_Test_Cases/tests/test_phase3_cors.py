"""Credentialed browser preflight for both citizen submission transports."""
import pytest
from fastapi.testclient import TestClient

from app.core.config import get_settings
from app.main import app


@pytest.mark.parametrize("suffix", ["", "/with-evidence"])
def test_submission_preflight(suffix):
    origin = get_settings().cors_origin_list[0]
    response = TestClient(app).options(
        "/api/v1/grievances" + suffix,
        headers={
            "Origin": origin,
            "Access-Control-Request-Method": "POST",
            "Access-Control-Request-Headers": "content-type,idempotency-key,x-csrf-token",
        },
    )
    assert response.status_code == 200
    assert response.headers["access-control-allow-origin"] == origin
    assert response.headers["access-control-allow-credentials"] == "true"
    allowed = response.headers["access-control-allow-headers"].lower()
    assert {"content-type", "idempotency-key", "x-csrf-token"} <= {
        header.strip() for header in allowed.split(",")
    }
