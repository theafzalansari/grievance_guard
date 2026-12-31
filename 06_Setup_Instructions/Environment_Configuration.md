# Environment configuration

The API reads [the root example](../.env.example) after you copy it to `.env`. A second `01_Source_Code/Backend/.env` can override it. Process variables take precedence. See [Settings](../01_Source_Code/Backend/app/core/config.py) for defaults and validation. Keep secrets out of Git and all `VITE_` variables.

## Local application

| Variable | How to configure it |
|---|---|
| `MONGODB_URI` | Connection string for a disposable transaction-capable deployment. For an existing local replica set named rs0 use `mongodb://localhost:27017/?replicaSet=rs0`. |
| `MONGODB_DATABASE` | Choose a dedicated database such as `grievance_guard_demo`. |
| `AUTH_SECRET_KEY` and `ANALYSIS_TOKEN_SECRET` | Generate each separately with the command below. They sign sessions and intake analysis tokens. |
| `DATASET_INGESTION_ENABLED` | Keep true to load the three baseline CSVs from `01_Source_Code/Database`. Leave `DATASETS_DIR` unset for the supplied layout. |
| `CORS_ORIGINS` and `FRONTEND_BASE_URL` | Default to `http://localhost:5173`. Use a comma-separated list for allowed origins. |
| `INITIAL_ADMIN_EMAIL` and `INITIAL_ADMIN_PASSWORD` | Optional bootstrap at startup. The interactive CLI avoids retaining the password in a file. |
| `AUTH_REQUIRED_FOR_OFFICER_ROUTES` | Keep true. Local HTTP uses `AUTH_COOKIE_SECURE=false`. HTTPS deployments should enable secure cookies. |
| `VITE_API_BASE_URL` | Public API origin, default `http://localhost:8000`. Set only in `01_Source_Code/Frontend/.env` when changing it. Restart Vite. |

```sh
python -c "import secrets; print(secrets.token_urlsafe(48))"
```

## Credentials and feature boundaries

| Feature | Configuration and limits |
|---|---|
| AI intake, embeddings, RAG and photo analysis | Set `GEMINI_API_KEY` and an available `GEMINI_MODEL`. Live model calls need network access and quota. AI-generated image screening is separately opt-in with `AI_IMAGE_DETECTION_ENABLED`. |
| Web voice, FAQ and Staff Copilot | Set `GROQ_API_KEY` for live speech recognition and chat. The browser needs microphone permission. Edge TTS needs connectivity. The FAQ has curated fallback answers. Telephone IVR remains a pilot link. |
| Evidence files | Enable `SUPABASE_STORAGE_ENABLED`, configure `SUPABASE_URL`, server-only `SUPABASE_SECRET_KEY` and private `SUPABASE_STORAGE_BUCKET`. Signed access expires. Use synthetic media for demos. |
| Field review | `FIELD_DEMO_ENABLED=true` enables first-pair comparison on eligible, unprotected demo cases. Keep off for real data. The camera precheck allows up to five days (`MAX_EVIDENCE_AGE_HOURS=120`) from capture to server receipt. Update any older local override and restart the API. `STRICT_REJECT_STALE_EVIDENCE` controls additional enforcement. An inconclusive result needs review. |
| OTP, recovery and email | `REGISTRATION_OTP_MODE=database` stores the development OTP in MongoDB and is blocked in production. For email use `emailjs`, enable `EMAILJS_ENABLED` and `EMAILJS_AUTH_ENABLED` and supply service ID, auth template, public and private keys. Notifications have their own enable flag and grievance template. |
| Escalation | `SLA_SCHEDULER_ENABLED` defaults to true with a 300-second interval. Continuity events record mock notification entries. External delivery was not verified. |
| Traces and actions | Langfuse needs public and secret keys plus host when enabled. Keep public traces off. Outgoing webhooks default off and require a configured endpoint and signing secret. Use mock actions for the policy lab. |
| Maps | Leaflet uses remote OpenStreetMap tiles. Missing pins may use labeled approximate taluka centers. |

For **local synthetic registration only**, query the dedicated development database with mongosh, substituting your test email. Use the newest pending code before it expires.

```js
db.registration_otps.find(
  {email_normalized: "demo@example.invalid", status: "pending"},
  {_id: 0, otp_value: 1}
).sort({created_at: -1}).limit(1)
```

The [test runner](../01_Source_Code/Other_Files/verify.py) does not need a populated `.env`. No live credentials are included.
