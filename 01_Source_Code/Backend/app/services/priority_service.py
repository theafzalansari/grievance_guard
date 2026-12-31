"""Deterministic holistic priority scoring engine (Severity x Urgency x Affected Population)."""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Any, Literal

from pydantic import BaseModel, Field

from app.models.grievance import GrievancePriority

_LEVEL_TO_SCALE: dict[str, int] = {
    "low": 2,
    "medium": 3,
    "high": 4,
    "critical": 5,
}

_SEVERITY_REASONS: dict[str, str] = {
    "low": "Low severity impact reported.",
    "medium": "Moderate severity impact reported.",
    "high": "High severity impact reported.",
    "critical": "Critical severity impact reported.",
}

_URGENCY_REASONS: dict[str, str] = {
    "low": "Low urgency timeline.",
    "medium": "Standard urgency timeline.",
    "high": "High urgency requiring prompt action.",
    "critical": "Critical urgency requiring immediate attention.",
}


class PriorityEvaluation(BaseModel):
    """Explainable holistic priority calculation result."""

    severity_input: str | None = None
    severity_score: int = Field(..., ge=1, le=5)
    severity_reason: str
    urgency_input: str | None = None
    urgency_score: int = Field(..., ge=1, le=5)
    urgency_reason: str
    affected_population_input: int | None = None
    affected_population_score: int = Field(..., ge=1, le=5)
    affected_population_reason: str
    priority_score: int = Field(..., ge=1, le=125)
    priority_band: GrievancePriority
    explanation_text: str
    calculation_version: str = "holistic-v1"
    calculated_at: datetime
    has_missing_or_estimated_inputs: bool = False
    missing_or_estimated_fields: list[str] = Field(default_factory=list)


def normalize_affected_population(
    affected_population: int | None,
) -> tuple[int, str, bool]:
    """Normalize affected population into a 1-5 scale without using duplicate counts.

    Returns `(score, reason, is_estimated_or_missing)`.
    """
    if affected_population is None or affected_population < 1:
        return (
            1,
            "Affected population not provided; defaulted to conservative baseline scale 1 (unspecified impact).",
            True,
        )
    if affected_population <= 10:
        return (1, f"Localized impact ({affected_population} people estimated; scale 1/5).", False)
    if affected_population <= 50:
        return (2, f"Small community impact ({affected_population} people estimated; scale 2/5).", False)
    if affected_population <= 250:
        return (3, f"Neighborhood/ward impact ({affected_population} people estimated; scale 3/5).", False)
    if affected_population <= 1000:
        return (4, f"Large locality impact ({affected_population} people estimated; scale 4/5).", False)
    return (5, f"Widespread public impact ({affected_population} people estimated; scale 5/5).", False)


class PriorityScoringService:
    """Deterministic holistic priority engine: PRIORITY SCORE = SEVERITY x URGENCY x AFFECTED POPULATION."""

    def __init__(
        self,
        *,
        version: str = "holistic-v1",
        critical_threshold: int = 75,
        high_threshold: int = 36,
        medium_threshold: int = 16,
    ) -> None:
        self._version = version
        self._critical_threshold = critical_threshold
        self._high_threshold = high_threshold
        self._medium_threshold = medium_threshold

    def _band_for_score(self, score: int) -> GrievancePriority:
        if score >= self._critical_threshold:
            return "critical"
        if score >= self._high_threshold:
            return "high"
        if score >= self._medium_threshold:
            return "medium"
        return "low"

    def evaluate(
        self,
        *,
        severity: str | None,
        urgency: str | None,
        affected_population: int | None,
        now: datetime | None = None,
    ) -> PriorityEvaluation:
        """Compute deterministic priority score, band, and human-readable explanation."""
        calculated_at = now or datetime.now(timezone.utc)
        missing_fields: list[str] = []

        sev_norm = severity.strip().lower() if isinstance(severity, str) and severity.strip() else None
        if sev_norm in _LEVEL_TO_SCALE:
            sev_score = _LEVEL_TO_SCALE[sev_norm]
            sev_reason = _SEVERITY_REASONS[sev_norm]
        else:
            sev_score = 2
            sev_reason = "Severity not specified; assigned conservative baseline 2/5 rather than maximum."
            missing_fields.append("severity")

        urg_norm = urgency.strip().lower() if isinstance(urgency, str) and urgency.strip() else None
        if urg_norm in _LEVEL_TO_SCALE:
            urg_score = _LEVEL_TO_SCALE[urg_norm]
            urg_reason = _URGENCY_REASONS[urg_norm]
        else:
            urg_score = 2
            urg_reason = "Urgency not specified; assigned conservative baseline 2/5 rather than maximum."
            missing_fields.append("urgency")

        pop_score, pop_reason, pop_estimated = normalize_affected_population(affected_population)
        if pop_estimated:
            missing_fields.append("affected_population")

        total_score = sev_score * urg_score * pop_score
        band = self._band_for_score(total_score)

        band_label = band.capitalize()
        sev_label = sev_norm or "unspecified"
        urg_label = urg_norm or "unspecified"
        explanation = (
            f"{band_label} priority (score {total_score}/125) because severity is {sev_label} "
            f"({sev_score}/5), urgency is {urg_label} ({urg_score}/5), and affected population "
            f"impact is {pop_score}/5."
        )
        if missing_fields:
            explanation += f" Conservative baseline applied for missing/estimated input(s): {', '.join(missing_fields)}."

        return PriorityEvaluation(
            severity_input=sev_norm,
            severity_score=sev_score,
            severity_reason=sev_reason,
            urgency_input=urg_norm,
            urgency_score=urg_score,
            urgency_reason=urg_reason,
            affected_population_input=affected_population,
            affected_population_score=pop_score,
            affected_population_reason=pop_reason,
            priority_score=total_score,
            priority_band=band,
            explanation_text=explanation,
            calculation_version=self._version,
            calculated_at=calculated_at,
            has_missing_or_estimated_inputs=bool(missing_fields),
            missing_or_estimated_fields=missing_fields,
        )

    def evaluate_document(
        self,
        doc: dict[str, Any],
        *,
        now: datetime | None = None,
    ) -> PriorityEvaluation:
        """Evaluate priority directly from an operational grievance document."""
        raw_pop = doc.get("affected_population")
        pop_int = int(raw_pop) if isinstance(raw_pop, (int, float)) and not isinstance(raw_pop, bool) else None
        return self.evaluate(
            severity=doc.get("severity"),
            urgency=doc.get("urgency"),
            affected_population=pop_int,
            now=now,
        )
