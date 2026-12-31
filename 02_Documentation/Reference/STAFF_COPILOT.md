# GrievanceGuard AI Staff Copilot

## 1. Architecture Overview
The **AI Staff Copilot** is a role-aware, read-only operational assistant for **Officer** (`/app/*`) and **Department** (`/department/*`) dashboards. It reuses GrievanceGuard's existing `GroqClient` (`01_Source_Code/Backend/app/voice/groq_client.py`), `GrievanceRepository`, `ReferenceRepository`, `AuditRepository`, `SlaService`, `GisService`, `MongoPrecedentRetriever` (MongoDB Atlas Vector Search RAG + `grievance_history` fallback), and `observe_safe_step` (Langfuse).

```text
Staff UI (StaffCopilot.tsx)
   │  POST /api/v1/copilot/chat (message, conversation_id, language, grievance_id?)
   ▼
FastAPI Router (app/api/copilot.py) + JWT/CSRF RBAC
   │  Role Gate: officer | department_user ONLY (403 for admin/citizen)
   ▼
StaffCopilotService (app/copilot/service.py)
   ├─ Language Detection (English / Hindi / Marathi / Hinglish)
   ├─ Deterministic Intent -> Authorized Tool Dispatch (app/copilot/tools.py)
   ├─ PII Sanitization (app/copilot/pii.py)
   ├─ Grounded Groq Synthesis (GroqClient.chat_json)
   └─ Audit Trail (AuditService) + Langfuse (observe_safe_step)
```

## 2. Role Capabilities & Backend Tools

### Officer Tools (`role == "officer"`)
- `get_my_workload`: Pending workload, breached/at-risk counts, and urgent cases.
- `get_my_grievance_details`: Sanitized case details, SLA due date, and missing-detail checks.
- `get_grievance_history`: Audit timeline for a specific grievance ID.
- `get_grievance_sla`: Individual or queue-wide SLA status (`ON_TRACK`, `AT_RISK`, `BREACHED`, `RESOLVED`).
- `search_similar_historical_cases`: Reuses `PrecedentRetriever` (Atlas Vector Search) with safe `grievance_history` fallback.
- `get_priority_explanation`: Explains stored deterministic priority score, band, and category policy flags without altering official priority.
- `get_authorized_department_information`: Reads `department_directory`.

### Department Tools (`role == "department_user"`, strictly scoped to `user.department_id`)
- `get_department_overview`: Department volume, pending/resolved counts, resolution rate, and SLA summary.
- `get_department_grievances`: Department-scoped grievance list with status/priority filters.
- `get_department_sla_summary`: Breached/at-risk counts and top breached categories.
- `get_department_officer_workload`: Operational staff assignment & overdue counts (informational only, never employee verdicts).
- `get_department_hotspots`: Reuses `GisService.list_hotspots` with approximate taluka-level centroids.
- `get_department_category_trends`: Category breakdown and resolved vs. pending comparison (explicitly flags small sample sizes `< 5`).
- `search_department_historical_cases`: Department-relevant historical case retrieval.

## 3. API Endpoints
- `POST /api/v1/copilot/chat` — Body: `{"message": "...", "conversation_id": null, "language": "auto", "grievance_id": "GG-2026-000010"}`
  - Returns: `conversation_id`, `response`, `detected_language`, `role`, `references`, `structured_summary`, `recommendations`, `draft_response`, `tool_calls`, `metadata` (`is_ai_advisory: true`).
- `GET /api/v1/copilot/suggestions` — Returns role-specific suggested prompts.
- `DELETE /api/v1/copilot/conversations/{conversation_id}` — Deletes an owned session conversation (`403` if owned by another user).

## 4. Security, RBAC & PII Sanitization
- **Role Isolation**: Restricted to `officer` and `department_user`. `admin` and `citizen` receive `403 Forbidden`, and the frontend launcher is hidden for them.
- **No Write Actions**: Copilot tools are strictly read-only. The AI never closes/resolves grievances, modifies priority, reassigns cases, or sends emails/notifications.
- **PII Scrubbing (`app/copilot/pii.py`)**: Strips Aadhaar numbers, Indian mobile numbers, email addresses, and API tokens/secrets before sending context to Groq or storing bounded session history.
- **Frontend Untrusted Context**: Even when `grievance_id` is passed from the UI URL, the backend independently loads and authorizes the grievance from MongoDB.

## 5. Multilingual Behavior
- Supports **English**, **Hindi**, and **Marathi** (plus Hinglish detection).
- Users can keep `language="auto"` or force `English` / `Hindi` / `Marathi` in the drawer selector.
- Citizen response drafts are generated in the requested/detected language and marked for manual review before sending.

## 6. Testing
- Backend:
  ```powershell
  python 01_Source_Code/Other_Files/verify.py 04_Test_Cases/tests/test_staff_copilot.py -v
  ```
- Frontend:
  ```powershell
  npm --prefix 01_Source_Code/Frontend test -- src/test/StaffCopilot.test.tsx
  ```

## 7. Known Limitations
- Conversation history is stored in a bounded in-memory session store (`_COPILOT_SESSIONS`, max 12 messages per session) and resets on backend process restart.
- Groq Cloud free-tier rate limits apply; when unavailable or rate-limited, the Copilot returns a clear retryable error rather than fabricating responses.
- Data sent to Groq Cloud is subject to Groq's external API processing, mitigated by `pii.py` scrubbing.
