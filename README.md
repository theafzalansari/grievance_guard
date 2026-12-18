# GrievanceGuard

GrievanceGuard is a multi-agent AI civic grievance redressal platform. Citizens submit complaints in Marathi, Hindi, and English through text or voice. The platform structures complaints, retrieves similar historical cases, evaluates deterministic policy rules, routes permitted actions, and escalates cases requiring human intervention to officers.

> **Status:** Phase 2 (Data Layer & Grievance API) — Public landing page, officer dashboard shell, PyMongo Async MongoDB integration, grievance/department models, and development-stage grievance REST endpoints.

## Tech Stack

- **Frontend:** React, Vite, TypeScript (strict mode), Tailwind CSS, React Router, Lucide React
- **Backend:** Python, FastAPI, Pydantic, PyMongo (Async API)
- **Database:** MongoDB Atlas / Local MongoDB
- **Planned Integrations (Later Phases):** LangGraph, Gemini API, MongoDB Vector Search, Langfuse

## Repository Structure

```text
GrievanceGuard/
├── frontend/          # React + Vite + TypeScript client
├── backend/           # Python + FastAPI service
├── datasets/          # Multilingual grievance datasets (future phase)
├── docs/              # Architecture, design system, API contract, plan
├── tests/             # Automated backend unit & API tests
├── .env.example       # Environment variable template
├── .gitignore         # Git ignore rules
└── README.md
```

## Prerequisites

- **Node.js** 20+ and **npm**
- **Python** 3.11+
- **MongoDB** (MongoDB Atlas URI or local MongoDB instance)

## Setup & Run Commands

### 1. Environment Configuration

Copy `.env.example` to `.env` at the repository root and configure MongoDB:

```bash
cp .env.example .env
```

Required database variables in `.env`:

```env
MONGODB_URI=mongodb+srv://<username>:<password>@<cluster>.mongodb.net/?retryWrites=true&w=majority
MONGODB_DATABASE=grievance_guard
```

> Never commit `.env` or real credentials to version control.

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

Verify application health and database readiness at:
- `http://localhost:8000/api/v1/health`
- `http://localhost:8000/api/v1/health/ready`

### 3. Frontend (React + Vite)

```bash
cd frontend
npm install
npm run dev
```

Open `http://localhost:5173` in your browser.

### 4. Build & Test Verification

```bash
# Backend tests (uses mocked MongoDB dependencies; no live DB required)
.\backend\.venv\Scripts\pytest.exe tests -v

# Frontend type-check, production build, and lint
cd frontend
npm run build
npm run lint
```

## Documentation

- [Architecture](docs/ARCHITECTURE.md)
- [Design System](docs/DESIGN_SYSTEM.md)
- [API Contract](docs/API_CONTRACT.md)
- [Development Plan](docs/DEVELOPMENT_PLAN.md)
- [Hackathon Demo Script](docs/DEMO_SCRIPT.md)

## Password Recovery & EmailJS (Phase 11)

- **Flow:** `/forgot-password` -> `POST /api/v1/auth/forgot-password` -> EmailJS REST API (`https://api.emailjs.com/api/v1.0/email/send`) -> `/reset-password?token=...` -> `POST /api/v1/auth/reset-password`.
- **Token Security:** Cryptographically random tokens (`secrets.token_urlsafe(48)`) are hashed with SHA-256 before persistence in `password_reset_tokens` (TTL 30 minutes), invalidated on re-request or EmailJS delivery failure, and atomically consumed via `find_one_and_update`.
- **Session & Password Hardening:** Passwords are updated using Argon2id, and all existing `auth_sessions` refresh sessions for the user are revoked upon reset.
- **Environment Variables (`.env`):** `FRONTEND_BASE_URL`, `EMAILJS_ENABLED`, `EMAILJS_SERVICE_ID`, `EMAILJS_TEMPLATE_ID`, `EMAILJS_PUBLIC_KEY`, `EMAILJS_PRIVATE_KEY`, `EMAILJS_API_URL`, `PASSWORD_RESET_TOKEN_TTL_MINUTES`.
- **Manual Test:** Open `/login`, click **Forgot password?**, submit an active user's email, open the emailed `/reset-password?token=...` link, set a new password (8+ chars, letter + number), and confirm old sessions/password no longer work while the new password signs in.
- **Limitations:** EmailJS is used exclusively for password-reset emails; account email verification and outbound status emails remain outside scope.

## Portals, Role-Based Dashboards & Multilingual UI (Phase 12 & 12.1)

- **Portal Selection:** `http://localhost:5173/login` (or `/portals`) presents three separate portals:
  1. **Citizen Portal (`/citizen/login`, `/register`):** Allows `citizen` accounts to sign in, register, reset passwords, submit grievances, and track progress (`/citizen/*`).
  2. **Staff Portal (`/staff/login`, no public registration):** Authorized sign-in exclusively for `officer` (`/app/*`) and `department_user` (`/department/*`) accounts.
  3. **Administrator Portal (`/admin/login`, no public registration):** Restricted sign-in exclusively for `admin` accounts (`/app/overview`, `/app/admin/users`, `/app/settings`).
- **Role Access Matrix (Enforced Server-Side via `POST /api/v1/auth/login` + RBAC Dependencies):**
  - `citizen` → Citizen Portal only (`/citizen/*`, own grievances only).
  - `officer` → Staff Portal only (`/app/*` excluding `/app/admin/*` and `/app/settings`).
  - `department_user` → Staff Portal only (`/department/*`, scoped by `department_id` in MongoDB queries).
  - `admin` → Administrator Portal only (`/app/*` including `/app/admin/users` and `/app/settings`; denied on Staff Portal with HTTP 403 directing to `/admin/login`).
- **Admin Provisioning Workflow:** Bootstrap the first admin via `python -m app.cli.bootstrap_admin --email <email>` (from `backend/`), sign in at `/admin/login`, and provision `officer` or `department_user` accounts at `/app/admin/users`.
- **Translation Architecture & Language Persistence:**
  - Supported UI languages: **English (`en`)**, **हिन्दी (`hi`)**, and **मराठी (`mr`)**.
  - Centralized dictionaries in `frontend/src/i18n/translations.ts`, locale-aware date/number/status formatters in `frontend/src/i18n/formatters.ts`, and React context in `frontend/src/contexts/LanguageContext.tsx`.
  - Language preference is persisted in `localStorage` (`gg_ui_language_v1`) and updates `document.documentElement.lang` immediately without page refresh across all public, portal, and dashboard routes.
  - Original citizen-submitted grievance text stored in MongoDB is never overwritten or silently altered by UI language selection.
- **Testing Commands:**
  - Backend: `.\backend\.venv\Scripts\python.exe -m pytest tests -v`
  - Frontend: `cd frontend; npx vitest run --maxWorkers=2 --testTimeout=60000; npm run build; npm run lint`

## Unified Citizen Email & Role-Based In-App Notifications (Phase 13)

- **Single EmailJS Grievance Template:** Reuses `EMAILJS_ENABLED`, `EMAILJS_SERVICE_ID`, `EMAILJS_PUBLIC_KEY`, `EMAILJS_PRIVATE_KEY`, and `EMAILJS_API_URL` from Phase 11, with one dedicated template ID (`EMAILJS_TEMPLATE_GRIEVANCE_NOTIFICATIONS`) for all three citizen email events:
  - `GRIEVANCE_SUBMITTED` (`Grievance Submitted Successfully`)
  - `DEPARTMENT_ASSIGNED` (`Department Assigned` with actual department name)
  - `GRIEVANCE_ESCALATED` (`Grievance Escalated`)
- **Required EmailJS Template Variables:** `to_email`, `to_name`, `notification_title`, `notification_message`, `grievance_id`, `event_type`, `department_name`, `grievance_status`, `event_date`, `additional_message`, `tracking_url`.
- **Role Delivery Rules:**
  - **Citizens:** In-app notifications + real EmailJS emails (using their authenticated account email only).
  - **Officers & Department Staff:** In-app notifications only (never emailed).
  - **Admins:** System-wide delivery monitoring at `GET /api/v1/admin/notifications` (without exposing private citizen emails).
- **Reliability:** MongoDB `notifications` collection with unique `idempotency_key` and delivery tracking (`pending`, `sent`, `failed`, retry count, timestamps, safe error summary) ensures email failures never roll back grievance operations.
