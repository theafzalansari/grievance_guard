"""Health check response schemas."""

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field


class DatabaseHealthStatus(BaseModel):
    """Database connectivity and readiness status."""

    connected: bool = Field(description="True only when MongoDB ping verification succeeded")
    status: Literal["connected", "disconnected"] = Field(
        description="Human-readable database readiness indicator"
    )
    database: str = Field(description="Configured MongoDB database name")
    error: str | None = Field(default=None, description="Connection error summary if disconnected")


class AIHealthStatus(BaseModel):
    """Non-secret AI configuration status."""

    gemini_configured: bool = Field(
        description="True when a non-placeholder GEMINI_API_KEY is configured"
    )
    gemini_model: str = Field(description="Configured Gemini model identifier")


class HealthResponse(BaseModel):
    """Standard health check payload distinguishing app health from DB readiness."""

    status: str = Field(default="ok", description="Application process health indicator")
    service: str = Field(description="Service display name")
    version: str = Field(description="Application semantic version")
    environment: str = Field(description="Active runtime environment")
    timestamp: datetime = Field(description="UTC timestamp of the health check")
    database: DatabaseHealthStatus = Field(description="MongoDB readiness status")
    ai: AIHealthStatus | None = Field(default=None, description="Non-secret Gemini config status")
    evidence_storage_enabled: bool = Field(
        default=False,
        description="True when hybrid Supabase Storage uploads are enabled on backend",
    )
