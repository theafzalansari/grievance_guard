# GrievanceGuard

Report a civic problem in Marathi, Hindi or English, track the repair across departments, and reopen the same case if the fix fails.

[Live demo](https://grievanceguard.vercel.app/) | [API readiness](https://grievanceguard-api-55di.onrender.com/health/ready) | [![CI](https://github.com/theafzalansari/grievance_guard/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/theafzalansari/grievance_guard/actions/workflows/ci.yml)

> **60–90 second demo video slot** | Report a leak → review routing → verify the repair → dispute a missed fix.

## What happens after a burst pipe is reported?

1. **The resident reviews the report.** Voice or text intake creates a draft. If connectivity drops, the browser saves the draft and checks for an existing receipt before retrying.
2. **Departments coordinate the repair.** Water Supply fixes the pipe while Electricity inspects the streetlight. Road repairs wait until the leak stops. Staff can see who owns each task and what blocks it.
3. **The resident checks the result.** A dispute reopens the same case with its original age, photos and deadlines. Silence triggers a reminder. A missed deadline moves responsibility up the chain.

| Track the case | Confirm or dispute the repair |
|---|---|
| [![Light-mode citizen dashboard with a pending water leak](03_Demo/Screenshots/Citizen-Light.png)](03_Demo/Screenshots/Citizen-Light.png) | [![Light-mode repair review with confirmation and dispute actions](03_Demo/Screenshots/Review-Light.png)](03_Demo/Screenshots/Review-Light.png) |

*These screenshots use synthetic cases. Select either image to see it at full size.*

## Architecture

```mermaid
flowchart LR
    UI["React + TypeScript<br/>Citizen and staff portals"] --> API["FastAPI<br/>RBAC, CSRF and EXIF checks"]
    API --> Rules["Policy rules and human review"]
    API --> AI["AI intake and voice<br/>Gemini / Groq"]
    API --> DB[("MongoDB Atlas<br/>Cases, policy and audit events")]
    API --> Storage["Supabase Private Storage<br/>Optional original evidence"]
```

The production SPA uses same-origin API requests. Vercel proxies them to Render. Manual intake remains available when AI keys are missing or a provider reaches its quota.

## All 7 extensions

| Extension | Status | What to try |
|---|---|---|
| 01 - Live policy changes | Implemented, activation requires a replica set or Atlas M0 | Apply V2, reject invalid masters, then replay V3 and V4. |
| 02 - Adversarial input | Implemented | Keep the civic report while filtering embedded admin instructions. |
| 03 - Department dependencies | Implemented | Block resurfacing until the pipe repair finishes. |
| 04 - Field verification | Implemented | Compare photo pairs and flag stale or reused evidence for review. |
| 05 - Offline recovery | Implemented | Retry after a lost response and recover one receipt. |
| 06 - Recurring hotspots | Implemented | Compare incident dates against earlier repairs. |
| 07 - Disputes and escalation | Implemented | Reopen the original case and advance past a supervisor deadline. |

[Source and tests by extension](04_Test_Cases/extensions.json) | [Demo walkthrough](03_Demo/README.md)

## Engineering Tradeoffs & Hard Bugs Solved

- **Camera evidence.** The two verdicts are **Verified Camera Photo** and **Not a Verified Camera Photo**. Missing EXIF cannot establish which app processed a photo or how someone obtained it. Metadata alone cannot prove a scene is genuine.
- **Mobile uploads.** Precheck and multipart submission use the original `File` bytes. For OPPO/MediaTek photos the parser reads EXIF SubIFD `0x8769`, trims trailing `\x00` bytes and applies `OffsetTimeOriginal` before checking the five-day window. Original evidence is limited to 5 MiB per image. The separate inline JSON attachment path has a 1 MB limit.
- **Sensitive cases.** C010 requires human review. The workflow protects identity and blocks automatic resolution even when the classifier is confident.
- **Dashboard latency and accuracy.** `/api/v1/dashboard/summary` projects only the fields needed for five recent cases and redaction. MongoDB `$group` counts statuses and departments across the collection, removing the 5,000-record cutoff. The SLA estimate still samples up to 500 open cases.

## Security overview

**OWASP-aligned controls** include Argon2id password hashing, cookie-based sessions, CSRF checks, role-based access control (RBAC) and rate limiting. The API sets CSP, HSTS on HTTPS, X-Frame-Options, X-Content-Type-Options (`nosniff`), Permissions-Policy and Referrer-Policy. Credentialed CORS accepts explicit origins. Keep provider credentials and private storage keys on the server.

## Local setup

### Docker

With Docker Compose v2.24+ run `docker compose up --build` from the repository root. Once the backend is healthy, open [the UI](http://localhost:5173) and [database readiness](http://localhost:8000/health/ready). Compose initializes a single-node replica set on an internal network and uses [.env.example](.env.example). Optional overrides go in the ignored `.env.docker`. The database URI stays local. Set the initial admin credentials before first startup to use the staff portal. Use `docker compose down` to stop the services and retain the named volume.

### Native setup in three steps

1. Install Python 3.12, Node.js 22 and MongoDB with `mongosh`. Activate a Python virtual environment. Copy `.env.example` to `.env` in the repository root. Check for overrides in `01_Source_Code/Backend/.env`.
2. Start the replica set below or use an Atlas M0 connection string. Set `MONGODB_URI` in `.env`. Run `python -m pip install -r 06_Setup_Instructions/Requirements.txt` and `npm --prefix 01_Source_Code/Frontend ci`.
3. Run `python -m uvicorn app.main:app --app-dir 01_Source_Code/Backend --port 8000` and, in another terminal, `npm --prefix 01_Source_Code/Frontend run dev`. Visit [localhost:5173](http://localhost:5173).

### Extension 01 replica set

Policy activation publishes a version and refreshes open cases in one transaction. A standalone server returns HTTP 503 on activation. For a fresh local instance, use a free port 27017 and run the following **outside this repository**. Keep the first terminal open.

```sh
mkdir gg-mongo
mongod --dbpath gg-mongo --bind_ip localhost --port 27017 --replSet rs0
```

In a second terminal, initialize once and check for a writable primary. Repeat the second command until it prints `true`.

```sh
mongosh --eval "rs.initiate({_id:'rs0',members:[{_id:0,host:'localhost:27017'}]})"
mongosh --eval 'db.hello().isWritablePrimary'
```

Set `MONGODB_URI=mongodb://localhost:27017/?replicaSet=rs0` and restart the API. For Atlas M0, create a database user, allow your API host's IP, and use the driver's SRV URI with the user's encoded credentials. Atlas manages the replica set.

## Environment variables

| Variables | Local use |
|---|---|
| `MONGODB_URI`, `MONGODB_DATABASE` | Connection string and database name. Startup imports bundled reference data. |
| `CORS_ORIGINS`, `FRONTEND_BASE_URL` | Use `http://localhost:5173` locally and `https://grievanceguard.vercel.app` on Render. Separate allowed origins with commas. |
| `AUTH_SECRET_KEY`, `ANALYSIS_TOKEN_SECRET` | Supply independent random secrets for persistent signing. Enable `AUTH_COOKIE_SECURE` for HTTPS. |
| `INITIAL_ADMIN_EMAIL`, `INITIAL_ADMIN_PASSWORD` | Optional initial administrator credentials. Remove after bootstrap. |
| `GEMINI_API_KEY`, `GROQ_API_KEY` | Optional AI intake and voice services. Startup reports key presence only. |
| `SUPABASE_STORAGE_ENABLED`, `SUPABASE_URL`, `SUPABASE_SECRET_KEY`, `SUPABASE_STORAGE_BUCKET` | Enable only with a private evidence bucket. |
| `REGISTRATION_OTP_MODE`, `EMAILJS_*` | Local database mode stores the OTP in the `registration_otps` collection and does not send email. Configure delivery for live registration. |
| `VITE_API_BASE_URL` | Optional development API URL in `01_Source_Code/Frontend/.env`. Vite variables are public. |

[All settings and placeholders](.env.example) | [Installation guide](06_Setup_Instructions/Installation_Guide.md)

## Test commands

Run from the root. The CI runner unpacks the policy fixtures and isolates tests from local credentials. The direct pytest command targets the main application suite and can pick up local environment settings. Use a test database.

```sh
python -m pytest 04_Test_Cases/tests -q
python 01_Source_Code/Other_Files/verify.py
python 01_Source_Code/Other_Files/verify.py --extensions
python -m pip install pip-audit
python -m pip_audit -r 01_Source_Code/Backend/requirements.txt
npm --prefix 01_Source_Code/Frontend run lint
npm --prefix 01_Source_Code/Frontend run build
npm --prefix 01_Source_Code/Frontend test
npm --prefix 01_Source_Code/Frontend audit --audit-level=high
```

## Try the offline demo

With Node.js 22 and Python on your PATH, run these commands from the repository root. The simulation needs no database or API keys.

```sh
npm --prefix 01_Source_Code/Frontend ci
npm --prefix 01_Source_Code/Frontend run dev -- --config continuity.config.mjs
```

Open the [continuity lab](http://127.0.0.1:5185/continuity.html). Choose **Lose response after save**, then **Reconnect & retry** twice. The saved case count stays at one. Advance the clock to see what happens when a supervisor misses a deadline.

[Project overview](02_Documentation/Project_Overview.pdf) · [Test cases](04_Test_Cases/Test_Cases.pdf) · [Sample data](04_Test_Cases/Sample_Test_Data) · [Full application setup](06_Setup_Instructions/Installation_Guide.md)

## Team roles and contributions

Team ResolveX at HackFusion 4.0. Selected contributions from the Git history

| Contributor | Work |
|---|---|
| Afzal Ansari | Deployment, browser security, dashboard performance and offline continuity |
| Dhiraj Shamkant Sonawane | Camera evidence integrity, upload validation and regression tests |
| Atharva Kandekar | Privacy, registration, evidence workflows and dispute escalation |
| Kunal Jadhav | GIS heatmaps, nearby grievance linking and database index checks |

[Presentation](05_Presentation/Project_Presentation.pptx) | [Contributors](https://github.com/theafzalansari/grievance_guard/graphs/contributors)
