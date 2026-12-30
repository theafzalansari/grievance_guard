"""Bounded PyMongo Async reads from the existing collections."""

from datetime import datetime, time, timedelta, timezone

from app.live_policy.store import PolicyStore, baseline

LIMIT = 500
FLAGS = ("sensitive", "identity_hiding", "is_sensitive", "identity_hiding_required")
FIELDS = (
    "grievance_id category_id department_id broad_location_taluka broad_location_locality "
    "location.district location.village_or_city submission_date status resolution_date "
    "data_origin resolution_actor ai_auto_closed citizen_confirmed_at citizen_confirmation_status "
    "followed_cluster_id incident_id cluster_id"
).split()


def visible(row, history):
    required = FLAGS[:2] if history else FLAGS[2:]
    return all(row.get(k) is False for k in required) and all(
        row.get(k, False) is False for k in FLAGS
    )


class RecurrenceRepository:
    def __init__(self, database):
        self.db = database

    async def fetch(self, district, taluka, first, last, department):
        midnight = datetime.combine(first, time.min, tzinfo=timezone.utc)
        stop = datetime.combine(last, time.min, tzinfo=timezone.utc) + timedelta(days=1)
        projection = {"_id": 0, "category_id": 1, "subcategory": 1, **dict.fromkeys(FLAGS, 1)}
        masters = await self.db["grievance_categories"].find(
            {}, projection
        ).sort("category_id", 1).limit(LIMIT + 1).to_list(length=LIMIT + 1)
        if len(masters) > LIMIT:
            raise OverflowError("Policy capacity exceeded")
        # Closed cases and original history are not rewritten during activation.
        # Keep legacy protections and enforce current policy before loading evidence.
        policy = await PolicyStore(self.db).active()
        legacy = {m["category_id"]: m for m in masters}
        allowed = {
            key: category.subcategory
            for key, category in policy.categories.items()
            if not category.sensitive and not category.identity_hiding
            and (visible(legacy[key], True) if key in legacy else key not in baseline().categories)
        }
        criteria = {
            "broad_location_taluka": taluka,
            "submission_date": {"$gte": midnight, "$lt": stop},
            "category_id": {"$in": list(allowed)},
        }
        if department:
            criteria["department_id"] = department
        records = []
        truncated = False
        for collection in ("grievances", "grievance_history"):
            history = collection == "grievance_history"
            if history and district.casefold() != "nanded":
                continue
            query = dict(criteria)
            if not history:
                query["location.district"] = district
            query.update(dict.fromkeys(FLAGS[:2] if history else FLAGS[2:], False))
            rows = await self.db[collection].find(
                query, {"_id": 0, **dict.fromkeys(FIELDS + list(FLAGS), 1)}
            ).sort([("submission_date", -1), ("grievance_id", 1)]).limit(
                LIMIT + 1
            ).to_list(length=LIMIT + 1)
            truncated |= len(rows) > LIMIT
            for row in rows[:LIMIT]:
                if (visible(row, history) and row.get("category_id") in allowed
                        and (not department or row.get("department_id") == department)):
                    records.append((row, history))
        return records, allowed, truncated

    async def memberships(self, ids):
        if not ids:
            return {}
        # Restrict even intermediate results to authorized IDs. Never load all members.
        cursor = await self.db["incident_clusters"].aggregate([
            {"$match": {"grievance_ids": {"$in": ids}}},
            {"$limit": LIMIT + 1},
            {"$project": {"_id": 0, "cluster_id": 1,
                          "members": {"$setIntersection": ["$grievance_ids", {"$literal": ids}]}}},
        ], maxTimeMS=3000)
        groups = await cursor.to_list(length=LIMIT + 1)
        if len(groups) > LIMIT:
            raise OverflowError("Narrow the date range")
        result = {}
        for group in groups:
            for gid in group["members"]:
                result.setdefault(gid, set()).add(group["cluster_id"])
        return result
