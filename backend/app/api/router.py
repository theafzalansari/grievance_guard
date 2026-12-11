"""Versioned API router aggregation."""

from fastapi import APIRouter

from app.api.grievances import router as grievances_router
from app.api.health import router as health_router

api_router = APIRouter(prefix="/api/v1")
api_router.include_router(health_router)
api_router.include_router(grievances_router)
