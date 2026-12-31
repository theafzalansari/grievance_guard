"""Reconstructs the Glass-Box Case Card from actual persisted records."""

from __future__ import annotations

from typing import Any

from app.agents.observability import build_langfuse_trace_url
from app.core.config import Settings
from app.database.action_repository import ActionRepository
from app.database.audit_repository import AuditRepository
from app.database.grievance_repository import GrievanceRepository
from app.database.sla_repository import SlaRepository
from app.schemas.observability import (
    ActionLogResponse,
    GlassBoxActionSection,
    GlassBoxCaseCardResponse,
    GlassBoxDecisionSection,
    GlassBoxIntakeSection,
    GlassBoxObservabilitySection,
    GlassBoxPolicySection,
    GlassBoxRagPrecedent,
    GlassBoxRagSection,
    WebhookDeliveryResponse,
)
from app.services.grievance_service import GrievanceNotFoundError


class ExplainabilityService:
    """Builds case-level Glass-Box explanations without fabricating missing stages."""

    def __init__(
        self,
        *,
        grievance_repository: GrievanceRepository,
        audit_repository: AuditRepository,
        action_repository: ActionRepository,
        sla_repository: SlaRepository,
        settings: Settings,
    ) -> None:
        self._grievance_repo = grievance_repository
        self._audit_repo = audit_repository
        self._action_repo = action_repository
        self._sla_repo = sla_repository
        self._settings = settings

    async def get_case_card(self, grievance_id: str) -> GlassBoxCaseCardResponse:
        """Assemble the 6-stage Glass-Box Case Card for an authorized user."""
        doc = await self._grievance_repo.get_by_grievance_id(grievance_id)
        if doc is None:
            raise GrievanceNotFoundError(f"Grievance '{grievance_id}' not found.")

        audit_docs, _ = await self._audit_repo.list_events(
            entity_id=grievance_id, page=1, page_size=100
        )
        protected = bool(doc.get("is_sensitive") or doc.get("identity_hiding_required"))
        if doc.get("analysis_id"):
            intake_events, _ = await self._audit_repo.list_events(
                entity_id=doc["analysis_id"], page=1, page_size=50
            )
            audit_docs = [*audit_docs, *[
                event for event in intake_events if event.get("entity_type") == "intake_analysis"
            ]]
        action_docs, _ = await self._action_repo.list_actions(
            grievance_id=grievance_id, page=1, page_size=100
        )
        webhook_docs, _ = await self._action_repo.list_webhook_deliveries(
            grievance_id=grievance_id, page=1, page_size=50
        )
        escalation_docs, _ = await self._sla_repo.list_escalations(
            grievance_id=grievance_id, page=1, page_size=50
        )

        # Stage A: AI Intake (from persisted ai_provenance or audit_logs)
        ai_prov = doc.get("ai_provenance") if isinstance(doc.get("ai_provenance"), dict) else {}
        if protected or doc.get("analysis_id"):
            ai_prov = {}
        intake_audit = next(
            (a for a in audit_docs if a.get("event_type") in {"AI_INTAKE_CLASSIFIED", "CATEGORY_CLASSIFIED"}),
            None,
        )
        intake_executed = bool(ai_prov.get("intake_executed")) or intake_audit is not None
        intake = GlassBoxIntakeSection(
            executed=intake_executed,
            original_language=doc.get("language"),
            detected_language=ai_prov.get("detected_language") or (intake_audit.get("metadata", {}).get("detected_language") if intake_audit else None),
            ai_summary=ai_prov.get("ai_summary") if not protected else None,
            predicted_category=ai_prov.get("predicted_category") or (intake_audit.get("metadata", {}).get("category") if intake_audit else None),
            predicted_category_id=ai_prov.get("predicted_category_id") or doc.get("category_id"),
            confidence=(intake_audit.get("confidence") if intake_audit else None) or ai_prov.get("confidence"),
            model_provider=(intake_audit.get("model_provider") if intake_audit else None) or ai_prov.get("model_provider"),
            model_name=(intake_audit.get("model_name") if intake_audit else None) or ai_prov.get("model_name"),
        )

        # Stage B: Historical RAG
        rag_audit = next(
            (a for a in audit_docs if a.get("event_type") == "RAG_PRECEDENTS_RETRIEVED"
             or (a.get("event_type") == "HISTORICAL_RETRIEVAL" and a.get("action_result") == "ok")),
            None,
        )
        rag_meta = ai_prov.get("rag") if isinstance(ai_prov.get("rag"), dict) else {}
        raw_precedents = rag_meta.get("precedents") or (rag_audit.get("metadata", {}).get("precedents") if rag_audit else []) or []
        precedents = [
            GlassBoxRagPrecedent(
                grievance_id=str(p.get("grievance_id", "")),
                category=p.get("category"),
                similarity_score=p.get("similarity_score"),
                summary=None if protected else p.get("summary"),
            )
            for p in raw_precedents
            if isinstance(p, dict) and p.get("grievance_id")
        ]
        rag_executed = bool(rag_meta.get("executed")) or rag_audit is not None or len(precedents) > 0
        retrieval_service = (
            rag_meta.get("retrieval_service")
            or (rag_audit.get("metadata", {}).get("retrieval_service") if rag_audit else None)
        )
        vector_corpus_count: int | None = None
        try:
            col = getattr(self._grievance_repo, "_collection", None)
            db_handle = getattr(col, "database", None) if col is not None else None
            if db_handle is not None:
                vector_corpus_count = int(
                    await db_handle["grievance_precedent_vectors"].count_documents({})
                )
        except Exception:
            vector_corpus_count = None

        count = len(precedents) or int((rag_audit or {}).get("metadata", {}).get("precedent_count") or 0)
        if rag_executed and count > 0:
            rag_status = "executed_matches"
            rag_detail = (
                f"Retrieved {count} similar historical case(s)"
                + (f" via {retrieval_service}." if retrieval_service else ".")
            )
        elif rag_executed:
            rag_status = "executed_no_matches"
            rag_detail = "Historical RAG executed at intake; no precedent cases met the similarity threshold."
        elif vector_corpus_count == 0:
            rag_status = "unavailable"
            rag_detail = "No precedent embeddings are currently indexed in grievance_precedent_vectors."
        else:
            rag_status = "not_executed"
            corpus_note = (
                f" ({vector_corpus_count} precedent vectors indexed in MongoDB)."
                if vector_corpus_count is not None
                else "."
            )
            rag_detail = f"Historical RAG was not executed during this submission (manual or pre-RAG intake){corpus_note}"

        historical_rag = GlassBoxRagSection(
            executed=rag_executed,
            rag_status=rag_status,  # type: ignore[arg-type]
            status_detail=rag_detail,
            vector_corpus_count=vector_corpus_count,
            retrieval_service=retrieval_service,
            similar_cases_count=count or int(rag_meta.get("similar_cases_count") or 0),
            precedents=precedents,
            retrieved_at=rag_audit.get("timestamp") if rag_audit else None,
        )

        # Stage C: Policy Evaluation & Holistic Priority
        policy_audit = next(
            (a for a in audit_docs if a.get("event_type") == "POLICY_EVALUATED"),
            None,
        )
        priority_exp = doc.get("priority_explanation") if isinstance(doc.get("priority_explanation"), dict) else {}
        applied_rules: list[str] = []
        if policy_audit and policy_audit.get("policy_rule_id"):
            applied_rules.append(str(policy_audit["policy_rule_id"]))
        if isinstance(ai_prov.get("applied_rules"), list):
            for r in ai_prov["applied_rules"]:
                if str(r) not in applied_rules:
                    applied_rules.append(str(r))

        policy = GlassBoxPolicySection(
            executed=policy_audit is not None or bool(applied_rules) or bool(doc.get("routing_decision")),
            applied_rule_ids=applied_rules,
            rule_explanations=ai_prov.get("policy_reasons", []) if isinstance(ai_prov.get("policy_reasons"), list) else [],
            category_master_id=doc.get("category_id"),
            is_sensitive=bool(doc.get("is_sensitive", False)),
            requires_human_review=bool(doc.get("requires_human_review", False)),
            human_review_reason=(
                policy_audit.get("reasoning_summary")
                if policy_audit and policy_audit.get("reasoning_summary")
                else ("Sensitive/mandatory review policy applied." if doc.get("requires_human_review") else None)
            ),
            priority_score=doc.get("priority_score") or priority_exp.get("priority_score"),
            priority_band=doc.get("priority_band") or priority_exp.get("priority_band"),
            priority_explanation=priority_exp.get("explanation_text"),
        )

        # Stage D: Decision
        sla_pred = doc.get("sla_prediction") if isinstance(doc.get("sla_prediction"), dict) else {}
        fallback_routing = (
            f"Assigned to {doc.get('assigned_department')} via Category Master ({doc.get('category_id')})"
            if doc.get("assigned_department") and doc.get("category_id")
            else ("Assigned via operational intake" if doc.get("assigned_department") else None)
        )
        decision = GlassBoxDecisionSection(
            selected_department=doc.get("assigned_department"),
            department_id=doc.get("department_id"),
            routing_reason=doc.get("routing_decision") or fallback_routing,
            decision_confidence=intake.confidence,
            decision_timestamp=doc.get("submission_date") or doc.get("created_at"),
            sla_risk=sla_pred.get("risk_classification"),
            sla_explanation=sla_pred.get("risk_explanation"),
        )

        # Stage E: Action & Webhooks
        action = GlassBoxActionSection(
            assignment_result=(
                f"Assigned to {doc.get('assigned_department')}"
                if doc.get("assigned_department")
                else "Pending department assignment"
            ),
            escalations=[
                {
                    "escalation_id": e.get("escalation_id"),
                    "escalation_level": e.get("escalation_level"),
                    "sla_status": e.get("sla_status"),
                    "created_at": e.get("created_at"),
                }
                for e in escalation_docs
            ],
            resolution_status=doc.get("status"),
            citizen_confirmation_status=doc.get("citizen_confirmation_status"),
            dispute_reason=None if protected else doc.get("dispute_reason"),
            actions=[
                ActionLogResponse(
                    action_id=a["action_id"],
                    event_type=a["event_type"],
                    grievance_id=a["grievance_id"],
                    actor_type=a["actor_type"],
                    actor_id=None,
                    correlation_id=a.get("correlation_id"),
                    trace_id=None if protected else a.get("trace_id"),
                    policy_rule_id=a.get("policy_rule_id"),
                    reasoning_summary=None if protected else a.get("reasoning_summary"),
                    execution_status=a["execution_status"],
                    retry_count=int(a.get("retry_count", 0)),
                    error_summary=None if protected else a.get("error_summary"),
                    payload_summary={} if protected else a.get("payload_summary", {}),
                    timestamp=a["timestamp"],
                )
                for a in action_docs
            ],
            webhook_deliveries=[
                WebhookDeliveryResponse(
                    delivery_id=w["delivery_id"],
                    action_id=w.get("action_id"),
                    event_type=w["event_type"],
                    grievance_id=w["grievance_id"],
                    endpoint_label=w["endpoint_label"],
                    delivery_status=w["delivery_status"],
                    http_status=w.get("http_status"),
                    retry_count=int(w.get("retry_count", 0)),
                    idempotency_key=w["idempotency_key"],
                    error_summary=None if protected else w.get("error_summary"),
                    timestamp=w["timestamp"],
                )
                for w in webhook_docs
            ],
        )

        # Stage F: Observability & Langfuse Trace Correlation
        lf_trace_id = (
            doc.get("langfuse_trace_id")
            or ai_prov.get("langfuse_trace_id")
            or next((a.get("trace_id") for a in audit_docs if a.get("trace_id")), None)
        )
        if protected:
            lf_trace_id = None
        lf_url = build_langfuse_trace_url(lf_trace_id)
        lf_public_url = (
            lf_url if (lf_url and self._settings.langfuse_public_traces_enabled) else None
        )
        trace_status = (
            "Available"
            if lf_url
            else ("Trace recorded (Langfuse URL unconfigured)" if lf_trace_id else "Not available")
        )

        observability = GlassBoxObservabilitySection(
            internal_trace_id=doc.get("correlation_id") or ai_prov.get("correlation_id"),
            langfuse_trace_id=lf_trace_id,
            langfuse_trace_url=lf_url,
            langfuse_public_url=lf_public_url,
            trace_status=trace_status,
            action_ids=[a["action_id"] for a in action_docs],
            audit_timeline=[
                {
                    "event_id": a["event_id"],
                    "event_type": a["event_type"],
                    "actor_type": a["actor_type"],
                    "actor_id": None,
                    "correlation_id": a.get("correlation_id"),
                    "action_result": a.get("action_result"),
                    "model_version": a.get("model_version"),
                    "policy_rule_id": a.get("policy_rule_id"),
                    "model_name": a.get("model_name"),
                    "confidence": a.get("confidence"),
                    "reasoning_summary": a.get("reasoning_summary") if a.get("actor_type") == "AI_SYSTEM" and not protected else None,
                    "timestamp": a["timestamp"],
                }
                for a in audit_docs
                if a.get("action_result") != "client_reported"
            ],
        )

        return GlassBoxCaseCardResponse(
            grievance_id=grievance_id,
            status=doc["status"],
            is_sensitive=bool(doc.get("is_sensitive", False)),
            identity_hiding_required=bool(doc.get("identity_hiding_required", False)),
            evidence_integrity=[
                {
                    "evidence_id": item.get("evidence_id") or item.get("id"),
                    "original_filename": item.get("original_filename") or item.get("filename"),
                    "integrity_report": item.get("integrity_report"),
                }
                for field in (
                    "attachments",
                    "complaint_evidence",
                    "resolution_attachments",
                    "resolution_evidence",
                )
                for item in doc.get(field, [])
                if isinstance(item, dict) and isinstance(item.get("integrity_report"), dict)
            ],
            intake=intake,
            historical_rag=historical_rag,
            policy=policy,
            decision=decision,
            action=action,
            observability=observability,
        )
