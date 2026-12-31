"""Mock routing receipts. No external delivery or physical repair claim."""
from datetime import datetime, timezone

from app.case_workflow.engine import Workflow
from app.live_policy.gates import enforce_resolution
from app.live_policy.store import PolicyStore

NOTE = "Administrative routing corrected in the demo. Please confirm the assignment."


def receipt_for(doc, policy, no_remaining_work):
    assignments = doc.get("assignment_history") or []
    if (no_remaining_work is not True or doc.get("category_id") != "C028" or not assignments
            or doc.get("trusted_intake_confidence") != "high"
            or not doc.get("submitted_by_user_id") or doc.get("resolution_history")
            or doc.get("workflow_pending") or doc.get("untrusted_action_denied")
            or doc.get("dispute_reason") or doc.get("citizen_confirmation_status") == "disputed"
            or doc.get("disputed_at") or doc.get("reopened_count")
            or doc.get("human_attention_required") or doc.get("requires_human_review") is not False
            or doc.get("is_sensitive") is not False or doc.get("identity_hiding_required") is not False
            or doc.get("auto_resolution_allowed") is not True
            or doc.get("routing_decision") == "clarification_needed"
            or doc.get("resolution_note") or doc.get("resolution_evidence")
            or doc.get("resolution_attachments")
            or (doc.get("workflow") and not Workflow.model_validate(doc["workflow"]).required_complete())):
        raise ValueError("Further review required")
    last = assignments[-1]
    # The mandatory admin reassignment reason documents this routing action only.
    # Never use a citizen narrative, an AI summary or a previous repair note.
    proof = {**doc, "resolution_note": last.get("reason")}
    decision = enforce_resolution(policy, proof, automatic=True, original_checks_passed=True).policy
    if (last.get("assigned_by_role") != "admin" or not last.get("assigned_by_user_id")
            or not last.get("previous_department_id") or last["previous_department_id"] == decision.department_id
            or not last.get("timestamp") or not last.get("new_staff_user_id")
            or last["new_staff_user_id"] != doc.get("assigned_staff_user_id")
            or last.get("new_department_id") != decision.department_id
            or doc.get("department_id") != decision.department_id):
        raise ValueError("No matching administrative reassignment")
    return dict(grievance_id=doc["grievance_id"], department_id=decision.department_id,
                staff=last["new_staff_user_id"], version=policy.version,
                assigned_at=last["timestamp"], mock=True)


async def resolve(database, gid, admin, no_remaining_work):
    async def apply(session):
        cases = database["grievances"]
        doc = await cases.find_one({"grievance_id": gid}, session=session)
        if not doc:
            raise ValueError("Case unavailable")
        if doc.get("administrative_receipt"):
            return {"status": doc["status"], "changed": False}
        policy = await PolicyStore(database).active(session)
        receipt = receipt_for(doc, policy, no_remaining_work)
        staff = await database["users"].find_one({"user_id": receipt["staff"],
            "department_id": receipt["department_id"], "is_active": True,
            "role": {"$in": ["officer", "department_user"]}}, session=session)
        if not staff:
            raise ValueError("Assignment unavailable")
        now = datetime.now(timezone.utc)
        status = "pending_citizen_confirmation"
        event_id = "ROUTING:" + gid
        attempt = dict(attempt_number=1, proposed_by_user_id="AI_SYSTEM",
                       proposed_by_name="Administrative automation", proposed_by_role="AI_SYSTEM",
                       remarks=NOTE, attachments=[], evidence=[], proposed_at=now.isoformat(), outcome="pending")
        receipt["verified_by"] = admin.user_id
        result = await cases.update_one({"_id": doc["_id"], "status": doc["status"],
            "administrative_receipt": {"$exists": False}}, {"$set": dict(
                status=status, administrative_receipt=receipt, resolution_note=NOTE,
                resolution_proposed_at=now, resolution_proposed_by_user_id="AI_SYSTEM",
                resolution_proposed_by_name="Administrative automation", updated_at=now,
                citizen_confirmation_status="pending"), "$push": {"resolution_history": attempt}}, session=session)
        if not result.modified_count:
            raise ValueError("Case changed")
        await database["audit_logs"].insert_one(dict(event_id=event_id, actor_type="AI_SYSTEM",
            event_type="ADMINISTRATIVE_ROUTING_VERIFIED", entity_type="grievance", entity_id=gid,
            grievance_id=gid, timestamp=now, policy_rule_id="C028", policy_rule_version=policy.version,
            reasoning_summary=NOTE, metadata={"mock": True, "outcome": status}), session=session)
        return {"changed": True, "status": status}

    async with database.client.start_session() as session:
        return await session.with_transaction(apply)
