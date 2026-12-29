from datetime import date, timedelta

from pydantic import BaseModel, Field

from .snapshot import PolicyError, Question, Snapshot, Version


class Case(BaseModel):
    category_id: str
    taluka: str = Field(min_length=1, pattern=r"\S")
    submitted_on: date
    answers: dict[str, object] = Field(default_factory=dict)


class Decision(BaseModel):
    policy_version: Version
    department_id: str
    department_name: str
    mock_webhook_id: str
    default_priority: str
    assignee: str
    sla_days: int
    due_date: date
    require_review: bool
    sensitive: bool
    identity_hiding: bool
    automatic_resolution_eligible: bool
    questions: list[Question]
    missing_fields: list[str]
    invalid_fields: list[str]
    evidence_mode: str
    escalation_hours: tuple[int, int]


def evaluate(snapshot: Snapshot, case: Case) -> Decision:
    category = snapshot.categories.get(case.category_id)
    if category is None:
        raise PolicyError("Unknown category")
    local = snapshot.local.get(case.category_id, {}).get(case.taluka)
    route = local or category
    department = snapshot.departments[route.department_id]
    questions = [snapshot.questions[key] for key in category.required_fields]
    missing = [key for key in category.required_fields if key not in case.answers]
    invalid = [
        q.field_id for q in questions
        if q.field_id in case.answers and not q.accepts(case.answers[q.field_id])
    ]
    review = category.require_review or route.require_review
    try:
        due_date = case.submitted_on + timedelta(days=route.sla_days)
    except OverflowError:
        raise PolicyError("Deadline outside supported calendar") from None
    return Decision(
        policy_version=snapshot.version,
        department_id=route.department_id,
        department_name=department,
        mock_webhook_id=snapshot.webhooks[route.department_id],
        default_priority=category.default_priority,
        assignee=f"{department} - Duty Officer (Demo)" if local else category.default_assignee,
        sla_days=route.sla_days,
        due_date=due_date,
        require_review=review,
        sensitive=category.sensitive,
        identity_hiding=category.identity_hiding or category.sensitive,
        automatic_resolution_eligible=category.auto_resolution_allowed and not (review or missing or invalid),
        questions=questions,
        missing_fields=missing,
        invalid_fields=invalid,
        evidence_mode=category.evidence_mode,
        escalation_hours=category.escalation_hours,
    )
