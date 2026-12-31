"""AI agent definitions, relevance checks, and RAG integration contracts."""

from app.agents.classification_agent import ClassificationAgent
from app.agents.contracts import (
    AdvisoryPrecedentSummary,
    NoOpPrecedentRetriever,
    PrecedentRetrieverProtocol,
    RetrievedPrecedent,
    sanitize_department_doc,
    sanitize_precedents,
    sanitize_untrusted_precedent_text,
    to_advisory_precedent_summaries,
)
from app.agents.department_router import (
    DepartmentRoutingResolution,
    resolve_authoritative_routing,
)
from app.agents.intake_normalizer import (
    load_category_catalog,
    validate_and_normalize_intake,
)
from app.agents.policy_guard import (
    PolicyGuardAgent,
    RecommendedStatus,
    RoutingDecision,
)
from app.agents.relevance_validator import (
    RelevanceAssessment,
    RelevanceStatus,
    has_sensitivity_indicators,
    validate_relevance,
)

__all__ = [
    "AdvisoryPrecedentSummary",
    "ClassificationAgent",
    "DepartmentRoutingResolution",
    "NoOpPrecedentRetriever",
    "PolicyGuardAgent",
    "PrecedentRetrieverProtocol",
    "RecommendedStatus",
    "RelevanceAssessment",
    "RelevanceStatus",
    "RetrievedPrecedent",
    "RoutingDecision",
    "has_sensitivity_indicators",
    "load_category_catalog",
    "resolve_authoritative_routing",
    "sanitize_department_doc",
    "sanitize_precedents",
    "sanitize_untrusted_precedent_text",
    "to_advisory_precedent_summaries",
    "validate_and_normalize_intake",
    "validate_relevance",
]
