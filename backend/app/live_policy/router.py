"""Mount under the shared API prefix during central integration."""
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, UploadFile

from app.api.auth_deps import require_admin
from app.database.client import get_database

from .engine import Case, Decision, evaluate
from .gates import GateResult, resolution_gate
from .snapshot import FILES, PolicyError
from .store import PolicyConflict, PolicyStore

router = APIRouter(prefix="/live-policy", tags=["Live policy"])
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
    contents = {}
    for upload in files:
        name = upload.filename
        if name not in FILES or name in contents:
            raise HTTPException(422, "Supply each of the four configuration CSVs exactly once")
        contents[name] = await upload.read(MAX_FILE_BYTES + 1)
        if len(contents[name]) > MAX_FILE_BYTES:
            raise HTTPException(413, "Policy CSV too large")
    try:
        return await PolicyStore(database).activate(version, contents)
    except PolicyError as exc:
        raise HTTPException(422, str(exc)) from exc
    except PolicyConflict as exc:
        raise HTTPException(409, str(exc)) from exc

@router.get("/cases/{reference}/gates", response_model=GateResult, dependencies=[Depends(require_admin)])
async def inspect_gates(reference: str, database=Depends(get_database)):
    """Read-only diagnostic. Only the integrating workflow can supply verified approvals."""
    record = await database["grievances"].find_one({"grievance_id": reference})
    if record is None:
        raise HTTPException(404, "Unknown grievance")
    policy = await PolicyStore(database).active()
    try:
        return resolution_gate(policy, record)
    except PolicyError as exc:
        raise HTTPException(422, str(exc)) from exc
