
"""Duplicate detection and incident clustering reusing Phase 6 RAG infrastructure."""

from __future__ import annotations

import asyncio
import hmac
import logging

from app.services.nearby import REFERENCE_LENGTH, compatible_issue, same_place, normalize, reference
from app.live_policy.store import PolicyStore
from app.live_policy.engine import Case, evaluate
from app.rag.embeddings import EMBEDDING_MODEL
import math
import re
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from typing import Any

from app.database.cluster_repository import ClusterRepository
from app.database.grievance_repository import GrievanceRepository
from app.rag.embeddings import GeminiEmbeddingService
from app.rag.retriever import MongoPrecedentRetriever
from app.schemas.cluster import (
    AddGrievanceToClusterRequest,
    ClusterDetectResponse,
    ClusterLocation,
    ClusterUpdateRequest,
    DuplicateCandidate,
    IncidentClusterListResponse,
    IncidentClusterResponse,
    LinkedIncidentSummary,
    NearbyIncidentSuggestion,
)
from app.services.audit_service import AuditService
from app.services.grievance_service import GrievanceNotFoundError

logger = logging.getLogger(__name__)

_TOKEN_RE = re.compile(r"\w+", re.UNICODE)


class ClusterNotFoundError(LookupError):
    """Raised when a requested cluster_id does not exist."""


class ClusterMembershipError(ValueError):
    """Raised when a grievance cannot be added to a cluster (e.g. already in an active cluster)."""


def _eligible_for_matching(doc: dict[str, Any]) -> bool:
    return (doc.get("is_sensitive") is False and doc.get("identity_hiding_required") is False
            and not doc.get("identity_protected") and not doc.get("file_independently")
            and not doc.get("privacy_uncertain"))


def _cosine_similarity(vec_a: list[float], vec_b: list[float]) -> float:
    if not vec_a or not vec_b or len(vec_a) != len(vec_b):
        return 0.0
    dot = sum(a * b for a, b in zip(vec_a, vec_b))
    norm_a = math.sqrt(sum(a * a for a in vec_a))
    norm_b = math.sqrt(sum(b * b for b in vec_b))
    if norm_a == 0.0 or norm_b == 0.0:
        return 0.0
    score = dot / (norm_a * norm_b)
    return max(0.0, min(1.0, float(score)))


def _lexical_similarity(text_a: str, text_b: str) -> float:
    """Deterministic fallback similarity when Gemini embeddings are unavailable."""
    tokens_a = {t.lower() for t in _TOKEN_RE.findall(text_a) if len(t) > 2}
    tokens_b = {t.lower() for t in _TOKEN_RE.findall(text_b) if len(t) > 2}
    if not tokens_a or not tokens_b:
        return 0.0
    intersection = len(tokens_a & tokens_b)
    union = len(tokens_a | tokens_b)
    return round(intersection / union, 4) if union > 0 else 0.0


def _as_utc(value: Any) -> datetime | None:
    if not isinstance(value, datetime):
        return None
    if value.tzinfo is None:
        return value.replace(tzinfo=timezone.utc)
    return value.astimezone(timezone.utc)


@dataclass(frozen=True)
class FollowIncidentLinkResult:
    """Outcome of server-side revalidation and atomic cluster linking."""

    linked: bool
    cluster_id: str | None = None
    summary: LinkedIncidentSummary | None = None
    reason: str | None = None


def build_linked_incident_summary(cluster_doc: dict[str, Any]) -> LinkedIncidentSummary:
    """Build a privacy-safe aggregate summary without exposing member IDs or complaint text."""
    loc = cluster_doc.get("location") or {}
    category = str(cluster_doc.get("category") or "Civic Issue")
    district = str(loc.get("district") or "Unknown")
    taluka = loc.get("taluka")
    status = str(cluster_doc.get("status") or "active")
    member_count = max(1, len(cluster_doc.get("grievance_ids") or []))
    updated_at = _as_utc(cluster_doc.get("updated_at")) or datetime.now(timezone.utc)

    area_label = f"{taluka}, {district}" if taluka else district
    if status == "active":
        progress = f"Active {category} incident in {area_label} is under department review."
    elif status == "monitoring":
        progress = f"Reported {category} incident in {area_label} is being actively monitored."
    elif status == "resolved":
        progress = (
            f"Clustered {category} incident in {area_label} was marked resolved; "
            "your individual grievance still follows its own review and confirmation."
        )
    else:
        progress = f"Incident record in {area_label} is archived; your individual grievance remains tracked."

    return LinkedIncidentSummary(
        cluster_id=str(cluster_doc["cluster_id"]),
        category=category,
        district=district,
        taluka=str(taluka) if taluka else None,
        status=status,  # type: ignore[arg-type]
        affected_grievances_count=member_count,
        progress_summary=progress,
        updated_at=updated_at,
    )


def _to_cluster_response(doc: dict[str, Any]) -> IncidentClusterResponse:
    loc = doc.get("location", {})
    g_ids = list(doc.get("grievance_ids", []))
    return IncidentClusterResponse(
        cluster_id=doc["cluster_id"],
        title=doc["title"],
        summary=doc["summary"],
        grievance_ids=g_ids,
        grievance_count=len(g_ids),
        category_id=doc.get("category_id"),
        category=doc["category"],
        location=ClusterLocation(
            district=loc.get("district", "Unknown"),
            taluka=loc.get("taluka"),
            village_or_city=loc.get("village_or_city"),
        ),
        average_similarity=float(doc.get("average_similarity", 0.0)),
        status=doc["status"],
        created_at=doc["created_at"],
        updated_at=doc["updated_at"],
    )


class ClusterService:
    """Coordinates advisory duplicate detection and multi-factor incident clustering."""

    def __init__(
        self,
        *,
        cluster_repository: ClusterRepository,
        grievance_repository: GrievanceRepository,
        embedding_service: GeminiEmbeddingService | None = None,
        precedent_retriever: MongoPrecedentRetriever | None = None,
        audit_service: AuditService | None = None,
        cluster_similarity_threshold: float = 0.78,
        duplicate_similarity_threshold: float = 0.82,
        time_window_days: int = 30,
        notifications=None,
    ) -> None:
        self._notifications = notifications
        self._cluster_repo = cluster_repository
        self._grievance_repo = grievance_repository
        self._embedding_service = embedding_service
        self._retriever = precedent_retriever
        self._audit = audit_service
        self._cluster_threshold = cluster_similarity_threshold
        self._duplicate_threshold = duplicate_similarity_threshold
        self._time_window_days = time_window_days

    async def _get_or_compute_embedding(self, text: str) -> list[float] | None:
        if self._embedding_service is None or not text.strip():
            return None
        try:
            return await self._embedding_service.embed_query(text)
        except Exception as exc:
            logger.debug("Embedding skipped (%s); using lexical fallback.", type(exc).__name__)
            return None

    def _same_category(self, doc_a: dict[str, Any], doc_b: dict[str, Any]) -> bool:
        cat_id_a = doc_a.get("category_id")
        cat_id_b = doc_b.get("category_id")
        if cat_id_a and cat_id_b:
            return cat_id_a == cat_id_b
        return str(doc_a.get("category", "")).lower() == str(doc_b.get("category", "")).lower()

    def _same_location(self, doc_a: dict[str, Any], doc_b: dict[str, Any]) -> bool:
        loc_a = doc_a.get("location", {})
        loc_b = doc_b.get("location", {})
        dist_a = str(loc_a.get("district", "")).strip().lower()
        dist_b = str(loc_b.get("district", "")).strip().lower()
        if not dist_a or dist_a != dist_b:
            return False
        tal_a = str(loc_a.get("taluka", "")).strip().lower()
        tal_b = str(loc_b.get("taluka", "")).strip().lower()
        if tal_a and tal_b and tal_a != tal_b:
            return False
        return True

    def _within_time_window(self, doc_a: dict[str, Any], doc_b: dict[str, Any]) -> bool:
        dt_a = _as_utc(doc_a.get("submission_date")) or _as_utc(doc_a.get("created_at"))
        dt_b = _as_utc(doc_b.get("submission_date")) or _as_utc(doc_b.get("created_at"))
        if dt_a is None or dt_b is None:
            return True
        return abs(dt_a - dt_b) <= timedelta(days=self._time_window_days)

    async def _compute_pair_similarity(
        self,
        doc_a: dict[str, Any],
        doc_b: dict[str, Any],
        vec_cache: dict[str, list[float] | None],
    ) -> float:
        gid_a = doc_a["grievance_id"]
        gid_b = doc_b["grievance_id"]
        text_a = f"{doc_a.get('title', '')} {doc_a.get('description', '')}".strip()
        text_b = f"{doc_b.get('title', '')} {doc_b.get('description', '')}".strip()

        if gid_a not in vec_cache:
            vec_cache[gid_a] = doc_a.get("embedding") or await self._get_or_compute_embedding(text_a)
        if gid_b not in vec_cache:
            vec_cache[gid_b] = doc_b.get("embedding") or await self._get_or_compute_embedding(text_b)

        vec_a = vec_cache[gid_a]
        vec_b = vec_cache[gid_b]
        if vec_a and vec_b:
            return round(_cosine_similarity(vec_a, vec_b), 4)
        return _lexical_similarity(text_a, text_b)

    async def _matching_allowed(self, doc: dict[str, Any]) -> bool:
        if not _eligible_for_matching(doc):
            return False
        category_id = doc.get("category_id")
        if category_id:
            return await self._grievance_repo.category_allows_matching(category_id)
        return False

    async def _candidates(self, anchor: dict[str, Any]) -> list[dict[str, Any]]:
        when = _as_utc(anchor.get("submission_date")) or _as_utc(anchor.get("created_at"))
        window = timedelta(days=self._time_window_days)
        return await self._grievance_repo.matching_candidates(
            anchor, when - window if when else None, when + window if when else None
        )

    async def detect_advisory_duplicates(
        self,
        target_doc: dict[str, Any],
    ) -> list[DuplicateCandidate]:
        """Identify advisory potential duplicates across operational and historical grievances."""
        candidates: list[DuplicateCandidate] = []
        target_gid = target_doc["grievance_id"]

        async def record(event: str, outcome: str, reason: str) -> None:
            if self._audit:
                await self._audit.record_event(
                    event_type=event, actor_type="AI_SYSTEM", entity_type="grievance",
                    entity_id=target_gid, correlation_id=target_doc.get("correlation_id"),
                    action_result=outcome, reasoning_summary=reason,
                )

        if not await self._matching_allowed(target_doc):
            await record("DUPLICATE_CHECK", "skipped", "Privacy policy excluded matching.")
            return []
        target_text = f"{target_doc.get('title', '')} {target_doc.get('description', '')}".strip()

        # 1. Operational grievances check (multi-factor: semantic + category + location + time)
        existing_docs = await self._candidates(target_doc)
        vec_cache: dict[str, list[float] | None] = {}
        for other in existing_docs:
            if not _eligible_for_matching(other) or other["grievance_id"] == target_gid:
                continue
            if not self._same_category(target_doc, other):
                continue
            if not self._same_location(target_doc, other):
                continue
            if not self._within_time_window(target_doc, other):
                continue

            score = await self._compute_pair_similarity(target_doc, other, vec_cache)
            if score >= self._duplicate_threshold:
                loc = other.get("location", {})
                candidates.append(
                    DuplicateCandidate(
                        grievance_id=other["grievance_id"],
                        source="operational",
                        similarity_score=score,
                        category_id=other.get("category_id"),
                        category=other.get("category"),
                        district=loc.get("district"),
                        taluka=loc.get("taluka"),
                        title=other.get("title"),
                    )
                )

        # 2. Historical RAG precedent check (reuses Phase 6 MongoPrecedentRetriever)
        if self._retriever is not None and not target_doc.get("is_sensitive", False):
            try:
                precedents = await self._retriever.retrieve(
                    query_text=target_text,
                    language=target_doc.get("language"),
                    top_k=3,
                )
                await record("DUPLICATE_RETRIEVAL", "retrieved", "Checked historical candidates.")
                for idx, prec in enumerate(precedents, start=1):
                    score = float(getattr(prec, "similarity_score", 0.0))
                    if score >= self._duplicate_threshold:
                        candidates.append(
                            DuplicateCandidate(
                                grievance_id=f"HIST-MATCH-{idx}",
                                source="historical",
                                similarity_score=round(score, 4),
                                category_id=getattr(prec, "category_id", None),
                                category=getattr(prec, "category", None),
                                title=getattr(prec, "resolution_text", None),
                            )
                        )
            except Exception as exc:
                await record("DUPLICATE_RETRIEVAL", "fallback", "Historical lookup unavailable.")
                logger.debug("Historical RAG duplicate check skipped (%s).", type(exc).__name__)

        if self._embedding_service and any(not vector for vector in vec_cache.values()):
            await record("DUPLICATE_EMBEDDING", "fallback", "Used lexical similarity for missing vectors.")
        await record("DUPLICATE_CHECK", "suggested" if candidates else "none",
                     "Compared category, location, time and similarity thresholds.")
        candidates.sort(key=lambda c: c.similarity_score, reverse=True)
        return candidates

    async def detect_and_cluster(
        self,
        *,
        grievance_id: str | None = None,
        min_similarity: float | None = None,
    ) -> ClusterDetectResponse:
        """Evaluate grievances and form/update incident clusters when multi-factor evidence holds."""
        threshold = min_similarity if min_similarity is not None else self._cluster_threshold

        async def iter_anchors():
            page = 1
            while True:
                batch, total = await self._grievance_repo.list_grievances(
                    exact_id=grievance_id, page=page, page_size=200, matching_only=True
                )
                for item in batch:
                    if not grievance_id or item["grievance_id"] == grievance_id:
                        yield item
                if not batch or page * 200 >= total:
                    break
                page += 1

        advisory = []
        evaluated = 0
        found = False
        created_count = 0
        updated_count = 0
        touched_clusters: dict[str, IncidentClusterResponse] = {}

        async for anchor in iter_anchors():
            found = True
            if not _eligible_for_matching(anchor):
                continue
            evaluated += 1
            if grievance_id:
                advisory = await self.detect_advisory_duplicates(anchor)
            vec_cache: dict[str, list[float] | None] = {}
            anchor_gid = anchor["grievance_id"]
            if anchor.get("status") in {"resolved", "closed"}:
                continue

            existing_cluster = await self._cluster_repo.find_active_cluster_for_grievance(
                anchor_gid
            )

            if not await self._matching_allowed(anchor):
                continue
            matching_gids: list[str] = [anchor_gid]
            scores: list[float] = []

            for candidate in await self._candidates(anchor):
                if not _eligible_for_matching(candidate):
                    continue
                cand_gid = candidate["grievance_id"]
                if cand_gid == anchor_gid or candidate.get("status") in {"resolved", "closed"}:
                    continue
                if not self._same_category(anchor, candidate):
                    continue
                if anchor.get("department_id") != candidate.get("department_id"):
                    continue
                if not same_place(anchor.get("location", {}), candidate.get("location", {})):
                    continue
                if not compatible_issue(f"{anchor.get('title')} {anchor.get('description')}",
                                        f"{candidate.get('title')} {candidate.get('description')}"):
                    continue
                if not self._within_time_window(anchor, candidate):
                    continue

                score = await self._compute_pair_similarity(anchor, candidate, vec_cache)
                if score >= threshold:
                    # Respect single active cluster membership
                    cand_cluster = await self._cluster_repo.find_active_cluster_for_grievance(
                        cand_gid
                    )
                    if cand_cluster is None or (
                        existing_cluster is not None
                        and cand_cluster["cluster_id"] == existing_cluster["cluster_id"]
                    ):
                        matching_gids.append(cand_gid)
                        scores.append(score)

            if len(matching_gids) < 2:
                continue

            avg_score = round(sum(scores) / len(scores), 4) if scores else 1.0
            now = datetime.now(timezone.utc)

            if existing_cluster is not None:
                merged_ids = list(
                    dict.fromkeys([*existing_cluster.get("grievance_ids", []), *matching_gids])
                )
                if len(merged_ids) > len(existing_cluster.get("grievance_ids", [])):
                    updated = await self._cluster_repo.update_cluster(
                        existing_cluster["cluster_id"],
                        {
                            "grievance_ids": merged_ids,
                            "average_similarity": avg_score,
                            "updated_at": now,
                        },
                    )
                    if updated is not None:
                        updated_count += 1
                        resp = _to_cluster_response(updated)
                        touched_clusters[resp.cluster_id] = resp
                        if self._audit is not None:
                            await self._audit.record_event(
                                event_type="GRIEVANCE_ADDED_TO_CLUSTER",
                                actor_type="AI_SYSTEM", action_result="grouped",
                                reasoning_summary="Matched incident grouping conditions.",
                                entity_type="cluster",
                                entity_id=resp.cluster_id,
                                metadata={
                                    "grievance_count": resp.grievance_count,
                                    "average_similarity": avg_score,
                                },
                            )
            else:
                cluster_id = await self._cluster_repo.generate_unique_cluster_id()
                loc = anchor.get("location", {})
                cluster_doc = {
                    "cluster_id": cluster_id,
                    "title": f"{anchor['category']} cluster — {loc.get('taluka', loc.get('district', 'Area'))}",
                    "summary": f"Grouped {len(matching_gids)} related {anchor['category']} grievances in {loc.get('district', 'district')}.",
                    "grievance_ids": matching_gids,
                    "category_id": anchor.get("category_id"),
                    "category": anchor["category"],
                    "location": {
                        "district": loc.get("district", "Unknown"),
                        "taluka": loc.get("taluka"),
                        "village_or_city": loc.get("village_or_city"),
                    },
                    "average_similarity": avg_score,
                    "status": "active",
                    "created_at": now,
                    "updated_at": now,
                }
                await self._cluster_repo.create(cluster_doc)
                created_count += 1
                resp = _to_cluster_response(cluster_doc)
                touched_clusters[resp.cluster_id] = resp
                if self._audit is not None:
                    await self._audit.record_event(
                        event_type="INCIDENT_CLUSTER_CREATED",
                        actor_type="AI_SYSTEM", action_result="grouped",
                        reasoning_summary="Matched incident grouping conditions.",
                        entity_type="cluster",
                        entity_id=cluster_id,
                        metadata={
                            "category_id": anchor.get("category_id"),
                            "grievance_count": len(matching_gids),
                            "average_similarity": avg_score,
                        },
                    )

        if grievance_id and not found:
            raise GrievanceNotFoundError(f"Grievance '{grievance_id}' not found.")
        return ClusterDetectResponse(
            evaluated_grievances=evaluated,
            clusters_created=created_count,
            clusters_updated=updated_count,
            clusters=list(touched_clusters.values()),
            advisory_duplicates=advisory,
        )

    async def list_clusters(
        self,
        *,
        status: str | None = None,
        category_id: str | None = None,
        district: str | None = None,
        search: str | None = None,
        page: int = 1,
        page_size: int = 20,
    ) -> IncidentClusterListResponse:
        """Return paginated incident clusters."""
        docs, total = await self._cluster_repo.list_clusters(
            status=status,
            category_id=category_id,
            district=district,
            search=search,
            page=page,
            page_size=page_size,
        )
        total_pages = math.ceil(total / page_size) if total > 0 else 0
        return IncidentClusterListResponse(
            items=[_to_cluster_response(doc) for doc in docs],
            total=total,
            page=page,
            page_size=page_size,
            total_pages=total_pages,
        )

    async def get_cluster(self, cluster_id: str) -> IncidentClusterResponse:
        """Retrieve a single incident cluster by cluster_id."""
        doc = await self._cluster_repo.get_by_cluster_id(cluster_id)
        if doc is None:
            raise ClusterNotFoundError(f"Incident cluster '{cluster_id}' not found.")
        return _to_cluster_response(doc)

    async def add_grievance_to_cluster(
        self,
        cluster_id: str,
        payload: AddGrievanceToClusterRequest,
    ) -> IncidentClusterResponse:
        """Attach an existing grievance to a cluster, enforcing single active membership."""
        cluster = await self._cluster_repo.get_by_cluster_id(cluster_id)
        if cluster is None:
            raise ClusterNotFoundError(f"Incident cluster '{cluster_id}' not found.")

        grievance = await self._grievance_repo.get_by_grievance_id(payload.grievance_id)
        if grievance is None:
            raise GrievanceNotFoundError(f"Grievance '{payload.grievance_id}' not found.")

        if not _eligible_for_matching(grievance):
            raise ClusterMembershipError("This grievance requires independent handling.")
        existing_active = await self._cluster_repo.find_active_cluster_for_grievance(
            payload.grievance_id
        )
        if existing_active is not None and existing_active["cluster_id"] != cluster_id:
            raise ClusterMembershipError(
                f"Grievance '{payload.grievance_id}' already belongs to active cluster '{existing_active['cluster_id']}'."
            )

        current_ids = list(cluster.get("grievance_ids", []))
        if payload.grievance_id not in current_ids:
            current_ids.append(payload.grievance_id)

        updates: dict[str, Any] = {
            "grievance_ids": current_ids,
            "updated_at": datetime.now(timezone.utc),
        }
        if payload.similarity_score is not None:
            updates["average_similarity"] = payload.similarity_score

        updated = await self._cluster_repo.update_cluster(cluster_id, updates)
        if updated is None:
            raise ClusterNotFoundError(f"Incident cluster '{cluster_id}' not found.")

        if self._audit is not None:
            await self._audit.record_event(
                event_type="GRIEVANCE_ADDED_TO_CLUSTER",
                actor_type="officer",
                entity_type="cluster",
                entity_id=cluster_id,
                metadata={"grievance_id": payload.grievance_id},
            )
        return _to_cluster_response(updated)

    async def update_cluster(
        self,
        cluster_id: str,
        payload: ClusterUpdateRequest,
    ) -> IncidentClusterResponse:
        """Update permitted cluster metadata or status."""
        existing = await self._cluster_repo.get_by_cluster_id(cluster_id)
        if existing is None:
            raise ClusterNotFoundError(f"Incident cluster '{cluster_id}' not found.")

        updates = payload.model_dump(exclude_unset=True)
        updates["updated_at"] = datetime.now(timezone.utc)
        changed = updates.get("status") and updates["status"] != existing["status"]
        updated = await self._cluster_repo.update_cluster(cluster_id, updates, existing["status"] if changed else None)
        if changed and updated and self._notifications:
            try:
                await self._notifications.notify_incident_progress(cluster_id, updated["status"], updated["updated_at"])
            except Exception as exc:
                logger.warning("Incident progress notification unavailable (%s)", type(exc).__name__)
        if updated is None:
            raise ClusterNotFoundError(f"Incident cluster '{cluster_id}' not found.")

        if self._audit is not None:
            await self._audit.record_event(
                event_type="CLUSTER_UPDATED",
                actor_type="officer",
                entity_type="cluster",
                entity_id=cluster_id,
                metadata={"updated_fields": list(updates.keys())},
            )
        return _to_cluster_response(updated)

    async def _nearby_vector(self, text):
        if isinstance(self._embedding_service, GeminiEmbeddingService):
            return await self._embedding_service.embed_nearby(text)
        return await self._get_or_compute_embedding(text)

    async def _nearby(self, owner, text, location, category_id, selected=None, report=None):
        if not owner or not text.strip() or not category_id or not same_place(location, location):
            return None
        now = datetime.now(timezone.utc)
        snapshot = await PolicyStore(self._cluster_repo.database).active()
        decision = evaluate(snapshot, Case(category_id=category_id, taluka=location["taluka"],
                                           submitted_on=now.date()))
        category = snapshot.categories[category_id]
        if decision.sensitive or decision.identity_hiding or not category.subcategory:
            return None
        if report and (report.get("privacy_uncertain") or report.get("identity_protection_enabled_at")):
            return None
        if report and (report.get("department_id") != decision.department_id
                       or report.get("untrusted_action_denied")
                       or report.get("policy_version", snapshot.version) != snapshot.version):
            return None
        cutoff = now - timedelta(days=self._time_window_days)
        candidates = await self._grievance_repo.nearby_candidates(
            category_id, decision.department_id, cutoff, now, location)
        eligible = []
        for row in candidates:
            if report and row["grievance_id"] == report["grievance_id"]:
                continue
            previous = row.get("live_policy_decision") or {}
            if (row.get("identity_protection_enabled_at") or row.get("untrusted_action_denied")
                    or previous.get("sensitive") or previous.get("identity_hiding")):
                continue
            loc = dict(row["location"])
            if row.get("broad_location_locality"):
                loc.setdefault("locality", row["broad_location_locality"])
            if not same_place(location, loc):
                continue
            if row.get("subcategory") and normalize(row["subcategory"]) != normalize(category.subcategory):
                continue
            other = f"{row['title']} {row['description']}"
            if compatible_issue(text, other):
                eligible.append((row, other))
        memberships = await self._cluster_repo.nearby_memberships([r["grievance_id"] for r, _ in eligible])
        # Identical reports can be recognized even during an embedding outage.
        normalized = normalize(text)
        eligible.sort(key=lambda pair: normalize(pair[1]) != normalized)
        best, query, remaining = None, None, 3
        for row, other in eligible:
            gid = row["grievance_id"]
            cluster = memberships.get(gid)
            if cluster and (cluster["status"] not in ("active", "monitoring")
                            or cluster.get("category_id") != category_id
                            or (_as_utc(cluster.get("created_at")) or now) < cutoff
                            or any(normalize(cluster["location"].get(k)) != normalize(location[k])
                                   for k in ("district", "taluka"))):
                continue
            cid = cluster["cluster_id"] if cluster else None
            if row.get("followed_cluster_id") and row["followed_cluster_id"] != cid:
                continue
            def token(target):
                return reference(owner, gid, target, snapshot.version, decision.department_id, category_id, selected)
            # A standalone anchor may have acquired a cluster during this citizen's review.
            if selected and not any(hmac.compare_digest(selected, token(c)) for c in (cid, None)):
                continue
            if normalized and normalized == normalize(other):
                return 1.0, row, cluster, decision, category, token(cid)
            if query is None:
                query = await self._nearby_vector(text)
                if not query:
                    return None
            vector = row.get("embedding")
            if (not vector or len(vector) != len(query)
                    or row.get("embedding_model", EMBEDDING_MODEL) != EMBEDDING_MODEL):
                if not remaining:
                    continue
                remaining -= 1
                vector = await self._nearby_vector(other)
            if not vector or len(vector) != len(query):
                continue
            score = _cosine_similarity(query, vector)
            if score >= self._duplicate_threshold and (not best or score > best[0]):
                best = score, row, cluster, decision, category, token(cid)
        return best

    async def find_nearby_incident(self, *, text, district, taluka, category_id,
                                   village_or_city=None, owner=None):
        location = dict(district=district, taluka=taluka, village_or_city=village_or_city)
        try:
            match = await asyncio.wait_for(self._nearby(owner, text, location, category_id), 4)
            if match:
                score, row, cluster, decision, category, token = match
                return NearbyIncidentSuggestion(
                    cluster_id=token, category=category.category, summary=category.subcategory,
                    district=district, taluka=taluka, department=decision.department_name,
                    reported_at=row["submission_date"], related_count=cluster["count"] if cluster else 1,
                    similarity_score=score, status=cluster["status"] if cluster else "active")
        except Exception as exc:
            logger.warning("Nearby search skipped (%s)", type(exc).__name__)
        return None

    async def get_linked_incident_summary(
        self,
        cluster_id: str,
    ) -> LinkedIncidentSummary | None:
        """Return privacy-safe aggregate status for a followed incident cluster."""
        cleaned_id = cluster_id.strip()
        if not cleaned_id:
            return None
        cluster = await self._cluster_repo.get_by_cluster_id(cleaned_id)
        if cluster is None:
            return None
        return build_linked_incident_summary(cluster)

    async def link_following_grievance(
        self,
        *,
        cluster_id: str,
        grievance_doc: dict[str, Any],
        category_doc: dict[str, Any] | None = None,
    ) -> FollowIncidentLinkResult:
        """Revalidate eligibility server-side and atomically link a grievance to an incident cluster."""
        doc = grievance_doc
        denied = FollowIncidentLinkResult(False, reason="The suggestion expired or no longer matches.")
        if (len(cluster_id) != REFERENCE_LENGTH or not cluster_id.isascii() or not doc.get("submitted_by_user_id")
                or doc.get("is_sensitive") is not False or doc.get("identity_hiding_required") is not False
                or doc.get("status") in {"closed", "resolved"}
                or doc.get("identity_protected") or not category_doc
                or category_doc.get("sensitive") is not False or category_doc.get("identity_hiding") is not False):
            return denied
        match = await asyncio.wait_for(self._nearby(
            doc["submitted_by_user_id"], f"{doc['title']} {doc['description']}",
            doc["location"], doc["category_id"], cluster_id, doc), 4)
        if not match:
            return denied
        score, member, cluster, decision, category, _ = match
        current = await self._cluster_repo.follow(member, doc, cluster, decision, score, category.category)
        if self._audit:
            try:
                await self._audit.record_event(
                    event_type="GRIEVANCE_FOLLOWED_INCIDENT", actor_type="citizen",
                    actor_id=doc["submitted_by_user_id"], entity_type="grievance",
                    entity_id=doc["grievance_id"], action_result="linked")
            except Exception:
                logger.warning("Incident link audit unavailable")
        return FollowIncidentLinkResult(True, current["cluster_id"], build_linked_incident_summary(current))
