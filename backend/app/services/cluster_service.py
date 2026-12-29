
"""Duplicate detection and incident clustering reusing Phase 6 RAG infrastructure."""

from __future__ import annotations

import logging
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
    return doc.get("is_sensitive") is False and doc.get("identity_hiding_required") is False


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
    ) -> None:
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
                    exact_id=grievance_id, page=page, page_size=200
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
                if not self._same_location(anchor, candidate):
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
        updated = await self._cluster_repo.update_cluster(cluster_id, updates)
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
    async def _collect_eligible_nearby_members(
        self,
        *,
        clusters: list[dict[str, Any]],
        district: str,
        taluka: str,
        category_id: str,
        exclude_grievance_id: str | None = None,
    ) -> list[tuple[dict[str, Any], dict[str, Any]]]:
        """Load active, non-sensitive, non-expired cluster members matching location/category."""
        cutoff = datetime.now(timezone.utc) - timedelta(days=self._time_window_days)
        norm_district = district.strip().casefold()
        norm_taluka = taluka.strip().casefold()
        eligible_pairs: list[tuple[dict[str, Any], dict[str, Any]]] = []

        for cluster in clusters:
            if cluster.get("status") not in {"active", "monitoring"}:
                continue
            member_ids = [
                gid
                for gid in (cluster.get("grievance_ids") or [])
                if gid != exclude_grievance_id
            ]
            if not member_ids:
                continue

            members: list[dict[str, Any] | None] = []
            for grievance_id in member_ids:
                members.append(
                    await self._grievance_repo.get_by_grievance_id(grievance_id)
                )

            if any(
                member is None
                or member.get("is_sensitive") is not False
                or member.get("identity_hiding_required") is not False
                for member in members
            ):
                continue

            for member in members:
                assert member is not None
                if member.get("status") in {"resolved", "closed"}:
                    continue

                location = member.get("location") or {}
                if (
                    str(location.get("district") or "").strip().casefold() != norm_district
                    or str(location.get("taluka") or "").strip().casefold() != norm_taluka
                    or member.get("category_id") != category_id
                ):
                    continue

                submitted = _as_utc(member.get("submission_date")) or _as_utc(
                    member.get("created_at")
                )
                if submitted is None or submitted < cutoff:
                    continue

                eligible_pairs.append((cluster, member))

        return eligible_pairs

    async def find_nearby_incident(
        self,
        *,
        text: str,
        district: str,
        taluka: str,
        category_id: str,
    ) -> NearbyIncidentSuggestion | None:
        """Find a privacy-safe similar active incident."""
        if not all(value.strip() for value in (text, district, taluka, category_id)):
            return None

        try:
            clusters = await self._cluster_repo.find_nearby_active_clusters(
                district=district,
                taluka=taluka,
                category_id=category_id,
                time_window_days=self._time_window_days,
            )
            if not clusters:
                return None

            eligible_pairs = await self._collect_eligible_nearby_members(
                clusters=clusters,
                district=district,
                taluka=taluka,
                category_id=category_id,
            )
            if not eligible_pairs:
                return None

            query_vector = await self._get_or_compute_embedding(text)
            if not query_vector:
                return None

            best_match: NearbyIncidentSuggestion | None = None
            best_score = self._duplicate_threshold
            remaining_embedding_calls = 3

            for cluster, member in eligible_pairs:
                raw_member_vec = member.get("embedding")
                member_vector = (
                    raw_member_vec
                    if isinstance(raw_member_vec, list)
                    and len(raw_member_vec) == len(query_vector)
                    else None
                )
                if not member_vector:
                    if remaining_embedding_calls <= 0:
                        continue
                    remaining_embedding_calls -= 1
                    member_text = (
                        f"{member.get('title', '')} "
                        f"{member.get('description', '')}"
                    ).strip()
                    member_vector = await self._get_or_compute_embedding(member_text)

                if not member_vector:
                    continue

                score = _cosine_similarity(query_vector, member_vector)
                if score >= best_score:
                    best_score = score
                    cluster_loc = cluster.get("location") or {}
                    best_match = NearbyIncidentSuggestion(
                        cluster_id=str(cluster["cluster_id"]),
                        category=str(cluster["category"]),
                        district=str(cluster_loc.get("district") or district).strip(),
                        taluka=str(cluster_loc.get("taluka") or taluka).strip(),
                        similarity_score=round(score, 4),
                        status=cluster["status"],
                    )

            return best_match

        except Exception as exc:
            logger.warning(
                "Nearby incident search skipped (%s).",
                type(exc).__name__,
            )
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
        cleaned_cluster_id = cluster_id.strip()
        grievance_id = str(grievance_doc.get("grievance_id") or "").strip()
        if not cleaned_cluster_id or not grievance_id:
            return FollowIncidentLinkResult(
                linked=False,
                reason="Invalid incident or grievance reference.",
            )

        # Reject sensitive, identity-protected, or uncertain-sensitivity grievances.
        if (
            grievance_doc.get("is_sensitive") is not False
            or grievance_doc.get("identity_hiding_required") is not False
        ):
            return FollowIncidentLinkResult(
                linked=False,
                reason="Sensitive or identity-protected grievances cannot be linked to public incidents.",
            )
        if category_doc is not None and (
            category_doc.get("sensitive") is not False
            or category_doc.get("identity_hiding") is not False
        ):
            return FollowIncidentLinkResult(
                linked=False,
                reason="Category policy requires independent officer handling.",
            )

        category_id = str(grievance_doc.get("category_id") or "").strip()
        loc = grievance_doc.get("location") or {}
        district = str(loc.get("district") or "").strip()
        taluka = str(loc.get("taluka") or "").strip()
        if not category_id or not district or not taluka:
            return FollowIncidentLinkResult(
                linked=False,
                reason="Complete category and location details are required to link an incident.",
            )

        cluster = await self._cluster_repo.get_by_cluster_id(cleaned_cluster_id)
        if cluster is None:
            return FollowIncidentLinkResult(
                linked=False,
                reason="The selected nearby incident no longer exists.",
            )
        if cluster.get("status") not in {"active", "monitoring"}:
            return FollowIncidentLinkResult(
                linked=False,
                reason="The selected nearby incident is no longer active.",
            )
        if str(cluster.get("category_id") or "").strip() != category_id:
            return FollowIncidentLinkResult(
                linked=False,
                reason="Your submitted category does not match the selected incident.",
            )

        cluster_loc = cluster.get("location") or {}
        if (
            str(cluster_loc.get("district") or "").strip().casefold() != district.casefold()
            or str(cluster_loc.get("taluka") or "").strip().casefold() != taluka.casefold()
        ):
            return FollowIncidentLinkResult(
                linked=False,
                reason="Your submitted location does not match the selected incident area.",
            )

        cutoff = datetime.now(timezone.utc) - timedelta(days=self._time_window_days)
        cluster_created = _as_utc(cluster.get("created_at"))
        eligible_pairs = await self._collect_eligible_nearby_members(
            clusters=[cluster],
            district=district,
            taluka=taluka,
            category_id=category_id,
            exclude_grievance_id=grievance_id,
        )
        if not eligible_pairs or (cluster_created is not None and cluster_created < cutoff):
            return FollowIncidentLinkResult(
                linked=False,
                reason="The selected nearby incident has expired or has no eligible active records.",
            )

        # Prevent duplicate/conflicting active cluster membership.
        existing_active = await self._cluster_repo.find_active_cluster_for_grievance(
            grievance_id
        )
        if existing_active is not None:
            if existing_active.get("cluster_id") == cleaned_cluster_id:
                return FollowIncidentLinkResult(
                    linked=True,
                    cluster_id=cleaned_cluster_id,
                    summary=build_linked_incident_summary(existing_active),
                )
            return FollowIncidentLinkResult(
                linked=False,
                reason="This grievance is already linked to another active incident.",
            )

        # Verify semantic similarity against final submitted complaint when embedding service is active.
        if self._embedding_service is not None:
            submitted_text = (
                f"{grievance_doc.get('title', '')} {grievance_doc.get('description', '')}"
            ).strip()
            query_vector = await self._get_or_compute_embedding(submitted_text)
            if not query_vector:
                return FollowIncidentLinkResult(
                    linked=False,
                    reason="Unable to verify semantic similarity with the selected incident right now.",
                )

            best_score = 0.0
            compared = False
            remaining_embedding_calls = 3
            for _cls, member in eligible_pairs:
                raw_member_vec = member.get("embedding")
                member_vector = (
                    raw_member_vec
                    if isinstance(raw_member_vec, list)
                    and len(raw_member_vec) == len(query_vector)
                    else None
                )
                if not member_vector:
                    if remaining_embedding_calls <= 0:
                        continue
                    remaining_embedding_calls -= 1
                    member_text = (
                        f"{member.get('title', '')} {member.get('description', '')}"
                    ).strip()
                    member_vector = await self._get_or_compute_embedding(member_text)
                if not member_vector:
                    continue
                compared = True
                best_score = max(best_score, _cosine_similarity(query_vector, member_vector))

            if not compared or best_score < self._duplicate_threshold:
                return FollowIncidentLinkResult(
                    linked=False,
                    reason="Your final complaint details differ from the selected nearby incident.",
                )

        now = datetime.now(timezone.utc)
        updated_cluster = await self._cluster_repo.add_grievance_atomically(
            cluster_id=cleaned_cluster_id,
            grievance_id=grievance_id,
            updated_at=now,
        )
        if updated_cluster is None:
            return FollowIncidentLinkResult(
                linked=False,
                reason="The selected nearby incident could not be linked.",
            )

        if self._audit is not None:
            await self._audit.record_event(
                event_type="GRIEVANCE_FOLLOWED_INCIDENT",
                actor_type="citizen",
                actor_id=grievance_doc.get("submitted_by_user_id"),
                entity_type="cluster",
                entity_id=cleaned_cluster_id,
                metadata={
                    "grievance_id": grievance_id,
                    "category_id": category_id,
                },
            )

        return FollowIncidentLinkResult(
            linked=True,
            cluster_id=cleaned_cluster_id,
            summary=build_linked_incident_summary(updated_cluster),
        )
