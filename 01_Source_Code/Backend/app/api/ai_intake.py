"""AI-assisted citizen intake analysis REST endpoint."""
import asyncio

from app.api.auth_deps import get_optional_current_user
from app.services import ai_scope
from app.services.identity import redact
from app.database.cluster_repository import ClusterRepository
from app.database.grievance_repository import GrievanceRepository
from app.services.cluster_service import ClusterService
from functools import lru_cache
from uuid import uuid4
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status

from app.ai.gemini_client import (
    GeminiAuthError,
    GeminiClient,
    GeminiMalformedResponseError,
    GeminiNotConfiguredError,
    GeminiQuotaError,
    GeminiTimeoutError,
    GeminiUnavailableError,
)
from app.ai.intake_schemas import IntakeAnalyzeRequest, IntakeAnalyzeResponse
from app.ai.transcription_schemas import TranscribeResponse
from app.ai.transcription_service import TranscriptionInputError, TranscriptionService
from app.voice.groq_client import GroqClient
from app.core.config import Settings, get_settings
from app.core.rate_limit import limiter
from app.database.audit_repository import AuditRepository
from app.database.client import get_database
from app.database.reference_repository import ReferenceRepository
from app.services.audit_service import AuditService
from app.models.grievance import GrievanceLanguage
from app.policies.analysis_token import create_analysis_token
from app.rag.embeddings import GeminiEmbeddingService
from app.rag.retriever import MongoPrecedentRetriever
from app.workflows.runner import GrievanceWorkflowRunner

router = APIRouter(prefix="/ai/intake", tags=["ai-intake"])


@lru_cache
def _get_singleton_gemini_client(
    api_key: str | None,
    model: str,
    timeout_seconds: float,
) -> GeminiClient:
    return GeminiClient(
        api_key=api_key,
        model=model,
        timeout_seconds=timeout_seconds,
    )


@lru_cache
def _get_singleton_embedding_service(
    api_key: str | None,
    timeout_seconds: float,
) -> GeminiEmbeddingService:
    return GeminiEmbeddingService(
        api_key=api_key,
        timeout_seconds=timeout_seconds,
    )


def get_intake_workflow_runner(
    database: Any = Depends(get_database),
    settings: Settings = Depends(get_settings),
) -> GrievanceWorkflowRunner:
    """Provide a GrievanceWorkflowRunner wired to Gemini, ReferenceRepository, and RAG."""
    client = _get_singleton_gemini_client(
        settings.gemini_api_key,
        settings.gemini_model,
        settings.gemini_timeout_seconds,
    )
    retriever: MongoPrecedentRetriever | None = None
    if settings.rag_enabled:
        embedding_service = _get_singleton_embedding_service(
            settings.gemini_api_key,
            settings.rag_embedding_timeout_seconds,
        )
        retriever = MongoPrecedentRetriever(
            database=database,
            embedding_service=embedding_service,
        )
    return GrievanceWorkflowRunner(
        gemini_client=client,
        reference_repository=ReferenceRepository(database),
        precedent_retriever=retriever,
    )


@router.post(
    "/analyze",
    response_model=IntakeAnalyzeResponse,
    summary="Analyze natural-language citizen complaint with LangGraph + RAG (non-persistent)",
)
@limiter.limit("20/minute")
async def analyze_citizen_intake(
    request: Request,
    payload: IntakeAnalyzeRequest,
    runner: GrievanceWorkflowRunner = Depends(get_intake_workflow_runner),
    settings: Settings = Depends(get_settings),
    database: Any = Depends(get_database),
    viewer: Any = Depends(get_optional_current_user),
) -> IntakeAnalyzeResponse:
    """Extract suggestions and audit the workflow without creating a ticket."""
    identifiers = (viewer.full_name, viewer.user_id, viewer.phone) if viewer else ()
    payload = payload.model_copy(update={"text": redact(payload.text, *identifiers)})
    complaint = ai_scope.complaint_only(payload.text)
    if not complaint or ai_scope.blocked(complaint):
        raise HTTPException(status_code=422, detail=ai_scope.refusal(payload.language))
    analysis_id = "INTAKE-" + uuid4().hex
    audit_service = AuditService(AuditRepository(database))

    async def record(event: str, outcome: str, rationale: str, **fields: Any) -> None:
        await audit_service.record_event(
            event_type=event, actor_type="AI_SYSTEM", entity_type="intake_analysis",
            entity_id=analysis_id, correlation_id=analysis_id, action_result=outcome,
            reasoning_summary=rationale, **fields,
        )

    async def run_analysis():
        try:
            return await runner.run(
                text=complaint, language=payload.language, channel="api",
                fallback_on_classification_error=False,
            )
        except Exception as exc:
            await record("AI_INTAKE_FAILED", "failed", "Analysis stopped before submission.",
                         metadata={"error_type": type(exc).__name__})
            raise

    try:
        # Leave room for a JSON response before the UI's 30-second deadline.
        async with asyncio.timeout(27):
            result = await run_analysis()
    except TimeoutError as exc:
        raise HTTPException(504, "AI analysis timed out. Please continue manually.") from exc
    except (GeminiNotConfiguredError, GeminiAuthError, GeminiUnavailableError) as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=str(exc),
        ) from exc
    except GeminiQuotaError as exc:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=str(exc),
        ) from exc
    except GeminiTimeoutError as exc:
        raise HTTPException(
            status_code=status.HTTP_504_GATEWAY_TIMEOUT,
            detail=str(exc),
        ) from exc
    except GeminiMalformedResponseError as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=str(exc),
        ) from exc

    if "retrieve_precedents" in result.execution_trace:
        await record("HISTORICAL_RETRIEVAL", result.rag_status,
                     "Checked historical context for classification.",
                     metadata={"precedent_count": len(result.retrieved_precedents)})
    if "classify_grievance" in result.execution_trace:
        fallback = "handle_classification_fallback" in result.execution_trace
        await record("AI_INTAKE_CLASSIFIED", "fallback" if fallback else "classified",
                     "Classification workflow returned a decision.",
                     confidence=None if fallback else result.confidence,
                     model_name=getattr(runner, "model_name", None), model_provider="gemini")
    if result.relevance_status == "irrelevant":
        await record("AI_INTAKE_ANALYZED", "rejected", "Outside civic scope.")
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail=result.explanation or "Please submit a valid civic grievance.",
        )

    # Bind the analysis to the submitted text, without sending discarded instructions to AI.
    if complaint != payload.text:
        result = result.model_copy(update={"original_text": payload.text})
    token = create_analysis_token(
        analysis_id=analysis_id,
        high_confidence=result.confidence == "high" and not result.requires_clarification,
        original_text=result.original_text,
        category_id=result.extracted_fields.category_id,
        department_id=result.extracted_fields.department_id,
        recommended_status=result.recommended_status,
        routing_decision=result.routing_decision,
        requires_human_review=result.requires_human_review,
        requires_clarification=result.requires_clarification,
        is_sensitive=result.is_sensitive_category,
        identity_hiding_required=result.identity_hiding_required,
        auto_resolution_allowed=result.auto_resolution_allowed,
        policy_status=(
            result.policy_evaluation.policy_status
            if result.policy_evaluation is not None
            else "skipped"
        ),
        ttl_seconds=settings.analysis_token_ttl_seconds,
    )
    await audit_service.record_event(
        event_type="AI_INTAKE_ANALYZED",
        actor_type="AI_SYSTEM",
        entity_type="intake_analysis",
        entity_id=analysis_id, correlation_id=analysis_id,
        action_result=result.routing_decision,
        reasoning_summary="Intake completed with a routing recommendation.",
        metadata={
            "detected_language": result.detected_language,
            "confidence": result.confidence,
            "rag_status": result.rag_status,
            "precedent_count": len(result.retrieved_precedents),
        },
    )
    if result.policy_evaluation is not None:
        await audit_service.record_event(
            event_type="POLICY_EVALUATION_COMPLETED",
            actor_type="AI_SYSTEM",
            entity_type="intake_analysis",
            entity_id=analysis_id, correlation_id=analysis_id,
            action_result=result.policy_evaluation.policy_status,
            reasoning_summary="Applied category policy and review rules.",
            policy_rule_id=next(iter(result.policy_evaluation.applied_rules), None),
            metadata={
                "policy_status": result.policy_evaluation.policy_status,
                "requires_human_review": result.policy_evaluation.requires_human_review,
                "is_sensitive": result.policy_evaluation.is_sensitive,
                "applied_rules": result.policy_evaluation.applied_rules,
            },
        )

    response = result.to_intake_analyze_response(analysis_token=token)
    fields = response.extracted_fields
    location = fields.location
    policy_eval = response.policy_evaluation
    policy_allows_nearby = (
        policy_eval is None
        or (
            not policy_eval.is_sensitive
            and not policy_eval.identity_hiding_required
            and policy_eval.policy_status != "blocked_missing_policy"
        )
    )

    if (
        viewer and viewer.role == "citizen"
        and response.relevance_status == "relevant"
        and not response.is_sensitive_category
        and not response.identity_hiding_required
        and not response.requires_clarification
        and policy_allows_nearby
        and fields.category_id
        and location.district
        and location.taluka
        and not GeminiClient._is_placeholder_key(settings.gemini_api_key)
    ):
        try:
            category_doc = await ReferenceRepository(database).get_category_by_id(
                fields.category_id
            )

            if (
                category_doc
                and category_doc.get("sensitive") is False
                and category_doc.get("identity_hiding") is False
            ):
                cluster_service = ClusterService(
                    cluster_repository=ClusterRepository(database),
                    grievance_repository=GrievanceRepository(database),
                    embedding_service=_get_singleton_embedding_service(
                        settings.gemini_api_key,
                        settings.rag_embedding_timeout_seconds,
                    ),
                    duplicate_similarity_threshold=settings.duplicate_similarity_threshold,
                    time_window_days=settings.cluster_time_window_days,
                )

                response.nearby_incident = await cluster_service.find_nearby_incident(
                    owner=viewer.user_id, village_or_city=location.village_or_city,
                    text=f"{fields.title} {fields.description}",
                    district=location.district,
                    taluka=location.taluka,
                    category_id=fields.category_id,
                )
                await record("NEARBY_INCIDENT_CHECK", "suggested" if response.nearby_incident else "none",
                             "Checked category and location for active incidents.")
        except Exception:
            await record("NEARBY_INCIDENT_CHECK", "fallback", "Continued without incident advice.")

    return response


def get_transcription_service(
    settings: Settings = Depends(get_settings),
) -> TranscriptionService:
    """Provide a TranscriptionService wired to Gemini and optional Groq STT."""
    client = _get_singleton_gemini_client(
        settings.gemini_api_key,
        settings.gemini_model,
        settings.gemini_timeout_seconds,
    )
    groq_client = GroqClient(
        api_key=settings.groq_api_key,
        stt_model=settings.groq_stt_model,
        chat_model=settings.groq_chat_model,
        timeout_seconds=settings.stt_timeout_seconds,
    )
    return TranscriptionService(
        gemini_client=client,
        groq_client=groq_client,
        max_audio_bytes=settings.stt_max_audio_bytes,
        max_duration_seconds=settings.stt_max_duration_seconds,
        min_duration_seconds=settings.stt_min_duration_seconds,
        timeout_seconds=settings.stt_timeout_seconds,
    )


async def _read_body_with_limit(request: Request, limit: int) -> bytes:
    """Read the raw request body, aborting early once it exceeds `limit` bytes."""
    declared = request.headers.get("content-length")
    if declared and declared.isdigit() and int(declared) > limit:
        raise TranscriptionInputError(
            413, "The recording is too large. Please record a shorter message."
        )
    chunks: list[bytes] = []
    total = 0
    async for chunk in request.stream():
        total += len(chunk)
        if total > limit:
            raise TranscriptionInputError(
                413, "The recording is too large. Please record a shorter message."
            )
        chunks.append(chunk)
    return b"".join(chunks)


@router.post(
    "/transcribe",
    response_model=TranscribeResponse,
    summary="Transcribe a dictated complaint (WAV body) to editable text (non-persistent)",
)
@limiter.limit("20/minute")
async def transcribe_citizen_audio(
    request: Request,
    language: GrievanceLanguage | None = Query(default=None),
    service: TranscriptionService = Depends(get_transcription_service),
) -> TranscribeResponse:
    """Return a transcript for citizen review. Never stores audio or creates a grievance."""
    try:
        audio_bytes = await _read_body_with_limit(request, service.max_audio_bytes)
        # Bound retries across providers within the browser's 60-second limit.
        async with asyncio.timeout(57):
            result = await service.transcribe(
                audio_bytes=audio_bytes,
                content_type=request.headers.get("content-type"),
                language=language,
            )
        if ai_scope.blocked(result.transcript):
            raise HTTPException(status_code=422, detail=ai_scope.refusal(language))
        return result
    except TimeoutError as exc:
        raise HTTPException(504, "Dictation timed out. Please type your complaint.") from exc
    except TranscriptionInputError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc
    except (GeminiNotConfiguredError, GeminiAuthError, GeminiUnavailableError) as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=str(exc),
        ) from exc
    except GeminiQuotaError as exc:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=str(exc),
        ) from exc
    except GeminiTimeoutError as exc:
        raise HTTPException(
            status_code=status.HTTP_504_GATEWAY_TIMEOUT,
            detail=str(exc),
        ) from exc
    except GeminiMalformedResponseError as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=str(exc),
        ) from exc