# GrievanceGuard

**AI-Powered Multilingual Civic Grievance Redressal & Public Accountability Platform**

GrievanceGuard is a full-stack **civic technology** and **e-governance platform** enabling citizens to submit, track, and verify civic complaints in **Marathi, Hindi, and English** via text or voice. Built with **FastAPI**, **React 19**, **TypeScript**, **MongoDB**, **Google Gemini**, **Groq**, **LangGraph**, and **Langfuse**, the platform combines **Retrieval-Augmented Generation (RAG)** and **human-in-the-loop AI** with a **deterministic policy engine** and **predictive SLA monitoring** so sensitive grievances never bypass human officer oversight.

---

## Table of Contents

- [1. Project Overview](#1-project-overview)
- [2. Key Features](#2-key-features)
- [3. Architecture Diagrams](#3-architecture-diagrams)
- [4. Technology Stack](#4-technology-stack)
- [5. Database Architecture](#5-database-architecture)
- [6. API Documentation](#6-api-documentation)
- [7. Project Structure](#7-project-structure)
- [8. Installation & Local Setup](#8-installation--local-setup)
- [9. Security Architecture](#9-security-architecture)
- [10. Testing & Quality Assurance](#10-testing--quality-assurance)
- [11. Screenshots & Visual Documentation](#11-screenshots--visual-documentation)
- [12. End-to-End Demo Workflow](#12-end-to-end-demo-workflow)
- [13. Limitations & Roadmap](#13-limitations--roadmap)
- [14. Contributing, Licensing & Acknowledgements](#14-contributing-licensing--acknowledgements)

---

## 1. Project Overview

### The Civic Grievance Problem
Conventional **government complaint management** portals force citizens to navigate rigid English-only forms, guess exact municipal department names, and submit unstructured complaints with no visibility after filing. On the administrative side, officers receive misrouted tickets, lack historical resolution context, discover SLA breaches reactively, and close tickets without citizen verification—resulting in repeat complaints and eroding public trust.

### How GrievanceGuard Solves It
GrievanceGuard bridges **AI-powered public service delivery** with strict deterministic governance:

1. **Multilingual Intake (Text & Voice):** Citizens describe issues naturally in **Marathi, Hindi, or English** via structured AI intake or the conversational **Voice Companion**.
2. **Grounded AI Structuring & Historical RAG:** Gemini structures the complaint against the authoritative 30-category master while MongoDB Vector Search retrieves similar historical precedents from 800 seeded records.
3. **Deterministic Policy Engine:** Independent rule evaluation (never delegated to an LLM) enforces SLA targets, department routing, and mandatory human-review gates for sensitive or low-confidence cases.
4. **Citizen-Verified Accountability:** Officers propose resolutions with remarks and optional before/after evidence, transitioning grievances to `PENDING_CITIZEN_CONFIRMATION`—only explicit citizen confirmation seals final closure, while a dispute automatically reopens the case.

### Why It Differs from Basic CRUD Portals
- **Policy-Controlled Multi-Agent Orchestration:** A 6-node **LangGraph** workflow (`intake_normalizer` → `classification_agent` → `relevance_validator` → `policy_guard` → `department_router`) executes with strict Pydantic contracts and signed `analysis_token` integrity checks.
- **Glass-Box Explainability & Dual-Actor Audit Trail:** Every human and `AI_SYSTEM` decision is recorded in immutable audit and action logs with traceable rule IDs and optional Langfuse observability.
- **Predictive SLA & GIS Hotspot Intelligence:** Historical median-duration models flag breach risk early and cluster nearby semantic incidents onto interactive Leaflet taluka/district maps.

---

## 2. Key Features

### Citizen Experience
- **Multilingual Submission (Marathi, Hindi, English):** Full UI translation (`LanguageContext`) and native-script complaint intake (`POST /api/v1/ai/intake/analyze`).
- **Voice Companion & Dictation:** Groq `whisper-large-v3-turbo` speech-to-text, Groq conversational turn management, and `edge-tts` audio guidance (with browser `SpeechSynthesis` fallback). Audio is processed in memory and never persisted.
- **Photo Evidence & Advisory Screening:** Supports up to 3 image attachments per side with optional before/after resolution comparison and advisory AI-generated image screening (`AI_IMAGE_DETECTION_ENABLED`).
- **Nearby Incident Clustering & Follow:** Citizens can inspect semantically/geographically related clusters and link or follow existing incidents without losing independent grievance IDs.
- **Grievance Tracking & Journey Timeline:** Public and authenticated tracking (`GG-YYYY-NNNNNN` IDs) showing stage progress, department assignment, action remarks, and SLA status.
- **OTP Registration & Password Recovery:** Citizen registration requires 6-digit email OTP verification (`registration_otps`), plus EmailJS-backed password reset tokens.
- **Citizen Confirmation & Dispute:** Citizens explicitly confirm proposed resolutions or submit a dispute reason to reopen the grievance automatically.
- **Homepage Multilingual FAQ Assistant:** Floating circular FAQ assistant exclusive to `/` (`POST /api/v1/faq/ask`) with Groq-grounded answers, curated trilingual KB fallback, IP/session rate limiting, browser `SpeechRecognition`, and `SpeechSynthesis` read-aloud.

### AI & Intelligence
- **Gemini Intake & Image Analysis:** `google-genai` structured JSON extraction with `<citizen_complaint>` XML sandboxing and strict grounding in `grievance_categories`.
- **Groq Staff Copilot:** Role-gated (`officer`, `department_user`, `admin`), read-only operational assistant with PII scrubbing (`app/copilot/pii.py`) and tool-level authorization.
- **MongoDB Vector Search RAG:** `gemini-embedding-001` embeddings ingested idempotently from `grievance_history` into `grievance_precedent_vectors` (index `grievance_precedent_index`) with lexical fallback.
- **Deterministic Policy Engine:** Enforces authoritative category `sla_days`, department assignment, low-confidence handling, and `requires_human_review` gates for sensitive cases.
- **Holistic Priority & Predictive SLA:** Combines severity, urgency, and impact into explainable priority scores while predicting breach risk using a 4-tier historical baseline (`category+taluka` → `category+district` → `category` → `global`).
- **Incident Clustering & Duplicate Detection:** Combines semantic similarity, geographic proximity, and configurable 30-day time windows (`incident_clusters`).
- **Glass-Box Explainability:** `ExplainabilityService` exposes classification rationale, policy rules, RAG precedents, SLA predictions, and audit/action chain per grievance.

### Officer & Department Workspaces
- **Role-Specific Dashboards:** Dedicated Officer (`/app/*`) and strictly department-isolated Department (`/department/*`) workspaces.
- **Assignment & Reassignment:** Staff assignment and reassignment with mandatory reason tracking and audit history.
- **GIS Hotspot Mapping:** Interactive Leaflet maps (`/app/gis`, `/department/gis`, `/app/admin/incident-map`) backed by `taluka_geo.py` centroid mapping.
- **Before/After Resolution Proposal:** Officers/departments upload resolution remarks and optional evidence to move cases to `PENDING_CITIZEN_CONFIRMATION`.
- **In-App Notifications:** Real-time unread counts, read-all controls, and grievance deep-links (`notifications` collection).

### Administrator Control Centre
- **System-Wide Oversight (`/app/admin/*`):** KPIs across all statuses, department workload drilldowns, officer accountability metrics, global grievance assignment, and operational activity timelines.
- **Staff Account Provisioning (`/app/admin/users`):** Admin-only creation and activation/deactivation of `officer`, `department_user`, and `admin` accounts (public registration is strictly `citizen`).
- **Action & Webhook Observability:** Inspect `action_logs` and `webhook_deliveries` for outgoing SSRF-protected HMAC-signed webhooks.

---

## 3. Architecture Diagrams

### A. High-Level System Architecture

```mermaid
flowchart TB
    subgraph Clients["Frontend (React 19 + TypeScript + Vite)"]
        PUB["Public Landing & FAQ Assistant"]
        CIT["Citizen Portal (/citizen/*)"]
        OFF["Officer Workspace (/app/*)"]
        DEP["Department Portal (/department/*)"]
        ADM["Admin Control Centre (/app/admin/*)"]
    end

    subgraph API["FastAPI Backend (/api/v1)"]
        AUTH["Auth, OTP, JWT Cookies & CSRF"]
        GRV["Grievances, SLA & Clusters"]
        AI["AI Intake, LangGraph & RAG"]
        COP["Staff Copilot & Voice Companion"]
        FAQ["Public FAQ Assistant"]
        BG["In-Process SLA Scheduler & Action Dispatcher"]
    end

    subgraph External["External AI & Delivery Services"]
        GEM["Google Gemini API"]
        GRQ["Groq API (Whisper STT + Chat)"]
        EDGE["edge-tts (Audio Synthesis)"]
        EJS["EmailJS (Password Reset & Citizen Alerts)"]
        LF["Langfuse Observability"]
        WH["Outgoing Webhooks (HMAC-SHA256)"]
    end

    subgraph DB["MongoDB (PyMongo Async)"]
        OPS[("Operational Collections\ngrievances, users, auth_sessions,\nnotifications, sla_alerts, incident_clusters")]
        REF[("Reference & Vector Collections\ngrievance_categories, department_directory,\ngrievance_history, grievance_precedent_vectors")]
        AUD[("Audit & Action Collections\naudit_logs, action_logs, webhook_deliveries")]
    end

    Clients -->|HTTPS + HttpOnly Cookies + CSRF| API
    AI --> GEM
    AI --> LF
    COP --> GRQ
    COP --> EDGE
    FAQ --> GRQ
    AUTH --> EJS
    BG --> EJS
    BG --> WH
    API --> OPS
    API --> REF
    API --> AUD
```

### B. Grievance Lifecycle Flowchart

```mermaid
flowchart TD
    A["Citizen Submits Grievance (Text or Voice: MR / HI / EN)"] --> B["Gemini Intake Extraction & Schema Validation"]
    B --> C["Historical RAG Precedent Retrieval"]
    C --> D["Deterministic Policy Engine Evaluation"]
    D --> E{"Sensitive Case or Low Confidence?"}
    E -- Yes --> F["Human-Review Gate Locked (Cannot Auto-Close)"]
    E -- No --> G["Authoritative Department Routing & Signed Analysis Token"]
    F --> G
    G --> H["Persisted to MongoDB (GG-YYYY-NNNNNN) + AI_SYSTEM Audit Log"]
    H --> I["Department / Officer Action + Predictive SLA Monitoring"]
    I --> J["Officer Proposes Resolution + Remarks / Evidence"]
    J --> K["Status: PENDING_CITIZEN_CONFIRMATION"]
    K --> L{"Citizen Decision"}
    L -- Confirm --> M["Final Resolved / Closed + Audit Sealed"]
    L -- Dispute + Reason --> N["Auto-Reopened + Escalation Alert + Staff Notification"]
    N --> I
```

### C. AI Processing & LangGraph Orchestration

```mermaid
flowchart LR
    U["Untrusted Citizen Input"] --> N1["intake_normalizer"]
    N1 --> N2["classification_agent (Gemini + RAG)"]
    N2 --> N3["relevance_validator (Pydantic + Master Check)"]
    N3 --> N4["policy_guard (Deterministic Rules)"]
    N4 --> N5["department_router"]
    N5 --> TOK["Signed analysis_token"]
    TOK --> HR["Human Review Gate / Officer Oversight"]
    HR --> AUD["audit_logs (AI_SYSTEM) + Langfuse Trace"]
```

### D. Authentication & RBAC Flow

```mermaid
flowchart TD
    REG["Citizen Registration (/register)"] --> OTP["6-Digit OTP Stored in registration_otps"]
    OTP -->|Verified| ACT["Citizen Account Activated (Argon2id Hash)"]
    ACT --> LOG["POST /api/v1/auth/login (Rate-Limited)"]
    LOG --> COOK["HttpOnly Access JWT (15m) + Rotating Refresh Token (7d) + CSRF Cookie"]
    COOK --> RBAC{"Server-Authoritative Role"}
    RBAC -- citizen --> C_UI["/citizen/* + /api/v1/citizen/* + /api/v1/voice-companion/*"]
    RBAC -- officer --> O_UI["/app/* + /api/v1/grievances/* + /api/v1/copilot/*"]
    RBAC -- department_user --> D_UI["/department/* + /api/v1/department/* (Dept-Isolated)"]
    RBAC -- admin --> A_UI["/app/admin/* + /api/v1/admin/* + /api/v1/copilot/*"]
```

### E. Predictive SLA & Priority Architecture

```mermaid
flowchart LR
    HIST[("grievance_history (800 records)")] --> HIER["4-Tier Baseline Hierarchy\n1. Category+Taluka -> 2. Category+District\n3. Category -> 4. Global Median"]
    CAT[("grievance_categories (sla_days)")] --> CALC["SLA Status Engine\nON_TRACK / AT_RISK / BREACHED"]
    HIER --> CALC
    GRV["Active Grievance (Severity, Urgency, Impact)"] --> PRIO["Holistic Priority Engine (holistic-v1)"]
    CALC --> ALERT["sla_alerts & sla_escalations"]
    PRIO --> DASH["Officer / Department / Admin Dashboards"]
    ALERT --> DASH
```

### F. Current vs. Future Deployment Architecture

```mermaid
flowchart LR
    subgraph Current["Current Single-Instance Prototype"]
        V["Vite / React SPA"] --> F["Single FastAPI Uvicorn Process\n(In-Memory Rate Limiters + In-Process SLA Loop)"]
        F --> M[("MongoDB Atlas / Local + Vector Search")]
    end

    subgraph Future["Planned Production Scaling (Roadmap)"]
        CDN["CDN / Static Edge"] --> LB["Load-Balanced FastAPI Replicas"]
        LB --> RED[("Redis (Shared Rate Limits, Sessions & Cache)")]
        LB --> Q["Distributed Worker Queue (SLA & Webhooks)"]
        LB --> MA[("MongoDB Atlas Sharded Cluster")]
    end
```

---

## 4. Technology Stack

| Layer | Technologies & Verified Versions | Purpose |
| :--- | :--- | :--- |
| **Frontend** | React `^19.3.1`, TypeScript `~7.0.2`, Vite `^8.4.0`, React Router `^7.18.7`, Tailwind CSS `^4.3.5` | Role-separated portals, strict typing, lazy-loaded routes, responsive dark/light design tokens |
| **UI & Motion** | `lucide-react` `^1.89.0`, `gsap` `^3.15.1` (`ScrollTrigger`), `three` `^0.188.0`, `leaflet` `^1.9.4`, `react-leaflet` `^5.0.0` | Icons, scroll/typewriter animations, 3D hero shield emblem, interactive GIS hotspot maps |
| **Backend** | Python 3.11+ (tested on 3.14), FastAPI `>=0.115.0`, Uvicorn `>=0.32.0`, Pydantic `>=2.9.0`, `pydantic-settings` `>=2.6.0`, `httpx` `>=0.27.0` | Async REST API, strict schema validation, external provider HTTP calls |
| **Database** | MongoDB + `pymongo>=4.11.0` (Async API) | Operational collections, seeded reference datasets, MongoDB Atlas Vector Search |
| **AI & Voice** | `google-genai>=1.0.0`, `langgraph>=1.3.0`, Groq REST API (`whisper-large-v3-turbo`, `openai/gpt-oss-120b`), `edge-tts>=7.0.0` | Multilingual intake, embeddings, multi-agent orchestration, Staff Copilot, Voice Companion, FAQ Assistant |
| **Security** | `argon2-cffi>=23.1.0`, `PyJWT>=2.9.0` | Argon2id password hashing, HS256 JWT access tokens, CSRF & rate-limiting primitives |
| **Observability** | `langfuse>=5.3.0` | Optional LLM/agent trace logging |
| **Testing & Lint** | `pytest>=8.3.0`, `vitest` `^5.1.2`, `@testing-library/react` `^16.3.3`, `jsdom` `^29.1.1`, `oxlint` `^1.94.0` | Backend API/unit tests, frontend component/integration tests, static linting |

---

## 5. Database Architecture

GrievanceGuard isolates operational collections, seeded reference collections, security/session collections, and audit collections inside MongoDB (`MONGODB_DATABASE`, default `grievance_guard`).

```mermaid
erDiagram
    users ||--o{ auth_sessions : "owns"
    users ||--o{ grievances : "submits / assigned_to"
    users ||--o{ notifications : "receives"
    grievance_categories ||--o{ grievances : "governs sla_days & policy"
    department_directory ||--o{ grievances : "assigned department"
    grievances ||--o{ audit_logs : "records events"
    grievances ||--o{ action_logs : "dispatches actions"
    grievances ||--o{ sla_alerts : "triggers"
    incident_clusters ||--o{ grievances : "groups nearby cases"
    grievance_history ||--|| grievance_precedent_vectors : "embedded into"
```

<details>
<summary><strong>Complete MongoDB Collections Reference (18 Collections Verified in Code)</strong></summary>

| Collection | Purpose |
| :--- | :--- |
| `grievances` | Primary operational citizen grievances (`GG-YYYY-NNNNNN`), status lifecycle, assignments, resolution & dispute fields |
| `counters` | Atomic sequence counters for deterministic grievance and cluster IDs |
| `departments` | Operational department summary records |
| `grievance_categories` | Seeded 30-record category master (`sla_days`, `responsible_department_id`, sensitivity rules) |
| `department_directory` | Seeded 20-record authoritative municipal department directory |
| `grievance_history` | Seeded 800-record historical civic grievance dataset for RAG and SLA baselines |
| `grievance_precedent_vectors` | Embedded historical cases (`gemini-embedding-001`) indexed for Atlas Vector Search (`grievance_precedent_index`) |
| `sla_escalations` | Persisted SLA escalation records |
| `sla_alerts` | Proactive predictive SLA breach risk alerts |
| `incident_clusters` | Semantic + geospatial + time-window grievance clusters |
| `audit_logs` | Immutable `human` and `AI_SYSTEM` audit trail |
| `action_logs` | Agentic action execution records (`explainability` / Glass-Box chain) |
| `webhook_deliveries` | Outgoing webhook delivery attempts, status codes, and retry logs |
| `notifications` | Role-based in-app notifications for citizens, officers, department users, and admins |
| `users` | Citizen, officer, department, and admin accounts (Argon2id password hashes) |
| `auth_sessions` | Active refresh-token sessions (SHA-256 hashed tokens, revocation state) |
| `registration_otps` | Citizen registration OTP verification records with expiry, attempt, and resend counters |
| `password_reset_tokens` | Single-use hashed password reset tokens with TTL |

</details>

---

## 6. API Documentation

All versioned endpoints are mounted under `/api/v1` (plus root `/health` and `/health/ready`). Interactive Swagger docs are served at `/docs` and ReDoc at `/redoc`.

<details>
<summary><strong>Verified FastAPI Endpoint Inventory (Grouped by Domain)</strong></summary>

### Health
| Method | Route | Purpose | Auth |
| :--- | :--- | :--- | :--- |
| `GET` | `/health`, `/api/v1/health` | Liveness status | Public |
| `GET` | `/health/ready`, `/api/v1/health/ready` | MongoDB & subsystem readiness | Public |

### Authentication & Registration
| Method | Route | Purpose | Auth / Roles |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/v1/auth/register` | Direct citizen registration (legacy/compat) | Public |
| `POST` | `/api/v1/auth/register/initiate` | Validate registration & issue 6-digit OTP | Public (Rate-limited) |
| `POST` | `/api/v1/auth/register/verify` | Verify OTP & activate citizen account | Public |
| `POST` | `/api/v1/auth/register/resend` | Resend registration OTP with cooldown | Public |
| `POST` | `/api/v1/auth/login` | Authenticate & issue HttpOnly JWT + CSRF cookies | Public (Rate-limited) |
| `POST` | `/api/v1/auth/logout` | Revoke session & clear cookies | Authenticated |
| `POST` | `/api/v1/auth/refresh` | Rotate refresh token & issue new access token | Refresh Cookie |
| `GET`, `PATCH` | `/api/v1/auth/me` | Get or update current user profile | Authenticated |
| `POST` | `/api/v1/auth/forgot-password` | Generate reset token & dispatch EmailJS email | Public (Rate-limited) |
| `POST` | `/api/v1/auth/reset-password` | Validate reset token & update Argon2id password | Public |

### Citizen Portal
| Method | Route | Purpose | Auth / Roles |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/citizen/overview` | Citizen dashboard KPIs & recent items | `citizen` |
| `GET` | `/api/v1/citizen/grievances` | List citizen's own grievances | `citizen` |
| `GET` | `/api/v1/citizen/grievances/{grievance_id}` | Ownership-checked grievance detail | `citizen` |
| `POST` | `/api/v1/citizen/grievances/{grievance_id}/confirm-resolution` | Confirm proposed resolution & close | `citizen` (owner) |
| `POST` | `/api/v1/citizen/grievances/{grievance_id}/dispute-resolution` | Dispute resolution & auto-reopen | `citizen` (owner) |
| `GET` | `/api/v1/citizen/notifications` | List citizen in-app notifications | `citizen` |

### Grievances, Reference Data & Explainability
| Method | Route | Purpose | Auth / Roles |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/categories` | List 30 authoritative categories | Public |
| `GET` | `/api/v1/departments` | List 20 departments | Public |
| `POST` | `/api/v1/grievances` | Submit structured grievance | Authenticated / Intake |
| `GET` | `/api/v1/grievances` | Paginated, filtered grievance listing | Officer / Admin |
| `GET` | `/api/v1/grievances/{grievance_id}` | Tracking & detail lookup | Public tracking / Staff |
| `PATCH` | `/api/v1/grievances/{grievance_id}` | Update grievance fields | `officer`, `admin` |
| `PATCH` | `/api/v1/grievances/{grievance_id}/status` | Controlled status transition | `officer`, `admin` |
| `GET` | `/api/v1/grievances/assignable-staff` | List assignable department staff | `officer`, `admin` |
| `POST` | `/api/v1/grievances/{grievance_id}/assign` | Assign/reassign staff with reason | `officer`, `admin` |
| `POST` | `/api/v1/grievances/{grievance_id}/propose-resolution` | Propose resolution for citizen review | `officer`, `admin` |
| `GET` | `/api/v1/grievances/{grievance_id}/explainability` | Glass-Box AI/policy/RAG chain | `officer`, `admin` |
| `GET` | `/api/v1/grievances/{grievance_id}/actions` | Action dispatch history | `officer`, `admin` |
| `GET` | `/api/v1/grievances/{grievance_id}/image-detection` | Advisory AI-image screening result | `officer`, `admin` |
| `GET` | `/api/v1/dashboard/summary` | Officer overview metrics | `officer`, `admin` |

### Department Operations
| Method | Route | Purpose | Auth / Roles |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/department/overview` | Department-isolated KPIs | `department_user` |
| `GET` | `/api/v1/department/grievances` | Grievances scoped to `user.department_id` | `department_user` |
| `PATCH` | `/api/v1/department/grievances/{grievance_id}` | Update department grievance | `department_user` |
| `POST` | `/api/v1/department/grievances/{grievance_id}/propose-resolution` | Propose resolution from department | `department_user` |
| `GET` | `/api/v1/department/grievances/{grievance_id}/explainability` | Scoped Glass-Box explainability | `department_user` |
| `GET` | `/api/v1/department/team`, `/reports`, `/sla`, `/activity` | Team, reports, SLA & activity views | `department_user` |

### Administrator Operations
| Method | Route | Purpose | Auth / Roles |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/admin/overview` | Global operational summary | `admin` |
| `GET`, `POST` | `/api/v1/admin/users` | List or provision staff/admin accounts | `admin` |
| `PATCH` | `/api/v1/admin/users/{user_id}` | Activate/deactivate user account | `admin` |
| `GET` | `/api/v1/admin/departments`, `/{department_id}` | Department performance oversight | `admin` |
| `GET` | `/api/v1/admin/officers`, `/{user_id}` | Officer accountability metrics | `admin` |
| `POST` | `/api/v1/admin/grievances/{grievance_id}/assign` | Admin assignment/reassignment | `admin` |
| `GET` | `/api/v1/admin/activity`, `/notifications` | Operational activity & notifications | `admin` |
| `GET` | `/api/v1/admin/observability/actions`, `/webhooks` | Action logs & webhook deliveries | `admin` |

### AI, Copilot, Voice Companion & Public FAQ
| Method | Route | Purpose | Auth / Roles |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/v1/ai/intake/analyze` | Gemini extraction + policy + RAG | Authenticated / Intake |
| `POST` | `/api/v1/ai/intake/transcribe` | In-memory audio transcription | Authenticated / Intake |
| `POST` | `/api/v1/voice-companion/transcribe` | Groq Whisper STT (`mr`/`hi`/`en`) | `citizen` |
| `POST` | `/api/v1/voice-companion/chat` | Conversational multilingual intake | `citizen` |
| `POST` | `/api/v1/voice-companion/confirm-submit` | Explicit confirmation & DB submit | `citizen` |
| `POST` | `/api/v1/voice-companion/tts` | `edge-tts` MP3 synthesis | `citizen` |
| `POST` | `/api/v1/copilot/chat` | Grounded Groq Staff Copilot | `officer`, `department_user`, `admin` |
| `GET` | `/api/v1/copilot/suggestions` | Role-specific suggested prompts | `officer`, `department_user`, `admin` |
| `DELETE` | `/api/v1/copilot/conversations/{conversation_id}` | Delete own copilot session | `officer`, `department_user`, `admin` |
| `POST` | `/api/v1/faq/ask` | Homepage FAQ Q&A (Groq + KB fallback) | Public (Rate-limited) |

### SLA, Clusters, GIS, Notifications & Audit
| Method | Route | Purpose | Auth / Roles |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/sla/summary`, `/grievances`, `/grievances/{id}`, `/alerts`, `/escalations`, `/validation` | SLA monitoring, predictive risk & validation | `officer`, `admin` |
| `POST` | `/api/v1/sla/evaluate` | Trigger batch SLA evaluation | `officer`, `admin` |
| `GET`, `POST` | `/api/v1/clusters`, `/clusters/detect` | List or detect incident clusters | `officer`, `admin` |
| `GET`, `PATCH`, `POST` | `/api/v1/clusters/{id}`, `/{id}/grievances` | Inspect/update cluster or link grievance | `officer`, `admin` |
| `GET` | `/api/v1/gis/hotspots`, `/hotspots/{cluster_id}` | Taluka/district mapped hotspots | `officer`, `department_user`, `admin` |
| `GET`, `PATCH` | `/api/v1/notifications`, `/unread-count`, `/{id}/read`, `/read-all` | In-app notifications management | Authenticated |
| `GET` | `/api/v1/audit-logs`, `/summary`, `/{event_id}` | Filterable audit trail & summary | `officer`, `admin` |

</details>

---

## 7. Project Structure

```text
Grievance_Guard/
├── backend/
│   ├── app/
│   │   ├── agents/          # LangGraph agent contracts, nodes & Langfuse observability
│   │   ├── ai/              # Gemini intake, transcription, before/after & AI-image screening
│   │   ├── api/             # FastAPI routers & RBAC dependencies (auth, citizen, admin, etc.)
│   │   ├── cli/             # Admin bootstrap & GIS demo seed scripts
│   │   ├── copilot/         # Staff Copilot service, PII scrubber & read-only role tools
│   │   ├── core/            # Settings (pydantic-settings), Argon2id, JWT, CSRF & rate limiter
│   │   ├── database/        # PyMongo Async client, index initialization & repositories
│   │   ├── faq/             # Public homepage FAQ knowledge base (EN/HI/MR) & Groq service
│   │   ├── models/          # Domain models (grievance, department)
│   │   ├── policies/        # Deterministic policy engine & HMAC analysis tokens
│   │   ├── rag/             # Gemini embeddings, vector ingestion & Atlas Vector Search retriever
│   │   ├── schemas/         # Pydantic request/response contracts
│   │   ├── services/        # Business logic (SLA, predictive SLA, priority, GIS, webhooks, EmailJS)
│   │   ├── voice/           # Groq client, Voice Companion service & edge-tts provider
│   │   └── workflows/       # LangGraph StateGraph definition & runner
│   └── requirements.txt
├── frontend/
│   ├── public/images/       # Brand SVGs & editorial showcase images
│   ├── src/
│   │   ├── components/      # Shared UI, 3D Hero Shield, FAQ Assistant, Staff Copilot, GIS Map
│   │   ├── contexts/        # AuthContext, LanguageContext (EN/HI/MR), ThemeContext
│   │   ├── i18n/            # Complete English, Hindi & Marathi translation dictionaries
│   │   ├── layouts/         # MainLayout & RoleShellLayout
│   │   ├── pages/           # Public, Citizen, Officer, Department & Admin pages
│   │   ├── routes/          # AppRouter & navigation definitions
│   │   ├── services/        # Typed API client with cookie auth & refresh rotation
│   │   ├── styles/          # CSS tokens & alternating dark/light section styles
│   │   └── test/            # Vitest + React Testing Library suites
│   └── package.json
├── datasets/                # Synthetic CSVs (30 categories, 20 departments, 800 history records)
├── docs/                    # Architecture, API contract, design system & phase specs
├── tests/                   # Backend pytest unit, API & RBAC test suites
├── .env.example             # Environment variable template (no real secrets)
└── README.md
```

---

## 8. Installation & Local Setup

### Prerequisites
- **Node.js** 20+ and **npm**
- **Python** 3.11+ (tested with Python 3.14)
- **MongoDB** (MongoDB Atlas cluster or local MongoDB instance)

### 1. Clone & Configure Environment

```bash
git clone <your-repository-url>
cd Grievance_Guard
cp .env.example .env
```

Edit `.env` at the repository root (never commit `.env`):

```env
# Required for persistence & reference dataset ingestion
MONGODB_URI=mongodb+srv://<username>:<password>@<cluster>.mongodb.net/?retryWrites=true&w=majority
MONGODB_DATABASE=grievance_guard
DATASET_INGESTION_ENABLED=true

# Required for persistent JWT sessions across restarts
AUTH_SECRET_KEY=<generate-a-long-random-hex-or-urlsafe-secret>

# Optional: Google Gemini (AI intake, RAG embeddings, image checks)
GEMINI_API_KEY=

# Optional: Groq (Voice Companion STT/Chat, Staff Copilot, FAQ Assistant)
GROQ_API_KEY=

# Optional: EmailJS (Password recovery & citizen status emails; keep false in local tests)
EMAILJS_ENABLED=false
EMAILJS_SERVICE_ID=
EMAILJS_TEMPLATE_ID=
EMAILJS_TEMPLATE_GRIEVANCE_NOTIFICATIONS=
EMAILJS_PUBLIC_KEY=
EMAILJS_PRIVATE_KEY=

# Optional: Langfuse & Webhooks
LANGFUSE_ENABLED=false
WEBHOOKS_ENABLED=false

# Frontend API URL
VITE_API_BASE_URL=http://localhost:8000
```

> **Note:** Registration OTP defaults to `REGISTRATION_OTP_MODE=database` for local prototype testing. Do not place secret keys in `VITE_*` variables.

### 2. Backend Setup (FastAPI)

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1    # macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --host 127.0.0.1 --port 8000
```

Bootstrap an initial administrator account (safe CLI):

```powershell
cd backend
.\.venv\Scripts\python.exe -m app.cli.bootstrap_admin --email admin@example.com --name "System Administrator"
```

### 3. Frontend Setup (React + Vite)

```bash
cd frontend
npm install
npm run dev
```

### 4. Local URLs & Health Checks
- **Public Website:** `http://localhost:5173/`
- **Portal Selection:** `http://localhost:5173/login`
- **FastAPI Docs:** `http://127.0.0.1:8000/docs`
- **Health & Readiness:** `GET http://127.0.0.1:8000/api/v1/health` and `GET http://127.0.0.1:8000/api/v1/health/ready`

---

## 9. Security Architecture

Verified security controls implemented in the repository:
- **Argon2id Password Hashing:** Configured in `backend/app/core/security.py` (`time_cost=2`, `memory_cost=65536`, `parallelism=2`).
- **HttpOnly JWT & Rotating Refresh Sessions:** 15-minute HS256 access tokens (`gg_access_token`) paired with opaque SHA-256 hashed 7-day refresh tokens (`gg_refresh_token`) stored in `auth_sessions` with server-side revocation.
- **Double-Submit CSRF Protection:** Cookie-authenticated state-changing requests validate `gg_csrf_token` cookie against the `X-CSRF-Token` header in constant time (`hmac.compare_digest`).
- **Strict Role & Object-Level Access Control:** Public registration creates `citizen` accounts only; `department_user` queries are strictly filtered by `user.department_id`; citizen endpoints enforce ownership checks.
- **Rate Limiting:** Sliding-window `LoginRateLimiter` protects login, password recovery, registration OTP, Voice Companion, Staff Copilot, and public FAQ (`/api/v1/faq/ask`) endpoints.
- **Prompt-Injection & PII Defences:** Gemini prompts isolate untrusted user text inside `<citizen_complaint>...</citizen_complaint>` tags, Pydantic validates all structured AI outputs, and `app/copilot/pii.py` + `webhook_service.py` scrub phone numbers, Aadhaar-like numbers, emails, and complaint text before external calls.
- **Webhook SSRF & Integrity:** `webhook_service.py` blocks private/loopback/link-local IP ranges and metadata hostnames, and signs payloads with HMAC-SHA256.
- **Signed Analysis Tokens:** HMAC-signed `analysis_token` prevents client tampering between AI policy evaluation and grievance submission.
- **Prototype Limitations:** In-memory rate limiters are per-process (not shared across multiple workers), and `REGISTRATION_OTP_MODE=database` is intended for local demonstration rather than production SMS/email OTP delivery.

---

## 10. Testing & Quality Assurance

The repository includes **30 backend pytest files** under `tests/` and **35+ frontend Vitest suites** under `frontend/src/test/`. All external AI/EmailJS providers are mocked in automated tests.

### Run Backend Tests
```powershell
cd D:\Hackathon\Grievance_Guard
.\backend\.venv\Scripts\python.exe -m pytest -v
```

### Run Frontend Build, Lint & Tests
```bash
cd frontend
npm run build      # TypeScript check (tsc -b) + Vite production bundle
npm run lint       # oxlint static analysis
npx vitest run     # Full Vitest + React Testing Library suite
```

*(Note: Targeted runs executed during recent UI/FAQ updates passed—for example, `npm run build` with 0 errors, `oxlint` with 0 errors, `pytest tests/test_homepage_faq.py tests/test_staff_copilot.py` with 8/8 passing, and full `npx vitest run` with 35/35 files / 145/145 tests passing prior to the final UI color tweaks; re-run the full backend + frontend suites after cloning to verify your local environment.)*

---

## 11. Screenshots & Visual Documentation

`frontend/public/images/` currently stores editorial showcase assets (`showcase-report.jpg`, `showcase-voice.jpg`, `showcase-routing.jpg`, `showcase-resolution.jpg`) rather than full-page application screenshots. When preparing hackathon or portfolio demos, capture the following views:

- [ ] Public Homepage (3D Hero Shield, Typewriter Headline & Adaptive Glass Navbar)
- [ ] Interactive Glassmorphism Product Comparison & Editorial Showcase Carousel
- [ ] Floating Multilingual FAQ Assistant (EN / HI / MR + Voice)
- [ ] Citizen Portal & Multilingual Voice Companion (`/citizen/submit`, `/citizen/voice`)
- [ ] Officer Workspace, Grievances Ledger & GIS Hotspot Map (`/app/overview`, `/app/grievances`, `/app/gis`)
- [ ] SLA Monitoring & Incident Clusters (`/app/sla`, `/app/clusters`)
- [ ] Administrator Control Centre & Glass-Box Explainability (`/app/admin/overview`)
- [ ] AI Staff Copilot Drawer (Officer / Department / Admin)

---

## 12. End-to-End Demo Workflow

1. **Public Homepage & FAQ:** Visit `http://localhost:5173/`, switch between English, Hindi, and Marathi, and ask the floating FAQ Assistant `"How does GrievanceGuard work?"`.
2. **Citizen Registration & Sign-In:** Register at `/register` (verify OTP in database prototype mode or sign in with an existing citizen account at `/citizen/login`).
3. **Multilingual AI Intake:** Open `/citizen/submit`, describe a civic issue (e.g., water pipeline leak in Marathi, Hindi, or English), run AI analysis, inspect the suggested category, historical precedents, and deterministic policy guidance, then confirm submission to receive a `GG-2026-XXXXXX` tracking ID.
4. **Officer Review & Routing:** Sign in at `/staff/login` as an officer, inspect `/app/overview`, open `/app/grievances` to view predictive SLA risk, holistic priority, Glass-Box explainability, and assign or propose a resolution.
5. **GIS & Clusters:** Inspect `/app/gis` and `/app/clusters` to view grouped locality hotspots.
6. **Citizen Confirmation / Dispute:** Return to `/citizen/grievances`, confirm the proposed resolution (or submit a dispute to verify automatic reopening and staff notification).
7. **Admin Oversight & Audit:** Sign in at `/admin/login` (`/app/admin/overview`) to review department/officer accountability, audit logs, and open the Administrator AI Copilot.

---

## 13. Limitations & Roadmap

| Category | Current Status |
| :--- | :--- |
| **Implemented** | FastAPI + MongoDB Async CRUD, 30-category & 800-history ingestion, Gemini AI intake, MongoDB Vector Search RAG + lexical fallback, deterministic policy engine, LangGraph workflow, predictive SLA + priority scoring, GIS Leaflet maps, citizen confirm/dispute lifecycle, Groq Voice Companion & Staff Copilot (Officer/Dept/Admin), public FAQ assistant, OTP registration, password recovery, outgoing HMAC webhooks. |
| **Prototype / Demo-Only** | `REGISTRATION_OTP_MODE=database` (no production SMS gateway), in-memory rate-limiting & copilot session maps, single-process background SLA loop, synthetic CSV reference datasets. |
| **Known Limitations** | No dedicated Redis cache or distributed job queue; horizontal multi-worker scaling requires externalizing rate limiters, copilot sessions, and the SLA scheduler. |
| **Future Roadmap** | Redis-backed rate limiting & session store, distributed worker queue (e.g., Celery/ARQ) for SLA & webhooks, multi-factor authentication (MFA), production SMS/email OTP delivery, WAF/DDoS protection, and load testing. |

---

## 14. Contributing, Licensing & Acknowledgements

### Contributing
1. Fork the repository and create a feature branch.
2. Keep backend database queries isolated in `backend/app/database/` repositories and business logic in `backend/app/services/`.
3. Preserve EN / HI / MR translation parity in `frontend/src/i18n/translations.ts`.
4. Run `npm run build`, `npm run lint`, `npx vitest run`, and `pytest` before opening a pull request. Never commit `.env` or real credentials.

### License
No `LICENSE` file is currently present in the repository; licensing terms are yet to be specified.

### Acknowledgements
Built with [FastAPI](https://fastapi.tiangolo.com/), [React](https://react.dev/), [MongoDB](https://www.mongodb.com/), [Google Gemini](https://ai.google.dev/), [Groq](https://groq.com/), [LangGraph](https://www.langchain.com/langgraph), [Langfuse](https://langfuse.com/), [GSAP](https://gsap.com/), [Three.js](https://threejs.org/), [Leaflet](https://leafletjs.com/), and [EmailJS](https://www.emailjs.com/).

---

### Suggested GitHub Topics
`civic-tech` `e-governance` `grievance-redressal` `fastapi` `react` `typescript` `mongodb` `rag` `gemini-ai` `groq` `langgraph` `human-in-the-loop` `multilingual-ai` `sla-monitoring`
