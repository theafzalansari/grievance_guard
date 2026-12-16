"""Versioned API router aggregation."""

from fastapi import APIRouter

from app.api.ai_intake import router as ai_intake_router
from app.api.audit_logs import router as audit_logs_router
from app.api.categories import router as categories_router
from app.api.clusters import router as clusters_router
from app.api.dashboard import router as dashboard_router
from app.api.departments import router as departments_router
from app.api.grievances import router as grievances_router
from app.api.health import router as health_router
from app.api.sla import router as sla_router

api_router = APIRouter(prefix="/api/v1")
api_router.include_router(health_router)
api_router.include_router(dashboard_router)
api_router.include_router(grievances_router)
api_router.include_router(categories_router)
api_router.include_router(departments_router)
api_router.include_router(ai_intake_router)
api_router.include_router(sla_router)
api_router.include_router(clusters_router)
api_router.include_router(audit_logs_router)
