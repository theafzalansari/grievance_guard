# Phase 7 Handoff — GrievanceGuard LangGraph Triage Foundation

## 1. Workflow Architecture & Execution Flow

The Phase 7 LangGraph triage workflow lives in `backend/app/agents/` and `backend/app/workflows/` and reuses `GeminiClient` (`app/ai/gemini_client.py`), `ReferenceRepository` (`app/database/reference_repository.py`), and `DeterministicPolicyEngine` (`app/policies/engine.py`) without writing to the `grievances` collection.

```text
START
  └─> receive_grievance (normalize input & initialize fail-safe defaults)
        └─> validate_relevance (relevant | irrelevant | unclear; safety cues never rejected)
              ├─[irrelevant]──> handle_irrelevant_input ──> build_workflow_result ──> END
              ├─[unclear]─────> handle_unclear_input ─────> build_workflow_result ──> END
              └─[relevant]────> prepare_classification_data (load grievance_categories)
                                  └─> retrieve_precedents (optional RAG via PrecedentRetrieverProtocol)
                                        └─> classify_grievance (GeminiClient structured extraction)
                                              ├─[failed]────> handle_classification_fallback ──> build_workflow_result ──> END
                                              └─[succeeded]─> identify_department (authoritative master lookup)
                                                                └─> evaluate_policy_and_sensitivity (DeterministicPolicyEngine)
                                                                      ├─[human_review]─────────> flag_human_review ──────────> build_workflow_result ──> END
                                                                      ├─[clarification_needed]─> request_clarification ────────> build_workflow_result ──> END
                                                                      └─[standard_routing]─────> prepare_standard_routing ─────> build_workflow_result ──> END
```

### Module Layout
- `backend/app/agents/`: `relevance_validator.py`, `intake_normalizer.py`, `classification_agent.py`, `department_router.py`, `policy_guard.py`, `contracts.py`
- `backend/app/workflows/`: `state.py`, `nodes.py`, `edges.py`, `grievance_graph.py`, `runner.py`
- `backend/app/policies/`: `engine.py`, `schemas.py` (`RULE_6` clarification separation, `RULE_7` conflict review, `RULE_10_UNCERTAIN_SENSITIVITY`)

---

## 2. Runner Entry Point & Invocation

Primary entry point: `GrievanceWorkflowRunner` in `backend/app/workflows/runner.py`.

```python
from app.ai.gemini_client import GeminiClient
from app.database.reference_repository import ReferenceRepository
from app.workflows import GrievanceWorkflowRunner

runner = GrievanceWorkflowRunner(
    gemini_client=gemini_client,
    reference_repository=ReferenceRepository(database),
    precedent_retriever=optional_rag_retriever,  # None -> NoOpPrecedentRetriever
)

result = await runner.run(
    text=complaint_text,
    language=language_hint,                   # "Marathi" | "Hindi" | "English" | None
    grievance_id=None,                        # Optional; None during pre-submission intake
    channel="api",                            # "web" | "voice_transcript" | "api"
    fallback_on_classification_error=False,   # False re-raises typed GeminiClientError
)
```

- **Default (`fallback_on_classification_error=False`)**: Typed `GeminiClientError` subclasses (`GeminiTimeoutError`, `GeminiQuotaError`, `GeminiAuthError`, `GeminiNotConfiguredError`, `GeminiUnavailableError`, `GeminiMalformedResponseError`) are re-raised for HTTP error mapping.
- **Fallback (`fallback_on_classification_error=True`)**: Returns `GrievanceWorkflowResult` with `success=False`, `requires_human_review=True`, `auto_resolution_allowed=False`, `routing_decision="fallback_human_review"`, and sanitized citizen-safe messaging.

---

## 3. Retriever Interface Expected from Kunal (RAG)

Implement `PrecedentRetrieverProtocol` from `backend/app/agents/contracts.py`:

```python
class PrecedentRetrieverProtocol(Protocol):
    async def retrieve(
        self,
        *,
        query_text: str,
        language: GrievanceLanguage | None = None,
        top_k: int = 5,
    ) -> list[RetrievedPrecedent]: ...
```

Each `RetrievedPrecedent` supports:
- `grievance_id: str | None = None`
- `category_id: str | None = None`
- `category: str | None = None`
- `subcategory: str | None = None`
- `department_id: str | None = None`
- `resolution_text: str | None = None`
- `priority: str | None = None`
- `sensitive: bool = False`
- `identity_hiding: bool = False`
- `similarity_score: float = 0.0` (`0.0` to `1.0`)

**Security & Fallback Guarantees:**
- `sanitize_precedents()` drops any record where `sensitive=True`, `identity_hiding=True`, or `category_id` is marked sensitive in `grievance_categories`.
- `ClassificationAgent.build_prompt()` strips `grievance_id`, redacts emails/phones/URLs/`GG-*` IDs/injection phrases, and isolates text inside `<untrusted_historical_precedents>...</untrusted_historical_precedents>`.
- RAG outages or exceptions are caught in `retrieve_precedents`, setting `rag_status="error"` and continuing without RAG.

---

## 4. Workflow Outcomes & Response Fields (`GrievanceWorkflowResult`)

| `routing_decision` | `relevance_status` | `requires_human_review` | `requires_clarification` | `recommended_status` | When Used |
|---|---|---|---|---|---|
| `standard_department_routing` | `relevant` | `False` | `False` | `triaged` | Validated, consistent, permitted for routing |
| `clarification_needed` | `relevant` or `unclear` | `False` | `True` | `submitted` | Ordinary missing details (`RULE_6`), resolvable low-confidence ambiguity, or unclear fragment |
| `sensitive_human_review` | `relevant` | `True` | `False` | `escalated` / `in_review` | Sensitive category (`RULE_1`), identity protection (`RULE_2`), or uncertain sensitivity (`RULE_10`); `auto_resolution_allowed=False` |
| `mandatory_human_review` | `relevant` | `True` | `False` | `in_review` | Unknown category (`RULE_5`), metadata conflict (`RULE_7`), DB/policy unavailable (`RULE_8`), `auto_resolution_allowed=False` (`RULE_3`), or unresolved low confidence (`RULE_4`) |
| `fallback_human_review` | `relevant` | `True` | `False` | `in_review` | Gemini technical failure with fallback enabled (`success=False`) |
| `rejected_irrelevant` | `irrelevant` | `False` | `False` | `submitted` | Songs, reels, jokes, non-civic text, gibberish |

**Key `GrievanceWorkflowResult` fields:**
- `success`, `relevance_status`, `original_text`, `detected_language`, `summary`, `extracted_fields`
- `requires_clarification`, `clarification_questions`, `requires_human_review`, `is_sensitive_category`, `identity_hiding_required`, `auto_resolution_allowed`
- `sla_days`, `routing_decision`, `recommended_status`, `policy_evaluation` (`None` when stopped at `validate_relevance`)
- `rag_enabled`, `rag_status`, `retrieved_precedents` (`list[AdvisoryPrecedentSummary]` — stripped of `grievance_id` and raw resolution text)
- `error`, `error_type`, `execution_trace`, `warnings`

---

## 5. How Afzal Can Integrate the Core (API / Frontend)

1. **Keep existing `/api/v1/ai/intake/analyze` contract backward-compatible** or extend `IntakeAnalyzeResponse` (`backend/app/ai/intake_schemas.py`):
   - For standard classified responses (`result.success and result.relevance_status == "relevant"`), `result.to_intake_analyze_response()` maps directly to `IntakeAnalyzeResponse`.
   - To surface `irrelevant` retry, `unclear` clarification, or `requires_clarification` outcomes in the API/UI, add optional fields (`relevance_status`, `requires_clarification`, `routing_decision`) to `IntakeAnalyzeResponse` and allow `detected_language` / `policy_evaluation` to be optional when classification is skipped.
2. **Input minimum length**: `IntakeAnalyzeRequest` currently enforces `min_length=10` (returning `422`). Lower or handle short unclear inputs if you want `< 10` char submissions to receive `clarification_needed` instead of `422`.
3. **Preserve HTTP error mapping**: Keep `fallback_on_classification_error=False` in the API dependency so `ai_intake.py` continues returning `504` / `429` / `503` / `502` on `GeminiClientError`.
4. **No mock contacts**: `department_router.py` strips `contact_email_demo`, `contact_channel`, `mock_webhook_id`, and `is_real_contact`. Do not query raw `department_directory` contact columns for citizen responses.

---

## 6. Test Command & Current Limitations

Run the full backend test suite from repository root:

```powershell
backend\.venv\Scripts\python.exe -m pytest -v
```

**Current Limitations:**
- **Rule-based pre-filter**: `validate_relevance()` is deterministic (keyword + intent heuristics across English, Marathi, and Hindi) so it adds zero extra LLM latency/cost, but highly unusual phrasing outside those signals may classify as `irrelevant` or `unclear`.
- **Category catalog pagination**: `load_category_catalog()` reads up to `page_size=100` from `grievance_categories` (sufficient for the 30 master categories; needs pagination if expanded past 100).
- **Mocked external services in tests**: All automated tests use mocked Gemini responses and `RichInMemoryDatabase`; live Gemini calls and live MongoDB Atlas Vector Search RAG require runtime `.env` credentials and Kunal's retriever implementation.
- **No persistence or Langfuse tracing yet**: The workflow is strictly read-only (`grievances` collection is never written) and does not yet wire Phase 5 Langfuse tracing.
