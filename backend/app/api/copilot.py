"""FastAPI routes for the AI Staff Copilot (Officer + Department only)."""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Request
from pymongo.asynchronous.database import AsyncDatabase

from app.api.auth_deps import get_current_user
from app.core.config import Settings, get_settings
from app.core.rate_limit import limiter
from app.copilot.schemas import (
    CopilotChatRequest,
    CopilotChatResponse,
    CopilotDeleteResponse,
    CopilotSuggestionsResponse,
)
from app.copilot.service import CopilotServiceError, StaffCopilotService
from app.database.client import get_database
from app.schemas.auth import UserPublicResponse

router = APIRouter(prefix="/copilot", tags=["staff-copilot"])


def get_copilot_service(
    database: AsyncDatabase[dict[str, Any]] = Depends(get_database),
    settings: Settings = Depends(get_settings),
) -> StaffCopilotService:
    return StaffCopilotService(database=database, settings=settings)


@router.post("/chat", response_model=CopilotChatResponse)
@limiter.limit("20/minute")
async def copilot_chat(
    request: Request,
    payload: CopilotChatRequest,
    user: UserPublicResponse = Depends(get_current_user),
    service: StaffCopilotService = Depends(get_copilot_service),
) -> CopilotChatResponse:
    try:
        return await service.chat(request=payload, user=user)
    except CopilotServiceError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc


@router.get("/suggestions", response_model=CopilotSuggestionsResponse)
async def copilot_suggestions(
    user: UserPublicResponse = Depends(get_current_user),
    service: StaffCopilotService = Depends(get_copilot_service),
) -> CopilotSuggestionsResponse:
    try:
        return await service.get_suggestions(user=user)
    except CopilotServiceError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc


@router.delete("/conversations/{conversation_id}", response_model=CopilotDeleteResponse)
async def delete_copilot_conversation(
    conversation_id: str,
    user: UserPublicResponse = Depends(get_current_user),
    service: StaffCopilotService = Depends(get_copilot_service),
) -> CopilotDeleteResponse:
    try:
        return await service.delete_conversation(conversation_id=conversation_id, user=user)
    except CopilotServiceError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc
