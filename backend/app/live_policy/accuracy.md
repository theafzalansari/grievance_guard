# Offline policy accuracy report

Expected values calculated independently from raw organizer CSVs using README rules.
Each NEW and OPEN example is independent. No deduplication. Demo date 2026-12-29.

| Version | Cases | NEW | OPEN | Local | Review | Masked | Follow-up | All 8 match | Accuracy |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| V2 | 8000 | 5990 | 2010 | 2000 | 3602 | 2200 | 2417 | 8000 | 100.00% |
| V3 | 8000 | 6410 | 1590 | 2000 | 4190 | 2720 | 4020 | 8000 | 100.00% |
| V4 | 8000 | 6660 | 1340 | 1990 | 4210 | 2801 | 4094 | 8000 | 100.00% |

24000 / 24000 cases matched across all eight checks.

| Check | Mismatches |
|---|---:|
| department_id | 0 |
| due_date | 0 |
| require_review | 0 |
| identity_hiding | 0 |
| missing_fields | 0 |
| invalid_fields | 0 |
| evidence_mode | 0 |
| escalation_hours | 0 |

This measures agreement with a separate rules calculation. The CSVs supply inputs only.
