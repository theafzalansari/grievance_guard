"""Exercise the real routes with an isolated repository and no providers."""
from datetime import datetime, timezone

import pytest
from httpx import ASGITransport, AsyncClient

from app.api.auth_deps import get_optional_current_user
from app.copilot.pii import sanitize_grievance_for_llm
from app.database.audit_repository import AuditRepository
from app.database.client import get_database
from app.main import app
from app.schemas.auth import UserPublicResponse
from app.services.identity import operational_title
from app.services.notification_service import _to_admin_monitoring_item
from app.services.webhook_service import sanitize_webhook_payload
from test_grievances import _sample_payload
from test_phase10_auth_rbac import _build_auth_db


@pytest.mark.anyio
@pytest.mark.parametrize("opt_in,sensitive", [(False, False), (True, False), (False, True)])
async def test_visibility(monkeypatch, opt_in, sensitive):
    db = _build_auth_db()
    category = next(c for c in db["grievance_categories"]._docs if c["category_id"] == "C003")
    category["sensitive"] = sensitive
    now = datetime.now(timezone.utc)
    owner = UserPublicResponse(user_id="private-owner", full_name="Example Citizen",
                               email="me@example.org", role="citizen", is_active=True,
                               created_at=now, updated_at=now)
    viewer = owner
    monkeypatch.setitem(app.dependency_overrides, get_database, lambda: db)
    monkeypatch.setitem(app.dependency_overrides, get_optional_current_user, lambda: viewer)
    url = "/api/v1/grievances"
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://testserver") as client:
        response = await client.post(url, json=_sample_payload(
            identity_protected=opt_in, identity_hiding_required=False,
            description="Example Citizen reported a leak. Contact me@example.org 9876543210"))
        assert response.status_code == 201, response.text
        gid = response.json()["grievance_id"]
        path = f"{url}/{gid}"
        doc = await db["grievances"].find_one({"grievance_id": gid})
        assert doc["submitted_by_user_id"] == owner.user_id
        assert doc["identity_protected"] == (opt_in or sensitive)
        assert (await client.get(path)).json()["submitted_by_user_id"] == owner.user_id
        if not (opt_in or sensitive):
            return
        assert doc["identity_protection_enabled_at"] and doc["identity_protection_policy_version"]
        assert doc["requires_human_review"] and not doc["auto_resolution_allowed"]
        assert operational_title(doc) != doc["title"]
        assert doc["title"] not in str(sanitize_grievance_for_llm(doc))
        for role in ("admin", "officer", "department_user"):
            viewer = owner.model_copy(update={"user_id": "staff", "role": role, "department_id": "D002"})
            result = await client.get(path)
            assert result.status_code == 200
            assert result.json()["identity_protected"]
            for secret in (owner.user_id, owner.email, owner.full_name, "9876543210"):
                assert secret not in result.text
        assert (await client.get(url)).status_code == 403
        viewer = viewer.model_copy(update={"role": "officer"})
        listing = await client.get(url, params={"category_id": "C003"})
        assert listing.status_code == 200 and gid in listing.text and owner.user_id not in listing.text
        viewer = owner.model_copy(update={"user_id": "other"})
        assert (await client.get(path)).status_code == 403
        viewer = None
        public = await client.get(path)
        assert public.status_code == 200 and doc["title"] not in public.text
        assert owner.user_id not in public.text and "Vazirabad" not in public.text
        events, _ = await AuditRepository(db).list_events(entity_id=gid)
        assert events and owner.user_id not in str(events)


def test_delivery_boundaries():
    secret = "private-owner"
    assert secret not in str(sanitize_webhook_payload({"items": [{"submitted_by_user_id": secret,
                                                                    "citizen_name": secret}]}))
    notice = dict(notification_id="N1", recipient_user_id=secret, recipient_role="citizen",
                  grievance_id="G1", event_type="GRIEVANCE_SUBMITTED", title="Submitted",
                  created_at=datetime.now(timezone.utc), email_last_error=secret)
    assert secret not in _to_admin_monitoring_item(notice).model_dump_json()
    assert notice["recipient_user_id"] == secret
