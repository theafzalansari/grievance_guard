"""Pydantic schemas for SLA intelligence, deadlines, and escalation tracking."""

from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, Field

SlaStatus = Literal["ON_TRACK", "AT_RISK", "BREACHED", "RESOLVED"]
SlaEscalationLevel = Literal["AT_RISK", "BREACHED", "CITIZEN_DISPUTED"]
PredictionGroupingLevel = Literal["category_taluka", "category_district", "category", "global"]
PredictionConfidence = Literal["high", "medium", "low"]
SlaAlertTier = Literal["EARLY_WARNING", "HIGH_RISK", "BREACHED"]


class SlaGrievanceDetail(BaseModel):
    """Computed SLA status, deadline metrics, and predictive risk for a single grievance."""

    grievance_id: str
    title: str
    category_id: str | None = None
    category: str
    department_id: str | None = None
    assigned_department: str | None = None
    broad_location_taluka: str | None = None
    priority: str = "medium"
    priority_score: int | None = None
    priority_band: str | None = None
    grievance_status: str
    sla_days: int | None = None
    submission_timestamp: datetime | None = None
    due_date: datetime | None = None
    elapsed_hours: float = 0.0
    remaining_hours: float = 0.0
    overdue_hours: float = 0.0
    sla_status: SlaStatus
    policy_available: bool = True
    # Phase 15: Predictive SLA fields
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
    risk_classification: SlaStatus | None = None
    risk_explanation: str | None = None
    prediction_model_version: str | None = None
    prediction_evaluated_at: datetime | None = None
    latest_alert_at: datetime | None = None


class SlaSummaryResponse(BaseModel):
    """Aggregate SLA metrics across operational grievances."""

    total_grievances: int = Field(..., ge=0)
    total_active: int = Field(..., ge=0)
    on_track: int = Field(..., ge=0)
    at_risk: int = Field(..., ge=0)
    breached: int = Field(..., ge=0)
    resolved: int = Field(..., ge=0)
    compliance_percentage: float = Field(..., ge=0.0, le=100.0)


class SlaGrievanceListResponse(BaseModel):
    """Paginated SLA-evaluated grievances list."""

    items: list[SlaGrievanceDetail]
    total: int = Field(..., ge=0)
    page: int = Field(..., ge=1)
    page_size: int = Field(..., ge=1)
    total_pages: int = Field(..., ge=0)


class SlaEscalationResponse(BaseModel):
    """Recorded SLA escalation event."""

    escalation_id: str
    grievance_id: str
    escalation_level: SlaEscalationLevel
    sla_status: SlaStatus
    category_id: str | None = None
    department_id: str | None = None
    assigned_department: str | None = None
    due_date: datetime | None = None
    overdue_hours: float = 0.0
    created_at: datetime


class SlaEscalationListResponse(BaseModel):
    """Paginated SLA escalation history list."""

    items: list[SlaEscalationResponse]
    total: int = Field(..., ge=0)
    page: int = Field(..., ge=1)
    page_size: int = Field(..., ge=1)
    total_pages: int = Field(..., ge=0)


class SlaAlertResponse(BaseModel):
    """Idempotent proactive SLA alert record."""

    alert_id: str
    grievance_id: str
    alert_tier: SlaAlertTier
    risk_classification: SlaStatus
    category_id: str | None = None
    department_id: str | None = None
    assigned_department: str | None = None
    explanation: str
    active: bool = True
    created_at: datetime
    updated_at: datetime


class SlaAlertListResponse(BaseModel):
    """Paginated proactive SLA alert list."""

    items: list[SlaAlertResponse]
    total: int = Field(..., ge=0)
    page: int = Field(..., ge=1)
    page_size: int = Field(..., ge=1)
    total_pages: int = Field(..., ge=0)


class SlaBatchEvaluationResponse(BaseModel):
    """Summary of a batch predictive SLA & alert evaluation run."""

    evaluated_count: int = Field(..., ge=0)
    alerts_created: int = Field(..., ge=0)
    alerts_updated: int = Field(..., ge=0)
    alerts_cleared: int = Field(..., ge=0)
    escalations_created: int = Field(..., ge=0)
    model_version: str
    evaluated_at: datetime


class HistoricalValidationResponse(BaseModel):
    """Time-based holdout validation metrics for the historical duration predictor."""

    model_version: str
    total_history_records: int
    usable_completed_records: int
    excluded_records: int
    exclusion_reasons: dict[str, int]
    train_count: int
    holdout_count: int
    hierarchical_mae_days: float | None = None
    category_baseline_mae_days: float | None = None
    hierarchical_rmse_days: float | None = None
    category_baseline_rmse_days: float | None = None
    improves_over_category_baseline: bool = False
    grouping_level_counts: dict[str, int] = Field(default_factory=dict)
    limitations: list[str] = Field(default_factory=list)
    validated_at: datetime
