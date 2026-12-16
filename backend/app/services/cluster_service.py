"""Duplicate detection and incident clustering reusing Phase 6 RAG infrastructure."""

from __future__ import annotations

import logging
import math
import re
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
)
from app.services.audit_service import AuditService
from app.services.grievance_service import GrievanceNotFoundError

logger = logging.getLogger(__name__)

_TOKEN_RE = re.compile(r"\w+", re.UNICODE)


class ClusterNotFoundError(LookupError):
    """Raised when a requested cluster_id does not exist."""


class ClusterMembershipError(ValueError):
    """Raised when a grievance cannot be added to a cluster (e.g. already in an active cluster)."""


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

    async def detect_advisory_duplicates(
        self,
        target_doc: dict[str, Any],
    ) -> list[DuplicateCandidate]:
        """Identify advisory potential duplicates across operational and historical grievances."""
        candidates: list[DuplicateCandidate] = []
        target_gid = target_doc["grievance_id"]
        target_text = f"{target_doc.get('title', '')} {target_doc.get('description', '')}".strip()

        # 1. Operational grievances check (multi-factor: semantic + category + location + time)
        existing_docs, _ = await self._grievance_repo.list_grievances(page=1, page_size=100)
        vec_cache: dict[str, list[float] | None] = {}
        for other in existing_docs:
            if other["grievance_id"] == target_gid:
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
                logger.debug("Historical RAG duplicate check skipped (%s).", type(exc).__name__)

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
        all_docs, _ = await self._grievance_repo.list_grievances(page=1, page_size=200)

        if grievance_id:
            target = next((d for d in all_docs if d["grievance_id"] == grievance_id), None)
            if target is None:
                raise GrievanceNotFoundError(f"Grievance '{grievance_id}' not found.")
            anchors = [target]
            advisory = await self.detect_advisory_duplicates(target)
        else:
            anchors = all_docs
            advisory = []

        vec_cache: dict[str, list[float] | None] = {}
        created_count = 0
        updated_count = 0
        touched_clusters: dict[str, IncidentClusterResponse] = {}

        for anchor in anchors:
            anchor_gid = anchor["grievance_id"]
            if anchor.get("status") in {"resolved", "closed"}:
                continue

            existing_cluster = await self._cluster_repo.find_active_cluster_for_grievance(
                anchor_gid
            )

            matching_gids: list[str] = [anchor_gid]
            scores: list[float] = []

            for candidate in all_docs:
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
                                actor_type="system",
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
                        actor_type="system",
                        entity_type="cluster",
                        entity_id=cluster_id,
                        metadata={
                            "category_id": anchor.get("category_id"),
                            "grievance_count": len(matching_gids),
                            "average_similarity": avg_score,
                        },
                    )

        return ClusterDetectResponse(
            evaluated_grievances=len(anchors),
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
