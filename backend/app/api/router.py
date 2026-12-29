"""Versioned API router aggregation."""

from fastapi import APIRouter

from app.api.admin import router as admin_router
from app.api.ai_intake import router as ai_intake_router
from app.api.audit_logs import router as audit_logs_router
from app.api.auth import router as auth_router
from app.api.categories import router as categories_router
from app.api.citizen import router as citizen_router
from app.api.clusters import router as clusters_router
from app.api.copilot import router as copilot_router
from app.api.dashboard import router as dashboard_router
from app.api.department import router as department_router
from app.api.departments import router as departments_router
from app.api.faq import router as faq_router
from app.api.gis import router as gis_router
from app.api.grievances import router as grievances_router
from app.api.health import router as health_router
from app.api.notifications import router as notifications_router
from app.api.sla import router as sla_router
from app.api.voice_companion import router as voice_companion_router

from app.case_workflow.api import router as workflow_router

from app.recurrence.router import router as recurrence_router
from app.live_policy.router import router as policy_router

api_router = APIRouter(prefix="/api/v1")
api_router.include_router(workflow_router)
api_router.include_router(recurrence_router)
api_router.include_router(policy_router)
api_router.include_router(health_router)
api_router.include_router(auth_router)
api_router.include_router(admin_router)
api_router.include_router(citizen_router)
api_router.include_router(department_router)
api_router.include_router(dashboard_router)
api_router.include_router(grievances_router)
api_router.include_router(categories_router)
api_router.include_router(departments_router)
api_router.include_router(ai_intake_router)
api_router.include_router(sla_router)
api_router.include_router(clusters_router)
api_router.include_router(gis_router)
api_router.include_router(audit_logs_router)
api_router.include_router(notifications_router)
api_router.include_router(voice_companion_router)
api_router.include_router(copilot_router)
api_router.include_router(faq_router)
