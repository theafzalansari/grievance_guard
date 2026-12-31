"""GIS Hotspot aggregation service backed by incident_clusters, grievances, and SLA rules."""

from __future__ import annotations

from app.services.identity import operational_title

from collections import Counter
from datetime import datetime, timezone
from typing import Any

from app.core.config import Settings
from app.database.cluster_repository import ClusterRepository
from app.database.grievance_repository import GrievanceRepository
from app.database.reference_repository import ReferenceRepository
from app.database.sla_repository import SlaRepository
from app.schemas.auth import UserPublicResponse
from app.schemas.gis import (
    GisGrievanceSummary,
    GisHotspotDetailResponse,
    GisHotspotItem,
    GisReportPin,
    GisHotspotListResponse,
    GisSummaryMetrics,
    UnmappedHotspotItem,
    VisualizationMode,
)
from app.services.cluster_service import ClusterNotFoundError
from app.services.sla_service import SlaService
from app.services.taluka_geo import APPROXIMATE_LOCATION_LABEL, lookup_taluka_centroid

_PRIORITY_FALLBACK_WEIGHT: dict[str, float] = {
    "low": 15.0,
    "medium": 30.0,
    "high": 55.0,
    "critical": 90.0,
}


class GisScopeError(PermissionError):
    """Raised when a user attempts unauthorized cross-department or citizen GIS access."""


def _resolve_gis_scope(user: UserPublicResponse, requested_department_id: str | None) -> str | None:
    if user.role == "citizen":
        raise GisScopeError("Citizens cannot access staff GIS hotspot dashboards.")
    if user.role == "department_user":
        if not user.department_id:
            raise GisScopeError("No department assigned to this department account.")
        if requested_department_id and requested_department_id != user.department_id:
            raise GisScopeError("Cross-department GIS access is not permitted.")
        return user.department_id
    if user.role == "officer":
        if user.department_id:
            if requested_department_id and requested_department_id != user.department_id:
                raise GisScopeError("Officer is restricted to their assigned department.")
            return user.department_id
        return requested_department_id
    # admin
    return requested_department_id


class GisService:
    """Aggregates incident_clusters with real grievances and SLA status for Leaflet maps."""

    def __init__(self, *, database: Any, settings: Settings) -> None:
        self._db = database
        self._cluster_repo = ClusterRepository(database)
        self._grievance_repo = GrievanceRepository(database)
        self._sla_service = SlaService(
            grievance_repository=self._grievance_repo,
            reference_repository=ReferenceRepository(database),
            sla_repository=SlaRepository(database),
            database=database,
            at_risk_ratio=settings.sla_at_risk_ratio,
            at_risk_hours_threshold=settings.sla_at_risk_hours_threshold,
        )

    # GIS never needs media, full complaint text or resolution history.
    _fields = dict.fromkeys((
        "grievance_id", "category_id", "category", "title", "department_id", "assigned_department",
        "priority", "priority_score", "priority_band", "severity", "urgency", "affected_population",
        "status", "location", "broad_location_taluka", "submission_date", "created_at", "updated_at",
        "sla_days", "sla_stage_due_at", "due_at", "is_sensitive", "identity_hiding_required",
        "identity_protected", "identity_protection_enabled_at", "privacy_uncertain", "issue_pin",
    ), 1)

    @staticmethod
    def _site(doc):
        if (doc.get("is_sensitive") is not False or doc.get("identity_hiding_required") is not False
                or doc.get("identity_protected") or doc.get("identity_protection_enabled_at")
                or doc.get("privacy_uncertain") or not doc.get("issue_pin")):
            return None
        loc = doc.get("location") or {}
        try:
            return GisReportPin(**doc["issue_pin"], grievance_id=doc["grievance_id"],
                                district=loc["district"], taluka=loc["taluka"], area=loc["village_or_city"],
                                category=doc["category"], priority=doc.get("priority", "medium"))
        except (KeyError, TypeError, ValueError):
            return None

    async def _batch_load_grievances(self, grievance_ids: list[str]) -> dict[str, dict[str, Any]]:
        if not grievance_ids:
            return {}
        unique_ids = list(dict.fromkeys(grievance_ids))
        cursor = self._db["grievances"].find({"grievance_id": {"$in": unique_ids}}, self._fields)
        docs = await cursor.to_list(length=max(500, len(unique_ids)))
        return {str(d["grievance_id"]): d for d in docs if "grievance_id" in d}

    async def list_hotspots(
        self,
        *,
        user: UserPublicResponse,
        category: str | None = None,
        sla_status: str | None = None,
        priority: str | None = None,
        visualization_mode: VisualizationMode = "open_cases",
        department_id: str | None = None,
        include_pins: bool = True,
    ) -> GisHotspotListResponse:
        scoped_dept_id = _resolve_gis_scope(user, department_id)
        clusters, _ = await self._cluster_repo.list_clusters(page=1, page_size=200)

        all_gids: list[str] = []
        for c in clusters:
            all_gids.extend(c.get("grievance_ids") or [])
        grievance_map = await self._batch_load_grievances(all_gids)
        sla_days_map = await self._sla_service._load_sla_days_map()
        now = datetime.now(timezone.utc)

        report_pins = []
        if include_pins:
            query = {"issue_pin.latitude": {"$exists": True}, "is_sensitive": False,
                     "identity_hiding_required": False, "identity_protected": {"$ne": True}}
            if scoped_dept_id:
                query["department_id"] = scoped_dept_id
            if priority:
                query["priority"] = priority
            if category:
                import re
                query["category"] = {"$regex": re.escape(category.strip()), "$options": "i"}
            cursor = self._db["grievances"].find(query, self._fields).sort("created_at", -1).limit(500)
            async for doc in cursor:
                pin = self._site(doc)
                if not pin or (scoped_dept_id and doc.get("department_id") != scoped_dept_id):
                    continue
                if sla_status and self._sla_service.evaluate_grievance_sla(
                        doc, sla_days_map=sla_days_map, now=now).sla_status != sla_status:
                    continue
                report_pins.append(pin)

        hotspots: list[GisHotspotItem] = []
        unmapped: list[UnmappedHotspotItem] = []
        total_open = 0
        total_resolved = 0

        for c in clusters:
            if category and category.strip().lower() not in str(c.get("category", "")).lower():
                continue

            raw_gids = [str(gid) for gid in (c.get("grievance_ids") or [])]
            matched_docs: list[tuple[dict[str, Any], str]] = []

            for gid in raw_gids:
                gdoc = grievance_map.get(gid)
                if gdoc is None:
                    continue
                if scoped_dept_id and gdoc.get("department_id") != scoped_dept_id:
                    continue
                if priority and str(gdoc.get("priority", "")).lower() != priority.lower():
                    continue
                sla_detail = self._sla_service.evaluate_grievance_sla(
                    gdoc, sla_days_map=sla_days_map, now=now
                )
                if sla_status and sla_detail.sla_status != sla_status:
                    continue
                matched_docs.append((gdoc, sla_detail.sla_status))

            if not matched_docs:
                continue

            open_count = sum(
                1
                for d, _ in matched_docs
                if str(d.get("status", "")).strip().lower() not in {"resolved", "closed"}
            )
            resolved_count = len(matched_docs) - open_count
            total_open += open_count
            total_resolved += resolved_count

            prio_dist: Counter[str] = Counter()
            sla_dist: Counter[str] = Counter()
            dept_ids: set[str] = set()
            priority_weight = 0.0
            latest_ts: datetime | None = c.get("updated_at")

            for d, st in matched_docs:
                p = str(d.get("priority", "medium")).lower()
                prio_dist[p] += 1
                sla_dist[st] += 1
                if d.get("department_id"):
                    dept_ids.add(str(d["department_id"]))
                pscore = d.get("priority_score")
                w = float(pscore) if isinstance(pscore, (int, float)) else _PRIORITY_FALLBACK_WEIGHT.get(p, 30.0)
                if d.get("status") not in {"resolved", "closed"}:
                    priority_weight += w
                upd = d.get("updated_at")
                if isinstance(upd, datetime) and (latest_ts is None or upd > latest_ts):
                    latest_ts = upd

            if priority_weight == 0.0 and matched_docs:
                priority_weight = sum(
                    float(d.get("priority_score") or _PRIORITY_FALLBACK_WEIGHT.get(str(d.get("priority", "medium")).lower(), 30.0))
                    for d, _ in matched_docs
                )

            loc = c.get("location") if isinstance(c.get("location"), dict) else {}
            first_doc_loc = (
                matched_docs[0][0].get("location")
                if matched_docs and isinstance(matched_docs[0][0].get("location"), dict)
                else {}
            )
            taluka_name = loc.get("taluka") or (
                matched_docs[0][0].get("broad_location_taluka") if matched_docs else None
            ) or first_doc_loc.get("taluka")
            district_name = loc.get("district") or first_doc_loc.get("district")
            centroid = lookup_taluka_centroid(taluka_name, district=district_name)

            site = max(((str(doc.get("created_at")), pin) for doc, _ in matched_docs
                        if (pin := self._site(doc))), key=lambda pair: pair[0], default=("", None))[1]
            if centroid is None and site is None:
                unmapped.append(
                    UnmappedHotspotItem(
                        cluster_id=c["cluster_id"],
                        taluka=taluka_name,
                        category=str(c.get("category", "General")),
                        total_grievances=len(matched_docs),
                        open_grievances=open_count,
                        grievance_ids=[d["grievance_id"] for d, _ in matched_docs],
                        reason="Taluka/district combination is missing or not found in verified centroid lookup.",
                    )
                )
                continue

            if visualization_mode == "priority_weighted":
                marker_weight = round(priority_weight, 1)
            elif visualization_mode == "recurrence":
                marker_weight = float(len(matched_docs))
            else:
                marker_weight = float(open_count if open_count > 0 else len(matched_docs))

            hotspots.append(
                GisHotspotItem(
                    cluster_id=c["cluster_id"],
                    taluka=site.taluka if site else centroid.taluka,
                    district=site.district if site else centroid.district,
                    latitude=site.latitude if site else centroid.latitude,
                    longitude=site.longitude if site else centroid.longitude,
                    is_approximate=site is None,
                    location_precision_label=("Latest citizen-confirmed issue pin" if site else APPROXIMATE_LOCATION_LABEL),
                    category_id=c.get("category_id"),
                    category=str(c.get("category", "General")),
                    department_ids=sorted(dept_ids),
                    cluster_status=str(c.get("status", "active")),
                    total_grievances=len(matched_docs),
                    open_grievances=open_count,
                    resolved_grievances=resolved_count,
                    priority_distribution=dict(prio_dist),
                    sla_distribution=dict(sla_dist),
                    priority_weight_score=round(priority_weight, 1),
                    recurrence_count=len(matched_docs),
                    marker_weight=marker_weight,
                    latest_activity_at=latest_ts,
                    grievance_ids=[d["grievance_id"] for d, _ in matched_docs],
                )
            )

        return GisHotspotListResponse(
            visualization_mode=visualization_mode,
            scope_role=user.role,
            scoped_department_id=scoped_dept_id,
            summary=GisSummaryMetrics(
                total_hotspots=len(hotspots) + len(unmapped),
                mapped_hotspots=len(hotspots),
                unmapped_hotspots=len(unmapped),
                total_open_grievances=total_open,
                total_resolved_grievances=total_resolved,
            ),
            report_pins=report_pins,
            hotspots=hotspots,
            unmapped_hotspots=unmapped,
        )

    async def get_hotspot_detail(
        self,
        cluster_id: str,
        *,
        user: UserPublicResponse,
    ) -> GisHotspotDetailResponse:
        scoped_dept_id = _resolve_gis_scope(user, None)
        cluster = await self._cluster_repo.get_by_cluster_id(cluster_id)
        if cluster is None:
            raise ClusterNotFoundError(f"Cluster '{cluster_id}' not found.")

        resp = await self.list_hotspots(
            user=user,
            department_id=scoped_dept_id, include_pins=False,
        )
        hotspot = next((h for h in resp.hotspots if h.cluster_id == cluster_id), None)
        if hotspot is None:
            raise ClusterNotFoundError(f"No authorized hotspot data found for '{cluster_id}'.")

        grievance_map = await self._batch_load_grievances(hotspot.grievance_ids)
        sla_days_map = await self._sla_service._load_sla_days_map()
        now = datetime.now(timezone.utc)

        summaries: list[GisGrievanceSummary] = []
        for gid in hotspot.grievance_ids:
            gdoc = grievance_map.get(gid)
            if gdoc is None:
                continue
            sla_detail = self._sla_service.evaluate_grievance_sla(
                gdoc, sla_days_map=sla_days_map, now=now
            )
            summaries.append(
                GisGrievanceSummary(
                    grievance_id=gid,
                    title=operational_title(gdoc),
                    category=str(gdoc.get("category", "")),
                    status=str(gdoc.get("status", "submitted")),
                    priority=str(gdoc.get("priority", "medium")),
                    priority_score=gdoc.get("priority_score"),
                    sla_status=sla_detail.sla_status,
                    assigned_department=gdoc.get("assigned_department"),
                    created_at=gdoc["created_at"],
                )
            )

        return GisHotspotDetailResponse(hotspot=hotspot, grievances=summaries)
