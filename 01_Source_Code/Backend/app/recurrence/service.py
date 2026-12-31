"""Deterministic, read-only screening for recurrence after documented resolution."""

from bisect import bisect_left
from collections import defaultdict
from datetime import datetime, timezone

from app.services.taluka_geo import lookup_taluka_centroid

from .repository import RecurrenceRepository
from .schemas import Episode, Evidence, Finding, Review

REPORT_DAYS = 7
RELATED_DAYS = 30


def day(value):
    if isinstance(value, datetime):
        return (value.astimezone(timezone.utc) if value.tzinfo else value).date()
    return None


def evidence(row, history, last):
    submitted = day(row["submission_date"])
    resolved = day(row.get("resolution_date" if history else "citizen_confirmed_at"))
    if resolved and not submitted <= resolved <= last:
        resolved = None
    basis = "unverified"
    if resolved and row.get("status", "").lower() in {"resolved", "closed"}:
        if (history and row.get("resolution_actor") == "HUMAN_OFFICER"
                and row.get("ai_auto_closed") is False):
            basis = "human_record_only"
        elif not history and row.get("citizen_confirmation_status") == "confirmed":
            basis = "citizen_confirmed"
    return Evidence(grievance_id=row["grievance_id"], category_id=row["category_id"],
                    source="history" if history else "live",
                    submitted=submitted, resolution_date=resolved, repair_basis=basis)


def episodes_for(items):
    # Group known memberships first, even when followers joined months later.
    grouped = defaultdict(list)
    for report, incident in sorted(items, key=lambda x: (x[0].submitted, x[0].grievance_id)):
        grouped[incident, incident or report.grievance_id].append(report)
    episodes = []
    for (incident, _), reports in grouped.items():
        start = reports[0].submitted
        previous = episodes[-1] if episodes else None
        if (previous and (start - previous.start).days <= REPORT_DAYS
                and not (previous.repair_date and previous.repair_date < start)
                and not (incident and previous.incident_id)):
            previous.incident_id = previous.incident_id or incident
            previous.reports.extend(reports)
        else:
            episodes.append(Episode(start=start, incident_id=incident, reports=reports,
                                    repair_date=None, follows_repair=None))
        for report in reports:
            if report.repair_basis == "citizen_confirmed":
                current = episodes[-1]
                current.repair_date = max(current.repair_date or report.resolution_date,
                                          report.resolution_date)
    for episode in episodes:
        episode.reports.sort(key=lambda r: (r.submitted, r.grievance_id))
        if episode.repair_date and episode.reports[-1].submitted > episode.repair_date:
            # Late membership may be an unresolved continuation of the original problem.
            episode.repair_date = None
    return episodes


def nearby_roads(episodes, roads):
    dates = [episode.start for episode in episodes]
    matches = []
    for road, _ in roads:
        index = bisect_left(dates, road.submitted)
        if any(abs((d - road.submitted).days) <= RELATED_DAYS
               for d in dates[max(0, index - 1):index + 1]):
            matches.append(road)
    return sorted(matches, key=lambda r: (r.submitted, r.grievance_id))


def assess(area, label, category, name, items, roads, missing, conflict):
    episodes = episodes_for(items)
    notes = ["Submission dates approximate onset. A recorded resolution cannot prove physical repair.",
             "Locations are broad areas. Separate assets may be involved."]
    if any(r.repair_basis == "human_record_only" for r, _ in items):
        notes.append("Historical resolution may record only an inspection request, not completed work.")
    if any(r.repair_basis == "citizen_confirmed" for r, _ in items):
        notes.append("Citizen confirmation is a repair proxy. Verify work records before acting.")
    if missing:
        notes.append("Locality unavailable. No site-level inference.")
    if conflict:
        notes.append("Conflicting incident memberships require manual reconciliation.")
    if len(items) > len(episodes):
        notes.append("Shared incident ID or reports within seven days were grouped.")
    count = 1
    recurring = False
    for prior, current in zip(episodes, episodes[1:]):
        if prior.repair_date and prior.repair_date < current.start and not (missing or conflict):
            current.follows_repair = prior.repair_date
            count += 1
            recurring = True
        else:
            notes.append("A time gap or another incident ID alone cannot establish a return after repair.")
    count = max(count, len({incident for _, incident in items if incident}))
    classification = "recurring" if recurring else "single_incident"
    if not recurring and (len(episodes) > 1 or missing or conflict):
        classification = "uncertain"
    related = []
    hypothesis = None
    action = "Verify the site, incident links and prior repair records with the assigned officer."
    if recurring:
        hypothesis = "Repeated symptoms may indicate an unresolved local infrastructure weakness."
        action = "Inspect the affected assets and compare prior maintenance and completion records."
        if category == "C003":
            related = nearby_roads(episodes, roads)
            hypothesis = "A deteriorating pipe or repeated joint failure is possible."
            action = "Check pipe joints, pressure and prior repair sites for leakage."
            if related:
                hypothesis += " Water loss may affect road bedding. Independent road wear is also possible."
                notes.append("Road damage within 30 days in this locality is correlation only.")
                action += " Coordinate a road-bed and drainage inspection with Public Works."
    return Finding(area=area, locality=label, category_id=category, subcategory=name,
                   classification=classification, report_count=len(items),
                   distinct_incident_count=count, episodes=episodes, related_road_reports=related,
                   uncertainty=list(dict.fromkeys(notes)), hypothesis=hypothesis,
                   recommendation=action)


async def review(database, user, district, taluka, first, last):
    if user.role not in {"admin", "officer", "department_user"}:
        raise PermissionError
    department = None if user.role == "admin" else user.department_id
    if (user.role == "department_user" or department is not None) and not (department or "").strip():
        raise PermissionError
    repo = RecurrenceRepository(database)
    rows, categories, truncated = await repo.fetch(district, taluka, first, last, department)
    links = await repo.memberships([r["grievance_id"] for r, history in rows if not history])
    groups = defaultdict(lambda: defaultdict(list))
    labels = {}
    conflicts = set()
    for row, history in rows:
        gid = row["grievance_id"]
        locality = row.get("broad_location_locality") or (row.get("location") or {}).get("village_or_city")
        key = " ".join((locality or "").split()).casefold()
        # Only publish names present in the original synthetic area directory (history).
        if key and history and row.get("data_origin") == "SYNTHETIC_DEMO":
            labels[key] = locality
        memberships = links.get(gid, set()).copy()
        memberships.update(row[k] for k in ("incident_id", "cluster_id", "followed_cluster_id")
                           if row.get(k))
        category = row["category_id"]
        area = (key, "" if key else min(memberships) if memberships else gid)
        if len(memberships) > 1:
            conflicts.add((area, category))
        incident = min(memberships) if memberships else None
        groups[area][category].append((evidence(row, history, last), incident))

    findings = []
    for number, area in enumerate(sorted(groups), 1):
        by_category = groups[area]
        for category in sorted(by_category):
            findings.append(assess(f"Area {number}", labels.get(area[0]), category,
                                   categories[category], by_category[category],
                                   by_category.get("C001", []), not area[0],
                                   (area, category) in conflicts))
    centroid = lookup_taluka_centroid(taluka, district)
    findings.sort(key=lambda f: (f.classification != "recurring", -f.distinct_incident_count,
                                 -f.report_count, f.area, f.category_id))
    return Review(district=district, taluka=taluka, from_date=first, through_date=last,
                  centroid_latitude=centroid.latitude if centroid else None,
                  centroid_longitude=centroid.longitude if centroid else None,
                  truncated=truncated, findings=findings)
