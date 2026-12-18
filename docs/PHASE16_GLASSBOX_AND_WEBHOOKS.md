# Phase 16 — Agentic Action Layer, `AI_SYSTEM` Audit Trail & Glass-Box Explainability

## 1. `AI_SYSTEM` Audit Schema
All AI-driven decisions and automated policy/routing events use `actor_type: "AI_SYSTEM"` with `actor_id: "grievanceguard-ai-system"` and `actor_role: "AI_SYSTEM"`.
Extended fields in `audit_logs`:
- `model_provider`, `model_name`, `model_version`, `confidence` (`null` when deterministic policy/routing did not invoke an LLM)
- `reasoning_summary`, `policy_rule_id`, `policy_rule_version`
- `previous_state`, `new_state`, `correlation_id`, `trace_id`, `action_result`, `action_metadata`

## 2. Unified Action Log & Supported Events
`action_logs` tracks idempotent lifecycle actions:
`GRIEVANCE_SUBMITTED`, `CATEGORY_CLASSIFIED`, `POLICY_EVALUATED`, `DEPARTMENT_ASSIGNED`, `OFFICER_ASSIGNED`, `SLA_RISK_DETECTED`, `GRIEVANCE_ESCALATED`, `RESOLUTION_PROPOSED`, `CITIZEN_CONFIRMED`, `CITIZEN_DISPUTED`, `GRIEVANCE_REOPENED`.

## 3. Outgoing Webhooks & Security
- **Eligible Events**: `DEPARTMENT_ASSIGNED`, `GRIEVANCE_ESCALATED`, `RESOLUTION_PROPOSED`, `CITIZEN_DISPUTED`.
- **Payload**: `{ event_type, grievance_id, action_id, idempotency_key, timestamp, data }` — sanitized to exclude `complaint_text`, `description`, `email`, `phone`, `aadhaar`, and `submitted_by_user_id`.
- **Security**:
  - `X-GrievanceGuard-Signature: sha256=<hmac_sha256_hex>`
  - `X-GrievanceGuard-Idempotency-Key`
  - SSRF protection blocks `localhost`, loopback (`127.0.0.0/8`, `::1`), private RFC1918, link-local (`169.254.0.0/16`), cloud metadata (`169.254.169.254`, `metadata.google.internal`), and non-HTTPS URLs in production.
  - Bounded retries (`WEBHOOK_MAX_RETRIES`) with exponential backoff; deliveries recorded in `webhook_deliveries`.

## 4. Langfuse Trace Integration
When `LANGFUSE_ENABLED=true` and valid keys are configured, `extract_current_trace_id` records the active Langfuse v5 trace ID and `build_langfuse_trace_url` constructs an authorized trace link. No fake trace IDs or links are generated when unconfigured.

## 5. Glass-Box Case Card
Available to authorized Officer, Department (scoped to own department), and Admin roles via:
- `GET /api/v1/grievances/{grievance_id}/explainability`
- `GET /api/v1/department/grievances/{grievance_id}/explainability`
- `GET /api/v1/admin/observability/actions`
- `GET /api/v1/admin/observability/webhooks`
