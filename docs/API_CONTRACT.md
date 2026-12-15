# GrievanceGuard API Contract

**Base URL (Local Development):** `http://localhost:8000`  
**API Prefix:** `/api/v1`

---

## Health & Readiness Endpoints

### `GET /api/v1/health` (and `GET /health`)

Returns application liveness and current MongoDB readiness status. Always distinguishes application health from database connectivity.

- **Authentication:** None
- **Response (`200 OK`):**

```json
{
  "status": "ok",
  "service": "GrievanceGuard API",
  "version": "0.1.0",
  "environment": "development",
  "timestamp": "2026-12-10T16:20:00Z",
  "database": {
    "connected": false,
    "status": "disconnected",
    "database": "grievance_guard",
    "error": "MONGODB_URI is not configured."
  }
}
```

### `GET /api/v1/health/ready` (and `GET /health/ready`)

Actively pings MongoDB to verify database readiness.

- **Responses:**
  - `200 OK` when MongoDB is connected and responds to `ping`.
  - `503 Service Unavailable` when MongoDB is disconnected or unreachable.

---

## Grievance Endpoints (Development Stage)

> **Note:** Authentication and role-based authorization are not implemented yet. Treat these endpoints as development-stage only. Citizen personal identifiers are intentionally excluded from grievance payloads.

### `POST /api/v1/grievances`

Create and persist a new grievance in MongoDB with a unique human-readable `grievance_id` (e.g. `GG-2026-000001`) and initial status `submitted`.

- **Request Body (`application/json`):**

```json
{
  "title": "Water pipeline leakage near Ward 4",
  "description": "Main supply pipe has been leaking continuously for 48 hours.",
  "attachments": [
    {
      "id": "photo-1",
      "filename": "water-pipe.jpg",
      "mime_type": "image/jpeg",
      "data_base64": "<base64-encoded image bytes>",
      "size_bytes": 123456
    }
  ],
  "language": "English",
  "category": "Water Supply",
  "location": {
    "district": "Pune",
    "taluka": "Haveli",
    "village_or_city": "Kothrud"
  },
  "urgency": "high",
  "severity": "medium",
  "affected_population": 250,
  "assigned_department": "Water Supply",
  "is_sensitive": false,
  "identity_hiding_required": false,
  "auto_resolution_allowed": false
}
```

- `attachments` is optional and defaults to `[]`. Each item must be a JPEG, PNG, or WebP image,
  with valid base64 data representing at most 1,000,000 bytes. A grievance may include up to
  three attachments. The same attachment metadata and base64 data are returned in grievance
  create, list, and detail responses.

- **Responses:**
  - `201 Created` — Returns `GrievanceResponse`.
  - `422 Unprocessable Entity` — Validation error.
  - `503 Service Unavailable` — MongoDB is disconnected.

### `GET /api/v1/grievances`

Return paginated grievances sorted by `created_at` descending.

- **Query Parameters:**
  - `status` (optional): `submitted | triaged | in_review | escalated | resolved | closed`
  - `category` (optional): string
  - `department` (optional): string (`assigned_department`)
  - `language` (optional): `Marathi | Hindi | English`
  - `page` (optional, default `1`, min `1`)
  - `page_size` (optional, default `20`, min `1`, max `100`)

- **Response (`200 OK`):**

```json
{
  "items": [],
  "total": 0,
  "page": 1,
  "page_size": 20,
  "total_pages": 0
}
```

### `GET /api/v1/grievances/{grievance_id}`

Retrieve a single grievance by its `grievance_id`.

- **Responses:**
  - `200 OK` — Returns `GrievanceResponse`.
  - `404 Not Found` — Grievance does not exist.
  - `503 Service Unavailable` — MongoDB is disconnected.

## AI Intake — Speech-to-Text

### `POST /api/v1/ai/intake/transcribe`

Transcribe a dictated complaint (Marathi, Hindi, or English) into **editable text**. This endpoint never creates a grievance, never calls the analyze endpoint, and never stores audio or transcripts. The citizen reviews and edits the transcript before any analysis or submission.

- **Request:** raw body (not multipart) with `Content-Type: audio/wav` — 16-bit PCM WAV, mono or stereo, 8–48 kHz. The web client records with `MediaRecorder` and converts to 16 kHz mono WAV in the browser.
- **Query Parameters:** `language` (optional): `Marathi | Hindi | English` — a hint; the dominant spoken language is reported in `detected_language`.
- **Limits (env-configurable):** `STT_MAX_AUDIO_BYTES` (5 MB), `STT_MAX_DURATION_SECONDS` (90), `STT_MIN_DURATION_SECONDS` (0.5), `STT_TIMEOUT_SECONDS` (45).

- **Response (`200 OK`):**

```json
{
  "success": true,
  "transcript": "आमच्या भागात पाणी येत नाही.",
  "detected_language": "Marathi",
  "duration_seconds": 4.2,
  "requires_user_review": true
}
```

- **Errors** (`detail` is a user-facing string):
  - `400` — empty, corrupt, or unsupported WAV encoding.
  - `413` — recording too large or too long.
  - `415` — `Content-Type` is not WAV.
  - `422` — silent/too-short audio, or no intelligible speech detected.
  - `429` / `503` / `504` / `502` — Gemini quota / unavailable or unconfigured / timeout / malformed response (same mapping as `/analyze`). The UI falls back to manual typing.
