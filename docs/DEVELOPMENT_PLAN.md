# GrievanceGuard Development Plan

## Phase 1: Project Foundation (Current)
- Monorepo structure (`frontend/`, `backend/`, `datasets/`, `docs/`, `tests/`)
- Centralized CSS design tokens aligned with DesignMD Apple specification
- Reusable UI primitive components (`Container`, `Button`, `Card`, `Navbar`, `Footer`)
- Minimal landing/dashboard placeholder wired to backend health check
- FastAPI service scaffold with Pydantic settings and `/api/v1/health` endpoint
- Core documentation (`ARCHITECTURE.md`, `DESIGN_SYSTEM.md`, `API_CONTRACT.md`, `DEVELOPMENT_PLAN.md`)

## Phase 2: Data Layer & Grievance Intake Contract
- Connect MongoDB Atlas (`backend/app/database/`)
- Define Pydantic domain schemas and MongoDB models for multilingual grievances
- Implement `POST /api/v1/grievances` and `GET /api/v1/grievances/{id}`
- Build citizen intake form UI (Marathi, Hindi, English text/voice input)

## Phase 3: RAG & Multilingual Classification
- Integrate Gemini API for complaint structuring and multilingual embeddings
- Configure MongoDB Atlas Vector Search for historical precedent retrieval
- Build LangGraph agent workflow (`backend/app/agents/`, `backend/app/workflows/`)

## Phase 4: Deterministic Policy Engine & Officer Routing
- Implement deterministic policy rules (`backend/app/policies/`)
- Route permitted actions automatically and flag human-intervention cases
- Build Officer Review workspace

## Phase 5: Observability, Evaluation & Hardening
- Integrate Langfuse tracing across agent and policy steps
- Add multilingual evaluation datasets and automated test coverage
