"""Mount under the shared API prefix during central integration."""
import logging
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, UploadFile

from fastapi.exceptions import RequestValidationError
from fastapi.routing import APIRoute

from app.api.auth_deps import require_admin
from app.database.client import get_database

from .engine import Case, Decision, evaluate
from .gates import GateResult, resolution_gate
from .snapshot import FILES, PolicyError
from .store import PolicyConflict, PolicyStore, ReplicaSetRequired

logger = logging.getLogger(__name__)


class PrivatePolicyRoute(APIRoute):
    """Keep rejected answers and raw validation inputs out of error responses."""

    def get_route_handler(self):
        handle = super().get_route_handler()

        async def safe_handler(request):
            try:
                return await handle(request)
            except RequestValidationError:
                raise HTTPException(422, "Invalid policy request") from None

        return safe_handler


router = APIRouter(prefix="/live-policy", tags=["Live policy"], route_class=PrivatePolicyRoute)
GATE_PROJECTION = {
    "_id": 0,
    **{key: 1 for key in (
        "category_id", "location.taluka", "broad_location_taluka", "submission_date",
        "created_at", "answers", "answers_json", "requires_human_review", "is_sensitive",
        "identity_protected", "identity_hiding_required", "auto_resolution_allowed", "live_policy_safeguards",
        "live_policy_decision.require_review", "live_policy_decision.automatic_resolution_eligible",
        "status", "attachments.id", "resolution_attachments.id", "resolution_note",
        "complaint_evidence.evidence_type", "resolution_evidence.evidence_type",
    )},
}
MAX_FILE_BYTES = 256 * 1024


@router.get("/versions", dependencies=[Depends(require_admin)])
async def versions(database=Depends(get_database)):
    state = await PolicyStore(database).state()
    return {"active": state["version"], "baseline": "V1", "history": state["history"]}


@router.post("/evaluate", response_model=Decision)
async def evaluate_case(case: Case, database=Depends(get_database)):
    policy = await PolicyStore(database).active()
    try:
        return evaluate(policy, case)
    except PolicyError as exc:
        raise HTTPException(422, str(exc)) from exc


@router.get("/categories")
async def categories(database=Depends(get_database)):
    policy = await PolicyStore(database).active()
    return {
        "version": policy.version,
        "categories": [
            {"category_id": key, "category": item.category, "subcategory": item.subcategory,
             "responsible_department_id": item.department_id,
             "responsible_department": policy.departments[item.department_id],
             "default_assignee": item.default_assignee, "sla_days": item.sla_days,
             "sensitive": item.sensitive, "identity_hiding": item.identity_hiding,
             "default_priority": item.default_priority, "policy_note": None,
             "auto_resolution_allowed": item.auto_resolution_allowed}
            for key, item in policy.categories.items()
        ],
    }


@router.get("/questions/{category_id}")
async def questions(category_id: str, database=Depends(get_database)):
    policy = await PolicyStore(database).active()
    category = policy.categories.get(category_id)
    if category is None:
        raise HTTPException(404, "Unknown category")
    return {
        "version": policy.version,
        "questions": [policy.questions[key] for key in category.required_fields],
    }


@router.post("/{version}/activate", dependencies=[Depends(require_admin)])
async def activate(version: Literal["V2", "V3", "V4"], files: list[UploadFile], database=Depends(get_database)):
    return await _validate_update(files, version, PolicyStore(database).activate)


@router.post("/{version}/preview", dependencies=[Depends(require_admin)])
async def preview(version: Literal["V2", "V3", "V4"], files: list[UploadFile], database=Depends(get_database)):
    return await _validate_update(files, version, PolicyStore(database).preview)


async def _validate_update(files, version, operation):
    contents = {}
    for upload in files:
        name = upload.filename
        if name not in FILES or name in contents:
            raise HTTPException(422, "Supply each of the four configuration CSVs exactly once")
        contents[name] = await upload.read(MAX_FILE_BYTES + 1)
        if len(contents[name]) > MAX_FILE_BYTES:
            raise HTTPException(413, "Policy CSV too large")
    try:
        return await operation(version, contents)
    except PolicyError as exc:
        raise HTTPException(422, str(exc)) from exc
    except ReplicaSetRequired as exc:
        raise HTTPException(503, str(exc)) from exc
    except PolicyConflict as exc:
        raise HTTPException(409, str(exc)) from exc

@router.get("/cases/{reference}/gates", response_model=GateResult, dependencies=[Depends(require_admin)])
async def inspect_gates(reference: str, database=Depends(get_database)):
    """Read-only diagnostic. Only the integrating workflow can supply verified approvals."""
    record = await database["grievances"].find_one({"grievance_id": reference}, projection=GATE_PROJECTION)
    if record is None:
        raise HTTPException(404, "Unknown grievance")
    policy = await PolicyStore(database).active()
    try:
        result = resolution_gate(policy, record)
        logger.info(
            "policy_gate_check version=%s review=%s protected=%s blocker_count=%d",
            policy.version, result.policy.require_review, result.policy.identity_hiding, len(result.blockers),
        )
        return result
    except PolicyError as exc:
        raise HTTPException(422, str(exc)) from exc
