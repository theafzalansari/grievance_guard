"""Public response allowlist. No raw narratives, actors, addresses or user details."""

from datetime import date
from typing import Literal

from pydantic import BaseModel


class Evidence(BaseModel):
    grievance_id: str
    category_id: str
    source: Literal["history", "live"]
    submitted: date
    resolution_date: date | None
    repair_basis: Literal["citizen_confirmed", "human_record_only", "unverified"]


class Episode(BaseModel):
    start: date
    incident_id: str | None
    reports: list[Evidence]
    repair_date: date | None
    follows_repair: date | None


class Finding(BaseModel):
    area: str
    locality: str | None
    category_id: str
    subcategory: str
    classification: Literal["single_incident", "uncertain", "recurring"]
    report_count: int
    distinct_incident_count: int
    episodes: list[Episode]
    related_road_reports: list[Evidence]
    uncertainty: list[str]
    hypothesis: str | None
    recommendation: str


class Review(BaseModel):
    district: str
    taluka: str
    centroid_latitude: float | None
    centroid_longitude: float | None
    from_date: date
    through_date: date
    truncated: bool
    findings: list[Finding]
