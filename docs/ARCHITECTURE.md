# GrievanceGuard Architecture

## 1. System Overview

GrievanceGuard is a multi-agent AI grievance redressal platform designed to process citizen complaints submitted in Marathi, Hindi, and English (via text or voice). The architecture separates presentation, API orchestration, deterministic policy evaluation, agent workflows, and data persistence.

## 2. Monorepo Layout

```text
GrievanceGuard/
├── frontend/                  # React + Vite + TypeScript client
│   └── src/
│       ├── components/        # Reusable UI primitives (Button, Card, Container, Navbar, Footer)
│       ├── hooks/             # Custom React hooks (e.g., useHealthCheck)
│       ├── layouts/           # Page layout wrappers
│       ├── pages/             # Route-level views
│       ├── routes/            # React Router configuration
│       ├── services/          # Typed HTTP clients
│       └── styles/            # Centralized CSS design tokens & global styles
├── backend/                   # Python + FastAPI service
│   └── app/
│       ├── api/               # Versioned HTTP route handlers
│       ├── core/              # Configuration and settings management
│       ├── database/          # MongoDB Atlas client & index setup (later phase)
│       ├── schemas/           # Pydantic request/response contracts
│       ├── models/            # Domain & persistence models (later phase)
│       ├── services/          # Business logic services (later phase)
│       ├── agents/            # Specialized AI agents (later phase)
│       ├── workflows/         # LangGraph state machines (later phase)
│       └── policies/          # Deterministic policy engine (later phase)
├── datasets/                  # Multilingual datasets & evaluation fixtures
├── docs/                      # Architecture, design system, API, and plan docs
└── tests/                     # Automated test suites
```

## 3. Target Processing Pipeline (Later Phases)

1. **Ingestion & Normalization:** Citizen submits text or voice in Marathi, Hindi, or English. Audio is transcribed and normalized into a structured intake schema.
2. **Multilingual RAG Retrieval:** Multilingual embeddings query MongoDB Atlas Vector Search to retrieve similar historical cases and precedents.
3. **Classification & Structuring:** Gemini-backed agents extract entities, department, urgency, and suggested classification.
4. **Deterministic Policy Engine:** Explicit, auditable policy rules validate permitted automated actions, SLA thresholds, and escalation triggers.
5. **Routing & Human-in-the-Loop:** Permitted actions are routed automatically; ambiguous, high-risk, or policy-flagged cases are escalated to human officers.
6. **Observability:** Langfuse traces agent steps, token usage, latency, and policy decisions.

## 4. Security Boundaries

- **Frontend Isolation:** No API keys, database URIs, or secrets are stored or bundled in `frontend/`. Only public configuration (such as `VITE_API_BASE_URL`) is exposed.
- **Backend Configuration:** All secrets are loaded server-side via environment variables documented in `.env.example`.
- **Deterministic Guardrails:** AI suggestions never bypass deterministic policy checks before action routing.
