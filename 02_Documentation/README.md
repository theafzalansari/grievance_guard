# GrievanceGuard technical guide

**ResolveX · HackFusion 4.0 · Grievance Redressal**

[Install](../06_Setup_Instructions/Installation_Guide.md) · [Configure credentials](../06_Setup_Instructions/Environment_Configuration.md) · [Run the demo](../03_Demo/README.md) · [Test all seven extensions](../04_Test_Cases/extensions.json) · [Download the presentation](../05_Presentation/Project_Presentation.pptx)

![GrievanceGuard architecture and decision flow](Architecture_Diagram.png)

## Follow a case through the code

1. **Intake and consent.** The [React router](../01_Source_Code/Frontend/src/routes/AppRouter.tsx) separates citizen, officer, department and administrator workspaces. Citizens enter text, dictate a complaint or use the [Voice Companion](../01_Source_Code/Backend/app/voice/companion_service.py). The citizen reviews the draft. [IndexedDB recovery](../01_Source_Code/Frontend/src/continuity/recovery.ts) preserves a pending request and checks for an existing receipt after a lost response.
2. **Classification and retrieval.** [LangGraph](../01_Source_Code/Backend/app/workflows/grievance_graph.py) coordinates intake agents. [Historical retrieval](../01_Source_Code/Backend/app/rag/retriever.py) provides context. Complaint text and prior reports are untrusted. The [input filter](../01_Source_Code/Backend/app/services/input_safety.py) recognizes directive patterns. API permissions and policy checks remain authoritative even when the heuristic misses a phrase.
3. **Live policy and schema changes.** The [policy engine](../01_Source_Code/Backend/app/live_policy/engine.py) resolves category and taluka rules, validates typed answers and returns the effective department, evidence mode and SLA. [Activation](../01_Source_Code/Backend/app/live_policy/store.py) uses a transaction. Version history retains the earlier decisions. See the [API contract](../01_Source_Code/Backend/app/live_policy/INTEGRATION.md).
4. **Interdepartmental work.** A [directed acyclic graph](../01_Source_Code/Backend/app/case_workflow/engine.py) records prerequisites, deadlines and task ownership. Previewing a completion shows which tasks would become available. A return transfer without progress pauses work for senior review. The [workflow API](../01_Source_Code/Backend/app/case_workflow/api.py) checks permissions and revisions.
5. **Field verification and citizen feedback.** [Camera integrity](../01_Source_Code/Backend/app/services/evidence_integrity_service.py) checks the original capture timestamp against a five-day (120-hour) limit and uses a SHA-256 digest and perceptual hashing. The [pair comparator](../01_Source_Code/Backend/app/field_verification/adapter.py) checks visual copies, location and uncertainty on eligible demo data. [Multimodal comparison](../01_Source_Code/Backend/app/ai/image_check_service.py) is advisory. [Community verification](../01_Source_Code/Backend/app/services/community.py) lets eligible peers vote on a repair round. A reporter can dispute a proposed resolution.
6. **Accountability.** The [SLA service](../01_Source_Code/Backend/app/services/sla_service.py) evaluates risk and runs [reminders and escalation](../01_Source_Code/Backend/app/services/continuity.py). A replayed trigger has no second effect. The [recurrence service](../01_Source_Code/Backend/app/recurrence/README.md) separates reports of a single incident from returns after a recorded repair. It includes evidence and uncertainty for officer review.

## Storage and observability

The [FastAPI entry point](../01_Source_Code/Backend/app/main.py) opens MongoDB, loads [synthetic reference data](../01_Source_Code/Database/README.md) and starts the SLA scheduler. [Repositories](../01_Source_Code/Backend/app/database) handle persistence. Private Supabase storage can hold media behind short-lived signed URLs. [Case explanations](../01_Source_Code/Backend/app/services/explainability_service.py) combine workflow stages and policy evidence. Optional Langfuse traces and signed webhooks are disabled in the example configuration.

| Workspace | Useful starting point |
|---|---|
| Citizen | [Nearby reports and independent tracking](Reference/feature-7-nearby.md) |
| Officer | [Incident clustering](../01_Source_Code/Backend/app/services/cluster_service.py), [GIS hotspots](../01_Source_Code/Backend/app/services/gis_service.py) and [read-only Staff Copilot](Reference/STAFF_COPILOT.md) |
| Department | [SLA prediction](../01_Source_Code/Backend/app/services/predictive_sla_service.py), [priority scoring](../01_Source_Code/Backend/app/services/priority_service.py) and [reports](../01_Source_Code/Frontend/src/pages/department/DepartmentReportsPage.tsx) |
| Administrator | [Staff and assignments](Reference/ADMIN_WORKSPACE.md), [audit and webhooks](Reference/PHASE16_GLASSBOX_AND_WEBHOOKS.md) and [identity protection](Reference/identity-protection.md) |

## Scope of the demonstration

- Telephone IVR is partial. The pilot link does not implement a phone menu or call-to-case pipeline. The browser Voice Companion is implemented separately.
- Offline retry assumes a previously loaded citizen flow. A first visit while offline cannot establish a new authenticated session.
- The field review endpoint is opt-in and compares the first eligible pair. A weak or missing signal calls for human review. A matching timestamp cannot prove a repair.
- The demo uses synthetic data. SLA transition notices are recorded as mock entries. Administrative routing receipts are simulated and still require citizen review. The optional [privacy lab](../01_Source_Code/Other_Files/gg_privacy.py) is isolated from the application and requires the additional `cryptography` package. It simulates process separation without hardware attestation.
- The [test results](../README.md) cover controlled fixtures. No production deployment, live replica-set concurrency test, provider delivery or telephone call is claimed.
