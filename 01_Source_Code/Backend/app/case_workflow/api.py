"""Linked tasks stored atomically on the parent grievance."""
from datetime import datetime, timezone
from typing import Any, Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field, AwareDatetime, ValidationError
from app.api.auth_deps import require_roles
from app.database.client import get_database
from app.schemas.auth import UserPublicResponse
from app.case_workflow.engine import Task, Workflow
from app.services.community import verify

router = APIRouter(prefix="/case-workflows", tags=["Linked tasks"])
staff = require_roles("officer", "admin", "department_user")
SENIOR = "Senior officer"


class Spec(BaseModel):
    name: str = Field(pattern=r"^[A-Za-z0-9][A-Za-z0-9 _-]{0,49}$")
    owner: str = Field(min_length=1, max_length=32)
    deadline: AwareDatetime
    depends_on: list[str] = Field(default_factory=list, max_length=20)


class Change(BaseModel):
    revision: int = Field(ge=0)
    action: Literal["create", "transfer", "complete", "resume"]
    tasks: list[Spec] = Field(default_factory=list, max_length=20)
    key: str = ""
    target: str = ""


async def load(db, gid, user):
    doc = await db["grievances"].find_one({"grievance_id": gid}, {
        "workflow": 1, "workflow_revision": 1, "department_id": 1, "status": 1,
        "is_sensitive": 1, "identity_hiding_required": 1, "identity_protected": 1, "privacy_uncertain": 1,
    })
    if not doc:
        raise HTTPException(404, "Case unavailable")
    flow = Workflow.model_validate(doc["workflow"]) if doc.get("workflow") else None
    scope = user.department_id if user.role != "admin" else None
    if (user.role == "department_user" and not scope) or (scope and
            scope != doc.get("department_id") and
            (doc.get("is_sensitive") or doc.get("identity_hiding_required") or doc.get("identity_protected")
             or doc.get("privacy_uncertain") or not flow
             or not any(t.owner == scope for t in flow.tasks.values()))):
        raise HTTPException(403, "Outside department scope")
    return doc, flow, scope


def view(flow, revision):
    return {"revision": revision, "tasks": [
        {"key": key, "owner": t.owner, "deadline": t.deadline,
         "required": t.required, "status": flow.status(key), "blocked_by": flow.blockers(key),
         "history": t.transfers, **flow.impact(key)} for key, t in flow.tasks.items()
    ] if flow else []}


@router.get("/{gid}")
async def read(gid: str, user: UserPublicResponse = Depends(staff), db: Any = Depends(get_database)):
    doc, flow, _ = await load(db, gid, user)
    return view(flow, doc.get("workflow_revision", 0))


@router.get("/{gid}/community")
async def community(gid: str, user: UserPublicResponse = Depends(staff), db: Any = Depends(get_database)):
    await load(db, gid, user)
    return await verify(db, gid)


@router.post("/{gid}")
async def change(gid: str, cmd: Change, user: UserPublicResponse = Depends(staff),
                 db: Any = Depends(get_database)):
    doc, flow, scope = await load(db, gid, user)
    now = datetime.now(timezone.utc)
    if doc.get("status") in {"closed", "resolved", "pending_citizen_confirmation"}:
        raise HTTPException(409, "Case is not open")
    if cmd.revision != doc.get("workflow_revision", 0):
        raise HTTPException(409, "Refresh the case before retrying")
    if cmd.action == "create":
        if flow or not cmd.tasks or len({s.name for s in cmd.tasks}) != len(cmd.tasks):
            raise HTTPException(409, "Provide one new plan with unique task names")
        if user.role == "department_user":
            raise HTTPException(403, "Officer approval required")
        for owner in {s.owner for s in cmd.tasks}:
            if not await db["department_directory"].find_one({"department_id": owner}):
                raise HTTPException(422, "Unknown department")
        try:
            flow = Workflow(grievance_id=gid, tasks={
                s.name: Task(owner=s.owner, deadline=s.deadline, depends_on=s.depends_on)
                for s in cmd.tasks})
        except ValidationError:
            raise HTTPException(422, "Check missing or circular prerequisites") from None
    else:
        if not flow or cmd.key not in flow.tasks:
            raise HTTPException(404, "Unknown task")
        task = flow.tasks[cmd.key]
        if scope and scope != task.owner:
            raise HTTPException(403, "Only the assigned department may update")
        try:
            if cmd.action == "complete":
                flow = flow.advance(cmd.key, task.owner, complete=True)
            elif cmd.action == "resume":
                if user.role != "admin" or task.state != "review":
                    raise HTTPException(403, "Senior review required")
                task.state = "open"
            else:
                if not await db["department_directory"].find_one({"department_id": cmd.target}):
                    raise HTTPException(422, "Unknown department")
                flow = flow.transfer(cmd.key, task.owner, cmd.target, SENIOR, now)
        except ValueError as exc:
            raise HTTPException(409, str(exc)) from None
    revision = cmd.revision + 1
    event = {"kind": cmd.action, "task": cmd.key, "at": now, "actor": user.user_id}
    values = {"workflow": flow.model_dump(mode="json"), "workflow_revision": revision, "workflow_pending": not flow.required_complete(),
              "workflow_review": any(t.state == "review" for t in flow.tasks.values())}
    if cmd.action == "transfer" and flow.status(cmd.key) == "review":
        event["kind"] = "senior_review_required"
    result = await db["grievances"].update_one(
        {"grievance_id": gid, "workflow_revision": doc.get("workflow_revision"),
         "status": doc["status"], "department_id": doc.get("department_id")},
        {"$set": values, "$push": {"workflow_events": event}})
    if not result.matched_count:
        raise HTTPException(409, "Another officer updated the case. Refresh first.")
    return view(flow, revision)


@router.get("/alerts/senior")
async def alerts(user: UserPublicResponse = Depends(require_roles("admin")),
                 db: Any = Depends(get_database)):
    cursor = db["grievances"].find({"workflow_review": True}, {"grievance_id": 1, "_id": 0})
    return [row["grievance_id"] async for row in cursor.limit(100)]
