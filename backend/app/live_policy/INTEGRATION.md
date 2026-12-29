# Live policy integration

Branch backend/policy-live starts at 12a527ab7aae8ec5839038350fc5897c99898763.
The central integration owner mounts this router in backend/app/api/router.py.

```python
from app.live_policy.router import router as live_policy_router

api_router.include_router(live_policy_router)
```

## HTTP contract after mounting

All paths below are relative to /api/v1/live-policy.

| Method | Path | Access | Purpose |
|---|---|---|---|
| GET | /categories | Public | Active category IDs and labels |
| GET | /questions/{category_id} | Public | Required prompts, types and constraints |
| POST | /evaluate | Public | Stateless intake preview, never an authorization decision |
| GET | /versions | Admin | Active version and activation log |
| POST | /{version}/activate | Admin | Activate V2, V3 or V4 in sequence |
| GET | /cases/{reference}/gates | Admin | Diagnostic with approvals defaulting to false |

Example POST /evaluate body

```json
{"category_id":"C001","taluka":"Nanded","submitted_on":"2026-12-29","answers":{"landmark":"Main square","access_blocked":false}}
```

Render missing_fields and invalid_fields using questions. Keep JSON booleans and integers typed.
For activation use the existing authenticated client with X-CSRF-Token and repeat the multipart
field files once per CSV. Supply department_directory.csv, grievance_category_master.csv,
fields.csv and local_rules.csv, each up to 256 KiB. Exclude policy_cases.csv.
Handle 401/403 for access, 409 for activation conflicts, 413 for size and 422 for input errors.
Retrying the active snapshot returns changed=false. Earlier versions cannot be replayed.

## Workflow handoff

1. Use await PolicyStore(database).active() on the server. Recompute from confirmed inputs.
   Store answers on the case and retain submission_date, category_id and location.taluka.
   Recheck the policy version before persisting a concurrent submission or resolution.
2. Activation updates the live_policy collection and open grievances in one transaction.
   Provision both collections before deployment. Use a transaction-capable MongoDB replica set
   or sharded cluster. Unclassified open cases block activation until routing inputs are confirmed.
   Closed and resolved records are skipped. History stores prior decisions and timestamps.
3. The SLA owner reads live_policy_decision.sla_days, due_date and escalation_hours.
   The workflow owner consumes department_id and assignee. Reconcile pending assignments,
   deadlines and timers without duplicating work orders. Use mock webhooks only.
4. Before proposing or automating resolution, call the server gate with the current attempt's
   attachments, resolution_evidence and resolution_note merged into a trusted case record.

```python
from app.live_policy.gates import enforce_resolution
from app.live_policy.store import PolicyStore

policy = await PolicyStore(database).active()
result = enforce_resolution(
    policy, case_record, automatic=is_automatic,
    original_checks_passed=verified_existing_checks,
    human_review_completed=verified_review_for_this_attempt,
)
```

Catch app.live_policy.snapshot.PolicyError and stop the transition. Approval flags must come
from server checks. The gate checks presence of paired photos or a work note. The evidence
owner verifies authenticity. Preserve citizen confirmation and dispute handling.
Use resolution_gate for follow_up and blockers. Honor identity_hiding in views, exports,
notifications and logs. Keep answer values and private evidence out of logs.

## Offline verification

From the worktree root in Ubuntu WSL with the grievanceguard virtual environment active

```bash
export POLICY_DATASET_DIR=/mnt/c/Users/kunal/Downloads/HackFusion_Policy_Updates
python -B -m pytest -p no:cacheprovider -q backend/app/live_policy/test_policy.py
cd backend
python -B -m app.live_policy.audit "$POLICY_DATASET_DIR"
```

The tests use an isolated FastAPI app and an in-memory transaction double. The audit compares
24,000 independent inputs against a second calculation from raw CSVs. See accuracy.md.
Before the integrated demo, exercise activation, rollback and concurrent submissions in a
disposable replica set and verify that shared grievance and SLA routes consume the new policy.
