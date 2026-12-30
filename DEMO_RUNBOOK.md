# GrievanceGuard hackathon demo

Checkout `kunaljadhav147` at `d044d0d`. Demo data is synthetic Nanded district policy from `HackFusion_Policy_Updates`.

## Preflight

- Open `http://localhost:5173/`, `http://localhost:8000/health` and `http://localhost:8000/docs`. The site and liveness returned HTTP 200. The current backend has shared MongoDB disconnected, so `/health/ready` returns 503 and authenticated database flows require a separate demo environment.
- For an interactive rehearsal, use a disposable transaction-capable MongoDB replica set with seeded V1 policy data, synthetic cases and provisioned demo users. Keep ingestion, notifications, webhooks, live AI, Supabase writes and telemetry disabled. Do not point this walkthrough at the shared database. Use the mocked fallback until the isolated setup is available.
- Roles and login routes are citizen at `/citizen/login`, officer or department user at `/staff/login`, and admin at `/admin/login`. Start isolated role sessions before the demo. Use only the actual reference shown after submission or in the seeded queue.

## Extension 1 — Live policy gates

1. In an isolated demo, as citizen open `/citizen/submit`. Use a synthetic report such as “Pothole near the market square, Nanded.” Select or confirm C001 and Nanded. Use a seeded open case for the exact dates below. Record the reference, original submission date, owner and due date.
2. As admin open `/app/admin/grievances` → **Live policy updates**. Click **Check history** to show V1. Pick V2 via **Policy version**, select the four configuration CSVs via **Configuration CSVs**, click **Activate policy**, then confirm and refresh the open case. Include the department directory, category master, fields and local rules. Keep `policy_cases.csv` out of the upload.
3. Try each bad V3 independently. In a separate copy of V3 for each attempt, replace the category master with one of `duplicate_id.csv`, `unknown_department.csv`, `unknown_field.csv` or `unsafe_closure.csv`, named `grievance_category_master.csv`. Expect HTTP 422 with a row and cause. **Check history** should still show V2 and the case should be unchanged after each rejection.
4. Activate clean V3, then V4. Repeat V4 with identical files. Expect “V4 already active,” one activation per version, no new work order and the original reference and submission date preserved.
5. Show the citizen form or open case after each activation. For the mocked C001/Nanded case submitted `2026-12-20` with `landmark="Square"` and `access_blocked=false`:

| Snapshot | Department | Due date | Intake and evidence |
|---|---|---|---|
| V1 | D001 Public Works Department | 2026-12-25 | Original rules |
| V2 | D021 Road Inspection Cell | 2026-12-24 | Landmark required |
| V3 | D021 Road Inspection Cell | 2026-12-22 | Landmark and access blocked required. Before/after evidence |
| V4 | D021 Road Inspection Cell | 2026-12-23 | Days seen also required. Before/after evidence and 12h/6h escalation windows |

Use `days_seen=4` as a valid V4 answer. Use C017 to show a protected case needs human review and cannot auto-resolve. Under V4, show its officer-note requirement. Use `/api/v1/live-policy/evaluate` with category, taluka, submission date and answers to compare decisions. Other policy routes are `GET /api/v1/live-policy/versions`, `GET /api/v1/live-policy/questions/{category_id}`, `POST /api/v1/live-policy/{version}/activate` and `GET /api/v1/live-policy/cases/{reference}/gates`. Activation, version history and case gates require admin access.

## Extension 2 — Administrative routing and citizen safeguards

1. As admin, open `/app/admin/grievances` and choose an isolated C028 routing-only case with high trusted intake confidence and no outstanding required tasks. Use **Assign Department**, **Assign Officer** and the reassignment reason. Example reason “Corrected routing to the district coordination cell.” Use an active staff member in the policy-matched department. Check **Assignment History**.
2. Click **Verify administrative reassignment** and confirm that only routing was reported and no work remains. The handler is `POST /api/v1/admin/grievances/{gid}/verify-routing?no_remaining_work=true`. Expect a mock audit receipt and `pending_citizen_confirmation`. A repeat should be unchanged. Demonstrate blocked attempts with a pending task or review requirement. V4 work-note checks still apply.
3. As the owning citizen, open `/citizen/my-grievances`, open that reference and choose **Dispute Resolution** → **Submit Dispute & Reopen**. Sample reason “The reassignment does not address my report.” Expect reopening/escalation and retained history. On a separate eligible case, show **Confirm Resolution**. The API uses `POST /api/v1/citizen/grievances/{grievance_id}/dispute-resolution` and `POST /api/v1/citizen/grievances/{grievance_id}/confirm-resolution`.
4. Use `/department/grievances` or `/app/grievances` to show the assigned team's queue. Unapproved roles should never be used to mutate policy.

## Fallback and screenshots

- If isolated authentication or readiness is unavailable, show landing, liveness and the actual OpenAPI routes. Then show local mocked results and label them as such. Never run write requests against shared storage to recover a demo.
- In Ubuntu from the repo root, with organizer files unpacked, run:

```bash
PYTHONPATH=backend POLICY_DATASET_DIR=/mnt/c/Users/kunal/Downloads/HackFusion_Policy_Updates \
LANGFUSE_ENABLED=false OTEL_SDK_DISABLED=true DATASET_INGESTION_ENABLED=false \
EMAILJS_ENABLED=false SUPABASE_STORAGE_ENABLED=false GEMINI_API_KEY= GROQ_API_KEY= \
~/.venvs/grievanceguard/bin/python -m pytest -q -p no:cacheprovider \
  backend/app/live_policy/test_policy.py tests/test_night_acceptance.py \
  tests/test_phase14_resolution_dispute.py tests/test_afzal_continuity.py
```

- The independent NightKit export and scenario checks need its `expected.csv` and sibling kit `scenarios.json` layout, with `NIGHT_EXPECTED` set to the export path. Organizer policy rows are useful synthetic coverage but cannot replace the independent expected export.
- Screenshot checklist: landing and liveness; V1 baseline; V2 activation and new department; all four invalid V3 row errors with V2 still active; V3 and V4 deadlines/questions; unchanged V4 replay; administrative receipt pending citizen confirmation; blocked gate; citizen dispute with history. Use synthetic records only. Crop identities, signed evidence URLs, private trace links and login details.

## Judge questions

- **What stops a bad update?** Validation runs before publication. The snapshot, audit history and open-case refresh share a transaction; the previous version stays active if validation or refresh fails.
- **What prevents duplicate actions?** An identical snapshot replay returns unchanged before refreshing cases. The mocked administrative receipt also makes a repeated request a no-op. Work-order and receipt checks used mocks.
- **Can AI close a protected case?** Protected categories and unfinished work block automation. The routing-only path creates a mock receipt and waits for citizen confirmation; disputes reopen and escalate.
- **Where does this hit scale limits?** Activation walks open cases and returns their decisions in one request and transaction. Measure transaction time and response size at realistic backlog sizes before broad rollout. Monitor conflicts and retries under concurrent edits.
- **How is access controlled?** Admin activation, cookie CSRF checks and case ownership/department scoping are covered at the application layer. Keep trace links private. Structural trace keys are allowlisted, but retained string values still merit review.
- **Is MongoDB compatible?** A read-only transaction on the configured replica set completed and aborted. Write privileges, commit behavior under contention and production load were not exercised.
- **What is needed for Langfuse?** Approved project access, its project ID and configured keys provided privately. Public links and telemetry were disabled during rehearsal.
