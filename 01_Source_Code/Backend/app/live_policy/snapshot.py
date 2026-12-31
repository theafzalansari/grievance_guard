import csv
import io
import re
from pathlib import Path
from typing import Literal

from pydantic import BaseModel, Field

Version = Literal["V1", "V2", "V3", "V4"]
DIRECTORY = "department_directory.csv"
MASTER = "grievance_category_master.csv"
FIELDS = "fields.csv"
LOCAL = "local_rules.csv"
FILES = (DIRECTORY, MASTER, FIELDS, LOCAL)


class Question(BaseModel):
    field_id: str
    prompt: str
    type: Literal["integer", "boolean", "text", "enum"]
    constraint: str

    def accepts(self, value: object) -> bool:
        if self.type == "boolean":
            return type(value) is bool
        if self.type == "integer":
            low, high = map(int, self.constraint.split(".."))
            return type(value) is int and low <= value <= high
        if self.type == "enum":
            return value in self.constraint.split("|")
        return isinstance(value, str) and bool(value.strip())


class Route(BaseModel):
    department_id: str
    sla_days: int = Field(gt=0, le=365000)
    require_review: bool = False


class Category(Route):
    category: str
    subcategory: str
    default_priority: Literal["LOW", "MEDIUM", "HIGH", "CRITICAL"]
    default_assignee: str
    sensitive: bool
    identity_hiding: bool
    auto_resolution_allowed: bool
    required_fields: list[str]
    evidence_mode: Literal["original", "before_after", "officer_note"]
    escalation_hours: tuple[int, int]


class Snapshot(BaseModel):
    version: Version
    departments: dict[str, str]
    webhooks: dict[str, str]
    categories: dict[str, Category]
    questions: dict[str, Question]
    local: dict[str, dict[str, Route]]


class PolicyError(ValueError):
    pass


def rows(files, name, required, keys):
    if name not in files:
        raise PolicyError(f"{name}: missing file")
    try:
        reader = csv.DictReader(io.StringIO(files[name].decode("utf-8-sig")), strict=True)
        headers = reader.fieldnames or []
        if len(set(headers)) != len(headers) or set(required.split()) - set(headers):
            raise PolicyError(f"{name}: row 1: missing or duplicate headers")
        seen = set()
        for row in reader:
            if None in row or None in row.values():
                raise PolicyError(f"{name}: row {reader.line_num}: incorrect column count")
            values = {key: value.strip() for key, value in row.items()}
            key = tuple(values[column] for column in keys.split())
            if not all(key) or key in seen:
                raise PolicyError(f"{name}: row {reader.line_num}: missing or duplicate key")
            seen.add(key)
            yield reader.line_num, values
        if not seen:
            raise PolicyError(f"{name}: empty configuration")
    except UnicodeDecodeError:
        raise PolicyError(f"{name}: invalid UTF-8") from None
    except csv.Error:
        raise PolicyError(f"{name}: row {reader.line_num}: malformed CSV") from None


def parse_snapshot(version: Version, files: dict[str, bytes]) -> Snapshot:
    if version not in ("V1", "V2", "V3", "V4"):
        raise PolicyError("Unsupported version")
    snapshot = Snapshot(version=version, departments={}, webhooks={}, categories={}, questions={}, local={})

    def check(condition, reason):
        if not condition:
            raise PolicyError(f"{name}: row {line}: {reason}")

    def flag(column):
        check(row[column] in ("True", "False"), f"invalid boolean in {column}")
        return row[column] == "True"

    def route():
        department = row.get("responsible_department_id") if name == MASTER else row["department_id"]
        check(department in snapshot.departments, "unknown department")
        days = row["sla_days"]
        check(re.fullmatch(r"[0-9]{1,6}", days) and 0 < int(days) <= 365000, "invalid SLA")
        return Route(department_id=department, sla_days=int(days))

    name = DIRECTORY
    for line, row in rows(files, name, "department_id department_name mock_webhook_id is_real_contact", "department_id"):
        check(row["department_name"] and row["mock_webhook_id"] and not flag("is_real_contact"), "invalid mock department")
        snapshot.webhooks[row["department_id"]] = row["mock_webhook_id"]
        snapshot.departments[row["department_id"]] = row["department_name"]

    if version != "V1":
        name = FIELDS
        for line, row in rows(files, name, "field_id prompt type constraint", "field_id"):
            kind, constraint = row["type"], row["constraint"]
            check(row["prompt"], "missing prompt")
            if kind == "integer":
                check(re.fullmatch(r"-?[0-9]{1,18}\.\.-?[0-9]{1,18}", constraint), "invalid range")
                low, high = map(int, constraint.split(".."))
                check(low <= high, "reversed range")
            elif kind == "enum":
                options = constraint.split("|")
                check(all(options) and len(set(options)) == len(options), "invalid enum")
            else:
                check(kind in ("text", "boolean") and not constraint, "invalid field type or constraint")
            snapshot.questions[row["field_id"]] = Question.model_validate(row)

    name = MASTER
    columns = "category_id category subcategory responsible_department_id default_assignee default_priority sla_days sensitive identity_hiding auto_resolution_allowed"
    if version != "V1":
        columns += " required_fields"
    if version in ("V3", "V4"):
        columns += " evidence_mode"
    if version == "V4":
        columns += " escalation_hours"
    for line, row in rows(files, name, columns, "category_id"):
        base = route()
        check(row["default_priority"] in ("LOW", "MEDIUM", "HIGH", "CRITICAL"), "invalid priority")
        check(row["category"] and row["subcategory"] and row["default_assignee"], "missing category or assignee")
        sensitive, hidden, auto = flag("sensitive"), flag("identity_hiding"), flag("auto_resolution_allowed")
        check(not (auto and (sensitive or hidden)), "unsafe closure permission")
        required = row["required_fields"].split("|") if version != "V1" and row["required_fields"] else []
        check(set(required) <= snapshot.questions.keys(), "unknown field")
        check(len(set(required)) == len(required), "duplicate required field")
        mode = row["evidence_mode"] if version in ("V3", "V4") else "original"
        if version in ("V3", "V4"):
            check(mode in ("officer_note", "before_after"), "invalid evidence mode")
        hours = row["escalation_hours"] if version == "V4" else "24|12"
        check(re.fullmatch(r"[1-9][0-9]{0,5}\|[1-9][0-9]{0,5}", hours), "invalid escalation hours")
        snapshot.categories[row["category_id"]] = Category(
            category=row["category"], subcategory=row["subcategory"], default_priority=row["default_priority"],
            department_id=base.department_id, sla_days=base.sla_days,
            default_assignee=row["default_assignee"], sensitive=sensitive,
            identity_hiding=hidden, auto_resolution_allowed=auto,
            require_review=sensitive or hidden or not auto, required_fields=required,
            evidence_mode=mode, escalation_hours=tuple(map(int, hours.split("|"))),
        )

    if version != "V1":
        name = LOCAL
        for line, row in rows(files, name, "category_id taluka department_id sla_days require_review", "category_id taluka"):
            category = row["category_id"]
            check(category in snapshot.categories, "unknown category")
            override = route()
            override.require_review = flag("require_review")
            snapshot.local.setdefault(category, {})[row["taluka"]] = override
    return snapshot


def original_policy() -> Snapshot:
    root = Path(__file__).resolve().parents[3] / "Database"
    return parse_snapshot("V1", {name: (root / name).read_bytes() for name in (DIRECTORY, MASTER)})
