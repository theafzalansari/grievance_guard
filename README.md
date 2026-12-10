# GrievanceGuard

GrievanceGuard is a multi-agent AI grievance redressal platform. Citizens submit complaints in Marathi, Hindi, and English through text or voice. The platform structures complaints, retrieves similar historical cases, suggests classifications, evaluates deterministic policy rules, routes permitted actions, and escalates cases requiring human intervention to officers.

> **Status:** Phase 1 — Initial Project Foundation (monorepo scaffold, design system tokens, frontend placeholder, and FastAPI health endpoint).

## Tech Stack

- **Frontend:** React, Vite, TypeScript (strict mode), Tailwind CSS, React Router, Lucide React
- **Backend:** Python, FastAPI, Pydantic
- **Planned Integrations (Later Phases):** MongoDB Atlas + Vector Search, LangGraph, Gemini API, Langfuse

## Repository Structure

```text
GrievanceGuard/
├── frontend/          # React + Vite + TypeScript client
├── backend/           # Python + FastAPI service
├── datasets/          # Multilingual grievance datasets (future phase)
├── docs/              # Architecture, design system, API contract, plan
├── tests/             # Cross-cutting and integration tests
├── .env.example       # Environment variable template
├── .gitignore         # Git ignore rules
└── README.md
```

## Prerequisites

- **Node.js** 20+ and **npm**
- **Python** 3.11+

## Setup & Run Commands

### 1. Environment Configuration

Copy `.env.example` to `.env` at the repository root:

```bash
cp .env.example .env
```

### 2. Backend (FastAPI)

```bash
cd backend
python -m venv .venv
# Windows PowerShell:
.\.venv\Scripts\Activate.ps1
# macOS/Linux:
# source .venv/bin/activate

pip install -r requirements.txt
uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
```

Verify the health endpoint at `http://localhost:8000/api/v1/health`.

### 3. Frontend (React + Vite)

```bash
cd frontend
npm install
npm run dev
```

Open `http://localhost:5173` in your browser.

### 4. Build & Test Verification

```bash
# Backend tests
cd backend
.\.venv\Scripts\pytest ..\tests

# Frontend type-check & production build
cd frontend
npm run build
```

## Documentation

- [Architecture](docs/ARCHITECTURE.md)
- [Design System](docs/DESIGN_SYSTEM.md)
- [API Contract](docs/API_CONTRACT.md)
- [Development Plan](docs/DEVELOPMENT_PLAN.md)
