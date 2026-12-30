"""Deterministic SLA intelligence and idempotent escalation service."""

from app.services.identity import operational_title
import asyncio
import logging
import math
import uuid
from collections.abc import Callable
from datetime import datetime, timedelta, timezone
from typing import Any

from app.database.grievance_repository import GrievanceRepository
from app.database.reference_repository import ReferenceRepository
from app.database.sla_repository import SlaRepository
from app.schemas.sla import (
    HistoricalValidationResponse,
    SlaAlertListResponse,
    SlaAlertResponse,
    SlaAlertTier,
    SlaBatchEvaluationResponse,
    SlaEscalationListResponse,
    SlaEscalationResponse,
    SlaGrievanceDetail,
    SlaGrievanceListResponse,
    SlaStatus,
    SlaSummaryResponse,
)
from app.services.audit_service import AuditService

from app.services.continuity import Continuity, PolicyLookup, utc
from app.services.grievance_service import GrievanceNotFoundError
from app.services.notification_service import NotificationService
from app.services.predictive_sla_service import (
    HistoricalDurationPredictor,
    PredictiveSlaEvaluation,
    evaluate_predictive_sla,
    validate_time_holdout,
)
from app.services.priority_service import PriorityScoringService

# Share only overlapping identical reads. Never reuse a completed case snapshot.
_pending: dict[tuple, asyncio.Task] = {}
# Bounded to one database and model. Only historical training statistics are reused.
_history_cache: tuple[Any, tuple, float, HistoricalDurationPredictor] | None = None


def _as_utc(value: Any) -> datetime | None:
    if not isinstance(value, datetime):
        return None
    if value.tzinfo is None:
        return value.replace(tzinfo=timezone.utc)
    return value.astimezone(timezone.utc)


def _to_escalation_response(doc: dict[str, Any]) -> SlaEscalationResponse:
    return SlaEscalationResponse(
        escalation_id=doc["escalation_id"],
        grievance_id=doc["grievance_id"],
        escalation_level=doc["escalation_level"],
        sla_status=doc["sla_status"],
        category_id=doc.get("category_id"),
        department_id=doc.get("department_id"),
        assigned_department=doc.get("assigned_department"),
        due_date=doc.get("due_date"),
        overdue_hours=float(doc.get("overdue_hours", 0.0)),
        created_at=doc["created_at"],
    )


def _to_alert_response(doc: dict[str, Any]) -> SlaAlertResponse:
    return SlaAlertResponse(
        alert_id=doc["alert_id"],
        grievance_id=doc["grievance_id"],
        alert_tier=doc["alert_tier"],
        risk_classification=doc["risk_classification"],
        category_id=doc.get("category_id"),
        department_id=doc.get("department_id"),
        assigned_department=doc.get("assigned_department"),
        explanation=str(doc.get("explanation", "")),
        active=bool(doc.get("active", True)),
        created_at=doc["created_at"],
        updated_at=doc["updated_at"],
    )


class SlaService:
    """Evaluates grievance SLA deadlines against grievance_categories.sla_days."""

    def __init__(
        self,
        *,
        grievance_repository: GrievanceRepository,
        reference_repository: ReferenceRepository,
        sla_repository: SlaRepository,
        audit_service: AuditService | None = None,
        notification_service: NotificationService | None = None,
        database: Any = None,
        at_risk_ratio: float = 0.75,
        at_risk_hours_threshold: float = 24.0,
        early_warning_ratio: float = 0.65,
        high_risk_ratio: float = 0.85,
        min_samples_taluka: int = 3,
        min_samples_district: int = 5,
        min_samples_category: int = 5,
        model_version: str = "hist-median-v1",
        clock: Callable[[], datetime] = lambda: datetime.now(timezone.utc),
        policy_lookup: PolicyLookup | None = None,
        reminder_hours: int = 24,
        priority_version: str = "holistic-v1",
    ) -> None:
        self._grievance_repo = grievance_repository
        self._reference_repo = reference_repository
        self._sla_repo = sla_repository
        self._audit = audit_service
        self._notifications = notification_service if policy_lookup is None else None
        self._database = database
        self._clock = lambda: utc(clock())
        self._continuity = (
            Continuity(database, policy_lookup, self._clock, reminder_hours)
            if policy_lookup is not None else None
        )
        self._at_risk_ratio = at_risk_ratio
        self._at_risk_hours = at_risk_hours_threshold
        self._early_warning_ratio = early_warning_ratio
        self._high_risk_ratio = high_risk_ratio
        self._min_samples_taluka = min_samples_taluka
        self._min_samples_district = min_samples_district
        self._min_samples_category = min_samples_category
        self._model_version = model_version
        self._priority_service = PriorityScoringService(version=priority_version)
        self._cached_predictor: HistoricalDurationPredictor | None = None
        self._cached_history_rows: list[dict[str, Any]] | None = None

    async def _load_history_records(self) -> list[dict[str, Any]]:
        if self._cached_history_rows is not None:
            return self._cached_history_rows
        if self._database is None:
            return []
        try:
            cursor = self._database["grievance_history"].find(
                {},
                {
                    "status": 1,
                    "category_id": 1,
                    "broad_location_taluka": 1,
                    "district": 1,
                    "submission_date": 1,
                    "resolution_date": 1,
                },
            )
            rows = await cursor.limit(5000).to_list(length=5000)
            self._cached_history_rows = rows
            return rows
        except Exception:
            return []

    async def _load_predictor(self) -> HistoricalDurationPredictor:
        global _history_cache
        if self._cached_predictor is not None:
            return self._cached_predictor
        config = (self._min_samples_taluka, self._min_samples_district,
                  self._min_samples_category, self._model_version)
        now = asyncio.get_running_loop().time()
        if _history_cache is not None:
            database, key, expires, model = _history_cache
            if database is self._database and key == config and expires > now:
                self._cached_predictor = model
                return model
        rows = await self._load_history_records()
        self._cached_predictor = HistoricalDurationPredictor(
            rows,
            min_samples_taluka=self._min_samples_taluka,
            min_samples_district=self._min_samples_district,
            min_samples_category=self._min_samples_category,
            model_version=self._model_version,
        )
        if rows:
            _history_cache = (self._database, config, now + 600, self._cached_predictor)
        return self._cached_predictor

    async def _load_sla_days_map(self) -> dict[str, int]:
        categories = await self._reference_repo.sla_categories()
        sla_map: dict[str, int] = {}
        for cat in categories:
            cat_id = cat.get("category_id")
            raw_days = cat.get("sla_days")
            if isinstance(cat_id, str) and isinstance(raw_days, int) and raw_days >= 1:
                sla_map[cat_id] = raw_days
        return sla_map

    def _predict(self, doc: dict[str, Any], active_predictor: HistoricalDurationPredictor,
                 sla_days: int | None, current_time: datetime) -> PredictiveSlaEvaluation:
        pred = evaluate_predictive_sla(
            doc,
            predictor=active_predictor,
            sla_days=doc.get("sla_days") or sla_days,
            now=current_time,
            early_warning_ratio=self._early_warning_ratio,
            at_risk_ratio=self._at_risk_ratio,
            high_risk_ratio=self._high_risk_ratio,
            at_risk_hours_threshold=self._at_risk_hours,
        )
        # Keep the original age and historical estimate, but compare it against
        # the current owner's deadline, including sub-day escalation windows.
        deadline = doc.get("sla_stage_due_at") or doc.get("due_at")
        start = _as_utc(doc.get("submission_date")) or _as_utc(doc.get("created_at"))
        if not deadline or not start or pred.sla_status == "RESOLVED":
            return pred
        due = utc(deadline)
        duration = (due - start).total_seconds()
        ratio = (current_time - start).total_seconds() / duration if duration > 0 else 1
        remaining = (due - current_time).total_seconds() / 3600
        late = bool(pred.predicted_completion_date and pred.predicted_completion_date > due)
        if remaining <= 0:
            risk, tier = "BREACHED", "BREACHED"
        elif late or remaining <= self._at_risk_hours or ratio >= self._at_risk_ratio:
            risk = "AT_RISK"
            tier = "HIGH_RISK" if late or ratio >= self._high_risk_ratio else "EARLY_WARNING"
        else:
            risk = "ON_TRACK"
            tier = "EARLY_WARNING" if ratio >= self._early_warning_ratio else None
        return pred.model_copy(update={
            "sla_status": risk, "risk_classification": risk, "alert_tier": tier,
            "historical_ratio_to_sla": (round(pred.historical_median_hours * 3600 / duration, 2)
                                        if pred.historical_median_hours and duration > 0 else None),
            "risk_explanation": f"Current service deadline {due.isoformat()}. "
                                f"Remaining hours {remaining:.2f}. Risk {risk}.",
        })

    def evaluate_grievance_sla(
        self,
        doc: dict[str, Any],
        *,
        sla_days_map: dict[str, int],
        now: datetime | None = None,
        predictor: HistoricalDurationPredictor | None = None,
    ) -> SlaGrievanceDetail:
        """Deterministically calculate SLA metrics and predictive risk for a grievance document."""
        current_time = now or self._clock()
        grievance_status = str(doc.get("status", "submitted"))
        category_id = doc.get("category_id")
        sla_days = sla_days_map.get(category_id) if isinstance(category_id, str) else None
        sla_days = doc.get("sla_days") or sla_days
        deadline = doc.get("sla_stage_due_at") or doc.get("due_at")
        submitted_at = _as_utc(doc.get("submission_date")) or _as_utc(doc.get("created_at"))
        location = doc.get("location") if isinstance(doc.get("location"), dict) else {}
        taluka = doc.get("broad_location_taluka") or location.get("taluka")
        priority_eval = self._priority_service.evaluate_document(doc, now=current_time)
        priority_score = doc.get("priority_score") if isinstance(doc.get("priority_score"), int) else priority_eval.priority_score
        priority_band = str(doc.get("priority_band") or priority_eval.priority_band)

        active_predictor = predictor or HistoricalDurationPredictor(
            [],
            min_samples_taluka=self._min_samples_taluka,
            min_samples_district=self._min_samples_district,
            min_samples_category=self._min_samples_category,
            model_version=self._model_version,
        )
        pred = self._predict(doc, active_predictor, sla_days, current_time)

        if grievance_status in {"resolved", "closed"}:
            due_date = (
                submitted_at + timedelta(days=sla_days)
                if (submitted_at is not None and sla_days is not None)
                else None
            )
            elapsed_hours = (
                round(max(0.0, (current_time - submitted_at).total_seconds() / 3600.0), 2)
                if submitted_at is not None
                else 0.0
            )
            return SlaGrievanceDetail(
                grievance_id=doc["grievance_id"],
                title=operational_title(doc),
                category_id=category_id,
                category=doc["category"],
                department_id=doc.get("department_id"),
                assigned_department=doc.get("assigned_department"),
                broad_location_taluka=taluka,
                priority=str(doc.get("priority", "medium")),
                priority_score=priority_score,
                priority_band=priority_band,
                grievance_status=grievance_status,
                sla_days=sla_days,
                submission_timestamp=submitted_at,
                due_date=utc(deadline) if deadline else due_date,
                elapsed_hours=elapsed_hours,
                remaining_hours=0.0,
                overdue_hours=0.0,
                sla_status="RESOLVED",
                policy_available=sla_days is not None,
                predicted_remaining_hours=0.0,
                risk_classification="RESOLVED",
                risk_explanation=pred.risk_explanation,
                prediction_model_version=pred.model_version,
                prediction_evaluated_at=pred.evaluated_at,
                latest_alert_at=_as_utc(doc.get("latest_sla_alert_at")),
            )

        if submitted_at is None or (sla_days is None and not deadline):
            return SlaGrievanceDetail(
                grievance_id=doc["grievance_id"],
                title=operational_title(doc),
                category_id=category_id,
                category=doc["category"],
                department_id=doc.get("department_id"),
                assigned_department=doc.get("assigned_department"),
                broad_location_taluka=taluka,
                priority=str(doc.get("priority", "medium")),
                priority_score=priority_score,
                priority_band=priority_band,
                grievance_status=grievance_status,
                sla_days=sla_days,
                submission_timestamp=submitted_at,
                due_date=None,
                elapsed_hours=0.0,
                remaining_hours=0.0,
                overdue_hours=0.0,
                sla_status="ON_TRACK",
                policy_available=False,
                risk_classification="ON_TRACK",
                risk_explanation=pred.risk_explanation,
                prediction_model_version=pred.model_version,
                prediction_evaluated_at=pred.evaluated_at,
                latest_alert_at=_as_utc(doc.get("latest_sla_alert_at")),
            )

        due_date = utc(deadline) if deadline else submitted_at + timedelta(days=sla_days)
        total_hours = (due_date - submitted_at).total_seconds() / 3600
        elapsed_hours = max(0.0, (current_time - submitted_at).total_seconds() / 3600.0)
        delta_hours = (due_date - current_time).total_seconds() / 3600.0

        if delta_hours <= 0.0:
            sla_status: SlaStatus = "BREACHED"
            remaining_hours = 0.0
            overdue_hours = round(abs(delta_hours), 2)
        elif (
            delta_hours <= self._at_risk_hours
            or elapsed_hours >= total_hours * self._at_risk_ratio
            or pred.risk_classification == "AT_RISK"
        ):
            sla_status = "AT_RISK"
            remaining_hours = round(delta_hours, 2)
            overdue_hours = 0.0
        else:
            sla_status = "ON_TRACK"
            remaining_hours = round(delta_hours, 2)
            overdue_hours = 0.0

        return SlaGrievanceDetail(
            grievance_id=doc["grievance_id"],
            title=operational_title(doc),
            category_id=category_id,
            category=doc["category"],
            department_id=doc.get("department_id"),
            assigned_department=doc.get("assigned_department"),
            broad_location_taluka=taluka,
            priority=str(doc.get("priority", "medium")),
            priority_score=priority_score,
            priority_band=priority_band,
            grievance_status=grievance_status,
            sla_days=sla_days,
            submission_timestamp=submitted_at,
            due_date=due_date,
            elapsed_hours=round(elapsed_hours, 2),
            remaining_hours=remaining_hours,
            overdue_hours=overdue_hours,
            sla_status=sla_status,
            policy_available=True,
            predicted_duration_hours=pred.predicted_duration_hours,
            predicted_completion_date=pred.predicted_completion_date,
            predicted_remaining_hours=pred.predicted_remaining_hours,
            historical_median_hours=pred.historical_median_hours,
            historical_p25_hours=pred.historical_p25_hours,
            historical_p75_hours=pred.historical_p75_hours,
            historical_sample_count=pred.historical_sample_count,
            historical_ratio_to_sla=pred.historical_ratio_to_sla,
            prediction_grouping_level=pred.prediction_grouping_level,
            prediction_confidence=pred.prediction_confidence,
            risk_classification=sla_status,
            risk_explanation=pred.risk_explanation,
            prediction_model_version=pred.model_version,
            prediction_evaluated_at=pred.evaluated_at,
            latest_alert_at=_as_utc(doc.get("latest_sla_alert_at")),
        )

    async def _maybe_record_escalation(self, detail: SlaGrievanceDetail) -> None:
        if detail.sla_status not in {"AT_RISK", "BREACHED"}:
            return

        now = self._clock()
        escalation_doc = {
            "escalation_id": f"ESC-{now.year}-{uuid.uuid4().hex[:10].upper()}",
            "grievance_id": detail.grievance_id,
            "escalation_level": detail.sla_status,
            "sla_status": detail.sla_status,
            "category_id": detail.category_id,
            "department_id": detail.department_id,
            "assigned_department": detail.assigned_department,
            "due_date": detail.due_date,
            "overdue_hours": detail.overdue_hours,
            "created_at": now,
        }
        persisted, created = await self._sla_repo.record_escalation_if_absent(escalation_doc)
        if created and self._audit is not None:
            await self._audit.record_event(
                event_type="SLA_ESCALATION_TRIGGERED",
                actor_type="AI_SYSTEM",
                action_result="created",
                reasoning_summary="Recorded an escalation under the SLA policy.",
                entity_type="grievance",
                entity_id=detail.grievance_id,
                metadata={
                    "escalation_id": persisted["escalation_id"],
                    "escalation_level": detail.sla_status,
                    "department_id": detail.department_id,
                    "overdue_hours": detail.overdue_hours,
                },
            )
        if created and self._notifications is not None:
            try:
                await self._notifications.notify_sla_risk(
                    grievance_id=detail.grievance_id,
                    sla_status=detail.sla_status,
                    department_id=detail.department_id,
                    assigned_department=detail.assigned_department,
                    overdue_hours=detail.overdue_hours,
                )
            except Exception:
                pass

    async def trigger_dispute_escalation(
        self,
        grievance_doc: dict[str, Any],
        *,
        reason: str = "citizen_disputed_resolution",
    ) -> tuple[dict[str, Any], bool]:
        """Record an idempotent escalation event when a citizen disputes a resolution."""
        if self._continuity:
            changed = await self._continuity.process(grievance_doc)
            current = await self._grievance_repo.get_by_grievance_id(grievance_doc["grievance_id"])
            return current or grievance_doc, changed
        sla_map = await self._load_sla_days_map()
        detail = self.evaluate_grievance_sla(grievance_doc, sla_days_map=sla_map)
        now = self._clock()
        escalation_doc = {
            "escalation_id": f"ESC-{now.year}-{uuid.uuid4().hex[:10].upper()}",
            "grievance_id": detail.grievance_id,
            "escalation_level": "CITIZEN_DISPUTED",
            "sla_status": detail.sla_status,
            "category_id": detail.category_id,
            "department_id": detail.department_id,
            "assigned_department": detail.assigned_department,
            "due_date": detail.due_date,
            "overdue_hours": detail.overdue_hours,
            "reason": reason,
            "created_at": now,
        }
        persisted, created = await self._sla_repo.record_escalation_if_absent(escalation_doc)
        if created and self._audit is not None:
            await self._audit.record_event(
                event_type="SLA_ESCALATION_TRIGGERED",
                actor_type="AI_SYSTEM",
                action_result="created",
                reasoning_summary="Recorded an escalation under the SLA policy.",
                entity_type="grievance",
                entity_id=detail.grievance_id,
                metadata={
                    "escalation_id": persisted["escalation_id"],
                    "escalation_level": "CITIZEN_DISPUTED",
                    "trigger": "citizen_dispute",
                    "department_id": detail.department_id,
                },
            )
        return persisted, created

    async def _evaluate_all(self, *, department_id=None, priority=None, sync_escalations=True, defer=None):
        key = (asyncio.get_running_loop(), id(self._database) if self._database is not None else id(self),
               department_id, priority, sync_escalations, defer is not None)
        task = _pending.get(key)
        if task is None or task.done():
            task = asyncio.create_task(self._evaluate_snapshot(
                department_id=department_id, priority=priority, sync_escalations=sync_escalations, defer=defer))
            _pending[key] = task

            def cleanup(done):
                if _pending.get(key) is done:
                    del _pending[key]
                if not done.cancelled():
                    done.exception()

            task.add_done_callback(cleanup)
        return await asyncio.shield(task)

    async def _evaluate_snapshot(
        self,
        *,
        department_id: str | None = None,
        priority: str | None = None,
        sync_escalations: bool = True,
        defer: Callable | None = None,
    ) -> list[SlaGrievanceDetail]:
        sla_map, predictor, docs = await asyncio.gather(
            self._load_sla_days_map(), self._load_predictor(),
            self._sla_repo.evaluation_inputs(department_id, priority),
        )
        now = self._clock()
        results: list[SlaGrievanceDetail] = []
        for index, doc in enumerate(docs):
            if index and index % 200 == 0:
                await asyncio.sleep(0)
            detail = self.evaluate_grievance_sla(
                doc, sla_days_map=sla_map, now=now, predictor=predictor
            )
            results.append(detail)
        if sync_escalations:
            risks = [d for d in results if d.sla_status in {"AT_RISK", "BREACHED"}]
            if defer is None:
                await self._sync_escalations(risks)
            elif risks:
                defer(self._sync_escalations, risks)
        return results

    async def _sync_escalations(self, risks: list[SlaGrievanceDetail]) -> None:
        for start in range(0, len(risks), 500):
            batch = risks[start:start + 500]
            existing = await self._sla_repo.existing_levels([d.grievance_id for d in batch])
            missing = [d for d in batch if (d.grievance_id, d.sla_status) not in existing]
            for pos in range(0, len(missing), 8):
                await asyncio.gather(*(self._maybe_record_escalation(d) for d in missing[pos:pos + 8]))

    async def department_report(self, department_id: str):
        rows = await self._evaluate_all(department_id=department_id, sync_escalations=False)
        total = len(rows)
        resolved = sum(row.grievance_status in {"resolved", "closed"} for row in rows)
        breached = sum(row.sla_status == "BREACHED" for row in rows)
        categories: dict[str, int] = {}
        for row in rows:
            categories[row.category] = categories.get(row.category, 0) + 1
        return dict(department_id=department_id, total_volume=total, resolved_count=resolved,
                    pending_workload=total - resolved, category_distribution=categories,
                    sla_compliance_percentage=round(100 * (total - breached) / total, 1) if total else 100.0)

    async def get_summary(self, *, defer: Callable | None = None) -> SlaSummaryResponse:
        """Compute aggregate SLA compliance and status counts."""
        details = await self._evaluate_all(sync_escalations=True, defer=defer)
        total = len(details)
        on_track = sum(1 for d in details if d.sla_status == "ON_TRACK")
        at_risk = sum(1 for d in details if d.sla_status == "AT_RISK")
        breached = sum(1 for d in details if d.sla_status == "BREACHED")
        resolved = sum(1 for d in details if d.sla_status == "RESOLVED")
        total_active = on_track + at_risk + breached
        compliant = on_track + resolved
        compliance_pct = round((compliant / total) * 100.0, 1) if total > 0 else 100.0

        return SlaSummaryResponse(
            total_grievances=total,
            total_active=total_active,
            on_track=on_track,
            at_risk=at_risk,
            breached=breached,
            resolved=resolved,
            compliance_percentage=compliance_pct,
        )

    async def list_sla_grievances(
        self,
        *,
        sla_status: SlaStatus | None = None,
        department_id: str | None = None,
        priority: str | None = None,
        page: int = 1,
        page_size: int = 20,
        defer: Callable | None = None,
    ) -> SlaGrievanceListResponse:
        """Return paginated SLA-evaluated grievances with optional filters."""
        details = await self._evaluate_all(
            department_id=department_id,
            priority=priority,
            sync_escalations=True,
            defer=defer,
        )
        if sla_status:
            details = [d for d in details if d.sla_status == sla_status]

        total = len(details)
        total_pages = math.ceil(total / page_size) if total > 0 else 0
        start = (page - 1) * page_size
        paged_items = details[start : start + page_size]

        return SlaGrievanceListResponse(
            items=paged_items,
            total=total,
            page=page,
            page_size=page_size,
            total_pages=total_pages,
        )

    async def get_grievance_sla(
        self, grievance_id: str, *, doc: dict[str, Any] | None = None
    ) -> SlaGrievanceDetail:
        """Evaluate SLA for a single grievance by grievance_id."""
        if doc is None:
            doc = await self._grievance_repo.get_by_grievance_id(grievance_id)
        if doc is None:
            raise GrievanceNotFoundError(f"Grievance '{grievance_id}' not found.")
        sla_map = await self._load_sla_days_map()
        predictor = await self._load_predictor()
        detail = self.evaluate_grievance_sla(doc, sla_days_map=sla_map, predictor=predictor)
        await self._maybe_record_escalation(detail)
        return detail

    async def list_escalations(
        self,
        *,
        sla_status: SlaStatus | None = None,
        department_id: str | None = None,
        grievance_id: str | None = None,
        page: int = 1,
        page_size: int = 20,
    ) -> SlaEscalationListResponse:
        """Return paginated SLA escalation history."""
        docs, total = await self._sla_repo.list_escalations(
            sla_status=sla_status,
            department_id=department_id,
            grievance_id=grievance_id,
            page=page,
            page_size=page_size,
        )
        total_pages = math.ceil(total / page_size) if total > 0 else 0
        return SlaEscalationListResponse(
            items=[_to_escalation_response(doc) for doc in docs],
            total=total,
            page=page,
            page_size=page_size,
            total_pages=total_pages,
        )

    async def sync_grievance_prediction_and_alerts(
        self,
        doc: dict[str, Any],
        *,
        sla_days_map: dict[str, int] | None = None,
        predictor: HistoricalDurationPredictor | None = None,
        now: datetime | None = None,
    ) -> dict[str, int]:
        """Re-evaluate predictive SLA + priority for one grievance, persist changes, and sync alerts."""
        current_time = now or self._clock()
        sla_map = sla_days_map if sla_days_map is not None else await self._load_sla_days_map()
        active_predictor = predictor if predictor is not None else await self._load_predictor()

        sla_days = sla_map.get(doc.get("category_id")) if isinstance(doc.get("category_id"), str) else None
        pred = self._predict(doc, active_predictor, sla_days, current_time)
        priority_eval = self._priority_service.evaluate_document(doc, now=current_time)

        if self._audit:
            await self._audit.record_event(
                event_type="SLA_PREDICTED", actor_type="AI_SYSTEM",
                entity_type="grievance", entity_id=doc["grievance_id"],
                correlation_id=doc.get("correlation_id"), model_version=pred.model_version,
                confidence=pred.prediction_confidence, action_result=pred.risk_classification,
                reasoning_summary=pred.risk_explanation,
                metadata={"sample_count": pred.historical_sample_count,
                          "grouping": pred.prediction_grouping_level},
            )

        prediction_snapshot = {
            "risk_classification": pred.risk_classification,
            "predicted_duration_hours": pred.predicted_duration_hours,
            "predicted_completion_date": pred.predicted_completion_date,
            "predicted_remaining_hours": pred.predicted_remaining_hours,
            "historical_median_hours": pred.historical_median_hours,
            "historical_p25_hours": pred.historical_p25_hours,
            "historical_p75_hours": pred.historical_p75_hours,
            "historical_sample_count": pred.historical_sample_count,
            "historical_ratio_to_sla": pred.historical_ratio_to_sla,
            "prediction_grouping_level": pred.prediction_grouping_level,
            "prediction_confidence": pred.prediction_confidence,
            "risk_explanation": pred.risk_explanation,
            "model_version": pred.model_version,
            "evaluated_at": pred.evaluated_at,
        }

        updates: dict[str, Any] = {
            "priority_score": priority_eval.priority_score,
            "priority_band": priority_eval.priority_band,
            "priority_explanation": priority_eval.model_dump(mode="json"),
            "sla_prediction": prediction_snapshot,
        }

        alerts_created = 0
        alerts_updated = 0
        alerts_cleared = 0
        escalations_created = 0

        if pred.alert_tier is not None and str(doc.get("status")) not in {"resolved", "closed"}:
            alert_doc = {
                "alert_id": f"ALT-{current_time.year}-{uuid.uuid4().hex[:10].upper()}",
                "grievance_id": doc["grievance_id"],
                "alert_tier": pred.alert_tier,
                "risk_classification": pred.risk_classification,
                "category_id": doc.get("category_id"),
                "department_id": doc.get("department_id"),
                "assigned_department": doc.get("assigned_department"),
                "explanation": pred.risk_explanation,
                "active": True,
                "created_at": current_time,
                "updated_at": current_time,
            }
            persisted_alert, created, updated = await self._sla_repo.upsert_active_alert(alert_doc)
            if created:
                alerts_created += 1
                updates["latest_sla_alert_at"] = current_time
            elif updated:
                alerts_updated += 1
                updates["latest_sla_alert_at"] = current_time

            if created or updated:
                if self._audit is not None:
                    await self._audit.record_event(
                        event_type="SLA_ALERT_CREATED" if created else "SLA_ALERT_UPDATED",
                        actor_type="AI_SYSTEM",
                        correlation_id=doc.get("correlation_id"),
                        action_result="created" if created else "updated",
                        reasoning_summary="Prediction met the configured alert threshold.",
                        entity_type="grievance",
                        entity_id=doc["grievance_id"],
                        metadata={
                            "alert_id": persisted_alert["alert_id"],
                            "alert_tier": pred.alert_tier,
                            "risk_classification": pred.risk_classification,
                            "grouping_level": pred.prediction_grouping_level,
                            "sample_count": pred.historical_sample_count,
                            "predicted_duration_hours": pred.predicted_duration_hours,
                            "priority_score": priority_eval.priority_score,
                            "model_version": pred.model_version,
                        },
                    )
                if self._notifications is not None:
                    try:
                        # In-app only to assigned officer and department staff (never citizens)
                        await self._notifications.notify_sla_risk(
                            grievance_id=doc["grievance_id"],
                            sla_status=pred.risk_classification if pred.risk_classification in {"AT_RISK", "BREACHED"} else "AT_RISK",
                            department_id=doc.get("department_id"),
                            assigned_department=doc.get("assigned_department"),
                            overdue_hours=0.0,
                        )
                    except Exception:
                        pass
        else:
            cleared = await self._sla_repo.clear_alerts_for_grievance(
                doc["grievance_id"], cleared_at=current_time
            )
            alerts_cleared += cleared

        if not self._continuity and pred.risk_classification in {"AT_RISK", "BREACHED"}:
            detail = self.evaluate_grievance_sla(
                doc, sla_days_map=sla_map, now=current_time, predictor=active_predictor
            )
            esc_doc = {
                "escalation_id": f"ESC-{current_time.year}-{uuid.uuid4().hex[:10].upper()}",
                "grievance_id": detail.grievance_id,
                "escalation_level": detail.sla_status,
                "sla_status": detail.sla_status,
                "category_id": detail.category_id,
                "department_id": detail.department_id,
                "assigned_department": detail.assigned_department,
                "due_date": detail.due_date,
                "overdue_hours": detail.overdue_hours,
                "created_at": current_time,
            }
            _, esc_created = await self._sla_repo.record_escalation_if_absent(esc_doc)
            if esc_created:
                escalations_created += 1
                if self._audit:
                    await self._audit.record_event(
                        event_type="SLA_ESCALATION_TRIGGERED", actor_type="AI_SYSTEM",
                        entity_type="grievance", entity_id=doc["grievance_id"],
                        correlation_id=doc.get("correlation_id"), action_result="created",
                        reasoning_summary="Prediction reached the escalation threshold.",
                    )

        try:
            await self._grievance_repo.update_fields(doc["grievance_id"], updates)
        except Exception:
            if self._audit:
                await self._audit.record_event(
                    event_type="SLA_SNAPSHOT_WRITE", actor_type="AI_SYSTEM",
                    entity_type="grievance", entity_id=doc["grievance_id"],
                    correlation_id=doc.get("correlation_id"), action_result="failed",
                    reasoning_summary="Could not persist the prediction snapshot.",
                )
            raise

        return {
            "alerts_created": alerts_created,
            "alerts_updated": alerts_updated,
            "alerts_cleared": alerts_cleared,
            "escalations_created": escalations_created,
        }

    async def run_continuity(self) -> int:
        """Process reminders and return the escalation count across all cases."""
        if not self._continuity:
            return 0
        count = 0
        async for case in self._database["grievances"].find({}):
            try:
                if case["status"] in {"resolved", "closed", "cancelled", "rejected"}:
                    await self._continuity.project(case)
                else:
                    changed = await self._continuity.process(case)
                    if changed and case["status"] != "pending_citizen_confirmation":
                        count += 1
            except Exception:
                logging.getLogger(__name__).error("SLA continuity deferred for %s", case["grievance_id"])
        return count

    async def run_batch_predictive_evaluation(self) -> SlaBatchEvaluationResponse:
        """Batch-evaluate active grievances, persist predictions, and emit idempotent proactive alerts."""
        transitions = await self.run_continuity()
        now = self._clock()
        sla_map = await self._load_sla_days_map()
        predictor = await self._load_predictor()
        docs, _ = await self._grievance_repo.list_grievances(page=1, page_size=500)

        evaluated = 0
        alerts_created = 0
        alerts_updated = 0
        alerts_cleared = 0
        escalations_created = transitions

        for doc in docs:
            if str(doc.get("status")) in {"resolved", "closed"}:
                cleared = await self._sla_repo.clear_alerts_for_grievance(
                    doc["grievance_id"], cleared_at=now
                )
                alerts_cleared += cleared
                continue
            evaluated += 1
            counts = await self.sync_grievance_prediction_and_alerts(
                doc, sla_days_map=sla_map, predictor=predictor, now=now
            )
            alerts_created += counts["alerts_created"]
            alerts_updated += counts["alerts_updated"]
            alerts_cleared += counts["alerts_cleared"]
            escalations_created += counts["escalations_created"]

        return SlaBatchEvaluationResponse(
            evaluated_count=evaluated,
            alerts_created=alerts_created,
            alerts_updated=alerts_updated,
            alerts_cleared=alerts_cleared,
            escalations_created=escalations_created,
            model_version=self._model_version,
            evaluated_at=now,
        )

    async def list_alerts(
        self,
        *,
        active_only: bool = True,
        department_id: str | None = None,
        grievance_id: str | None = None,
        page: int = 1,
        page_size: int = 20,
    ) -> SlaAlertListResponse:
        """Return paginated proactive SLA alerts."""
        docs, total = await self._sla_repo.list_alerts(
            active_only=active_only,
            department_id=department_id,
            grievance_id=grievance_id,
            page=page,
            page_size=page_size,
        )
        total_pages = math.ceil(total / page_size) if total > 0 else 0
        return SlaAlertListResponse(
            items=[_to_alert_response(doc) for doc in docs],
            total=total,
            page=page,
            page_size=page_size,
            total_pages=total_pages,
        )

    async def get_validation_metrics(self) -> HistoricalValidationResponse:
        """Run chronological holdout validation on the loaded historical dataset."""
        rows = await self._load_history_records()
        return validate_time_holdout(
            rows,
            min_samples_taluka=self._min_samples_taluka,
            min_samples_district=self._min_samples_district,
            min_samples_category=self._min_samples_category,
            model_version=self._model_version,
        )
