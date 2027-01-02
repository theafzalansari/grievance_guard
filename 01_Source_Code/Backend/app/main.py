"""FastAPI application entrypoint for GrievanceGuard."""

from contextlib import asynccontextmanager
import asyncio
import logging

from fastapi import FastAPI, Request, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from slowapi.errors import RateLimitExceeded

from app.agents.observability import shutdown_langfuse
from app.ai.gemini_client import GeminiClient
from app.voice.groq_client import GroqClient
from app.api.health import router as health_router
from app.api.router import api_router
from app.core.config import get_settings
from app.core.rate_limit import limiter
from app.core.security_headers import SecurityHeaders
from app.database.client import DatabaseUnavailableError, db_manager
from app.database.grievance_repository import DuplicateGrievanceIdError, ReviewRequiredError
from app.services.dataset_ingestion import run_startup_dataset_ingestion


logger = logging.getLogger(__name__)


@asynccontextmanager
async def lifespan(_app: FastAPI):
    """Initialize MongoDB connection, run dataset ingestion, and close on shutdown."""
    settings = get_settings()
    groq_ready = GroqClient(api_key=settings.groq_api_key).is_configured
    logging.getLogger("uvicorn.error").info(
        "AI provider keys configured: Gemini=%s Groq=%s",
        not GeminiClient._is_placeholder_key(settings.gemini_api_key), groq_ready,
    )
    if settings.voice_companion_enabled and not groq_ready:
        logger.warning(
            "Voice Companion is enabled, but GROQ_API_KEY is not configured; Groq STT and chat endpoints will return 503."
        )
    connected = await db_manager.connect(
        uri=settings.mongodb_uri,
        database_name=settings.mongodb_database,
    )
    if connected:
        await run_startup_dataset_ingestion(
            database=db_manager.database,
            datasets_dir=settings.resolved_datasets_dir,
            enabled=settings.dataset_ingestion_enabled,
        )
        if settings.initial_admin_email and settings.initial_admin_password:
            from app.database.auth_repository import AuthRepository
            from app.database.reference_repository import ReferenceRepository
            from app.services.auth_service import AuthService

            await AuthService(
                auth_repository=AuthRepository(db_manager.database),
                reference_repository=ReferenceRepository(db_manager.database),
                settings=settings,
            ).bootstrap_initial_admin(
                email=settings.initial_admin_email,
                password=settings.initial_admin_password,
                full_name=settings.initial_admin_name,
            )
    scheduler_task: asyncio.Task[None] | None = None
    warmup = None
    if connected:
        from app.api.sla import get_sla_service

        # Load historical statistics without delaying application readiness.
        warmup = asyncio.create_task(get_sla_service(
            database=db_manager.database, settings=settings
        )._load_predictor())

    if connected and settings.sla_scheduler_enabled:
        async def _sla_scheduler_loop() -> None:
            while True:
                try:
                    await asyncio.sleep(settings.sla_scheduler_interval_seconds)
                    service = get_sla_service(database=db_manager.database, settings=settings)
                    await service.run_batch_predictive_evaluation()
                except asyncio.CancelledError:
                    break
                except Exception as exc:
                    logger.warning("SLA background scheduler iteration failed: %s", type(exc).__name__)

        scheduler_task = asyncio.create_task(_sla_scheduler_loop())

    try:
        yield
    finally:
        if warmup is not None:
            warmup.cancel()
            await asyncio.gather(warmup, return_exceptions=True)
        if scheduler_task is not None:
            scheduler_task.cancel()
            try:
                await scheduler_task
            except asyncio.CancelledError:
                pass
        shutdown_langfuse()
        await db_manager.close()


def create_app() -> FastAPI:
    """Create and configure the FastAPI application instance."""
    settings = get_settings()

    application = FastAPI(
        title=settings.app_name,
        version=settings.app_version,
        docs_url="/docs",
        redoc_url="/redoc",
        lifespan=lifespan,
    )

    application.state.limiter = limiter

    application.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origin_list,
        allow_credentials=True,
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
        allow_headers=["*"],
    )

    application.add_middleware(SecurityHeaders)

    @application.exception_handler(DatabaseUnavailableError)
    async def database_unavailable_handler(
        _request: Request,
        _exc: DatabaseUnavailableError,
    ) -> JSONResponse:
        return JSONResponse(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            content={
                "detail": "Database service unavailable.",
            },
        )

    @application.exception_handler(RateLimitExceeded)
    async def rate_limit_exceeded_handler(
        _request: Request,
        _exc: RateLimitExceeded,
    ) -> JSONResponse:
        return JSONResponse(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            content={
                "detail": "Too many requests. Please wait a moment and try again.",
            },
        )

    @application.exception_handler(ReviewRequiredError)
    async def review_required_handler(_request: Request, exc: ReviewRequiredError) -> JSONResponse:
        return JSONResponse(status_code=403, content={"detail": str(exc)})

    @application.exception_handler(DuplicateGrievanceIdError)
    async def duplicate_grievance_id_handler(
        _request: Request,
        exc: DuplicateGrievanceIdError,
    ) -> JSONResponse:
        return JSONResponse(
            status_code=status.HTTP_409_CONFLICT,
            content={
                "detail": str(exc),
            },
        )

    # Versioned API routes (/api/v1/health, /api/v1/grievances) and root health alias
    application.include_router(api_router)
    application.include_router(health_router)

    return application


app = create_app()
