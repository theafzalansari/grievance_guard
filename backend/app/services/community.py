"""Advisory field observations for the latest proposed fix on a linked incident."""
import hashlib
from datetime import datetime, timezone
from typing import Literal

from fastapi import HTTPException
from pydantic import BaseModel, Field
from pymongo.errors import DuplicateKeyError

from app.database.grievance_repository import GrievanceRepository
from app.services.identity import protected


class Observation(BaseModel):
    round_id: str = Field(pattern="^[a-f0-9]{64}$")
    result: Literal["fixed", "persists"]


def eligible(row):
    return (row.get("is_sensitive") is False and row.get("identity_hiding_required") is False
            and not protected(row) and not row.get("privacy_uncertain")
            and not row.get("file_independently") and row.get("submitted_by_user_id"))


async def verify(db, gid, citizen_id=None, observation=None):
    """Staff callers must authorize the case before requesting aggregate counts."""
    cases = db["grievances"]
    fields = dict.fromkeys(("category_id", "grievance_id", "submitted_by_user_id", "status",
                            "is_sensitive", "identity_hiding_required", "identity_protected",
                            "privacy_uncertain", "file_independently", "resolution_proposed_at",
                            "created_at"), 1)
    query = {"grievance_id": gid}
    if citizen_id is not None:
        query["submitted_by_user_id"] = citizen_id
    own = await cases.find_one(query, fields)
    if not own:
        raise HTTPException(404, "Case unavailable")

    def unavailable():
        if observation:
            raise HTTPException(409, "Verification unavailable. Refresh the case.")
        return {"available": False}

    if not eligible(own) or not own.get("category_id"):
        return unavailable()
    groups = await db["incident_clusters"].find(
        {"grievance_ids": gid, "status": {"$in": ["active", "monitoring"]}},
        {"grievance_ids": 1, "cluster_id": 1, "category_id": 1}
    ).limit(2).to_list(length=2)
    if len(groups) != 1 or groups[0].get("category_id") != own["category_id"]:
        return unavailable()
    group = groups[0]
    if not await GrievanceRepository(db).category_allows_matching(own["category_id"]):
        return unavailable()
    members = await cases.find({"grievance_id": {"$in": group["grievance_ids"]},
                                "category_id": own["category_id"]}, fields).to_list(length=None)
    members = [m for m in members if eligible(m)]
    proposals = [m for m in members if m.get("status") == "pending_citizen_confirmation"
                 and m.get("resolution_proposed_at")]
    if not proposals:
        return unavailable()
    proposal = max(proposals, key=lambda m: (m["resolution_proposed_at"], m["grievance_id"]))
    at = proposal["resolution_proposed_at"]
    author = proposal["submitted_by_user_id"]
    peers = {m["submitted_by_user_id"] for m in members if m.get("created_at")
             and m["created_at"] <= at and m["submitted_by_user_id"] != author}
    if not peers:
        return unavailable()
    key = f"{group['cluster_id']}:{proposal['grievance_id']}:{at.isoformat()}"
    rid = hashlib.sha256(key.encode()).hexdigest()
    votes = db["community_observations"]
    if observation:
        if citizen_id not in peers:
            raise HTTPException(403, "Only other existing reporters can verify a fix.")
        if observation.round_id != rid:
            raise HTTPException(409, "The proposal changed. Refresh before verifying.")
        try:
            await votes.insert_one({"_id": {"round": rid, "user": citizen_id}, "round_id": rid,
                                    "result": observation.result, "at": datetime.now(timezone.utc)})
        except DuplicateKeyError:
            raise HTTPException(409, "Already verified. Refresh to see results.") from None
    rows = await votes.find({"round_id": rid}, {"result": 1, "_id": 1}).to_list(length=None)
    results = {r["_id"]["user"]: r["result"] for r in rows if r["_id"]["user"] in peers}
    return {"available": True, "round_id": rid, "proposed_at": at,
            "fixed": list(results.values()).count("fixed"),
            "persists": list(results.values()).count("persists"),
            "can_vote": citizen_id in peers and citizen_id not in results,
            "mine": results.get(citizen_id)}
