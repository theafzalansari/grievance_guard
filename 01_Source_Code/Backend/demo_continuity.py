"""Generate synthetic clock snapshots using the actual SLA transition function."""
import json
from datetime import datetime, timedelta, timezone
from pathlib import Path
from runpy import run_path

# Load only the pure transition module, without application service initialization.
transition = run_path(str(Path(__file__).parent / "app/services/continuity.py"))["transition"]

start = datetime(2026, 12, 29, tzinfo=timezone.utc)
policy = dict(version="V4", escalation_hours="12|6", sla_days=3,
              owners={"supervisor": "Supervisor", "senior": "Senior officer"})


def scenario(dispute):
    case = dict(grievance_id="GG-DEMO-001", submission_date=start,
                status="pending_citizen_confirmation", resolution_proposed_at=start,
                submitted_by_user_id="Citizen", assigned_staff_user_id="Duty officer",
                priority="high", resolution_history=[dict(attempt_number=1)])
    rows = []
    for hour in ([0, 1, 13, 19] if dispute else [0, 24]):
        now = start + timedelta(hours=hour)
        if dispute and hour == 1:
            case.update(status="escalated", citizen_confirmation_status="disputed")
        update = transition(case, policy, now, timedelta(hours=24))
        if update:
            case.update(update["$set"])
            case.setdefault("sla_triggers", []).append(update["$push"]["sla_triggers"])
        assert transition(case, policy, now, timedelta(hours=24)) is None
        rows.append(dict(hour=hour, owner=case["assigned_staff_user_id"],
                         status=case["status"], attention=case.get("human_attention_required", False),
                         due=case.get("sla_stage_due_at", start + timedelta(days=3)),
                         reason=update["$push"]["sla_history"]["reason"] if update else "resolution_proposed",
                         notices=[n["recipient"] for n in update["$push"]["sla_notifications"]["$each"]] if update else []))
    return rows


if __name__ == "__main__":
    print(json.dumps(dict(dispute=scenario(True), silence=scenario(False)), default=str))
