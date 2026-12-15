# GrievanceGuard RAG Precedent Retrieval Handoff

## 1. RAG Architecture and Workflow

GrievanceGuard's RAG pipeline retrieves semantically similar, non-sensitive historical grievances from MongoDB Atlas Vector Search to provide **strictly advisory** precedent context to the Phase 7 LangGraph classification workflow (`PrecedentRetrieverProtocol`).

```text
grievance_history (800 source docs, read-only)
   │  Filter: sensitive=False, identity_hiding=False, data_origin="SYNTHETIC_DEMO" (673 eligible)
   ▼
PrecedentVectorIngestionService (backend/app/rag/ingestion.py)
   │  Sanitize PII/credentials -> build canonical text -> compute SHA-256 content_hash
   │  Skip unchanged -> GeminiEmbeddingService.embed_document() [RETRIEVAL_DOCUMENT, 3072-d]
   │  Idempotent UpdateOne(upsert=True)
   ▼
grievance_precedent_vectors (673 vectors, unique index on grievance_id)
   │  Atlas Vector Search index: grievance_precedent_index (cosine, 3072 dims)
   ▼
MongoPrecedentRetriever.retrieve() (backend/app/rag/retriever.py)
   │  Sanitize query_text -> GeminiEmbeddingService.embed_query() [RETRIEVAL_QUERY, 3072-d]
   │  $vectorSearch (sensitive=False, identity_hiding=False) -> omit grievance_id -> sanitize resolution_text
   ▼
RetrievedPrecedent / compatible dict -> LangGraph retrieve_precedents node -> ClassificationAgent
```

- `grievance_history` is never modified.
- Deterministic policy evaluation (`DeterministicPolicyEngine`) remains authoritative; RAG output is advisory only.

---

## 2. Files Created

| File | Purpose |
| :--- | :--- |
| [backend/app/rag/\_\_init\_\_.py](backend/app/rag/__init__.py) | Public exports for embedding, ingestion, and retriever classes/constants. |
| [backend/app/rag/embeddings.py](backend/app/rag/embeddings.py) | `GeminiEmbeddingService` wrapper around `google-genai` (`embed_document`, `embed_query`). |
| [backend/app/rag/ingestion.py](backend/app/rag/ingestion.py) | `PrecedentVectorIngestionService`, eligibility checks, PII sanitization, retry/backoff, and idempotent upserts. |
| [backend/app/rag/retriever.py](backend/app/rag/retriever.py) | `MongoPrecedentRetriever` implementing `PrecedentRetrieverProtocol` via Atlas `$vectorSearch`. |
| [tests/test_rag_ingestion.py](tests/test_rag_ingestion.py) | 10 unit tests covering sanitization, exclusion, idempotency, retries, auth abort, and quota pause/resume. |
| [tests/test_rag_retriever.py](tests/test_rag_retriever.py) | 5 unit tests covering query/resolution sanitization, `$vectorSearch` pipeline, error propagation, and contract compatibility. |
| [RAG_HANDOFF.md](RAG_HANDOFF.md) | This integration and operations handoff guide. |

---

## 3. Dependencies and Environment Configuration

Python packages (already present in `backend/requirements.txt` and `backend/.venv`):
- `google-genai>=1.0.0,<2.0.0`
- `pymongo>=4.11.0,<5.0.0` (`AsyncMongoClient`)
- `pydantic>=2.9.0,<3.0.0` / `pydantic-settings>=2.6.0,<3.0.0`
- `pytest>=8.3.0,<9.0.0`

Required root `.env` variables (loaded by `app.core.config.Settings`; never commit `.env`):
- `MONGODB_URI` — MongoDB Atlas SRV connection string
- `MONGODB_DATABASE` (or `MONGODB_DB_NAME`) — target database (`grievance_guard`)
- `GEMINI_API_KEY` — Gemini API key with access to `gemini-embedding-001`

---

## 4. Embedding Model and Vector Dimensions

- **Model**: `gemini-embedding-001` (`EMBEDDING_MODEL` in `backend/app/rag/embeddings.py`)
- **Dimensions**: `3072` (`EMBEDDING_DIMENSIONS = 3072`)
- **Task types**:
  - Ingestion: `RETRIEVAL_DOCUMENT` (`GeminiEmbeddingService.embed_document`)
  - Query: `RETRIEVAL_QUERY` (`GeminiEmbeddingService.embed_query`)

---

## 5. MongoDB Collection and Atlas Vector Search Index

- **Target Collection**: `grievance_precedent_vectors`
- **Standard Indexes** (created by `PrecedentVectorIngestionService.ensure_indexes()`):
  - `grievance_id` (unique ascending)
  - `category_id`, `department_id`, `status`, `content_hash` (ascending)
- **Atlas Vector Search Index**:
  - **Index name**: `grievance_precedent_index`
  - **Type**: `vectorSearch`
  - **Status**: Created and verified `READY` (`queryable: True`)
  - **Definition**:
    ```json
    {
      "fields": [
        { "type": "vector", "path": "embedding", "numDimensions": 3072, "similarity": "cosine" },
        { "type": "filter", "path": "category_id" },
        { "type": "filter", "path": "department_id" },
        { "type": "filter", "path": "status" },
        { "type": "filter", "path": "sensitive" },
        { "type": "filter", "path": "identity_hiding" }
      ]
    }
    ```

---

## 6. Ingestion and Retrieval Usage Instructions

### Idempotent Ingestion
```python
from app.rag import PrecedentVectorIngestionService

service = PrecedentVectorIngestionService(
    max_concurrency=2,
    batch_size=25,
    max_retries=4,
    base_backoff_seconds=1.5,
    max_backoff_seconds=20.0,
    min_request_interval_seconds=0.15,
)
# Dry run first:
dry_report = await service.ingest_precedents(dry_run=True, ensure_indexes=False)
# Live idempotent sync (skips unchanged vectors via SHA-256 content_hash):
report = await service.ingest_precedents(ensure_indexes=True)
```
If Gemini quota is exhausted after retries, ingestion flushes completed items in the current batch and stops safely (`aborted=True`). Re-running `ingest_precedents()` resumes from the remaining unindexed records.

### Precedent Retrieval
```python
from app.rag import MongoPrecedentRetriever

retriever = MongoPrecedentRetriever()
precedents = await retriever.retrieve(
    query_text="Water pipeline leaking near main road",
    language="English",
    top_k=5,
)
```
Note: `retrieve()` raises `ValueError`, `DatabaseUnavailableError`, `GeminiClientError`, `EmbeddingError`, or `PrecedentRetrievalError` on failure instead of returning `[]`, matching the LangGraph node expectation (`retrieve_precedents` handles errors explicitly and sets `rag_status="error"`).

---

## 7. LangGraph Dependency Injection Example

Once `origin/phase-7-langgraph` is merged with this branch (`app/agents/contracts.py` and `app/workflows/`), `MongoPrecedentRetriever` automatically detects `app.agents.contracts.RetrievedPrecedent` and returns validated `RetrievedPrecedent` Pydantic models:

```python
from app.rag import MongoPrecedentRetriever
from app.workflows.nodes import WorkflowDependencies

deps = WorkflowDependencies(
    gemini_client=gemini_client,
    reference_repository=reference_repository,
    policy_engine=policy_engine,
    precedent_retriever=MongoPrecedentRetriever(),
)
```

Before `origin/phase-7-langgraph` is merged, `MongoPrecedentRetriever.retrieve()` returns dictionaries with the exact `RetrievedPrecedent` schema fields (temporarily compatible with `RetrievedPrecedent.model_validate(item)` in `nodes.py`).

---

## 8. Privacy Safeguards

- **Strict exclusion of sensitive / identity-hidden cases**:
  - `grievance_history` records with `sensitive != False` or `identity_hiding != False` (including unexpected types/strings such as `"true"`, `"YES"`, `"restricted"`, `None`, missing keys, `1`) are excluded at both MongoDB query level and Python fail-closed validation (`127` of `800` records excluded).
  - Only `data_origin == "SYNTHETIC_DEMO"` records are eligible (`673` records).
- **PII & secret sanitization**:
  - `sanitize_complaint_text()` redacts emails, phone numbers, Aadhaar/PAN/labeled IDs, URLs, API keys, bearer tokens, and database URIs on `complaint_text`, `resolution_text`, and location fields before calling Gemini or storing vectors, and sanitizes incoming `query_text` before `embed_query()`.
- **Output redaction**:
  - `$vectorSearch` pre-filters `sensitive == False` and `identity_hiding == False` and excludes `grievance_id` from `$project`.
  - Returned items always set `grievance_id=None`, re-check sensitivity flags in Python, and sanitize `resolution_text` (`sanitize_returned_resolution_text()` strips PII, IDs, `<`/`>`, and prompt-injection markers).

---

## 9. Actual Test & Verification Results

- **Full ingestion run (Atlas + Gemini `gemini-embedding-001`)**:
  - `scanned_records=673`, `eligible_records=673`, `excluded_records=0`, `skipped_existing=5`, `embedded_records=668`, `inserted_records=668`, `updated_records=0`, `failed_records=0`, `aborted=False` (duration: `391.67s` with rate-limit retry recovery).
  - Collection verification: `grievance_history=800` (unmodified), `grievance_precedent_vectors=673`, `distinct_grievance_ids=673` (`0` duplicates), `0` non-false `sensitive`/`identity_hiding` records, `0` vectors with dimension != `3072`.
- **Multilingual live Atlas Vector Search retrieval (`top_k=5`)**:
  - **English (`Water Supply` — leaking pipeline)**: 5/5 `C003` (`Water Supply / Pipeline leakage`, `D002`), cosine scores `0.8918–0.8965`.
  - **English (`Roads / Streetlights` — multi-issue potholes + streetlights)**: 5/5 `C009` (`Street Lighting and Electricity / Streetlight not working`, `D005`), cosine scores `0.8724–0.8742`.
  - **Hindi (`Drainage / Sanitation` — blocked drain)**: 5/5 `C008` (`Drainage and Flooding / Blocked drainage`, `D003`), cosine scores `0.8762–0.8769`.
  - **Hindi (`Electricity` — village power cuts)**: 5/5 `C009` (`Street Lighting and Electricity / Streetlight not working`, `D005`), cosine scores `0.8334–0.8387`.
  - **Marathi (`Water Supply` — irregular supply)**: 5/5 `C004` (`Water Supply / Irregular water supply`, `D002`), cosine scores `0.8483–0.8523`.
  - **Marathi (`Sanitation / Waste` — garbage accumulation)**: 5/5 `C007` (`Sanitation and Waste / Open dumping / litter`, `D003`), cosine scores `0.8691–0.8760`.
  - *(Note: Cosine similarity scores reflect relative embedding proximity in vector space, not calibrated classification accuracy percentages.)*
- **Isolated `origin/phase-7-langgraph` contract compatibility test**:
  - Verified `isinstance(retriever, PrecedentRetrieverProtocol) == True`, returned items instantiate `RetrievedPrecedent` models, and `sanitize_precedents` / `to_advisory_precedent_summaries` succeed.
- **Backend pytest suite (`.\backend\.venv\Scripts\python.exe -m pytest tests/`)**:
  - **95 passed, 0 failed** (including 10 tests in `tests/test_rag_ingestion.py` and 5 tests in `tests/test_rag_retriever.py`).

---

## 10. Known Limitations and Remaining Integration Requirements

- **Open/unresolved historical records**: `grievance_precedent_vectors` indexes all 673 non-sensitive historical records regardless of `status`, so some top-$k$ matches (e.g., `In Progress` or `Submitted` records) have `resolution_text: None`. If future iterations want only resolved precedents, add a `status` filter (`{"$in": ["Resolved", "Closed"]}`) in `$vectorSearch.filter`.
- **Single-aspect focus on multi-issue queries**: A compound query mentioning both potholes and streetlights returned `5/5` `C009` (streetlights) rather than mixing road and lighting categories.
- **Rate limits during full reindex**: Free-tier Gemini embedding RPM limits cause `ClientError` (`429`) retries during bulk runs; `min_request_interval_seconds` + retry/backoff handles this safely, and incremental re-runs skip unchanged vectors.
- **Branch integration**: `origin/phase-7-langgraph` is not yet merged into `kunaljadhav147`. Once merged, wire `MongoPrecedentRetriever()` into `WorkflowDependencies(precedent_retriever=...)` and re-run `tests/test_langgraph_workflow.py` + `tests/test_rag_retriever.py` together.
