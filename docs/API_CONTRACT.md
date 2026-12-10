# GrievanceGuard API Contract

**Base URL (Local Development):** `http://localhost:8000`  
**API Prefix:** `/api/v1`

## Phase 1 Endpoints

### `GET /api/v1/health`

Returns the operational status of the FastAPI service.

- **Authentication:** None (public health probe)
- **Response (`200 OK`):**

```json
{
  "status": "ok",
  "service": "GrievanceGuard API",
  "version": "0.1.0",
  "environment": "development",
  "timestamp": "2026-12-10T14:10:41.000000+00:00"
}
```

### `GET /health`

Convenience root-level alias returning the identical health payload (`200 OK`).

---

## Planned Endpoints (Later Phases)

The following endpoints are reserved for upcoming milestones and are not implemented in Phase 1:

- `POST /api/v1/grievances` — Submit a citizen complaint (Marathi, Hindi, English; text or voice)
- `GET /api/v1/grievances/{id}` — Retrieve structured complaint status and routing audit trail
- `POST /api/v1/grievances/{id}/escalate` — Officer escalation or human-in-the-loop resolution
