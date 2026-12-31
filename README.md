# GrievanceGuard

**Team ResolveX · HackFusion 4.0 · Multilingual civic grievance redressal**

GrievanceGuard turns a voice or text report in **Marathi, Hindi or English** into a trackable civic case. AI-assisted triage suggests a category, versioned policy rules assign responsibility and set a deadline, and residents can confirm a repair or reopen the same case.

[![Build and tests](https://github.com/theafzalansari/team_resolve_x/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/theafzalansari/team_resolve_x/actions/workflows/ci.yml)
[Try the demo](#try-the-offline-demo) · [System architecture](#system-architecture) · [Case workflow](#case-workflow) · [Seven extensions](#seven-required-extensions) · [Test results](#reproduce-the-results) · [Installation](06_Setup_Instructions/Installation_Guide.md) · [Presentation](05_Presentation/Project_Presentation.pptx)

![GrievanceGuard light-themed home page with reporting and tracking options](03_Demo/Screenshots/01-Home.png)

## What happens after a burst pipe is reported?

1. **The resident reviews the report.** Voice or text intake creates a draft. If connectivity drops, the browser saves the draft and checks for an existing receipt before retrying.
2. **Departments coordinate the repair.** Water Supply fixes the pipe while Electricity inspects the streetlight. Road repairs wait until the leak stops. Staff can see who owns each task and what blocks it.
3. **The resident checks the result.** A dispute reopens the same case with its original age, photos and deadlines. Silence triggers a reminder. A missed deadline moves responsibility up the chain.

| Track the case | Confirm or dispute the repair |
|---|---|
| [![Light-mode citizen dashboard with a pending water leak](03_Demo/Screenshots/Citizen-Light.png)](03_Demo/Screenshots/Citizen-Light.png) | [![Light-mode repair review with confirmation and dispute actions](03_Demo/Screenshots/Review-Light.png)](03_Demo/Screenshots/Review-Light.png) |

*These screenshots use synthetic cases. Select either image to see it at full size.*

## Try the offline demo

With Node.js 22 and Python on your PATH, run these commands from the repository root. The simulation needs no database or API keys.

```sh
npm --prefix 01_Source_Code/Frontend ci
npm --prefix 01_Source_Code/Frontend run dev -- --config continuity.config.mjs
```

Open the [continuity lab](http://127.0.0.1:5185/continuity.html). Choose **Lose response after save**, then **Reconnect & retry** twice. The saved case count stays at one. Advance the clock to see what happens when a supervisor misses a deadline.

[Project overview](02_Documentation/Project_Overview.pdf) · [Test cases](04_Test_Cases/Test_Cases.pdf) · [Sample data](04_Test_Cases/Sample_Test_Data) · [Full application setup](06_Setup_Instructions/Installation_Guide.md)

## System architecture

The four workspaces share a FastAPI backend. **Role-based access control (RBAC)** determines who can read a case, assign work or change policy. The browser keeps pending submissions locally so a lost response can be reconciled with the server.

```mermaid
flowchart TD
    UI["React · TypeScript · Vite"] <-->|Draft and retry key| Local[(IndexedDB)]
    UI -->|HTTPS in deployment| API["FastAPI · Pydantic · Role checks"]
    API --> Intake["LangGraph triage"]
    API --> Rules["Live policy engine"]
    API --> Work["Department tasks and SLA monitoring"]
    Intake -->|Classification| AI["Gemini"]
    Intake -->|Retrieve past cases| DB[(MongoDB)]
    Rules -->|Policy versions| DB
    Work -->|Cases, tasks and audit events| DB
    API -.->|Private media| Files["Supabase Storage · optional"]
```

[Architecture image](02_Documentation/Architecture_Diagram.png) · [API entry point](01_Source_Code/Backend/app/main.py) · [Data model and fixtures](01_Source_Code/Database/README.md) · [Service configuration](06_Setup_Instructions/Environment_Configuration.md)

### How a report gets routed

```mermaid
flowchart TD
    A["Resident reviews voice or text draft"] --> B{"Clear civic issue?"}
    B -->|Unclear| C["Ask for clarification"]
    B -->|Unrelated| D["Explain why it is out of scope"]
    B -->|Yes| E["Retrieve similar cases"]
    E --> F{"Can the model classify it?"}
    F -->|No| G["Return classification fallback"]
    F -->|Yes| H["Identify department and check policy"]
    H -->|Missing details| C
    H -->|Sensitive case| I["Flag for human review"]
    H -->|Standard case| J["Prepare routing recommendation"]
```

**Retrieval-augmented generation (RAG)** gives the [LangGraph workflow](01_Source_Code/Backend/app/workflows/grievance_graph.py) context from [historical cases](01_Source_Code/Backend/app/rag/retriever.py). The [input filter](01_Source_Code/Backend/app/services/input_safety.py) screens for prompt injection. Neither the complaint nor a retrieved example can grant permissions.

**Live policy updates** can change the department, evidence requirements and service-level agreement (SLA) on an existing case. The [policy engine](01_Source_Code/Backend/app/live_policy/engine.py) applies category and location rules. [Transactional activation](01_Source_Code/Backend/app/live_policy/store.py) preserves earlier decisions for audit.

> **Try case C001 in Nanded.** A report filed on 20 December starts with Public Works and a 25 December deadline. V2 transfers it to the Road Inspection Cell. V3 brings the deadline forward to 22 December. V4 sets it to 23 December and asks how many days the issue has been visible. The filing date stays fixed. [Replay all four versions](03_Demo/README.md).

## Case workflow

For the burst pipe, the [task engine](01_Source_Code/Backend/app/case_workflow/engine.py) uses a **directed acyclic graph (DAG)** to represent prerequisites. Electricity can start immediately. The road crew has to wait for Water Supply.

```mermaid
flowchart TD
    A["One case ID"] --> B["Water Supply fixes the leak"]
    A --> C["Electricity inspects the streetlight"]
    B -->|Leak stopped| D["Road crew restores the surface"]
    C --> E["Review completed tasks and field evidence"]
    D --> E
    E --> F{"Reporter response"}
    F -->|Confirmed| G["Record acceptance"]
    F -->|Disputed| H["Reopen with original ID and deadlines"]
    F -->|No reply| I["Send reminder and keep review open"]
    H --> J["Staff reassess the repair"]
    J -->|Updated evidence| E
```

- **Evidence integrity.** [Photo checks](01_Source_Code/Backend/app/services/evidence_integrity_service.py) enforce a five-day capture window. SHA-256 detects exact reuse and perceptual hashing flags visually similar images for review. [Community votes](01_Source_Code/Backend/app/services/community.py) help staff assess a repair. The original reporter decides whether to accept it.
- **Offline recovery.** After a lost response, the [browser](01_Source_Code/Frontend/src/continuity/recovery.ts) checks for a receipt before resubmitting. An idempotency key lets the server recognize a retry. This requires a previously loaded session.
- **Deadline escalation.** The [SLA scheduler](01_Source_Code/Backend/app/services/sla_service.py) checks for overdue work. [Escalation rules](01_Source_Code/Backend/app/services/continuity.py) move missed deadlines through supervisor and senior review, then flag the case for human intervention. Replaying a trigger has no second effect.

## Seven required extensions

| Extension | What to verify | Implementation | Tests |
|---|---|---|---|
| **01** Live policy and schema changes | Apply V2, reject four invalid V3 masters, then apply V3 and V4. Check the original date, missing fields, version history and replay. | [API logic](01_Source_Code/Backend/app/live_policy/store.py) · [UI](01_Source_Code/Frontend/src/components/PolicyActivation.tsx) | [Checks](01_Source_Code/Backend/app/live_policy/test_policy.py) |
| **02** Adversarial inputs and prompt injection | Keep the water complaint, deny the admin request, filter unsafe precedents and redact protected case details. | [API logic](01_Source_Code/Backend/app/services/input_safety.py) · [UI](01_Source_Code/Frontend/src/components/GlassBoxCaseCard.tsx) | [Checks](04_Test_Cases/tests/test_night_acceptance.py) |
| **03** Department dependencies and hand-off loops | Start pipe and light work together. Block the road until the pipe is fixed. Route an unchanged return transfer to senior review. | [API logic](01_Source_Code/Backend/app/case_workflow/engine.py) · [UI](01_Source_Code/Frontend/src/components/TaskBoard.tsx) | [Checks](04_Test_Cases/tests/test_case_workflow_engine.py) |
| **04** Field verification and anti-spoofing | Check the five-day capture window, compare photo pairs, flag reuse and crops, surface metadata gaps and keep the decision with people. | [API logic](01_Source_Code/Backend/app/field_verification/adapter.py) · [UI](01_Source_Code/Frontend/src/components/FieldReview.tsx) | [Checks](04_Test_Cases/tests/test_field_verification_ext4.py) |
| **05** Silent citizens and poor connectivity | Recover one receipt after retries, preserve typed answers and flag urgent silence without accepting a resolution. | [API logic](01_Source_Code/Backend/app/services/continuity.py) · [UI](01_Source_Code/Frontend/src/continuity/recovery.ts) | [Checks](04_Test_Cases/tests/test_afzal_continuity.py) |
| **06** Recurring hotspots and possible root causes | Separate multiple reports from later incidents and cite repair dates, uncertainty and preventive inspection steps. | [API logic](01_Source_Code/Backend/app/recurrence/service.py) · [UI](01_Source_Code/Frontend/src/components/RecurrenceReview.tsx) | [Checks](04_Test_Cases/tests/test_recurrence_intelligence.py) |
| **07** Reopening and escalating missed deadlines | Dispute under the original ID. Replay the trigger, miss supervisor and senior deadlines and check human intervention. | [API logic](01_Source_Code/Backend/app/services/continuity.py) · [UI](01_Source_Code/Frontend/src/pages/citizen/CitizenTrackPage.tsx) | [Checks](04_Test_Cases/tests/test_phase14_resolution_dispute.py) |

[The extension index](04_Test_Cases/extensions.json) maps each requirement to source files and executable pytest selections. The [demo guide](03_Demo/README.md) includes the UI steps and expected changes.

## Reproduce the results

Use Python 3.12 in an activated virtual environment and Node.js 22. Run from the repository root. The tests use synthetic data and service doubles. No provider keys or running MongoDB instance are required.

```sh
python -m pip install -r 06_Setup_Instructions/Requirements.txt
python 01_Source_Code/Other_Files/verify.py --extensions
python 01_Source_Code/Other_Files/verify.py
npm --prefix 01_Source_Code/Frontend ci
npm --prefix 01_Source_Code/Frontend test
npm --prefix 01_Source_Code/Frontend run build
```

| Local verification on 31 December 2026 | Result |
|---|---|
| Backend · pytest | **357 passed**, including 83 focused extension checks |
| Frontend · Vitest | **204 passed** across 50 files |
| V2, V3 and V4 policy decisions | **24,000 / 24,000** matched the independent reference on the [compared fields](04_Test_Cases/Sample_Test_Data/README.md) |
| Production build | Passed with bundle size and import warnings |

The policy comparison measures agreement on supplied synthetic inputs. Real-world repair rates and AI accuracy are unmeasured. The supplied slides describe an earlier test run. The figures above include the merged photo checks and bundled policy fixtures.

## Workspaces

| Role | What you can do |
|---|---|
| Citizen | Dictate a report with the [Voice Companion](01_Source_Code/Backend/app/voice/companion_service.py), pin a location, attach evidence or follow a nearby incident. |
| Officer | Investigate [GIS hotspots](01_Source_Code/Backend/app/services/gis_service.py), distinguish duplicate reports from recurring incidents and query the [read-only Staff Copilot](02_Documentation/Reference/STAFF_COPILOT.md). |
| Department | Assign linked tasks, inspect [SLA breach risk](01_Source_Code/Backend/app/services/predictive_sla_service.py) and review performance reports. |
| Administrator | Manage staff, activate policy versions and inspect [case explanations](01_Source_Code/Backend/app/services/explainability_service.py) alongside the audit history. |

**IVR is partial.** The web app exposes a pilot phone link. Automated telephone intake, keypad navigation and call-to-case submission are outside this build. Browser voice is a separate Groq and Edge TTS workflow.

[Technical guide](02_Documentation/README.md) · [Environment and external services](06_Setup_Instructions/Environment_Configuration.md) · [Source code](01_Source_Code) · [Sample data](04_Test_Cases/Sample_Test_Data)
