"""Explainable historical duration intelligence and predictive SLA risk engine."""

from __future__ import annotations

import math
import statistics
from collections import Counter, defaultdict
from datetime import datetime, timedelta, timezone
from typing import Any

from pydantic import BaseModel, Field

from app.schemas.sla import (
    HistoricalValidationResponse,
    PredictionConfidence,
    PredictionGroupingLevel,
    SlaAlertTier,
    SlaStatus,
)


def _parse_utc_date(value: Any) -> datetime | None:
    """Parse datetime or ISO/YYYY-MM-DD date string into timezone-aware UTC datetime."""
    if isinstance(value, datetime):
        return value.replace(tzinfo=timezone.utc) if value.tzinfo is None else value.astimezone(timezone.utc)
    if isinstance(value, str):
        raw = value.strip()
        if not raw:
            return None
        try:
            if len(raw) == 10 and raw[4] == "-" and raw[7] == "-":
                return datetime.strptime(raw, "%Y-%m-%d").replace(tzinfo=timezone.utc)
            parsed = datetime.fromisoformat(raw.replace("Z", "+00:00"))
            return parsed.replace(tzinfo=timezone.utc) if parsed.tzinfo is None else parsed.astimezone(timezone.utc)
        except ValueError:
            return None
    return None


def _compute_robust_stats(durations_hours: list[float]) -> dict[str, float]:
    """Compute outlier-resistant median and quartile statistics in hours."""
    ordered = sorted(durations_hours)
    n = len(ordered)
    if n == 0:
        return {"median": 0.0, "p25": 0.0, "p75": 0.0, "p90": 0.0}
    if n == 1:
        v = round(ordered[0], 2)
        return {"median": v, "p25": v, "p75": v, "p90": v}

    med = float(statistics.median(ordered))
    qs = statistics.quantiles(ordered, n=4, method="inclusive")
    p25 = float(qs[0])
    p75 = float(qs[2])
    p90_idx = min(n - 1, int(0.9 * (n - 1)))
    p90 = float(ordered[p90_idx])
    return {
        "median": round(med, 2),
        "p25": round(p25, 2),
        "p75": round(p75, 2),
        "p90": round(p90, 2),
    }


class HistoricalEstimate(BaseModel):
    """Historical resolution duration baseline from the highest reliable grouping level."""

    median_hours: float
    p25_hours: float
    p75_hours: float
    p90_hours: float
    sample_count: int
    grouping_level: PredictionGroupingLevel
    confidence: PredictionConfidence


class PredictiveSlaEvaluation(BaseModel):
    """Explainable predictive SLA assessment for a single grievance."""

    sla_status: SlaStatus
    risk_classification: SlaStatus
    alert_tier: SlaAlertTier | None = None
    predicted_duration_hours: float | None = None
    predicted_completion_date: datetime | None = None
    predicted_remaining_hours: float | None = None
    historical_median_hours: float | None = None
    historical_p25_hours: float | None = None
    historical_p75_hours: float | None = None
    historical_sample_count: int = 0
    historical_ratio_to_sla: float | None = None
    prediction_grouping_level: PredictionGroupingLevel | None = None
    prediction_confidence: PredictionConfidence | None = None
    risk_explanation: str
    model_version: str
    evaluated_at: datetime


class HistoricalDurationPredictor:
    """Hierarchical historical duration estimator using median/percentile baselines."""

    def __init__(
        self,
        records: list[dict[str, Any]],
        *,
        min_samples_taluka: int = 3,
        min_samples_district: int = 5,
        min_samples_category: int = 5,
        model_version: str = "hist-median-v1",
    ) -> None:
        self.min_samples_taluka = min_samples_taluka
        self.min_samples_district = min_samples_district
        self.min_samples_category = min_samples_category
        self.model_version = model_version

        self.total_records = len(records)
        self.exclusion_reasons: Counter[str] = Counter()
        self.usable_records: list[dict[str, Any]] = []

        self._by_cat_taluka: dict[tuple[str, str], list[float]] = defaultdict(list)
        self._by_cat_district: dict[tuple[str, str], list[float]] = defaultdict(list)
        self._by_category: dict[str, list[float]] = defaultdict(list)
        self._global: list[float] = []

        self._build(records)

    def _build(self, records: list[dict[str, Any]]) -> None:
        for row in records:
            status_val = str(row.get("status", "")).strip().lower()
            if status_val not in {"resolved", "closed"}:
                self.exclusion_reasons["not_completed_status"] += 1
                continue

            sub_raw = row.get("submission_date") or row.get("created_at")
            res_raw = row.get("resolution_date")
            if not sub_raw or not res_raw:
                self.exclusion_reasons["missing_dates"] += 1
                continue

            sub_dt = _parse_utc_date(sub_raw)
            res_dt = _parse_utc_date(res_raw)
            if sub_dt is None or res_dt is None:
                self.exclusion_reasons["invalid_date_format"] += 1
                continue

            duration_hours = (res_dt - sub_dt).total_seconds() / 3600.0
            if duration_hours < 0:
                self.exclusion_reasons["negative_duration"] += 1
                continue

            # Ensure same-day completions still represent positive minimum processing time (24h in day-granularity CSV)
            if duration_hours == 0:
                duration_hours = 24.0

            cat_id = str(row.get("category_id") or "").strip()
            taluka = str(row.get("broad_location_taluka") or "").strip().lower()
            district = str(row.get("district") or "").strip().lower()

            self.usable_records.append(
                {
                    "category_id": cat_id,
                    "taluka": taluka,
                    "district": district,
                    "submission_dt": sub_dt,
                    "duration_hours": duration_hours,
                }
            )
            self._global.append(duration_hours)
            if cat_id:
                self._by_category[cat_id].append(duration_hours)
                if taluka:
                    self._by_cat_taluka[(cat_id, taluka)].append(duration_hours)
                if district:
                    self._by_cat_district[(cat_id, district)].append(duration_hours)

    @staticmethod
    def _confidence(grouping: PredictionGroupingLevel, n: int) -> PredictionConfidence:
        if grouping in {"category_taluka", "category_district"} and n >= 10:
            return "high"
        if grouping == "category" and n >= 15:
            return "high"
        if n >= 5 and grouping != "global":
            return "medium"
        return "low"

    def estimate(
        self,
        *,
        category_id: str | None,
        taluka: str | None = None,
        district: str | None = None,
        fallback_sla_days: int | None = None,
    ) -> HistoricalEstimate:
        """Select the finest reliable historical grouping level."""
        cat = (category_id or "").strip()
        tal = (taluka or "").strip().lower()
        dist = (district or "").strip().lower()

        candidates: list[tuple[PredictionGroupingLevel, list[float]]] = []
        if cat and tal:
            vals = self._by_cat_taluka.get((cat, tal), [])
            if len(vals) >= self.min_samples_taluka:
                candidates.append(("category_taluka", vals))
        if cat and dist:
            vals = self._by_cat_district.get((cat, dist), [])
            if len(vals) >= self.min_samples_district:
                candidates.append(("category_district", vals))
        if cat:
            vals = self._by_category.get(cat, [])
            if len(vals) >= self.min_samples_category:
                candidates.append(("category", vals))

        if candidates:
            grouping, selected = candidates[0]
        elif self._global:
            grouping, selected = "global", self._global
        else:
            default_hours = float((fallback_sla_days or 5) * 24)
            return HistoricalEstimate(
                median_hours=default_hours,
                p25_hours=default_hours,
                p75_hours=default_hours,
                p90_hours=default_hours,
                sample_count=0,
                grouping_level="global",
                confidence="low",
            )

        stats = _compute_robust_stats(selected)
        return HistoricalEstimate(
            median_hours=stats["median"],
            p25_hours=stats["p25"],
            p75_hours=stats["p75"],
            p90_hours=stats["p90"],
            sample_count=len(selected),
            grouping_level=grouping,
            confidence=self._confidence(grouping, len(selected)),
        )


def evaluate_predictive_sla(
    doc: dict[str, Any],
    *,
    predictor: HistoricalDurationPredictor,
    sla_days: int | None,
    now: datetime | None = None,
    early_warning_ratio: float = 0.65,
    at_risk_ratio: float = 0.75,
    high_risk_ratio: float = 0.85,
    at_risk_hours_threshold: float = 24.0,
) -> PredictiveSlaEvaluation:
    """Evaluate predictive SLA completion and risk classification for a grievance."""
    current_time = now or datetime.now(timezone.utc)
    grievance_status = str(doc.get("status", "submitted"))
    category_id = doc.get("category_id")
    location = doc.get("location") if isinstance(doc.get("location"), dict) else {}
    taluka = doc.get("broad_location_taluka") or location.get("taluka")
    district = location.get("district")
    submitted_at = _parse_utc_date(doc.get("submission_date")) or _parse_utc_date(doc.get("created_at"))

    if grievance_status in {"resolved", "closed"}:
        return PredictiveSlaEvaluation(
            sla_status="RESOLVED",
            risk_classification="RESOLVED",
            alert_tier=None,
            predicted_remaining_hours=0.0,
            risk_explanation="Grievance is already resolved/closed.",
            model_version=predictor.model_version,
            evaluated_at=current_time,
        )

    if submitted_at is None or sla_days is None or sla_days < 1:
        return PredictiveSlaEvaluation(
            sla_status="ON_TRACK",
            risk_classification="ON_TRACK",
            alert_tier=None,
            risk_explanation="SLA policy or submission timestamp unavailable; defaulting to ON_TRACK until policy is resolved.",
            model_version=predictor.model_version,
            evaluated_at=current_time,
        )

    sla_hours = float(sla_days * 24)
    due_date = submitted_at + timedelta(hours=sla_hours)
    elapsed_hours = max(0.0, (current_time - submitted_at).total_seconds() / 3600.0)
    remaining_hours = max(0.0, (due_date - current_time).total_seconds() / 3600.0)
    elapsed_ratio = elapsed_hours / sla_hours if sla_hours > 0 else 0.0

    estimate = predictor.estimate(
        category_id=category_id,
        taluka=taluka,
        district=district,
        fallback_sla_days=sla_days,
    )

    if elapsed_hours <= estimate.median_hours:
        predicted_total_hours = estimate.median_hours
    else:
        tail_buffer = max(6.0, estimate.p75_hours - estimate.median_hours)
        predicted_total_hours = elapsed_hours + tail_buffer

    predicted_completion_date = submitted_at + timedelta(hours=predicted_total_hours)
    predicted_remaining_hours = max(
        0.0,
        (predicted_completion_date - current_time).total_seconds() / 3600.0,
    )
    ratio_to_sla = round(estimate.median_hours / sla_hours, 2) if sla_hours > 0 else 1.0

    # Risk classification preserving BREACHED / AT_RISK / ON_TRACK semantics
    if current_time > due_date:
        risk_status: SlaStatus = "BREACHED"
        alert_tier: SlaAlertTier | None = "BREACHED"
    elif (
        predicted_completion_date > due_date
        or elapsed_ratio >= at_risk_ratio
        or remaining_hours <= at_risk_hours_threshold
    ):
        risk_status = "AT_RISK"
        if elapsed_ratio >= high_risk_ratio or predicted_completion_date > due_date:
            alert_tier = "HIGH_RISK"
        else:
            alert_tier = "EARLY_WARNING"
    else:
        risk_status = "ON_TRACK"
        alert_tier = "EARLY_WARNING" if elapsed_ratio >= early_warning_ratio else None

    scope_label = {
        "category_taluka": f"this category in {taluka or 'this taluka'}",
        "category_district": f"this category in {district or 'this district'}",
        "category": "this category across historical records",
        "global": "all historical grievances (fallback baseline)",
    }[estimate.grouping_level]

    consumed_pct = round(min(999.0, elapsed_ratio * 100.0), 0)
    hist_days = round(estimate.median_hours / 24.0, 1)
    deadline_relation = "after" if predicted_completion_date > due_date else "within"
    explanation = (
        f"Similar grievances in {scope_label} historically take {ratio_to_sla:.2f}x the prescribed "
        f"{sla_days}d SLA ({hist_days}d median across {estimate.sample_count} completed cases). "
        f"This grievance has consumed {int(consumed_pct)}% of its SLA window. "
        f"Predicted completion is {deadline_relation} the deadline."
    )

    return PredictiveSlaEvaluation(
        sla_status=risk_status,
        risk_classification=risk_status,
        alert_tier=alert_tier,
        predicted_duration_hours=round(predicted_total_hours, 2),
        predicted_completion_date=predicted_completion_date,
        predicted_remaining_hours=round(predicted_remaining_hours, 2),
        historical_median_hours=estimate.median_hours,
        historical_p25_hours=estimate.p25_hours,
        historical_p75_hours=estimate.p75_hours,
        historical_sample_count=estimate.sample_count,
        historical_ratio_to_sla=ratio_to_sla,
        prediction_grouping_level=estimate.grouping_level,
        prediction_confidence=estimate.confidence,
        risk_explanation=explanation,
        model_version=predictor.model_version,
        evaluated_at=current_time,
    )


def validate_time_holdout(
    records: list[dict[str, Any]],
    *,
    min_samples_taluka: int = 3,
    min_samples_district: int = 5,
    min_samples_category: int = 5,
    model_version: str = "hist-median-v1",
) -> HistoricalValidationResponse:
    """Perform chronological 80/20 holdout validation on completed historical records."""
    full_predictor = HistoricalDurationPredictor(
        records,
        min_samples_taluka=min_samples_taluka,
        min_samples_district=min_samples_district,
        min_samples_category=min_samples_category,
        model_version=model_version,
    )
    usable = sorted(full_predictor.usable_records, key=lambda r: r["submission_dt"])
    excluded_total = full_predictor.total_records - len(usable)

    limitations = [
        "Incomplete/active historical records (In Progress / Submitted) lack resolution_date and are excluded.",
        "District column is absent in mock_grievance_history.csv; category+district falls back to category-wide when district is missing.",
        "Severity, urgency, and affected_population are not recorded in mock_grievance_history.csv.",
    ]

    if len(usable) < 10:
        return HistoricalValidationResponse(
            model_version=model_version,
            total_history_records=full_predictor.total_records,
            usable_completed_records=len(usable),
            excluded_records=excluded_total,
            exclusion_reasons=dict(full_predictor.exclusion_reasons),
            train_count=len(usable),
            holdout_count=0,
            limitations=limitations + ["Insufficient completed records (<10) for holdout split."],
            validated_at=datetime.now(timezone.utc),
        )

    split_idx = max(1, int(len(usable) * 0.8))
    train_raw = [
        {
            "status": "Resolved",
            "category_id": r["category_id"],
            "broad_location_taluka": r["taluka"],
            "district": r["district"],
            "submission_date": r["submission_dt"],
            "resolution_date": r["submission_dt"] + timedelta(hours=r["duration_hours"]),
        }
        for r in usable[:split_idx]
    ]
    holdout = usable[split_idx:]

    train_pred = HistoricalDurationPredictor(
        train_raw,
        min_samples_taluka=min_samples_taluka,
        min_samples_district=min_samples_district,
        min_samples_category=min_samples_category,
        model_version=model_version,
    )
    cat_only_pred = HistoricalDurationPredictor(
        train_raw,
        min_samples_taluka=10**9,
        min_samples_district=10**9,
        min_samples_category=min_samples_category,
        model_version=model_version,
    )

    hier_abs_errs: list[float] = []
    hier_sq_errs: list[float] = []
    cat_abs_errs: list[float] = []
    cat_sq_errs: list[float] = []
    level_counts: Counter[str] = Counter()

    for row in holdout:
        actual_days = row["duration_hours"] / 24.0
        est_h = train_pred.estimate(
            category_id=row["category_id"],
            taluka=row["taluka"],
            district=row["district"],
        )
        est_c = cat_only_pred.estimate(category_id=row["category_id"])
        level_counts[est_h.grouping_level] += 1

        err_h = (est_h.median_hours / 24.0) - actual_days
        err_c = (est_c.median_hours / 24.0) - actual_days
        hier_abs_errs.append(abs(err_h))
        hier_sq_errs.append(err_h * err_h)
        cat_abs_errs.append(abs(err_c))
        cat_sq_errs.append(err_c * err_c)

    h_mae = round(sum(hier_abs_errs) / len(hier_abs_errs), 3)
    c_mae = round(sum(cat_abs_errs) / len(cat_abs_errs), 3)
    h_rmse = round(math.sqrt(sum(hier_sq_errs) / len(hier_sq_errs)), 3)
    c_rmse = round(math.sqrt(sum(cat_sq_errs) / len(cat_sq_errs)), 3)

    return HistoricalValidationResponse(
        model_version=model_version,
        total_history_records=full_predictor.total_records,
        usable_completed_records=len(usable),
        excluded_records=excluded_total,
        exclusion_reasons=dict(full_predictor.exclusion_reasons),
        train_count=len(train_raw),
        holdout_count=len(holdout),
        hierarchical_mae_days=h_mae,
        category_baseline_mae_days=c_mae,
        hierarchical_rmse_days=h_rmse,
        category_baseline_rmse_days=c_rmse,
        improves_over_category_baseline=h_mae <= c_mae,
        grouping_level_counts=dict(level_counts),
        limitations=limitations,
        validated_at=datetime.now(timezone.utc),
    )
