"""Storage configuration, private access and failure regressions using synthetic inputs."""

import json

import httpx
import pytest
from fastapi.testclient import TestClient

from app.api.health import _build_health_payload
from app.core.config import Settings
from app.main import app
from app.services.evidence_storage_service import EvidenceStorageService
from test_evidence_storage import _make_user, _make_valid_jpeg, _setup_test_context
from test_grievances import _sample_payload


@pytest.mark.parametrize(
    "override, ready",
    [
        ({"supabase_storage_enabled": False}, False),
        ({"supabase_url": None}, False),
        ({"supabase_secret_key": None}, False),
        ({"supabase_url": "   "}, False),
        ({"supabase_secret_key": "   "}, False),
        ({"supabase_storage_bucket": "   "}, False),
        ({"supabase_secret_key": "sb_publishable_synthetic"}, False),
        ({}, True),
    ],
)
def test_health_matches_storage_configuration(override, ready):
    options = {
        "supabase_storage_enabled": True,
        "supabase_url": "https://storage.invalid",
        "supabase_secret_key": "sb_secret_synthetic",
        "supabase_storage_bucket": "grievance-evidence",
        **override,
    }
    settings = Settings(_env_file=None, **options)
    health = _build_health_payload(settings)
    assert health.evidence_storage_enabled is ready
    assert EvidenceStorageService(settings=settings).is_enabled is ready
    assert "synthetic" not in health.model_dump_json()


def test_disabled_storage_rejects_files_but_accepts_text():
    previous = app.dependency_overrides.copy()
    try:
        db, _, storage, active, _, _ = _setup_test_context(supabase_enabled=False)
        active["user"] = _make_user(user_id="synthetic", role="citizen")
        client = TestClient(app)
        payload = _sample_payload(category_id="C001", department_id="D001")
        result = client.post(
            "/api/v1/grievances/with-evidence",
            data={"payload_json": json.dumps(payload)},
            files={"images": ("issue.jpg", _make_valid_jpeg(), "image/jpeg")},
        )
        assert result.status_code == 503
        assert not db["grievances"]._docs and not storage.objects
        assert client.post("/api/v1/grievances", json=payload).status_code == 201
    finally:
        app.dependency_overrides.clear()
        app.dependency_overrides.update(previous)


@pytest.mark.parametrize("failure", [403, 404, "timeout"])
def test_private_upload_error_leaves_no_ticket_or_partial_object(monkeypatch, caplog, failure):
    previous = app.dependency_overrides.copy()
    try:
        db, _, storage, active, _, _ = _setup_test_context()
        active["user"] = _make_user(user_id="synthetic", role="citizen")
        post = httpx.AsyncClient.post
        calls = []

        async def fail_second(client, url, **kwargs):
            if "/storage/v1/object/" in str(url):
                assert "/object/grievance-evidence/complaints/" in str(url)
                assert kwargs["headers"]["x-upsert"] == "false"
                calls.append(url)
                if len(calls) == 2:
                    if failure == "timeout":
                        raise httpx.ReadTimeout("synthetic provider detail")
                    return httpx.Response(failure, json={"message": "synthetic provider detail"})
            return await post(client, url, **kwargs)

        monkeypatch.setattr(httpx.AsyncClient, "post", fail_second)
        payload = _sample_payload(category_id="C001", department_id="D001")
        result = TestClient(app).post(
            "/api/v1/grievances/with-evidence",
            data={"payload_json": json.dumps(payload)},
            files=[("images", ("issue.jpg", _make_valid_jpeg(data), "image/jpeg"))
                   for data in (b"first", b"second")],
        )
        assert result.status_code == 503
        assert len(calls) == 2 and len(storage.deleted_paths) == 1
        assert not storage.objects and not db["grievances"]._docs
        assert "synthetic provider detail" not in result.text + caplog.text
        assert "sb_secret_mock_only" not in result.text + caplog.text
    finally:
        app.dependency_overrides.clear()
        app.dependency_overrides.update(previous)
