# Night integration · 30 December

Worktree D:\Hackathon\gg-night30 on integration/night30. Original checkout remains on main. No push or deployment.

## Provenance

Fetched origin/main 7e8aed4788e03a277de9949c93907af9403f5d55 twice. Verified ancestry of 12a527a, 854fd2b, f7821d2 and 217169f. The newer 00-READ-FIRST instructions supersede the older base. Verified NightKit-0019 night.bundle, merged fda4b81 as ffa958b and 6cb04fd as d0ad2a5. Both are ancestors. Integrated in 1304efcc67daf0e2537159b121231b71e7b08638.

## Rehearsal

1. Use only a disposable replica set and synthetic accounts. Configure dummy integrations, disable real notifications, webhook delivery, tracing and external providers. Never copy a teammate's .env. Install backend requirements in a separate environment. Enable FIELD_DEMO_ENABLED only for synthetic media. Start the existing FastAPI entry point and frontend dev server. Use a department officer and a separate admin account for escalation.
2. Admin grievances → Live policy updates. Choose the four named config CSVs from one version. Activate V2, try each invalid master separately under the expected filename with the other V3 files, then V3 and V4. Check history each time. Transactions require MongoDB replica-set support. No production database was touched.
3. Submit a citizen case with a confirmed category and taluka. Verify typed questions and server routing at review. Reconnect in the authenticated submit view after losing an acknowledgement. Check the same ID on the user-scoped receipt. IndexedDB clears on success or explicit sign-out. Cold offline auth and app-shell loading remain outside this flow.
4. Submit a water complaint containing an administrator request. Look for UNAUTHORIZED_ACTION_DENIED. The report stays intact. Detection is heuristic, while server role checks and policy gates control permissions. Historical directions are filtered. No live model attack evaluation was run.
5. Open GlassBoxCaseCard and the existing task board. Create the parallel water and electricity tasks with road work waiting on water. Verify blocked parent resolution and the A to B to A senior stop. Admin sees senior alerts. Officer GIS → Recurring incidents shows citations and partial-data warnings. A possible cause needs inspection. Review first evidence pair uses synthetic images only when enabled and withholds protected comparisons.
6. On C028 require a high-confidence signed analysis, eligible policy, active matching assignee, completed tasks, no dispute or outstanding work and an actual recorded administrative reassignment to the effective department. From admin case control verify that no underlying work remains. A mock routing receipt and AI_SYSTEM event are written transactionally. A replay returns the same status. This is an admin-initiated verified proposal. It never certifies repair or closes by silence. Citizen confirmation or dispute is still needed. For administrative routing only, the mandatory admin reassignment reason serves as the work note. V4 Nanded needs typed impact and landmark answers. Kinwat adds mandatory review. No existing repair evidence can be repurposed.
7. Test reminders and disputes with the synthetic clock. Officer assessment and senior intervention remain human responsibilities. SLA notices are embedded mock ledger entries. No delivery was attempted.

## Verification

The worktree uses its own npm installation. The existing interpreter was reused read-only with missing Pillow installed into ../gg-kit30/deps. NightKit data and the acceptance CSV are outside Git. No 24k-row import, inference or training was performed.

PowerShell from this worktree, with synthetic settings and environment-file loading disabled:

    $env:PYTHONPATH=(Resolve-Path ../gg-kit30/deps).Path
    $env:POLICY_DATASET_DIR=(Resolve-Path ../gg-kit30/NightKit/policy_updates).Path
    $env:NIGHT_EXPECTED=(Resolve-Path ../gg-kit30/results/expected.csv).Path
    $env:MONGODB_URI='mongodb://localhost:27017'
    $env:MONGODB_DATABASE='grievance_guard_test'
    $env:GEMINI_API_KEY='dummy-gemini-key'
    $env:GROQ_API_KEY='dummy-groq-key'
    $env:AUTH_SECRET_KEY='ci-dummy-auth-secret'
    $env:ANALYSIS_TOKEN_SECRET='ci-dummy-analysis-secret'
    $env:EMAILJS_AUTH_ENABLED='false'
    $env:EMAILJS_NOTIFICATIONS_ENABLED='false'
    ..\Grievance_Guard\backend\.venv\Scripts\python.exe -c "import sys,pytest; sys.path.insert(0,'backend'); from app.core.config import Settings; Settings.model_config['env_file']=None; sys.exit(pytest.main(['tests','backend/app/live_policy/test_policy.py','-q','--tb=line']))"
    npm.cmd --prefix frontend test -- --maxWorkers=2 --testTimeout=20000
    npm.cmd --prefix frontend run build
    npm.cmd --prefix frontend run lint

Backend 289 passed with 72 warnings including test key length and deprecations. Frontend 186 passed across 43 files. Frontend production build passed with chunk size and mixed import warnings. Lint exited 0 with 33 warnings. Initial missing Pillow, optional session argument, async test cursor, redaction markers, SLA history and storage-dependent UI test failures were addressed. The in-memory test setup mocks health for legacy image submissions.

All 24,000 independent version/test_id pairs matched on department, deadline, review, masking, missing and invalid fields, evidence mode and both escalation windows. The supplied expected.csv was read directly. NightKit ESC and MISS timestamps and the OFFLINE missing fields were exercised directly. Other checks use repository suites and synthetic fixtures. No claim that all 18 event scripts were replayed end to end.

## Remaining verification

No local mongod executable was found on PATH. Live replica-set races, uploads, signed-in browser workflows, real staff assignment data, concurrent activation during intake and external trace visibility are unverified. A missing receipt is a point-in-time lookup. Same-key inserts rely on Mongo uniqueness. A policy change during an in-flight submission needs a live concurrency rehearsal before relying on key replacement. Long-running scheduling and reassignment reconciliation on a real dataset remain demo gates.
