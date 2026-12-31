# GrievanceGuard

**Team ResolveX · HackFusion 4.0 · Grievance Redressal**

A resident reports a burst pipe in Marathi. Water Supply can start work while Electricity checks the streetlight. Road repairs must wait for the leak to stop. If the resident disputes the repair, the same case moves up the chain with its original age, photos and deadlines intact.

GrievanceGuard connects multilingual intake, policy-based routing, department tasks and citizen-verified resolution under one tracking ID.

[Project overview](02_Documentation/Project_Overview.pdf) · [Architecture](02_Documentation/Architecture_Diagram.png) · [Demo](03_Demo/README.md) · [Test cases](04_Test_Cases/Test_Cases.pdf) · [Slides](05_Presentation/Project_Presentation.pptx) · [Installation](06_Setup_Instructions/Installation_Guide.md)

![Citizen reviewing a proposed repair in a synthetic case](03_Demo/Screenshots/08-Review.png)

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

## How the system works

- **Citizens** can type or use the browser Voice Companion in English, Hindi or Marathi, correct the draft, attach evidence, select a location and follow a related incident. Community feedback is advisory. The original reporter can confirm or dispute the proposed resolution.
- **Officers and departments** see role-scoped queues, GIS hotspots, linked tasks, service-level agreement (SLA) risk, historical comparisons and a read-only Staff Copilot. A case timeline records policy decisions and human actions.
- **Administrators** manage staff, assignments, performance reports, senior alerts and live policy versions. Server-side rules determine which actions each role can take.

React, TypeScript and Vite serve the four workspaces. FastAPI and Pydantic enforce the API contract. LangGraph coordinates AI intake and retrieval-augmented generation (RAG). MongoDB stores cases, reference data and audit events. Supabase can store private evidence.

**IVR is partial.** The web app exposes a pilot phone link. Automated telephone intake, keypad navigation and call-to-case submission are outside this build. Browser voice is a separate Groq and Edge TTS workflow.

[Technical guide](02_Documentation/README.md) · [Environment and external services](06_Setup_Instructions/Environment_Configuration.md) · [Source code](01_Source_Code) · [Sample data](04_Test_Cases/Sample_Test_Data)
