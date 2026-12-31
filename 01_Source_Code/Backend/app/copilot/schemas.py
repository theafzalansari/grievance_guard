"""Pydantic request and response schemas for the AI Staff Copilot."""

from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field

from app.models.grievance import GrievanceLanguage

CopilotRole = Literal["officer", "department_user", "admin"]
CopilotLanguageOption = Literal["auto", "English", "Hindi", "Marathi"]


class CopilotChatRequest(BaseModel):
    """Incoming message to the AI Staff Copilot."""

    model_config = ConfigDict(extra="forbid")

    message: str = Field(..., min_length=1, max_length=2000)
    conversation_id: str | None = Field(default=None, max_length=64)
    language: CopilotLanguageOption = Field(default="auto")
    grievance_id: str | None = Field(default=None, max_length=32)


class CopilotReference(BaseModel):
    """Grounded reference to an authorized GrievanceGuard entity."""

    type: Literal["grievance", "historical_case", "cluster", "sla", "department"]
    id: str
    label: str
    status: str | None = None
    route: str | None = None


class CopilotChatResponse(BaseModel):
    """Structured advisory response from the AI Staff Copilot."""

    conversation_id: str
    response: str
    detected_language: GrievanceLanguage
    role: CopilotRole
    references: list[CopilotReference] = Field(default_factory=list)
    structured_summary: dict[str, Any] | None = None
    recommendations: list[str] = Field(default_factory=list)
    draft_response: str | None = None
    tool_calls: list[str] = Field(default_factory=list)
    metadata: dict[str, Any] = Field(default_factory=dict)


class CopilotSuggestionItem(BaseModel):
    """Single role-specific suggested prompt."""

    id: str
    label: str
    prompt: str
    category: str


class CopilotSuggestionsResponse(BaseModel):
    """Role-specific suggested prompts for the Staff Copilot."""

    role: CopilotRole
    suggestions: list[CopilotSuggestionItem]


class CopilotDeleteResponse(BaseModel):
    """Confirmation of session conversation deletion."""

    conversation_id: str
    deleted: bool
