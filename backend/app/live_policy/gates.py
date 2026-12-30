"""Server-side policy gates. No client-supplied approval or closure authority."""
import json
from datetime import datetime

from pydantic import BaseModel, ValidationError

from .engine import Case, Decision, evaluate
from .snapshot import PolicyError, Question, Snapshot


def evaluate_record(policy: Snapshot, record: dict) -> Decision:
    submitted = record.get("submission_date") or record.get("created_at")
    if isinstance(submitted, datetime):
        submitted = submitted.date()
    answers = record.get("answers", record.get("answers_json", {}))
    if isinstance(answers, str):
        try:
            answers = json.loads(answers)
        except ValueError:
            answers = {}
    try:
        case = Case(
            category_id=record.get("category_id"),
            taluka=(record.get("location") or {}).get("taluka") or record.get("broad_location_taluka"),
            submitted_on=submitted,
            answers=answers if isinstance(answers, dict) else {},
        )
    except ValidationError:
        raise PolicyError("Open case requires category, taluka and submission date") from None
    decision = evaluate(policy, case)
    previous = record.get("live_policy_decision") or {}
    inherited = record.get("live_policy_safeguards") or {}
    # A prior request for answers must not permanently disable eligibility.
    blocked = inherited.get("blocked", False) or (
        record.get("auto_resolution_allowed") is False
        and previous.get("automatic_resolution_eligible") is not False
    )
    extra_review = inherited.get("review", False) or (
        record.get("requires_human_review") and not previous.get("require_review")
    )
    if record.get("identity_protected") or record.get("is_sensitive") or record.get("identity_hiding_required"):
        decision.identity_hiding = True
    if decision.identity_hiding or extra_review or blocked:
        decision.require_review = True
        decision.automatic_resolution_eligible = False
    return decision


class GateResult(BaseModel):
    policy: Decision
    follow_up: list[Question]
    blockers: list[str]
    can_propose_resolution: bool
    can_auto_resolve: bool


def has_photo(attachments, evidence):
    return bool(attachments) or any(item.get("evidence_type") == "image" for item in evidence or [])


def resolution_gate(
    policy: Snapshot,
    record: dict,
    *,
    original_checks_passed: bool = False,
    human_review_completed: bool = False,
) -> GateResult:
    """Evaluate a trusted record with the current attempt's evidence and server-verified checks."""
    decision = evaluate_record(policy, record)
    pending = set(decision.missing_fields + decision.invalid_fields)
    blockers = []
    if decision.require_review and human_review_completed is not True:
        blockers.append("human_review_required")
    if pending:
        blockers.append("follow_up_required")
    if decision.evidence_mode == "before_after":
        if not has_photo(record.get("attachments"), record.get("complaint_evidence")):
            blockers.append("before_photo_required")
        if not has_photo(record.get("resolution_attachments"), record.get("resolution_evidence")):
            blockers.append("after_photo_required")
    if decision.evidence_mode == "officer_note":
        note = record.get("resolution_note")
        if not isinstance(note, str) or len(note.strip()) < 5:
            blockers.append("officer_note_required")
    if original_checks_passed is not True:
        blockers.append("original_checks_required")
    if record.get("status") not in {"triaged", "in_review", "escalated", "reopened"}:
        blockers.append("status_blocks_resolution")
    return GateResult(
        policy=decision,
        follow_up=[question for question in decision.questions if question.field_id in pending],
        blockers=blockers,
        can_propose_resolution=not blockers,
        can_auto_resolve=not blockers and decision.automatic_resolution_eligible,
    )


def enforce_resolution(policy: Snapshot, record: dict, *, automatic: bool, **checks) -> GateResult:
    result = resolution_gate(policy, record, **checks)
    if result.blockers:
        raise PolicyError(", ".join(result.blockers))
    if automatic is not False and not result.can_auto_resolve:
        raise PolicyError("automatic_resolution_prohibited")
    return result
