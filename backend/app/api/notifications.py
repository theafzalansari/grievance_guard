"""Authenticated user-scoped in-app notification REST endpoints."""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pymongo.asynchronous.database import AsyncDatabase

from app.api.auth_deps import get_current_user
from app.core.config import Settings, get_settings
from app.database.client import get_database
from app.schemas.auth import UserPublicResponse
from app.schemas.notification import (
    NotificationListResponse,
    NotificationResponse,
    UnreadCountResponse,
)
from app.services.notification_service import NotificationService

router = APIRouter(prefix="/notifications", tags=["notifications"])


def get_notification_service(
    database: AsyncDatabase[dict[str, Any]] = Depends(get_database),
    settings: Settings = Depends(get_settings),
) -> NotificationService:
    return NotificationService(database=database, settings=settings)


@router.get(
    "",
    response_model=NotificationListResponse,
    summary="List notifications for the authenticated user (newest first)",
)
async def list_my_notifications(
    unread_only: bool = Query(default=False),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    current_user: UserPublicResponse = Depends(get_current_user),
    service: NotificationService = Depends(get_notification_service),
) -> NotificationListResponse:
    return await service.list_for_user(
        recipient_user_id=current_user.user_id,
        unread_only=unread_only,
        page=page,
        page_size=page_size,
    )


@router.get(
    "/unread-count",
    response_model=UnreadCountResponse,
    summary="Get unread notification count for the authenticated user",
)
async def get_unread_notification_count(
    current_user: UserPublicResponse = Depends(get_current_user),
    service: NotificationService = Depends(get_notification_service),
) -> UnreadCountResponse:
    count = await service.get_unread_count(current_user.user_id)
    return UnreadCountResponse(unread_count=count)


@router.patch(
    "/read-all",
    summary="Mark all notifications for the authenticated user as read",
)
async def mark_all_notifications_read(
    current_user: UserPublicResponse = Depends(get_current_user),
    service: NotificationService = Depends(get_notification_service),
) -> dict[str, int]:
    updated = await service.mark_all_read(recipient_user_id=current_user.user_id)
    return {"updated_count": updated}


@router.patch(
    "/{notification_id}/read",
    response_model=NotificationResponse,
    summary="Mark a single notification as read (ownership enforced)",
)
async def mark_notification_read(
    notification_id: str,
    current_user: UserPublicResponse = Depends(get_current_user),
    service: NotificationService = Depends(get_notification_service),
) -> NotificationResponse:
    updated = await service.mark_read(
        notification_id=notification_id,
        recipient_user_id=current_user.user_id,
    )
    if updated is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Notification not found.",
        )
    return updated
