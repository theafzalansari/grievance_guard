"""Synthetic Extension 5 and 7 cases. No database, network or notification transport."""
import asyncio
from copy import deepcopy
from datetime import datetime, timedelta, timezone
from types import SimpleNamespace

import pytest

from app.services.continuity import Continuity, windows
from app.services.sla_service import SlaService

START = datetime(2026, 12, 29, tzinfo=timezone.utc)
H = timedelta(hours=1)


class Memory:
    def __init__(self):
        self.events = {}
        self.case = dict(grievance_id="GG-1", category_id="C001", category="Roads",
                         title="demo", submission_date=START, status="submitted",
                         assigned_staff_user_id="duty", submitted_by_user_id="citizen",
                         complaint_evidence=["before"], resolution_evidence=["after"])

    async def update_one(self, guard, update, **kwargs):
        if kwargs.get("upsert"):
            self.events.setdefault(guard["_id"], update["$setOnInsert"])
            return
        for k, v in guard.items():
            if k == "sla_triggers":
                if v["$ne"] in self.case.get(k, []):
                    return SimpleNamespace(modified_count=0)
            elif self.case.get(k) != v:
                return SimpleNamespace(modified_count=0)
        self.case.update(update["$set"])
        self.case["sla_revision"] = self.case.get("sla_revision", 0) + 1
        for k, v in update["$push"].items():
            self.case.setdefault(k, []).extend(v["$each"] if k == "sla_notifications" else [v])
        return SimpleNamespace(modified_count=1)

    async def get_by_grievance_id(self, gid):
        assert gid == self.case["grievance_id"]
        return deepcopy(self.case)

    async def find(self, _):
        yield deepcopy(self.case)


async def policy(case):
    return dict(version="V4", escalation_hours="12|6", due_at=START + 72*H,
                owners={"supervisor": "super", "senior": "senior"})


def test_dispute_timeout_and_senior_intervention():
    async def run():
        db = Memory()
        now = START + H
        case = db.case
        case.update(status="escalated", citizen_confirmation_status="disputed",
                    resolution_history=[dict(attempt_number=1, citizen_feedback="private")])
        service = SlaService(database={"grievances": db, "audit_logs": db},
                             grievance_repository=db, reference_repository=None,
                             sla_repository=None, policy_lookup=policy, clock=lambda: now)
        stale = deepcopy(case)
        assert (await service.trigger_dispute_escalation(stale))[1]
        assert not (await service.trigger_dispute_escalation(stale))[1]
        assert case["assigned_staff_user_id"] == "super"
        assert case["sla_stage_due_at"] == START + 13*H
        assert await service.run_continuity() == 0
        now += 12*H
        assert await service.run_continuity() == 1
        detail = service.evaluate_grievance_sla(case, sla_days_map={"C001": 3})
        assert detail.remaining_hours == 6 and detail.elapsed_hours == 13
        assert case["assigned_staff_user_id"] == "senior"
        now += 6*H
        assert await service.run_continuity() == 1
        assert case["human_attention_required"]
        assert case["status"] == "escalated"
        assert case["submission_date"] == START and case["grievance_id"] == "GG-1"
        assert case["complaint_evidence"] == ["before"] and case["resolution_evidence"] == ["after"]
        assert [e["previous_due_at"] for e in case["sla_history"]] == [START+i*H for i in (72,13,19)]
        assert [n["recipient"] for n in case["sla_notifications"]] == ["super","senior","human_review"]
        db.events.clear()
        assert await service.run_continuity() == 0
        assert len(db.events) == 3 and "private" not in str(db.events)
    asyncio.run(run())


def test_silence_reminds_once_per_attempt_without_acceptance():
    async def run():
        db = Memory()
        case = db.case
        case.update(status="pending_citizen_confirmation", resolution_proposed_at=START,
                    priority="HIGH", citizen_confirmation_status="pending")
        now = START + 23*H
        def engine():
            return Continuity({"grievances": db, "audit_logs": db}, policy, lambda: now)
        assert not await engine().process(case)
        now += H
        assert sum(await asyncio.gather(*(engine().process(deepcopy(case)) for _ in range(4)))) == 1
        assert not await engine().process(case)
        assert case["human_attention_required"] and len(case["sla_notifications"]) == 2
        assert case["status"] == "pending_citizen_confirmation"
        assert case["citizen_confirmation_status"] == "pending"
        case.update(resolution_proposed_at=now)
        now += 24*H
        assert await engine().process(case)
        assert len(case["sla_notifications"]) == 4
        case.update(status="closed")
        assert not await engine().process(case)
    asyncio.run(run())


def test_deadline_and_windows():
    async def run():
        db = Memory()
        async def legacy(case):
            return dict(version="V2", sla_days=4, owners={"supervisor":"s", "senior":"o"})
        engine = Continuity({"grievances":db,"audit_logs":db}, legacy, lambda: START+96*H)
        assert await engine.process(db.case)
        assert db.case["sla_stage_due_at"] == START+120*H
        assert not await engine.process(db.case)
    asyncio.run(run())
    assert windows({"version":"V3"}) == (24,12)
    for raw in (None, "2|0", "-1|2", "3", [True, 1]):
        with pytest.raises(ValueError):
            windows({"version":"V4", "escalation_hours":raw})


def test_stale_snapshot_and_changed_priority():
    async def run():
        db = Memory()
        case = db.case
        case.update(status="pending_citizen_confirmation", resolution_proposed_at=START,
                    priority="medium", citizen_confirmation_status="pending", policy_version="V3")
        engine = Continuity({"grievances": db, "audit_logs": db}, policy, lambda: START+25*H)
        assert not await engine.process(case)
        case["policy_version"] = "V4"
        assert await engine.process(case)
        assert not case.get("human_attention_required")
        case["priority"] = "urgent"
        assert await engine.process(case)
        assert not await engine.process(case)
        assert [n["kind"] for n in case["sla_notifications"]] == ["citizen_reminder", "urgent_review"]
    asyncio.run(run())


def test_long_v4_window_and_stale_worker_after_confirmation():
    async def run():
        db = Memory()
        async def long_policy(case):
            return {**await policy(case), "escalation_hours": "48|24"}
        now = START + 80*H
        engine = Continuity({"grievances": db, "audit_logs": db}, long_policy, lambda: now)
        assert await engine.process(db.case)
        assert db.case["sla_stage_due_at"] == now + 48*H
        now += 48*H
        stale = deepcopy(db.case)
        db.case["status"] = "closed"
        assert not await engine.process(stale)
        assert len(db.case["sla_notifications"]) == 1
    asyncio.run(run())
