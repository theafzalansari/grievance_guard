"""Offline differential audit against the raw organizer CSVs. No case text is exported."""
import csv
import json
import sys
from collections import Counter
from datetime import date, timedelta
from pathlib import Path

from .engine import Case, evaluate
from .snapshot import FILES, parse_snapshot


def read_rows(folder, name):
    with (folder / name).open(encoding="utf-8-sig", newline="") as stream:
        yield from csv.DictReader(stream)


def valid(field, answer):
    constraint = field["constraint"]
    match field["type"]:
        case "text":
            return isinstance(answer, str) and len(answer.strip()) > 0
        case "boolean":
            return isinstance(answer, bool)
        case "integer":
            lower, upper = constraint.split("..")
            return type(answer) is int and int(lower) <= answer <= int(upper)
        case "enum":
            return answer in constraint.split("|")
        case _:
            raise ValueError("Unknown organizer field type")


def audit(folder):
    version = folder.name
    policy = parse_snapshot(version, {name: (folder / name).read_bytes() for name in FILES})
    masters = {r["category_id"]: r for r in read_rows(folder, "grievance_category_master.csv")}
    rules = {(r["category_id"], r["taluka"]): r for r in read_rows(folder, "local_rules.csv")}
    fields = {r["field_id"]: r for r in read_rows(folder, "fields.csv")}
    counts = Counter()
    errors = Counter()
    for row in read_rows(folder, "policy_cases.csv"):
        answers = json.loads(row["answers_json"])
        case = Case(**row, answers=answers)
        actual = evaluate(policy, case).model_dump(mode="json")
        master = masters[row["category_id"]]
        local = rules.get((row["category_id"], row["taluka"]), {})
        keys = list(filter(None, master["required_fields"].split("|")))
        protected = master["sensitive"] == "True" or master["identity_hiding"] == "True"
        review = protected or master["auto_resolution_allowed"] == "False" or local.get("require_review") == "True"
        days = int(local.get("sla_days", master["sla_days"]))
        submitted = date.fromisoformat(row["submitted_on"])
        expected = {
            "department_id": local.get("department_id", master["responsible_department_id"]),
            "due_date": (submitted + timedelta(days=days)).isoformat(),
            "require_review": review,
            "identity_hiding": protected,
            "missing_fields": [key for key in keys if key not in answers],
            "invalid_fields": [key for key in keys if key in answers and not valid(fields[key], answers[key])],
            "evidence_mode": master.get("evidence_mode", "original"),
            "escalation_hours": [int(n) for n in master.get("escalation_hours", "24|12").split("|")],
        }
        mismatches = [key for key in expected if actual[key] != expected[key]]
        errors.update(mismatches)
        counts["cases"] += 1
        counts[row["state"]] += 1
        counts["local"] += bool(local)
        counts["review"] += review
        counts["masked"] += protected
        counts["follow-up"] += bool(expected["missing_fields"] or expected["invalid_fields"])
        counts["matched"] += not mismatches
    return counts, errors


def report(root):
    print("# Offline policy accuracy report")
    print("\nExpected values calculated independently from raw organizer CSVs using README rules.")
    print("Each NEW and OPEN example is independent. No deduplication. Demo date 2026-12-29.")
    print("\n| Version | Cases | NEW | OPEN | Local | Review | Masked | Follow-up | All 8 match | Accuracy |")
    print("|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|")
    total = Counter()
    failures = Counter()
    for version in ("V2", "V3", "V4"):
        counts, errors = audit(root / version)
        if counts["cases"] != 8000:
            raise ValueError("Incomplete test dataset")
        total.update(counts)
        failures.update(errors)
        columns = ["cases", "NEW", "OPEN", "local", "review", "masked", "follow-up", "matched"]
        values = " | ".join(str(counts[key]) for key in columns)
        print(f"| {version} | {values} | {counts['matched'] / counts['cases']:.2%} |")
    print(f"\n{total['matched']} / {total['cases']} cases matched across all eight checks.")
    print("\n| Check | Mismatches |")
    print("|---|---:|")
    for field in ("department_id", "due_date", "require_review", "identity_hiding",
                  "missing_fields", "invalid_fields", "evidence_mode", "escalation_hours"):
        print(f"| {field} | {failures[field]} |")
    print("\nThis measures agreement with a separate rules calculation. The CSVs supply inputs only.")
    if failures:
        raise SystemExit(1)


if __name__ == "__main__":
    report(Path(sys.argv[1]))
