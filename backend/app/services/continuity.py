"""Single-document SLA transitions for the authorized dispute hook and scheduler."""
from collections.abc import Awaitable, Callable
from datetime import datetime, timedelta, timezone
from typing import Any

Doc = dict[str, Any]
PolicyLookup = Callable[[Doc], Awaitable[Doc]]


def utc(value: datetime | str) -> datetime:
    if isinstance(value, str):
        value = datetime.fromisoformat(value)
    if value.tzinfo is None:
        return value.replace(tzinfo=timezone.utc)
    return value.astimezone(timezone.utc)


def windows(policy: Doc) -> tuple[int, int]:
    raw = policy.get("escalation_hours")
    if raw is None and policy["version"] in {"V1", "V2", "V3"}:
        return 24, 12
    parts = raw.split("|") if isinstance(raw, str) else raw
    if not isinstance(parts, (list, tuple)) or len(parts) != 2 or any(
        isinstance(x, bool) or not str(x).isdecimal() or int(x) <= 0 for x in parts
    ):
        raise ValueError("Expected positive supervisor and senior hours")
    return int(parts[0]), int(parts[1])


def transition(case: Doc, policy: Doc, now: datetime, reminder: timedelta) -> Doc | None:
    """Return a Mongo update. Only a server-recorded dispute counts as a reply."""
    if case["status"] in {"closed", "resolved", "rejected", "cancelled"}:
        return None
    gid = case["grievance_id"]
    stage = case.get("sla_stage", "duty")
    history = case.get("resolution_history") or []
    attempt = history[-1]["attempt_number"] if history else case.get("reopened_count", 0)
    if stage == "duty":
        due = (utc(policy["due_at"]) if policy.get("due_at") else
               utc(case["submission_date"]) + timedelta(days=policy["sla_days"]))
    else:
        due = utc(case["sla_stage_due_at"])
    previous = case.get("assigned_staff_user_id") or policy.get("assignee")
    changes: Doc = {"updated_at": now}
    notices = []
    next_due = due
    target = stage
    owner = previous
    triggers = case.get("sla_triggers", [])

    def notify(kind: str, recipient: str) -> None:
        notices.append({"idempotency_key": f"mock:{key}:{kind}", "kind": kind,
                        "recipient": recipient, "status": "mock_recorded", "at": now})

    if case["status"] == "pending_citizen_confirmation":
        proposed = utc(case["resolution_proposed_at"])
        urgent = any(str(case.get(k, "")).lower() in {"urgent", "critical", "high", "emergency"}
                     for k in ("priority", "priority_band", "urgency", "severity"))
        if now < min(proposed + reminder, due):
            return None
        key = f"{gid}:silence:{attempt}:{proposed.isoformat()}"
        reason = "reply_missing"
        if key not in triggers:
            notify("citizen_reminder", case["submitted_by_user_id"])
        elif (urgent or now >= due) and not case.get("human_attention_required"):
            key += ":urgent"
            reason = "urgent_reply_missing"
        else:
            return None
        if urgent or now >= due:
            changes["human_attention_required"] = True
            notify("urgent_review", previous or "human_review")
    else:
        dispute = f"{gid}:dispute:{attempt}"
        if case.get("citizen_confirmation_status") == "disputed" and dispute not in triggers:
            key, reason = dispute, "citizen_disputed_resolution"
        elif now >= due and stage != "intervention":
            key, reason = f"{gid}:timeout:{stage}:{due.isoformat()}", "deadline_missed"
        else:
            return None
        supervisor, senior = windows(policy)
        target = {"duty": "supervisor", "supervisor": "senior",
                  "senior": "intervention", "intervention": "intervention"}[stage]
        changes.update(status="escalated", sla_stage=target, escalation_reason=reason)
        if target == "intervention":
            changes["human_attention_required"] = True
            notify("human_intervention", "human_review")
        else:
            hours = supervisor if target == "supervisor" else senior
            next_due = now + timedelta(hours=hours)
            owner = policy["owners"][target]
            if not owner or owner == previous:
                raise ValueError("Missing distinct authorized SLA owner")
            changes.update(assigned_staff_user_id=owner, sla_stage_due_at=next_due)
            notify("owner_assigned", owner)
    if key in triggers:
        return None
    event = {"trigger": key, "at": now, "reason": reason, "version": policy["version"],
             "from": stage, "to": target, "previous_owner": previous, "owner": owner,
             "previous_due_at": due, "due_at": next_due}
    return {"$set": changes, "$inc": {"sla_revision": 1},
            "$push": {"sla_history": event, "sla_triggers": key,
                      "sla_notifications": {"$each": notices}}}


class Continuity:
    def __init__(self, database: Any, lookup: PolicyLookup, clock: Callable[[], datetime],
                 reminder_hours: int = 24):
        if reminder_hours <= 0:
            raise ValueError("Reminder interval must be positive")
        self.cases = database["grievances"]
        self.audit = database["audit_logs"]
        self.lookup = lookup
        self.clock = clock
        self.reminder = timedelta(hours=reminder_hours)

    async def project(self, case: Doc) -> None:
        # Replay after interruption. Mongo's unique _id makes projection idempotent.
        for event in case.get("sla_history", []):
            gid = case["grievance_id"]
            eid = "SLA:" + event["trigger"]
            row = {"event_id": eid, "event_type": "SLA_" + event["reason"].upper(),
                   "actor_type": "system", "entity_type": "grievance", "entity_id": gid,
                   "grievance_id": gid, "timestamp": event["at"],
                   "policy_rule_id": "continuity:" + event["version"],
                   "reasoning_summary": f"{event['reason']} → {event['to']}",
                   "metadata": {"outcome": event["to"], "reason": event["reason"]}}
            await self.audit.update_one({"_id": eid}, {"$setOnInsert": row}, upsert=True)

    async def process(self, case: Doc) -> bool:
        policy = await self.lookup(case)
        if case.get("policy_version") and case["policy_version"] != policy["version"]:
            await self.project(case)
            return False
        update = transition(case, policy, utc(self.clock()), self.reminder)
        if not update:
            await self.project(case)
            return False
        # Concurrent ticks, replies, assignments and policy updates invalidate stale reads.
        guard = {k: case.get(k) for k in ("grievance_id", "status", "updated_at",
                 "sla_revision", "policy_version", "assigned_staff_user_id", "disputed_at",
                 "resolution_proposed_at", "citizen_confirmation_status")}
        guard["sla_triggers"] = {"$ne": update["$push"]["sla_triggers"]}
        result = await self.cases.update_one(guard, update)
        if not result.modified_count:
            return False
        await self.project({**case, "sla_history": [*case.get("sla_history", []), update["$push"]["sla_history"]]})
        return True
