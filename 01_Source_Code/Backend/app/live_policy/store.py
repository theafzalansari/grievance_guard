"""Publish policy, version log and open-case decisions in one MongoDB transaction."""
from datetime import datetime, timedelta, timezone
from functools import lru_cache

from pymongo.errors import DuplicateKeyError, OperationFailure

from .gates import evaluate_record
from .snapshot import PolicyError, Snapshot, Version, original_policy, parse_snapshot

baseline = lru_cache(maxsize=1)(original_policy)
OPEN = {"status": {"$nin": ["closed", "resolved"]}}
INPUTS = {
    key: 1 for key in (
        "grievance_id", "category_id", "location.taluka", "broad_location_taluka",
        "submission_date", "created_at", "answers", "answers_json", "requires_human_review",
        "identity_protected", "identity_protection_enabled_at", "identity_protection_policy_version",
        "is_sensitive", "identity_hiding_required", "auto_resolution_allowed",
        "department_id", "assigned_department", "live_policy_decision", "live_policy_safeguards",
    )
}


class ReplicaSetRequired(Exception):
    pass


class PolicyConflict(Exception):
    pass


class PolicyStore:
    def __init__(self, database):
        self.database = database
        self.collection = database["live_policy"]

    async def state(self, session=None):
        return await self.collection.find_one({"_id": "active"}, **({"session": session} if session is not None else {})) or {
            "version": "V1", "history": [], "revision": 0,
        }

    async def active(self, session=None) -> Snapshot:
        state = await self.state(session)
        if state["version"] == "V1":
            return baseline()
        return Snapshot.model_validate(state["snapshot"])

    @staticmethod
    def _changes(current, version, data):
        if current["version"] == version and current["snapshot"] == data:
            return False
        if int(version[1]) != int(current["version"][1]) + 1:
            raise PolicyConflict("Expected the next policy version")
        return True

    async def preview(self, version: Version, files: dict[str, bytes]):
        policy = parse_snapshot(version, files)
        current = await self.state()
        changes = self._changes(current, version, policy.model_dump(mode="json"))
        samples = []
        count = 0
        missing = set()
        async for record, decision in self._evaluate_open(policy, None):
            count += 1
            missing.update(decision.missing_fields)
            if len(samples) < 10:
                samples.append({
                    "submitted": decision.due_date - timedelta(days=decision.sla_days),
                    "days": decision.sla_days, "due": decision.due_date,
                    "department": decision.department_id, "missing": decision.missing_fields,
                })
        return {"active": current["version"], "changed": changes, "count": count,
                "samples": samples, "missing": sorted(missing)}

    async def activate(self, version: Version, files: dict[str, bytes]):
        if version == "V1":
            raise PolicyError("V1 is the bundled baseline")
        policy = parse_snapshot(version, files)
        data = policy.model_dump(mode="json")

        async def publish(session):
            current = await self.state(session)
            if not self._changes(current, version, data):
                return {"version": version, "changed": False, "decisions": {}}
            now = datetime.now(timezone.utc)
            result = await self.collection.update_one(
                {"_id": "active", "revision": current["revision"]},
                {
                    "$set": {"version": version, "snapshot": data},
                    "$inc": {"revision": 1},
                    "$push": {"history": {"version": version, "activated_at": now}},
                },
                upsert=current["revision"] == 0,
                session=session,
            )
            if not result.matched_count and result.upserted_id is None:
                raise PolicyConflict("Concurrent policy activation")
            decisions = await self._refresh_cases(policy, now, session)
            return {"version": version, "changed": True, "decisions": decisions}

        try:
            async with self.database.client.start_session() as session:
                return await session.with_transaction(publish)
        except DuplicateKeyError:
            raise PolicyConflict("Concurrent policy activation") from None
        except OperationFailure as exc:
            if exc.code != 20:
                raise
            raise ReplicaSetRequired(
                "Live policy activation requires MongoDB transactions. "
                "Initialize a replica set or connect to MongoDB Atlas M0, then retry."
            ) from exc

    async def _evaluate_open(self, policy, session):
        async for record in self.database["grievances"].find(OPEN, INPUTS, session=session):
            try:
                decision = evaluate_record(policy, record)
            except PolicyError:
                raise PolicyConflict("An open case needs valid routing inputs") from None
            yield record, decision

    async def _refresh_cases(self, policy, now, session):
        collection = self.database["grievances"]
        decisions = {}
        async for record, decision in self._evaluate_open(policy, session):
            payload = decision.model_dump(mode="json", exclude={"questions"})
            prior = record.get("live_policy_decision") or {
                "policy_version": "V1",
                "department_id": record.get("department_id"),
                "assigned_department": record.get("assigned_department"),
            }
            event = {"activated_at": now, "previous": prior, "decision": payload}
            update = {
                "live_policy_decision": payload,
                "policy_version": policy.version, "sla_days": decision.sla_days,
                "due_at": (record["submission_date"] + timedelta(days=decision.sla_days)
                           if isinstance(record.get("submission_date"), datetime) else decision.due_date.isoformat()),
                "department_id": decision.department_id,
                "assigned_department": decision.department_name,
                "identity_hiding_required": decision.identity_hiding,
                "is_sensitive": bool(record.get("is_sensitive") or policy.categories[record["category_id"]].sensitive),
                "requires_human_review": decision.require_review,
                "auto_resolution_allowed": decision.automatic_resolution_eligible,
            }
            if decision.identity_hiding or update["is_sensitive"]:
                from app.services.identity import VERSION
                update.update(identity_protected=True,
                              identity_protection_enabled_at=record.get("identity_protection_enabled_at") or now,
                              identity_protection_policy_version=record.get("identity_protection_policy_version") or VERSION)
            if not record.get("live_policy_safeguards"):
                update["live_policy_safeguards"] = {
                    "review": bool(record.get("requires_human_review")),
                    "blocked": record.get("auto_resolution_allowed") is False,
                }
            result = await collection.update_one(
                {"_id": record["_id"], **OPEN},
                {"$set": update, "$push": {"live_policy_history": event}},
                session=session,
            )
            if result.matched_count != 1:
                raise PolicyConflict("Open case changed during activation")
            decisions[record["grievance_id"]] = decision
        return decisions
