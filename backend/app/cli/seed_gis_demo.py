"""Idempotent CLI seed script for synthetic GIS hotspot & grievance demo data.

Usage:
    python -m app.cli.seed_gis_demo

Safety:
- Never deletes or modifies existing records (uses $setOnInsert upsert).
- Never triggers EmailJS or sends any external emails.
- Labels all seeded documents with data_origin="SYNTHETIC_GIS_DEMO".
"""

from __future__ import annotations

import asyncio
from datetime import datetime, timedelta, timezone
from typing import Any

from app.core.config import get_settings
from pymongo import AsyncMongoClient

DATA_ORIGIN = "SYNTHETIC_GIS_DEMO"

_PRIORITY_SCORES = {
    "low": (12.0, "low"),
    "medium": (36.0, "medium"),
    "high": (68.0, "high"),
    "critical": (96.0, "critical"),
}

# (cluster_id, district, taluka, locality, category_id, cluster_status, items)
# Each item: (grievance_id, title, status, priority, age_hours, affected_population)
_DEMO_CLUSTERS: list[tuple[str, str, str, str, str, str, list[tuple[str, str, str, str, int, int]]]] = [
    (
        "CLU-2026-900001",
        "Pune",
        "Haveli",
        "Kharadi Bypass",
        "C001",
        "active",
        [
            ("GG-2026-900001", "Severe potholes on Kharadi arterial road", "escalated", "critical", 150, 1200),
            ("GG-2026-900002", "Damaged road surface near IT Park junction", "in_review", "high", 105, 800),
            ("GG-2026-900003", "Uneven asphalt causing traffic bottleneck", "submitted", "medium", 28, 350),
            ("GG-2026-900004", "Road shoulder repair completed near Sector 2", "resolved", "low", 140, 150),
        ],
    ),
    (
        "CLU-2026-900002",
        "Pune",
        "Mulshi",
        "Hinjewadi Phase 2",
        "C003",
        "active",
        [
            ("GG-2026-900005", "Main water pipeline burst near Phase 2 circle", "escalated", "critical", 96, 1500),
            ("GG-2026-900006", "Continuous potable water leakage on link road", "in_review", "high", 60, 600),
            ("GG-2026-900007", "Valve chamber leakage in residential lane", "pending_citizen_confirmation", "medium", 48, 220),
            ("GG-2026-900008", "Minor feeder pipe leak patched", "closed", "low", 120, 90),
        ],
    ),
    (
        "CLU-2026-900003",
        "Pune",
        "Baramati",
        "MIDC Ward 3",
        "C006",
        "monitoring",
        [
            ("GG-2026-900009", "Missed waste collection for 4 consecutive days", "escalated", "high", 72, 540),
            ("GG-2026-900010", "Overflowing community bins in MIDC Ward 3", "in_review", "medium", 38, 310),
            ("GG-2026-900011", "Door-to-door collection restored in Block B", "resolved", "low", 90, 180),
        ],
    ),
    (
        "CLU-2026-900004",
        "Nashik",
        "Nashik",
        "Panchavati",
        "C005",
        "active",
        [
            ("GG-2026-900012", "Turbid drinking water supply in Panchavati", "escalated", "critical", 64, 950),
            ("GG-2026-900013", "Foul odor in morning tap water supply", "submitted", "high", 36, 480),
            ("GG-2026-900014", "Water quality testing requested for Ward 7", "in_review", "medium", 16, 260),
            ("GG-2026-900015", "Chlorination levels normalized in East zone", "resolved", "low", 84, 200),
        ],
    ),
    (
        "CLU-2026-900005",
        "Nashik",
        "Sinnar",
        "Bus Stand Road",
        "C001",
        "monitoring",
        [
            ("GG-2026-900016", "Deep craters near Sinnar bus stand entrance", "submitted", "high", 102, 700),
            ("GG-2026-900017", "Damaged culvert approach road", "in_review", "medium", 44, 300),
            ("GG-2026-900018", "Patchwork completed on market street", "closed", "low", 160, 140),
        ],
    ),
    (
        "CLU-2026-900006",
        "Nanded",
        "Nanded",
        "Vazirabad",
        "C008",
        "active",
        [
            ("GG-2026-900019", "Blocked stormwater drain flooding Vazirabad", "escalated", "critical", 70, 1100),
            ("GG-2026-900020", "Clogged street drainage near central school", "in_review", "high", 40, 450),
            ("GG-2026-900021", "Silt accumulation in roadside nala", "submitted", "medium", 18, 240),
            ("GG-2026-900022", "Desilting completed on Station Road", "resolved", "low", 96, 175),
        ],
    ),
    (
        "CLU-2026-900007",
        "Nanded",
        "Bhokar",
        "Shivaji Nagar",
        "C004",
        "active",
        [
            ("GG-2026-900023", "Irregular water supply for over 72 hours", "submitted", "high", 130, 820),
            ("GG-2026-900024", "Low water pressure in elevated ward", "in_review", "medium", 98, 400),
            ("GG-2026-900025", "Alternate-day supply schedule restored", "pending_citizen_confirmation", "medium", 52, 290),
            ("GG-2026-900026", "Pump house timing issue resolved", "closed", "low", 145, 160),
        ],
    ),
    (
        "CLU-2026-900008",
        "Nanded",
        "Kinwat",
        "Main Bazaar",
        "C002",
        "monitoring",
        [
            ("GG-2026-900027", "Broken footpath slabs endangering pedestrians", "submitted", "high", 144, 620),
            ("GG-2026-900028", "Missing tactile paving near hospital gate", "in_review", "medium", 76, 340),
            ("GG-2026-900029", "Sidewalk repair verified by junior engineer", "resolved", "low", 180, 130),
            ("GG-2026-900030", "Footpath curb reconstruction closed", "closed", "low", 210, 110),
        ],
    ),
]


async def seed_gis_demo() -> dict[str, int]:
    settings = get_settings()
    client = AsyncMongoClient(settings.mongodb_uri)
    db = client[settings.mongodb_database]

    try:
        categories = {
            doc["category_id"]: doc
            async for doc in db["grievance_categories"].find({}, {"_id": 0})
        }
        departments = {
            doc["department_id"]: doc
            async for doc in db["department_directory"].find({}, {"_id": 0})
        }

        now = datetime.now(timezone.utc)
        grievances_inserted = 0
        clusters_inserted = 0

        for cluster_id, district, taluka, locality, category_id, cluster_status, items in _DEMO_CLUSTERS:
            cat_doc = categories.get(category_id, {})
            dept_id = cat_doc.get("responsible_department_id", "D001")
            dept_doc = departments.get(dept_id, {})
            dept_name = dept_doc.get("department_name", dept_doc.get("name", f"Department {dept_id}"))
            cat_name = cat_doc.get("category_name") or cat_doc.get("category") or "Civic Infrastructure"
            subcat_name = cat_doc.get("subcategory", "General")

            grievance_ids: list[str] = []
            for gid, title, status, priority, age_hours, affected_pop in items:
                grievance_ids.append(gid)
                created_at = now - timedelta(hours=age_hours)
                updated_at = created_at + timedelta(hours=min(age_hours // 2, 12))
                pscore, pband = _PRIORITY_SCORES[priority]

                gdoc: dict[str, Any] = {
                    "grievance_id": gid,
                    "title": title,
                    "description": f"[Synthetic Demo] {title} in {locality}, {taluka} ({district}).",
                    "complaint_text": f"[Synthetic Demo] {title} in {locality}, {taluka} ({district}).",
                    "language": "English",
                    "category_id": category_id,
                    "category": cat_name,
                    "subcategory": subcat_name,
                    "department_id": dept_id,
                    "assigned_department": dept_name,
                    "location": {
                        "district": district,
                        "taluka": taluka,
                        "village_or_city": locality,
                    },
                    "broad_location_taluka": taluka,
                    "broad_location_locality": locality,
                    "urgency": priority,
                    "severity": priority,
                    "priority": priority,
                    "priority_score": pscore,
                    "priority_band": pband,
                    "affected_population": affected_pop,
                    "status": status,
                    "is_sensitive": bool(cat_doc.get("sensitive", False)),
                    "identity_hiding_required": bool(cat_doc.get("identity_hiding", False)),
                    "auto_resolution_allowed": bool(cat_doc.get("auto_resolution_allowed", False)),
                    "submission_date": created_at,
                    "created_at": created_at,
                    "updated_at": updated_at,
                    "data_origin": DATA_ORIGIN,
                    "is_demo": True,
                }
                if status in {"resolved", "closed"}:
                    gdoc["resolved_at"] = updated_at

                res = await db["grievances"].update_one(
                    {"grievance_id": gid},
                    {"$setOnInsert": gdoc},
                    upsert=True,
                )
                if res.upserted_id is not None:
                    grievances_inserted += 1

            cdoc: dict[str, Any] = {
                "cluster_id": cluster_id,
                "title": f"{cat_name} cluster — {taluka}",
                "summary": f"Synthetic GIS demo cluster of {len(grievance_ids)} {cat_name} grievances in {taluka}, {district}.",
                "grievance_ids": grievance_ids,
                "category_id": category_id,
                "category": cat_name,
                "location": {
                    "district": district,
                    "taluka": taluka,
                    "village_or_city": locality,
                },
                "average_similarity": 0.92,
                "status": cluster_status,
                "created_at": now - timedelta(hours=items[0][4]),
                "updated_at": now,
                "data_origin": DATA_ORIGIN,
                "is_demo": True,
            }
            cres = await db["incident_clusters"].update_one(
                {"cluster_id": cluster_id},
                {"$setOnInsert": cdoc},
                upsert=True,
            )
            if cres.upserted_id is not None:
                clusters_inserted += 1

        return {
            "grievances_inserted": grievances_inserted,
            "clusters_inserted": clusters_inserted,
            "total_demo_grievances": sum(len(c[6]) for c in _DEMO_CLUSTERS),
            "total_demo_clusters": len(_DEMO_CLUSTERS),
        }
    finally:
        await client.close()


if __name__ == "__main__":
    result = asyncio.run(seed_gis_demo())
    print("GIS Demo Seed Result:", result)
