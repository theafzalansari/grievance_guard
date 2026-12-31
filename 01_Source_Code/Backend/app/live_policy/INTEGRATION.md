# Live policy API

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

Activation uses a MongoDB transaction to update the active snapshot and open cases. Closed and resolved cases retain their history. See [the setup guide](../../../../06_Setup_Instructions/Installation_Guide.md) for the offline test command.
